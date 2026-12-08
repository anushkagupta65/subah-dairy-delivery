import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/database/prisma';
import { istInstant, toDbDate } from '../../src/utils/time';
import { syncManifest } from '../../src/modules/deliveries/manifest.service';
import { applyLockout, chargeDelivery, recordOutcomeTx } from '../../src/modules/deliveries/delivery.service';
import { postLedgerEntry } from '../../src/modules/wallet/wallet.service';
import { markOnline } from '../../src/modules/rider/rider.service';
import { balanceOf, resetDb, world } from '../fixtures';

const TODAY = '2026-12-08';
const at = (hhmm: string) => istInstant(TODAY, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)));

async function todaysDelivery(w: Awaited<ReturnType<typeof world>>) {
  await syncManifest(TODAY, at('05:00'));
  return prisma.delivery.findFirstOrThrow({ where: { customerId: w.customer.profile.id, deliveryDate: toDbDate(TODAY) } });
}
const proof = (id: string) => ({ clientProofId: `proof-${id}`, capturedAt: at('06:00'), latitude: 12.9, longitude: 77.6 });

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe('wallet deductions', () => {
  it('charges a delivered order exactly once (2 × ₹28 = ₹56)', async () => {
    const w = await world({ today: TODAY });
    const d = await todaysDelivery(w);
    const input = { deliveryId: d.id, outcome: 'DELIVERED' as const, source: 'RIDER_APP' as const, riderId: w.rider.id, occurredAt: at('06:00'), proof: proof(d.id) };
    expect((await recordOutcomeTx(input)).status).toBe('APPLIED');
    expect((await recordOutcomeTx(input)).status).toBe('DUPLICATE');
    expect(await balanceOf(w.customer.profile.id)).toBe(1000 - 56);
    expect(await prisma.walletTransaction.count({ where: { category: 'DELIVERY_CHARGE' } })).toBe(1);
  });

  it('concurrent charge attempts for the same delivery produce a single debit', async () => {
    const w = await world({ today: TODAY });
    const d = await todaysDelivery(w);
    await prisma.delivery.update({ where: { id: d.id }, data: { status: 'DELIVERED' } });
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => prisma.$transaction((tx) => chargeDelivery(tx, d.id, at('06:00')))));
    expect(results.filter((r) => r.status === 'fulfilled' && !r.value.duplicate)).toHaveLength(1);
    expect(await prisma.walletTransaction.count({ where: { category: 'DELIVERY_CHARGE' } })).toBe(1);
    expect(await balanceOf(w.customer.profile.id)).toBe(944);
  });

  it('does not charge a Not Delivered stop, and requires a reason', async () => {
    const w = await world({ today: TODAY });
    const d = await todaysDelivery(w);
    await expect(recordOutcomeTx({ deliveryId: d.id, outcome: 'NOT_DELIVERED', source: 'RIDER_APP', riderId: w.rider.id, occurredAt: at('06:00') })).rejects.toThrow(/reason/i);
    await recordOutcomeTx({ deliveryId: d.id, outcome: 'NOT_DELIVERED', reason: 'GATE_LOCKED', source: 'RIDER_APP', riderId: w.rider.id, occurredAt: at('06:00') });
    expect(await balanceOf(w.customer.profile.id)).toBe(1000);
    await expect(recordOutcomeTx({ deliveryId: d.id, outcome: 'DELIVERED', source: 'RIDER_APP', riderId: w.rider.id, occurredAt: at('06:01'), proof: proof(d.id) })).rejects.toThrow(/already/i);
  });

  it('ledger idempotency key blocks a duplicate credit; the DB rejects edits to ledger rows', async () => {
    const w = await world({ today: TODAY });
    const entry = { customerId: w.customer.profile.id, type: 'CREDIT' as const, category: 'REFUND' as const, amount: 50, description: 'refund', idempotencyKey: 'refund:abc' };
    const a = await prisma.$transaction((tx) => postLedgerEntry(tx, entry));
    const b = await prisma.$transaction((tx) => postLedgerEntry(tx, entry));
    expect(a.duplicate).toBe(false);
    expect(b.duplicate).toBe(true);
    expect(await balanceOf(w.customer.profile.id)).toBe(1050);
    await expect(prisma.walletTransaction.update({ where: { id: a.transaction.id }, data: { description: 'x' } })).rejects.toThrow();
  });

  it('a stop on another rider’s route cannot be marked', async () => {
    const w = await world({ today: TODAY });
    const d = await todaysDelivery(w);
    const other = await prisma.user.create({ data: { phone: '+919111111111', role: 'RIDER', riderProfile: { create: {} } }, include: { riderProfile: true } });
    await expect(recordOutcomeTx({ deliveryId: d.id, outcome: 'DELIVERED', source: 'RIDER_APP', riderId: other.riderProfile!.id, occurredAt: at('06:00'), proof: proof(d.id) })).rejects.toThrow(/not on your route/);
  });
});

describe('7 AM rider lockout (server-enforced)', () => {
  it('06:59 online mark succeeds', async () => {
    const w = await world({ today: TODAY });
    const d = await todaysDelivery(w);
    const r = await markOnline(w.rider.id, w.riderUser.id, { deliveryId: d.id, action: 'DELIVERED', clientMutationId: 'm-0659-aaaa', proof: proof(d.id) }, at('06:59'));
    expect(r.status).toBe('APPLIED');
  });

  it('07:00 online mark is rejected and all open stops become Not Delivered (missed delivery window) with no charge', async () => {
    const w = await world({ today: TODAY });
    const d = await todaysDelivery(w);
    await expect(
      markOnline(w.rider.id, w.riderUser.id, { deliveryId: d.id, action: 'DELIVERED', clientMutationId: 'm-0700-aaaa', proof: proof(d.id) }, at('07:00')),
    ).rejects.toMatchObject({ code: 'LOCKOUT' });
    const after = await prisma.delivery.findUniqueOrThrow({ where: { id: d.id } });
    expect(after.status).toBe('FAILED');
    expect(after.failureReason).toBe('MISSED_DELIVERY_WINDOW');
    expect(after.chargeTransactionId).toBeNull();
    expect(await balanceOf(w.customer.profile.id)).toBe(1000);
  });

  it('lockout does nothing before 07:00 and does not touch completed stops', async () => {
    const w = await world({ today: TODAY });
    const d = await todaysDelivery(w);
    expect((await applyLockout(TODAY, at('06:59'))).applied).toBe(false);
    await recordOutcomeTx({ deliveryId: d.id, outcome: 'DELIVERED', source: 'RIDER_APP', riderId: w.rider.id, occurredAt: at('06:30'), proof: proof(d.id) });
    const r = await applyLockout(TODAY, at('07:00'));
    expect(r).toEqual({ applied: true, count: 0 });
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: d.id } })).status).toBe('DELIVERED');
  });

  it('respects an admin-configured lockout of 07:30', async () => {
    const w = await world({ today: TODAY, lockout: 450 });
    const d = await todaysDelivery(w);
    const r = await markOnline(w.rider.id, w.riderUser.id, { deliveryId: d.id, action: 'DELIVERED', clientMutationId: 'm-0715-aaaa', proof: proof(d.id) }, at('07:15'));
    expect(r.status).toBe('APPLIED');
  });
});
