import { addDays, BusinessDate, earliestEditableDate, formatMinutes, istDate, orderCutoffInstant, prettyDate } from '../../utils/time';

export interface CutoffStatus {
  serverTime: string;
  today: BusinessDate;
  tomorrow: BusinessDate;
  cutoffLabel: string;
  tomorrowCutoffAt: string;
  tomorrowLocked: boolean;
  earliestEditableDate: BusinessDate;
  message: string;
}

/**
 * Pure: what a customer change made at `now` can still affect.
 * `frozenThrough` is the latest delivery date whose manifest is already frozen
 * (packing has started). A frozen date is never editable, even if an admin has
 * since moved the cutoff later.
 */
export function cutoffStatus(now: Date, cutoffMinutes: number, frozenThrough?: BusinessDate | null): CutoffStatus {
  const today = istDate(now);
  const tomorrow = addDays(today, 1);
  const byClock = earliestEditableDate(now, cutoffMinutes);
  const earliest = frozenThrough && frozenThrough >= byClock ? addDays(frozenThrough, 1) : byClock;
  const locked = earliest > tomorrow;
  return {
    serverTime: now.toISOString(),
    today,
    tomorrow,
    cutoffLabel: formatMinutes(cutoffMinutes),
    tomorrowCutoffAt: orderCutoffInstant(tomorrow, cutoffMinutes).toISOString(),
    tomorrowLocked: locked,
    earliestEditableDate: earliest,
    message: locked
      ? `Tomorrow's order (${prettyDate(tomorrow)}) is locked${earliest === byClock ? ` (cutoff ${formatMinutes(cutoffMinutes)} IST)` : ' (packing has started)'}. Changes now apply from ${prettyDate(earliest)}.`
      : `You can change tomorrow's order (${prettyDate(tomorrow)}) until ${formatMinutes(cutoffMinutes)} IST tonight.`,
  };
}
