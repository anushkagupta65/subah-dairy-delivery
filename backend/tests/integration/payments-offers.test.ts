import crypto from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/database/prisma';
import { handleWebhook, markFailed, settlePayment, verifyCheckout } from '../../src/modules/payments/payment.service';
import { verifyCheckoutSignature } from '../../src/modules/payments/razorpay';
import { offersForCustomer } from '../../src/modules/offers/offers.service';
import { balanceOf, resetDb, world } from '../fixtures';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const sign = (s: string, secret = 'test_key_secret') => crypto.createHmac('sha256', secret).update(s).digest('hex');

async function pendingPayment(amount: number, withOffer = true) {
  const w = await world({ today: '2026-12-08', balance: 0 });
  const offer = await prisma.offer.create({
    data: {
      code: 'RECHARGE100', title: '₹100 bonus', type: 'RECHARGE_BONUS', value: 100, minTransactionAmount: 2000,
      validFrom: new Date(Date.now() - 86_400_000), validUntil: new Date(Date.now() + 86_400_000), perCustomerLimit: 1, createdById: w.admin.id,
    },
  });
  const wallet = await prisma.wallet.findUniqueOrThrow({ where: { customerId: w.customer.profile.id } });
  const payment = await prisma.payment.create({
    data: { customerId: w.customer.profile.id, walletId: wallet.id, provider: 'RAZORPAY', providerOrderId: `order_${amount}_${Date.now()}`, amount, offerId: withOffer ? offer.id : null },
  });
  return { w, offer, payment };
}

describe('Razorpay verification & wallet credit', () => {
  it('verifies the checkout signature (HMAC of order|payment)', () => {
    expect(verifyCheckoutSignature('order_1', 'pay_1', sign('order_1|pay_1'))).toBe(true);
    expect(verifyCheckoutSignature('order_1', 'pay_2', sign('order_1|pay_1'))).toBe(false);
    expect(verifyCheckoutSignature('order_1', 'pay_1', '')).toBe(false);
  });

  it('a bad signature credits nothing and marks the payment failed', async () => {
    const { w, payment } = await pendingPayment(2000);
    await expect(verifyCheckout(w.customer.profile.id, { razorpay_order_id: payment.providerOrderId, razorpay_payment_id: 'pay_x', razorpay_signature: 'deadbeef'.repeat(8) })).rejects.toMatchObject({ code: 'SIGNATURE_INVALID' });
    expect(await balanceOf(w.customer.profile.id)).toBe(0);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('FAILED');
  });

  it('₹2,000 recharge with RECHARGE100 credits ₹2,000 + ₹100 bonus, recorded in the statement', async () => {
    const { w, payment, offer } = await pendingPayment(2000);
    const r = await verifyCheckout(w.customer.profile.id, { razorpay_order_id: payment.providerOrderId, razorpay_payment_id: 'pay_A', razorpay_signature: sign(`${payment.providerOrderId}|pay_A`) });
    expect(r).toMatchObject({ duplicate: false, credited: 2000, bonus: 100, balance: 2100 });
    const txs = await prisma.walletTransaction.findMany({ where: { wallet: { customerId: w.customer.profile.id } }, orderBy: { createdAt: 'asc' } });
    expect(txs.map((t) => [t.category, Number(t.amount)])).toEqual([['TOP_UP', 2000], ['OFFER_CASHBACK', 100]]);
    expect(await prisma.offerRedemption.count({ where: { offerId: offer.id } })).toBe(1);
  });

  it('repeated callbacks + webhook (including concurrent) credit exactly once', async () => {
    const { w, payment } = await pendingPayment(2000);
    const body = { razorpay_order_id: payment.providerOrderId, razorpay_payment_id: 'pay_B', razorpay_signature: sign(`${payment.providerOrderId}|pay_B`) };
    await Promise.allSettled([verifyCheckout(w.customer.profile.id, body), verifyCheckout(w.customer.profile.id, body), settlePayment(payment.providerOrderId, 'pay_B')]);
    const webhook = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_B', order_id: payment.providerOrderId } } } });
    expect((await handleWebhook(webhook, true)).status).toBe('PROCESSED');
    expect((await handleWebhook(webhook, true)).status).toBe('DUPLICATE_EVENT');
    expect(await balanceOf(w.customer.profile.id)).toBe(2100);
    expect(await prisma.walletTransaction.count({ where: { category: 'TOP_UP' } })).toBe(1);
    expect(await prisma.walletTransaction.count({ where: { category: 'OFFER_CASHBACK' } })).toBe(1);
  });

  it('a cancelled checkout credits nothing and is recorded as CANCELLED (no streak impact)', async () => {
    const { w, payment } = await pendingPayment(2000);
    expect(await markFailed(w.customer.profile.id, payment.providerOrderId, 'Cancelled by customer', true)).toEqual({ status: 'CANCELLED' });
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('CANCELLED');
    expect(await balanceOf(w.customer.profile.id)).toBe(0);
  });

  it('a failed payment credits nothing; a payment.failed webhook never overrides a success', async () => {
    const { w, payment } = await pendingPayment(2000);
    expect(await markFailed(w.customer.profile.id, payment.providerOrderId, 'Card declined')).toEqual({ status: 'FAILED' });
    expect(await balanceOf(w.customer.profile.id)).toBe(0);

    // The customer retries the same order and it is captured: credited exactly once.
    const body = { razorpay_order_id: payment.providerOrderId, razorpay_payment_id: 'pay_R', razorpay_signature: sign(`${payment.providerOrderId}|pay_R`) };
    await verifyCheckout(w.customer.profile.id, body);
    const failed = JSON.stringify({ event: 'payment.failed', payload: { payment: { entity: { id: 'pay_old', order_id: payment.providerOrderId, error_description: 'declined' } } } });
    await handleWebhook(failed, true);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('SUCCEEDED');
    expect(await balanceOf(w.customer.profile.id)).toBe(2100);
  });

  it("another customer cannot verify or cancel someone else's order", async () => {
    const { payment } = await pendingPayment(2000);
    const other = await prisma.customerProfile.create({ data: { user: { create: { phone: '+919811111111', role: 'CONSUMER' } } } });
    await expect(markFailed(other.id, payment.providerOrderId, 'x')).rejects.toMatchObject({ statusCode: 404 });
    await expect(verifyCheckout(other.id, { razorpay_order_id: payment.providerOrderId, razorpay_payment_id: 'pay_Z', razorpay_signature: sign(`${payment.providerOrderId}|pay_Z`) })).rejects.toMatchObject({ statusCode: 404 });
  });

  it('per-customer limit: a second ₹2,000 recharge does not get the bonus again', async () => {
    const { w, payment, offer } = await pendingPayment(2000);
    await settlePayment(payment.providerOrderId, 'pay_C');
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { customerId: w.customer.profile.id } });
    const second = await prisma.payment.create({ data: { customerId: w.customer.profile.id, walletId: wallet.id, provider: 'RAZORPAY', providerOrderId: 'order_second', amount: 2000, offerId: offer.id } });
    const r = await settlePayment(second.providerOrderId, 'pay_D');
    expect(r.bonus).toBe(0);
    expect(await balanceOf(w.customer.profile.id)).toBe(4100);
  });

  it('an unsigned/invalid webhook is stored but ignored', async () => {
    const { w, payment } = await pendingPayment(2000);
    const webhook = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_E', order_id: payment.providerOrderId } } } });
    expect((await handleWebhook(webhook, false)).status).toBe('IGNORED');
    expect(await balanceOf(w.customer.profile.id)).toBe(0);
  });

  it('"Save up to" preview for a capped % cashback is the cap, not the value at the minimum recharge', async () => {
    const w = await world({ today: '2026-12-08', balance: 0 });
    await prisma.offer.create({
      data: {
        code: 'CASHBACK5', title: '5% cashback', type: 'WALLET_CASHBACK', value: 5, maxDiscountAmount: 150, minTransactionAmount: 1000,
        validFrom: new Date(Date.now() - 86_400_000), validUntil: new Date(Date.now() + 86_400_000), perCustomerLimit: 3, createdById: w.admin.id,
      },
    });
    const list = await offersForCustomer(w.customer.profile.id);
    expect(list.find((o) => o.code === 'CASHBACK5')).toMatchObject({ estimatedSavings: 150, eligible: true });
    const at2000 = await offersForCustomer(w.customer.profile.id, 2000);
    expect(at2000.find((o) => o.code === 'CASHBACK5')?.estimatedSavings).toBe(100); // a specific amount still previews exactly
  });
});
