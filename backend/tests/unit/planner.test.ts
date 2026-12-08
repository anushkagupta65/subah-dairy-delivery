import { describe, expect, it } from 'vitest';
import { aggregateDemand, planDate, PlanSubscription, subscriptionStateOn } from '../../src/modules/deliveries/planner';

const base: PlanSubscription = {
  id: 's1', customerId: 'c1', addressId: 'a1', productId: 'milk', quantity: 2, frequency: 'DAILY', status: 'ACTIVE',
  startDate: '2026-12-01', endDate: null, weekdays: [], skipDates: [], pauses: [],
};

describe('delivery planner', () => {
  it('daily subscription respects start and end dates', () => {
    expect(subscriptionStateOn(base, '2026-11-30')).toBe('NOT_SCHEDULED');
    expect(subscriptionStateOn(base, '2026-12-01')).toBe('SCHEDULED');
    expect(subscriptionStateOn({ ...base, endDate: '2026-12-05' }, '2026-12-06')).toBe('NOT_SCHEDULED');
  });
  it('alternate days are anchored to the start date', () => {
    const s = { ...base, frequency: 'ALTERNATE_DAYS' as const };
    expect(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((d) => subscriptionStateOn(s, d))).toEqual(['SCHEDULED', 'NOT_SCHEDULED', 'SCHEDULED', 'NOT_SCHEDULED']);
  });
  it('selected weekdays only', () => {
    const s = { ...base, frequency: 'CUSTOM_WEEKDAYS' as const, weekdays: ['WEDNESDAY'] };
    expect(subscriptionStateOn(s, '2026-12-09')).toBe('SCHEDULED'); // Wednesday
    expect(subscriptionStateOn(s, '2026-12-10')).toBe('NOT_SCHEDULED');
  });
  it('skips and pauses (inclusive) remove the line; pause wins over skip', () => {
    const s = { ...base, skipDates: ['2026-12-03'], pauses: [{ startDate: '2026-12-05', endDate: '2026-12-06' }] };
    expect(subscriptionStateOn(s, '2026-12-03')).toBe('SKIPPED');
    expect(subscriptionStateOn(s, '2026-12-05')).toBe('PAUSED');
    expect(subscriptionStateOn(s, '2026-12-06')).toBe('PAUSED');
    expect(subscriptionStateOn(s, '2026-12-07')).toBe('SCHEDULED');
  });
  it('demand aggregates subscriptions and add-ons, excluding skipped lines', () => {
    const subs = [base, { ...base, id: 's2', customerId: 'c2', addressId: 'a2', skipDates: ['2026-12-02'] }];
    const stops = planDate('2026-12-02', subs, [{ addonOrderItemId: 'x', customerId: 'c2', addressId: 'a2', productId: 'curd', quantity: 1 }]);
    expect(aggregateDemand(stops).get('milk')).toBe(2);
    expect(aggregateDemand(stops).get('curd')).toBe(1);
    expect(stops.find((s) => s.addressId === 'a2')!.skippedLines).toHaveLength(1);
  });
});
