import { describe, expect, it } from 'vitest';
import { verifyOfflineEvidence, ShiftRecord } from '../../src/modules/rider/shift';

const ist = (t: string) => new Date(`2026-12-08T${t}+05:30`);
const shift = (over: Partial<ShiftRecord> = {}): ShiftRecord => ({
  id: 'shift', riderId: 'rider', deliveryDate: '2026-12-08',
  issuedAt: ist('05:00:00'), deviceClockAtIssue: ist('05:00:00'),
  windowEndsAt: ist('07:00:00'), syncDeadline: ist('10:00:00'), revokedAt: null, ...over,
});
const args = (deviceRecordedAt: Date, receivedAt: Date, s = shift()) => ({ shift: s, riderId: 'rider', deliveryDate: '2026-12-08', deviceRecordedAt, receivedAt });

describe('offline late-sync evidence', () => {
  it('ACCEPTS a delivery recorded offline at 6:55 and synced at 7:20', () => {
    const r = verifyOfflineEvidence(args(ist('06:55:00'), ist('07:20:00')));
    expect(r).toEqual({ ok: true, occurredAt: ist('06:55:00') });
  });

  it('does not trust the phone clock: a phone 30 min fast still resolves to 6:55 server time', () => {
    const s = shift({ deviceClockAtIssue: ist('05:30:00') }); // phone read 05:30 when server said 05:00
    const r = verifyOfflineEvidence(args(ist('07:25:00'), ist('07:20:00'), s)); // phone shows 07:25 at the real 06:55
    expect(r).toEqual({ ok: true, occurredAt: ist('06:55:00') });
  });

  it('a phone clock set back cannot make a 7:10 action look early', () => {
    const s = shift({ deviceClockAtIssue: ist('04:00:00') }); // phone 1h slow at issue
    const r = verifyOfflineEvidence(args(ist('06:10:00'), ist('07:20:00'), s)); // real time 07:10
    expect(r).toMatchObject({ ok: false, code: 'AFTER_WINDOW' });
  });

  it('rejects exactly at the lockout instant (boundary)', () => {
    expect(verifyOfflineEvidence(args(ist('07:00:00'), ist('07:20:00')))).toMatchObject({ ok: false, code: 'AFTER_WINDOW' });
    expect(verifyOfflineEvidence(args(new Date(ist('07:00:00').getTime() - 1), ist('07:20:00'))).ok).toBe(true);
  });

  it('rejects syncs after the grace deadline', () => {
    expect(verifyOfflineEvidence(args(ist('06:55:00'), ist('10:00:01')))).toMatchObject({ ok: false, code: 'SYNC_TOO_LATE' });
  });

  it('rejects actions dated before the shift was authorized', () => {
    expect(verifyOfflineEvidence(args(ist('04:59:00'), ist('06:00:00')))).toMatchObject({ ok: false, code: 'BEFORE_SHIFT' });
  });

  it('rejects evidence that claims to be in the future relative to the server', () => {
    expect(verifyOfflineEvidence(args(ist('06:50:00'), ist('06:30:00')))).toMatchObject({ ok: false, code: 'CLOCK_INCONSISTENT' });
  });

  it('rejects a shift belonging to another rider, another date, or revoked', () => {
    expect(verifyOfflineEvidence({ ...args(ist('06:00:00'), ist('06:10:00')), riderId: 'other' })).toMatchObject({ code: 'SHIFT_MISMATCH' });
    expect(verifyOfflineEvidence({ ...args(ist('06:00:00'), ist('06:10:00')), deliveryDate: '2026-12-09' })).toMatchObject({ code: 'SHIFT_DATE_MISMATCH' });
    expect(verifyOfflineEvidence(args(ist('06:00:00'), ist('06:10:00'), shift({ revokedAt: ist('05:30:00') })))).toMatchObject({ code: 'SHIFT_REVOKED' });
  });
});
