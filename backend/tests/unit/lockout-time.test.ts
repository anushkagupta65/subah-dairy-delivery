import { describe, expect, it } from 'vitest';
import { isRiderLockedOut, riderLockoutInstant } from '../../src/utils/time';
import { computeStreak } from '../../src/modules/streaks/streak.service';

const ist = (t: string) => new Date(`2026-12-08T${t}+05:30`);

describe('7 AM IST rider lockout (time rule)', () => {
  it('lockout instant is 07:00 IST = 01:30 UTC', () => {
    expect(riderLockoutInstant('2026-12-08', 420).toISOString()).toBe('2026-12-08T01:30:00.000Z');
  });
  it('06:59:59.999 is open, 07:00:00.000 is locked', () => {
    expect(isRiderLockedOut('2026-12-08', new Date(ist('07:00:00').getTime() - 1), 420)).toBe(false);
    expect(isRiderLockedOut('2026-12-08', ist('07:00:00'), 420)).toBe(true);
  });
  it('honours a configured lockout (07:30)', () => {
    expect(isRiderLockedOut('2026-12-08', ist('07:15:00'), 450)).toBe(false);
    expect(isRiderLockedOut('2026-12-08', ist('07:30:00'), 450)).toBe(true);
  });
  it("yesterday's route is locked; tomorrow's is not", () => {
    expect(isRiderLockedOut('2026-12-07', ist('03:00:00'), 420)).toBe(true);
    expect(isRiderLockedOut('2026-12-09', ist('23:00:00'), 420)).toBe(false);
  });
});

describe('streak rule', () => {
  const d = (date: string, status: string, failureReason: string | null = null) => ({ date, status, failureReason });
  it('counts consecutive deliveries, skips are neutral', () => {
    expect(computeStreak([d('5', 'DELIVERED'), d('4', 'SKIPPED'), d('3', 'DELIVERED'), d('2', 'FAILED', 'CUSTOMER_UNAVAILABLE'), d('1', 'DELIVERED')], new Set())).toBe(2);
  });
  it('our missed window never breaks a streak', () => {
    expect(computeStreak([d('3', 'DELIVERED'), d('2', 'FAILED', 'MISSED_DELIVERY_WINDOW'), d('1', 'DELIVERED')], new Set())).toBe(2);
  });
  it('a failed payment on a delivery day breaks the streak', () => {
    expect(computeStreak([d('3', 'DELIVERED'), d('2', 'DELIVERED'), d('1', 'DELIVERED')], new Set(['2']))).toBe(1);
  });
});
