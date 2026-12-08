/**
 * Business-time helpers. Subah runs on Asia/Kolkata (UTC+05:30, no DST), so
 * offsets are fixed. Business dates are 'YYYY-MM-DD' strings; when stored in
 * a Postgres DATE column they are represented as UTC-midnight Date objects.
 *
 * Everything here is pure (takes `now` explicitly) so the cutoff and lockout
 * rules are unit-testable at their exact boundaries.
 */
export const IST_OFFSET_MINUTES = 330;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export type BusinessDate = string; // YYYY-MM-DD

export function toDbDate(date: BusinessDate): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Invalid business date: ${date}`);
  return new Date(`${date}T00:00:00.000Z`);
}

export function fromDbDate(date: Date): BusinessDate {
  return date.toISOString().slice(0, 10);
}

/** IST calendar date of an instant. */
export function istDate(now: Date): BusinessDate {
  return new Date(now.getTime() + IST_OFFSET_MINUTES * MINUTE).toISOString().slice(0, 10);
}

/** Minutes after IST midnight for an instant. */
export function istMinutesOfDay(now: Date): number {
  const shifted = new Date(now.getTime() + IST_OFFSET_MINUTES * MINUTE);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

export function addDays(date: BusinessDate, days: number): BusinessDate {
  return fromDbDate(new Date(toDbDate(date).getTime() + days * DAY));
}

export function diffDays(a: BusinessDate, b: BusinessDate): number {
  return Math.round((toDbDate(a).getTime() - toDbDate(b).getTime()) / DAY);
}

/** The instant (UTC) at which `minutes` after IST midnight of `date` occurs. */
export function istInstant(date: BusinessDate, minutes: number): Date {
  return new Date(toDbDate(date).getTime() + (minutes - IST_OFFSET_MINUTES) * MINUTE);
}

/**
 * Orders for `deliveryDate` lock at the cutoff on the previous day
 * (default 20:00 IST the evening before).
 */
export function orderCutoffInstant(deliveryDate: BusinessDate, cutoffMinutes: number): Date {
  return istInstant(addDays(deliveryDate, -1), cutoffMinutes);
}

export function isOrderLocked(deliveryDate: BusinessDate, now: Date, cutoffMinutes: number): boolean {
  return now.getTime() >= orderCutoffInstant(deliveryDate, cutoffMinutes).getTime();
}

/** First delivery date a customer change made at `now` can still affect. */
export function earliestEditableDate(now: Date, cutoffMinutes: number): BusinessDate {
  let candidate = addDays(istDate(now), 1);
  while (isOrderLocked(candidate, now, cutoffMinutes)) candidate = addDays(candidate, 1);
  return candidate;
}

/** Rider lockout instant for a delivery date (default 07:00 IST that morning). */
export function riderLockoutInstant(deliveryDate: BusinessDate, lockoutMinutes: number): Date {
  return istInstant(deliveryDate, lockoutMinutes);
}

export function isRiderLockedOut(deliveryDate: BusinessDate, now: Date, lockoutMinutes: number): boolean {
  return now.getTime() >= riderLockoutInstant(deliveryDate, lockoutMinutes).getTime();
}

export const WEEKDAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'] as const;
export type WeekdayName = (typeof WEEKDAYS)[number];

export function weekdayOf(date: BusinessDate): WeekdayName {
  return WEEKDAYS[toDbDate(date).getUTCDay()];
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseHHMM(value: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) throw new Error(`Invalid time ${value}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Human label like "Thu, 10 Dec". */
export function prettyDate(date: BusinessDate): string {
  return toDbDate(date).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}
