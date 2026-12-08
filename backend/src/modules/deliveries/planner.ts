/**
 * Pure delivery planning. Given subscriptions (with their weekdays, skips and
 * pauses) and add-on orders, decides what each address receives on a date.
 * The same function drives the consumer calendar, rider routes and the admin
 * demand sheet (through the materialized manifest), so all three agree.
 */
import { BusinessDate, diffDays, weekdayOf } from '../../utils/time';

export interface PlanSubscription {
  id: string;
  customerId: string;
  addressId: string;
  productId: string;
  quantity: number;
  frequency: 'DAILY' | 'ALTERNATE_DAYS' | 'CUSTOM_WEEKDAYS';
  status: 'ACTIVE' | 'PAUSED' | 'CANCELLED';
  startDate: BusinessDate;
  endDate: BusinessDate | null;
  weekdays: string[];
  skipDates: BusinessDate[];
  pauses: { startDate: BusinessDate; endDate: BusinessDate | null }[];
}

export interface PlanAddonItem {
  addonOrderItemId: string;
  customerId: string;
  addressId: string;
  productId: string;
  quantity: number;
}

export type SubscriptionDayState = 'NOT_SCHEDULED' | 'SCHEDULED' | 'SKIPPED' | 'PAUSED';

/** Is a subscription due on `date` by its frequency rule alone? */
export function isDueByFrequency(sub: Pick<PlanSubscription, 'frequency' | 'startDate' | 'endDate' | 'weekdays'>, date: BusinessDate): boolean {
  if (date < sub.startDate) return false;
  if (sub.endDate && date > sub.endDate) return false;
  switch (sub.frequency) {
    case 'DAILY':
      return true;
    case 'ALTERNATE_DAYS':
      return diffDays(date, sub.startDate) % 2 === 0;
    case 'CUSTOM_WEEKDAYS':
      return sub.weekdays.includes(weekdayOf(date));
  }
}

export function subscriptionStateOn(sub: PlanSubscription, date: BusinessDate): SubscriptionDayState {
  if (sub.status === 'CANCELLED') return 'NOT_SCHEDULED';
  if (!isDueByFrequency(sub, date)) return 'NOT_SCHEDULED';
  if (sub.pauses.some((p) => date >= p.startDate && (p.endDate === null || date <= p.endDate))) return 'PAUSED';
  if (sub.skipDates.includes(date)) return 'SKIPPED';
  return 'SCHEDULED';
}

export interface PlannedLine {
  productId: string;
  quantity: number;
  subscriptionId?: string;
  addonOrderItemId?: string;
}

export interface PlannedStop {
  customerId: string;
  addressId: string;
  lines: PlannedLine[];
  /** Subscription lines that were due but skipped/paused (for the calendar). */
  skippedLines: (PlannedLine & { reason: 'SKIPPED' | 'PAUSED' })[];
}

export function planDate(date: BusinessDate, subs: PlanSubscription[], addons: PlanAddonItem[]): PlannedStop[] {
  const stops = new Map<string, PlannedStop>();
  const stopFor = (customerId: string, addressId: string) => {
    let s = stops.get(addressId);
    if (!s) {
      s = { customerId, addressId, lines: [], skippedLines: [] };
      stops.set(addressId, s);
    }
    return s;
  };
  for (const sub of subs) {
    const state = subscriptionStateOn(sub, date);
    if (state === 'NOT_SCHEDULED') continue;
    const line = { productId: sub.productId, quantity: sub.quantity, subscriptionId: sub.id };
    if (state === 'SCHEDULED') stopFor(sub.customerId, sub.addressId).lines.push(line);
    else stopFor(sub.customerId, sub.addressId).skippedLines.push({ ...line, reason: state });
  }
  for (const a of addons) {
    stopFor(a.customerId, a.addressId).lines.push({ productId: a.productId, quantity: a.quantity, addonOrderItemId: a.addonOrderItemId });
  }
  return [...stops.values()];
}

/** Total units per product across stops — the demand sheet. */
export function aggregateDemand(stops: PlannedStop[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const s of stops) for (const l of s.lines) totals.set(l.productId, (totals.get(l.productId) ?? 0) + l.quantity);
  return totals;
}
