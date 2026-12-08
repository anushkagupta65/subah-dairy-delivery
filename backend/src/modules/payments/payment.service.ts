import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { env } from '../../config/env';
import { badRequest, conflict, notFound } from '../../utils/http';
import { money } from '../../utils/money';
import { evaluateRechargeOffer, isRechargeOffer } from '../offers/offer.engine';
import { toRule, usageFor } from '../offers/offers.repository';
import { recomputeStreak } from '../streaks/streak.service';
import { postLedgerEntry } from '../wallet/wallet.service';
import { createRazorpayOrder, verifyCheckoutSignature, assertConfigured } from './razorpay';

export const MIN_RECHARGE = 100;
export const MAX_RECHARGE = 50_000;

async function resolveOffer(customerId: string, amount: number, offerCode: string | undefined, now: Date) {
  if (!offerCode) return null;
  const offer = await prisma.offer.findUnique({ where: { code: offerCode.toUpperCase() } });
  if (!offer || !isRechargeOffer(offer)) throw badRequest('This offer code is not valid for recharges', 'INVALID_OFFER');
  const ev = evaluateRechargeOffer(toRule(offer), amount, now, await usageFor(prisma, offer.id, customerId));
  if (!ev.eligible) throw badRequest(ev.reason ?? 'Offer not applicable', 'OFFER_NOT_ELIGIBLE');
  return { offer, benefit: ev.benefit };
}

/** Preview shown before payment: amount, offer benefit and total credit. */
export async function previewRecharge(customerId: string, amount: number, offerCode?: string, now = new Date()) {
  const resolved = await resolveOffer(customerId, amount, offerCode, now);
  return {
    amount,
    offerCode: resolved?.offer.code ?? null,
    bonus: resolved?.benefit ?? 0,
    totalCredit: amount + (resolved?.benefit ?? 0),
  };
}

export async function createOrder(customerId: string, amount: number, offerCode?: string, now = new Date()) {
  assertConfigured();
  if (!Number.isFinite(amount) || amount < MIN_RECHARGE || amount > MAX_RECHARGE) {
    throw badRequest(`Recharge amount must be between ₹${MIN_RECHARGE} and ₹${MAX_RECHARGE}`, 'INVALID_AMOUNT');
  }
  const resolved = await resolveOffer(customerId, amount, offerCode, now);
  const wallet = await prisma.wallet.findUniqueOrThrow({ where: { customerId } });
  const amountPaise = Math.round(amount * 100);
  const order = await createRazorpayOrder(amountPaise, `wallet-${Date.now()}`, { customerId, purpose: 'wallet_recharge' });
  const payment = await prisma.payment.create({
    data: { customerId, walletId: wallet.id, provider: 'RAZORPAY', providerOrderId: order.id, amount: money(amount), status: 'CREATED', offerId: resolved?.offer.id },
  });
  return {
    paymentId: payment.id,
    keyId: env.RAZORPAY_KEY_ID,
    orderId: order.id,
    amountPaise,
    currency: 'INR',
    offer: resolved ? { code: resolved.offer.code, title: resolved.offer.title, bonus: resolved.benefit } : null,
    totalCredit: amount + (resolved?.benefit ?? 0),
  };
}

/**
 * Settles a payment exactly once. Called from checkout verification and from
 * the webhook — whichever arrives first wins; the other is a no-op because:
 *  - the payment row is locked FOR UPDATE and its status checked;
 *  - the ledger key `payment:<id>` and unique WalletTransaction.paymentId
 *    reject a second credit;
 *  - the offer bonus key `offer-bonus:<paymentId>` and unique
 *    OfferRedemption.paymentId reject a second bonus.
 */
export async function settlePayment(providerOrderId: string, providerPaymentId: string, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM payments WHERE provider = 'RAZORPAY' AND "providerOrderId" = ${providerOrderId} FOR UPDATE`;
    if (!rows[0]) throw notFound('Payment');
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: rows[0].id }, include: { offer: true } });
    if (payment.status === 'SUCCEEDED') {
      if (payment.providerPaymentId && payment.providerPaymentId !== providerPaymentId) throw conflict('Order already paid by another payment', 'ALREADY_PAID');
      return { duplicate: true, paymentId: payment.id, credited: Number(payment.amount), bonus: 0 };
    }
    await tx.payment.update({ where: { id: payment.id }, data: { status: 'SUCCEEDED', providerPaymentId, succeededAt: now, failureReason: null } });
    await postLedgerEntry(tx, {
      customerId: payment.customerId,
      type: 'CREDIT',
      category: 'TOP_UP',
      amount: payment.amount,
      description: `Wallet recharge via Razorpay (${providerPaymentId})`,
      idempotencyKey: `payment:${payment.id}`,
      paymentId: payment.id,
    });
    let bonus = 0;
    if (payment.offer) {
      // Re-evaluate at settlement: limits may have been consumed since the order was created.
      const ev = evaluateRechargeOffer(toRule(payment.offer), Number(payment.amount), now, await usageFor(tx, payment.offer.id, payment.customerId));
      if (ev.eligible) {
        const entry = await postLedgerEntry(tx, {
          customerId: payment.customerId,
          type: 'CREDIT',
          category: 'OFFER_CASHBACK',
          amount: ev.benefit,
          description: `${payment.offer.title} (${payment.offer.code}) on ₹${payment.amount.toFixed(0)} recharge`,
          idempotencyKey: `offer-bonus:${payment.id}`,
        });
        if (!entry.duplicate) {
          await tx.offerRedemption.create({
            data: { offerId: payment.offer.id, customerId: payment.customerId, paymentId: payment.id, walletTransactionId: entry.transaction.id, benefitAmount: ev.benefit },
          });
          bonus = ev.benefit;
        }
      }
    }
    return { duplicate: false, paymentId: payment.id, credited: Number(payment.amount), bonus };
  });
}

export async function verifyCheckout(customerId: string, input: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) {
  const payment = await prisma.payment.findUnique({ where: { provider_providerOrderId: { provider: 'RAZORPAY', providerOrderId: input.razorpay_order_id } } });
  if (!payment || payment.customerId !== customerId) throw notFound('Payment');
  if (!verifyCheckoutSignature(input.razorpay_order_id, input.razorpay_payment_id, input.razorpay_signature)) {
    await prisma.payment.updateMany({ where: { id: payment.id, status: { in: ['CREATED', 'PENDING'] } }, data: { status: 'FAILED', failureReason: 'Signature verification failed' } });
    throw badRequest('Payment verification failed. No money was added.', 'SIGNATURE_INVALID');
  }
  const result = await settlePayment(input.razorpay_order_id, input.razorpay_payment_id);
  const wallet = await prisma.wallet.findUniqueOrThrow({ where: { customerId } });
  return { ...result, balance: Number(wallet.balance) };
}

/**
 * Customer-reported failure or cancellation from checkout (no money moved).
 * A cancellation (customer closed the sheet) is recorded as CANCELLED and does
 * not affect the streak; a genuine payment failure is FAILED and breaks that day.
 * A later signed capture (verify/webhook) still credits the wallet exactly once.
 */
export async function markFailed(customerId: string, orderId: string, reason: string, cancelled = false) {
  const payment = await prisma.payment.findUnique({ where: { provider_providerOrderId: { provider: 'RAZORPAY', providerOrderId: orderId } } });
  if (!payment || payment.customerId !== customerId) throw notFound('Payment');
  if (payment.status === 'CREATED' || payment.status === 'PENDING') {
    await prisma.$transaction(async (tx) => {
      await tx.payment.update({ where: { id: payment.id }, data: { status: cancelled ? 'CANCELLED' : 'FAILED', failureReason: reason.slice(0, 300) } });
      if (!cancelled) await recomputeStreak(tx, customerId);
    });
  }
  return { status: cancelled ? 'CANCELLED' : 'FAILED' };
}

export async function handleWebhook(rawBody: string, signatureValid: boolean) {
  const event = JSON.parse(rawBody) as {
    event: string;
    payload?: { payment?: { entity?: { id: string; order_id: string; error_description?: string } } };
    created_at?: number;
  };
  const entity = event.payload?.payment?.entity;
  const eventId = `${event.event}:${entity?.id ?? 'unknown'}`;
  const payment = entity?.order_id
    ? await prisma.payment.findUnique({ where: { provider_providerOrderId: { provider: 'RAZORPAY', providerOrderId: entity.order_id } } })
    : null;
  let stored;
  try {
    stored = await prisma.paymentWebhookEvent.create({
      data: { provider: 'RAZORPAY', providerEventId: eventId, eventType: event.event, payload: JSON.parse(rawBody) as Prisma.InputJsonValue, signatureValid, paymentId: payment?.id },
    });
  } catch (e) {
    if ((e as { code?: string }).code === 'P2002') return { status: 'DUPLICATE_EVENT' };
    throw e;
  }
  if (!signatureValid) {
    await prisma.paymentWebhookEvent.update({ where: { id: stored.id }, data: { status: 'IGNORED', errorMessage: 'Invalid signature' } });
    return { status: 'IGNORED' };
  }
  try {
    if ((event.event === 'payment.captured' || event.event === 'order.paid') && entity && payment) {
      await settlePayment(entity.order_id, entity.id);
    } else if (event.event === 'payment.failed' && payment && payment.status !== 'SUCCEEDED') {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED', failureReason: entity?.error_description?.slice(0, 300) ?? 'Payment failed' } });
    }
    await prisma.paymentWebhookEvent.update({ where: { id: stored.id }, data: { status: 'PROCESSED', processedAt: new Date() } });
    return { status: 'PROCESSED' };
  } catch (e) {
    await prisma.paymentWebhookEvent.update({ where: { id: stored.id }, data: { status: 'FAILED', errorMessage: (e as Error).message.slice(0, 500) } });
    throw e;
  }
}
