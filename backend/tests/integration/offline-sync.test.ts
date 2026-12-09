import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/database/prisma';
import { istInstant, toDbDate } from '../../src/utils/time';
import { syncManifest } from '../../src/modules/deliveries/manifest.service';
import { applyLockout } from '../../src/modules/deliveries/delivery.service';
import { getRoute, startShift, syncOffline } from '../../src/modules/rider/rider.service';
import { balanceOf, resetDb, world } from '../fixtures';

const TODAY = '2026-12-08';
const at = (hhmm: string) => istInstant(TODAY, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)));

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

async function setup(phoneClockOffsetMin = 0) {
  const w = await world({ today: TODAY });
  await syncManifest(TODAY, at('04:30'));
  const d = await prisma.delivery.findFirstOrThrow({ where: { deliveryDate: toDbDate(TODAY) } });
  const phone = (hhmm: string) => new Date(at(hhmm).getTime() + phoneClockOffsetMin * 60_000);
  const shift = await startShift(w.rider.id, phone('05:00'), at('05:00'));
  const action = (id: string, phoneTime: Date) => ({
    deliveryId: d.id, action: 'DELIVERED' as const, clientMutationId: id, deviceRecordedAt: phoneTime,
    proof: { clientProofId: `p-${id}`, capturedAt: phoneTime, latitude: 12.9, longitude: 77.6 },
  });
  return { w, d, shift, phone, action };
}

describe('offline sync with server-issued shift evidence', () => {
  it('6:55 offline delivery synced at 7:20 is ACCEPTED even after the lockout auto-failed the stop, and charged once', async () => {
    const { w, d, shift, phone, action } = await setup();
    await applyLockout(TODAY, at('07:00'));
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: d.id } })).failureReason).toBe('MISSED_DELIVERY_WINDOW');

    const res = await syncOffline(w.rider.id, w.riderUser.id, 'device-1', shift.token, [action('offline-0655', phone('06:55'))], at('07:20'));
    expect(res.results[0]).toMatchObject({ status: 'APPLIED', deliveryStatus: 'DELIVERED', verifiedOccurredAt: at('06:55').toISOString() });
    expect(await balanceOf(w.customer.profile.id)).toBe(944);

    // Replay of the same queued action → DUPLICATE, no second charge.
    const replay = await syncOffline(w.rider.id, w.riderUser.id, 'device-1', shift.token, [action('offline-0655', phone('06:55'))], at('07:21'));
    expect(replay.results[0].status).toBe('DUPLICATE');
    expect(await balanceOf(w.customer.profile.id)).toBe(944);
  });

  it('rider load summary keeps not-delivered units as "to return to hub" after the lockout', async () => {
    const { w } = await setup();
    const before = await getRoute(w.rider.id, TODAY, at('06:00'));
    const total = before.loadSummary.reduce((n, l) => n + l.totalQuantity, 0);
    expect(before.loadSummary.reduce((n, l) => n + l.remainingQuantity, 0)).toBe(total);
    await applyLockout(TODAY, at('07:00'));
    const after = await getRoute(w.rider.id, TODAY, at('07:05'));
    expect(after.loadSummary.reduce((n, l) => n + l.remainingQuantity, 0)).toBe(0);
    expect(after.loadSummary.reduce((n, l) => n + l.returnQuantity, 0)).toBe(total);
  });

  it('works when the phone clock is 25 minutes fast', async () => {
    const { w, shift, phone, action } = await setup(25);
    const res = await syncOffline(w.rider.id, w.riderUser.id, 'device-1', shift.token, [action('offline-fast', phone('06:55'))], at('07:20'));
    expect(res.results[0]).toMatchObject({ status: 'APPLIED', verifiedOccurredAt: at('06:55').toISOString() });
  });

  it('REJECTS an action that verifiably happened at 7:05, leaving the stop Not Delivered and uncharged', async () => {
    const { w, d, shift, phone, action } = await setup();
    const res = await syncOffline(w.rider.id, w.riderUser.id, 'device-1', shift.token, [action('offline-0705', phone('07:05'))], at('07:20'));
    expect(res.results[0]).toMatchObject({ status: 'REJECTED', code: 'AFTER_WINDOW' });
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: d.id } })).status).toBe('FAILED');
    expect(await balanceOf(w.customer.profile.id)).toBe(1000);
  });

  it('an admin moving the lockout earlier mid-shift also closes the offline window (no late charge)', async () => {
    const { w, d, shift, phone, action } = await setup(); // shift issued at 05:00 with the 07:00 window
    await prisma.deliveryConfiguration.updateMany({ data: { deliveryLockMinutes: 6 * 60 + 30 } }); // admin: lockout 06:30
    const res = await syncOffline(w.rider.id, w.riderUser.id, 'device-1', shift.token, [action('offline-0645', phone('06:45'))], at('07:10'));
    expect(res.results[0]).toMatchObject({ status: 'REJECTED', code: 'AFTER_WINDOW' });
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: d.id } })).failureReason).toBe('MISSED_DELIVERY_WINDOW');
    expect(await balanceOf(w.customer.profile.id)).toBe(1000);
  });

  it('a new mutation id for an already-delivered stop is a duplicate outcome, not a second charge', async () => {
    const { w, shift, phone, action } = await setup();
    await syncOffline(w.rider.id, w.riderUser.id, 'device-1', shift.token, [action('first-aaaa', phone('06:10'))], at('06:20'));
    const res = await syncOffline(w.rider.id, w.riderUser.id, 'device-1', shift.token, [action('second-bbbb', phone('06:11'))], at('06:21'));
    expect(res.results[0].status).toBe('DUPLICATE');
    expect(await prisma.walletTransaction.count({ where: { category: 'DELIVERY_CHARGE' } })).toBe(1);
  });

  it('rejects a forged or foreign shift token and a shift requested after lockout', async () => {
    const { w, d } = await setup();
    await expect(syncOffline(w.rider.id, w.riderUser.id, 'device-1', 'forged.token.value-xxxxxxxx', [], at('06:00'))).rejects.toMatchObject({ code: 'INVALID_SHIFT_TOKEN' });
    await expect(startShift(w.rider.id, at('07:01'), at('07:01'))).rejects.toMatchObject({ code: 'LOCKOUT' });
    expect(d).toBeTruthy();
  });
});
