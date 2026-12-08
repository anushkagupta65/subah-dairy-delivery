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

/** Pure: what a customer change made at `now` can still affect. */
export function cutoffStatus(now: Date, cutoffMinutes: number): CutoffStatus {
  const today = istDate(now);
  const tomorrow = addDays(today, 1);
  const earliest = earliestEditableDate(now, cutoffMinutes);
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
      ? `Tomorrow's order (${prettyDate(tomorrow)}) was locked at ${formatMinutes(cutoffMinutes)} IST. Changes now apply from ${prettyDate(earliest)}.`
      : `You can change tomorrow's order (${prettyDate(tomorrow)}) until ${formatMinutes(cutoffMinutes)} IST tonight.`,
  };
}
