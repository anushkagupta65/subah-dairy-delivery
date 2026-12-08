import { describe, expect, it } from 'vitest';
import { earliestEditableDate, istInstant, isOrderLocked, orderCutoffInstant } from '../../src/utils/time';
import { cutoffStatus } from '../../src/modules/subscriptions/cutoff';

const CUTOFF = 20 * 60; // 20:00 IST
const ist = (iso: string) => new Date(`${iso}+05:30`);

describe('8 PM IST order cutoff', () => {
  it('cutoff for a delivery date is 20:00 IST the previous evening (14:30 UTC)', () => {
    expect(orderCutoffInstant('2026-12-09', CUTOFF).toISOString()).toBe('2026-12-08T14:30:00.000Z');
  });

  it('tomorrow is editable one millisecond before 20:00 IST', () => {
    const now = ist('2026-12-08T19:59:59.999');
    expect(isOrderLocked('2026-12-09', now, CUTOFF)).toBe(false);
    expect(earliestEditableDate(now, CUTOFF)).toBe('2026-12-09');
  });

  it('tomorrow is locked exactly at 20:00:00 IST', () => {
    const now = ist('2026-12-08T20:00:00.000');
    expect(isOrderLocked('2026-12-09', now, CUTOFF)).toBe(true);
    expect(earliestEditableDate(now, CUTOFF)).toBe('2026-12-10');
  });

  it('8:05 PM: changes apply from the day after tomorrow, and the message says so', () => {
    const s = cutoffStatus(ist('2026-12-08T20:05:00'), CUTOFF);
    expect(s.tomorrowLocked).toBe(true);
    expect(s.earliestEditableDate).toBe('2026-12-10');
    expect(s.message).toContain('locked');
    expect(s.message).toContain('10 Dec');
  });

  it('just after midnight IST, "tomorrow" is the next calendar day and is editable again', () => {
    const now = ist('2026-12-09T00:10:00');
    expect(earliestEditableDate(now, CUTOFF)).toBe('2026-12-10');
    expect(cutoffStatus(now, CUTOFF).tomorrowLocked).toBe(false);
  });

  it('uses IST, not UTC: 21:00 UTC on Dec 8 is already Dec 9 02:30 IST', () => {
    const now = new Date('2026-12-08T21:00:00Z');
    expect(cutoffStatus(now, CUTOFF).today).toBe('2026-12-09');
    expect(earliestEditableDate(now, CUTOFF)).toBe('2026-12-10');
  });

  it('honours a configured cutoff (21:30)', () => {
    const c = 21 * 60 + 30;
    expect(earliestEditableDate(ist('2026-12-08T21:29:59'), c)).toBe('2026-12-09');
    expect(earliestEditableDate(ist('2026-12-08T21:30:00'), c)).toBe('2026-12-10');
  });

  it('handles month and year rollover', () => {
    expect(earliestEditableDate(ist('2026-12-31T20:00:00'), CUTOFF)).toBe('2027-01-02');
    expect(earliestEditableDate(ist('2026-12-31T19:00:00'), CUTOFF)).toBe('2027-01-01');
  });

  it('a manifest already frozen stays locked even if the cutoff is later moved (packing has started)', () => {
    const now = istInstant('2026-12-08', 22 * 60 + 30); // 22:30 IST
    expect(cutoffStatus(now, 23 * 60 + 30).earliestEditableDate).toBe('2026-12-09'); // clock alone: tomorrow open
    const s = cutoffStatus(now, 23 * 60 + 30, '2026-12-09'); // but tomorrow is already frozen
    expect(s.tomorrowLocked).toBe(true);
    expect(s.earliestEditableDate).toBe('2026-12-10');
    expect(s.message).toContain('packing has started');
    expect(cutoffStatus(now, 23 * 60 + 30, '2026-12-08').earliestEditableDate).toBe('2026-12-09'); // older frozen dates don't matter
  });
});
