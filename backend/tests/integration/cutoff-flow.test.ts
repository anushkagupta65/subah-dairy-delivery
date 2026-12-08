import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/database/prisma';
import { istInstant, toDbDate } from '../../src/utils/time';
import { calendar, pause, skipDay, updateQuantity } from '../../src/modules/subscriptions/subscription.service';
import { demandSheet } from '../../src/modules/admin/admin.service';
import { getRoute } from '../../src/modules/rider/rider.service';
import { makeCustomer, resetDb, world } from '../fixtures';

const TODAY = '2026-12-08';
const TOMORROW = '2026-12-09';
const at = (hhmm: string) => istInstant(TODAY, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)));

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe('critical flow: consumer skip → rider route → admin demand', () => {
  it('a skip before 8 PM removes the stop from the rider route and reduces demand', async () => {
    const w = await world({ today: TODAY });
    await makeCustomer({ routeId: w.route.id, sequence: 2, startDate: '2026-12-01', productId: w.milk.id, quantity: 1, balance: 500 });

    const before = await getRoute(w.rider.id, TOMORROW, at('19:00'));
    expect(before.stops).toHaveLength(2);
    expect(before.loadSummary[0].totalQuantity).toBe(3);
    expect((await demandSheet(TOMORROW, at('19:00'))).products[0].totalQuantity).toBe(3);

    const r = await skipDay(w.customer.profile.id, w.customer.user.id, {}, at('19:59'));
    expect(r.skippedDate).toBe(TOMORROW);

    const after = await getRoute(w.rider.id, TOMORROW, at('19:59'));
    expect(after.stops).toHaveLength(1);
    expect(after.loadSummary[0].totalQuantity).toBe(1);
    const demand = await demandSheet(TOMORROW, at('19:59'));
    expect(demand.products[0].totalQuantity).toBe(1);
    expect(demand.locked).toBe(false);
  });

  it('at 8:05 PM the skip is NOT silently applied: 409 with the next eligible date, applied only on confirmation', async () => {
    const w = await world({ today: TODAY });
    await expect(skipDay(w.customer.profile.id, w.customer.user.id, {}, at('20:05'))).rejects.toMatchObject({
      code: 'CUTOFF_PASSED',
      details: { requestedDate: TOMORROW, effectiveDate: '2026-12-10' },
    });
    expect(await prisma.subscriptionSkip.count()).toBe(0);

    const r = await skipDay(w.customer.profile.id, w.customer.user.id, { confirmEffectiveDate: '2026-12-10' }, at('20:05'));
    expect(r).toMatchObject({ skippedDate: '2026-12-10', movedByCutoff: true });

    // Tomorrow's locked manifest is unchanged.
    const demand = await demandSheet(TOMORROW, at('20:06'));
    expect(demand.locked).toBe(true);
    expect(demand.products[0].totalQuantity).toBe(2);
  });

  it('a quantity change after cutoff needs confirmation, leaves tomorrow frozen and applies from the day after', async () => {
    const w = await world({ today: TODAY });
    const sid = w.customer.subscription.id;
    await expect(updateQuantity(w.customer.profile.id, w.customer.user.id, sid, 5, at('20:00'))).rejects.toMatchObject({
      code: 'CUTOFF_PASSED',
      details: expect.objectContaining({ effectiveDate: '2026-12-10' }),
    });
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: sid } })).quantity).toBe(2); // nothing changed yet
    await expect(updateQuantity(w.customer.profile.id, w.customer.user.id, sid, 5, at('20:00'), TOMORROW)).rejects.toMatchObject({ code: 'CUTOFF_PASSED' });
    const r = await updateQuantity(w.customer.profile.id, w.customer.user.id, sid, 5, at('20:00'), '2026-12-10');
    expect(r.effectiveDate).toBe('2026-12-10');
    expect(r.message).toMatch(/locked/);
    const d = await prisma.delivery.findFirstOrThrow({ where: { deliveryDate: toDbDate(TOMORROW) }, include: { items: true } });
    expect(d.items[0].quantity).toBe(2);
  });

  it('admin moves the cutoff later after tomorrow was frozen: tomorrow stays locked, no silent no-op skip', async () => {
    const w = await world({ today: TODAY });
    await getRoute(w.rider.id, TOMORROW, at('20:30')); // a read after 20:00 freezes tomorrow's manifest
    await prisma.deliveryConfiguration.updateMany({ data: { subscriptionCutoffMinutes: 23 * 60 + 30 } });

    await expect(skipDay(w.customer.profile.id, w.customer.user.id, {}, at('22:30'))).rejects.toMatchObject({
      code: 'CUTOFF_PASSED',
      details: expect.objectContaining({ effectiveDate: '2026-12-10' }),
    });
    expect((await getRoute(w.rider.id, TOMORROW, at('22:30'))).stops).toHaveLength(1); // still delivered, as the customer was told
  });

  it('calendar labels a paused tomorrow PAUSED and an explicitly skipped one SKIPPED', async () => {
    const w = await world({ today: TODAY });
    const sub = await prisma.subscription.findFirstOrThrow({ where: { customerId: w.customer.profile.id } });
    await pause(w.customer.profile.id, w.customer.user.id, sub.id, { startDate: TOMORROW, endDate: '2026-12-11' }, at('18:00'));
    const days = await calendar(w.customer.profile.id, TOMORROW, '2026-12-11', at('18:00'));
    expect(days.map((d) => d.status)).toEqual(['PAUSED', 'PAUSED', 'PAUSED']);

    const w2 = await world({ today: TODAY });
    await skipDay(w2.customer.profile.id, w2.customer.user.id, {}, at('18:00'));
    expect((await calendar(w2.customer.profile.id, TOMORROW, TOMORROW, at('18:00')))[0].status).toBe('SKIPPED');
  });
});
