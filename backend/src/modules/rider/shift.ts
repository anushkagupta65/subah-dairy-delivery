/**
 * Offline evidence for rider actions.
 *
 * At shift start (online) the server issues a signed, time-bounded shift
 * authorization and records two clocks at the same moment: its own time
 * (issuedAt) and the device's wall clock (deviceClockAtIssue, reported by the
 * app). An offline action carries the device time at which it was recorded.
 * The server reconstructs when it happened as
 *
 *     occurredAt = issuedAt + (deviceRecordedAt − deviceClockAtIssue)
 *
 * so a phone clock that is simply wrong (e.g. 20 min fast) cancels out; only
 * elapsed device time matters, anchored to server time. The action is
 * accepted if occurredAt is before the lockout and the sync arrives before the
 * shift's sync deadline. Replays are stopped by the per-rider unique
 * clientMutationId and by the delivery state machine.
 */
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';

export interface ShiftRecord {
  id: string;
  riderId: string;
  deliveryDate: string;
  issuedAt: Date;
  deviceClockAtIssue: Date;
  windowEndsAt: Date;
  syncDeadline: Date;
  revokedAt: Date | null;
}

export type EvidenceResult = { ok: true; occurredAt: Date } | { ok: false; reason: string; code: string };

/** Allowed drift between reconstructed time and server receipt (clock-rate error). */
export const FUTURE_TOLERANCE_MS = 2 * 60_000;

export function verifyOfflineEvidence(args: {
  shift: ShiftRecord;
  riderId: string;
  deliveryDate: string;
  deviceRecordedAt: Date;
  receivedAt: Date;
}): EvidenceResult {
  const { shift } = args;
  if (shift.revokedAt) return { ok: false, code: 'SHIFT_REVOKED', reason: 'Shift authorization was revoked' };
  if (shift.riderId !== args.riderId) return { ok: false, code: 'SHIFT_MISMATCH', reason: 'Shift belongs to a different rider' };
  if (shift.deliveryDate !== args.deliveryDate) return { ok: false, code: 'SHIFT_DATE_MISMATCH', reason: 'Shift is for a different delivery date' };
  if (args.receivedAt > shift.syncDeadline) return { ok: false, code: 'SYNC_TOO_LATE', reason: 'Synced after the offline grace period' };
  const elapsed = args.deviceRecordedAt.getTime() - shift.deviceClockAtIssue.getTime();
  if (elapsed < 0) return { ok: false, code: 'BEFORE_SHIFT', reason: 'Action is dated before the shift was authorized' };
  const occurredAt = new Date(shift.issuedAt.getTime() + elapsed);
  if (occurredAt.getTime() > args.receivedAt.getTime() + FUTURE_TOLERANCE_MS) {
    return { ok: false, code: 'CLOCK_INCONSISTENT', reason: 'Device time is inconsistent with server time' };
  }
  if (occurredAt >= shift.windowEndsAt) {
    return { ok: false, code: 'AFTER_WINDOW', reason: 'Action happened after the delivery window closed' };
  }
  return { ok: true, occurredAt };
}

export function signShiftToken(shift: ShiftRecord): string {
  return jwt.sign(
    { sid: shift.id, rid: shift.riderId, date: shift.deliveryDate, win: shift.windowEndsAt.toISOString() },
    env.SHIFT_TOKEN_SECRET,
    { expiresIn: Math.max(60, Math.floor((shift.syncDeadline.getTime() - Date.now()) / 1000)) },
  );
}

export function decodeShiftToken(token: string): { sid: string; rid: string; date: string } | null {
  try {
    return jwt.verify(token, env.SHIFT_TOKEN_SECRET) as { sid: string; rid: string; date: string };
  } catch {
    return null;
  }
}
