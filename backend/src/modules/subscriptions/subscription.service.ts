import { Prisma, SubscriptionFrequency, Weekday } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { badRequest, conflict, notFound } from '../../utils/http';
import { money } from '../../utils/money';
import { addDays, BusinessDate, formatMinutes, fromDbDate, istDate, prettyDate, toDbDate } from '../../utils/time';
import { loadPlanInputs, syncLiveManifests } from '../deliveries/manifest.service';
import { isDueByFrequency, PlanSubscription, subscriptionStateOn } from '../deliveries/planner';
import { getConfig } from '../settings/settings.service';
import { cutoffStatus } from './cutoff';

/** Cutoff status that also honours manifests already frozen (packing started). */
export async function liveCutoffStatus(now = new Date()) {
  const config = await getConfig(prisma, now);
  const frozen = await prisma.deliveryManifest.findFirst({ orderBy: { deliveryDate: 'desc' }, select: { deliveryDate: true } });
  return cutoffStatus(now, config.cutoffMinutes, frozen ? fromDbDate(frozen.deliveryDate) : null);
}

/** Freeze any manifest whose cutoff has passed BEFORE applying a change. */
async function prepare(now: Date) {
  await syncLiveManifests(now);
  return liveCutoffStatus(now);
}

async function afterChange(now: Date) {
  // Rider route + demand sheet read the same materialized manifest.
  await syncLiveManifests(now);
}

async function ownedSubscription(customerId: string, id: string) {
  const sub = await prisma.subscription.findFirst({
    where: { id, customerId },
    include: { weekdays: true, product: true, pauses: { where: { cancelledAt: null } }, skips: true },
  });
  if (!sub) throw notFound('Subscription');
  if (sub.status === 'CANCELLED') throw conflict('This subscription is cancelled', 'CANCELLED');
  return sub;
}

function toPlan(sub: Awaited<ReturnType<typeof ownedSubscription>>): PlanSubscription {
  return {
    id: sub.id,
    customerId: sub.customerId,
    addressId: sub.addressId,
    productId: sub.productId,
    quantity: sub.quantity,
    frequency: sub.frequency,
    status: sub.status,
    startDate: fromDbDate(sub.startDate),
    endDate: sub.endDate ? fromDbDate(sub.endDate) : null,
    weekdays: sub.weekdays.map((w) => w.weekday),
    skipDates: sub.skips.map((s) => fromDbDate(s.skipDate)),
    pauses: sub.pauses.map((p) => ({ startDate: fromDbDate(p.startDate), endDate: p.endDate ? fromDbDate(p.endDate) : null })),
  };
}

/** Next date ≥ from on which the subscription would actually deliver. */
export function nextDeliveryOn(plan: PlanSubscription, from: BusinessDate, horizon = 60): BusinessDate | null {
  for (let i = 0; i < horizon; i++) {
    const d = addDays(from, i);
    if (subscriptionStateOn(plan, d) === 'SCHEDULED') return d;
  }
  return null;
}

async function log(tx: Prisma.TransactionClient, subscriptionId: string, actorId: string, changeType: Prisma.SubscriptionChangeLogCreateInput['changeType'], effectiveDate: BusinessDate, previousValue: unknown, newValue: unknown) {
  await tx.subscriptionChangeLog.create({
    data: {
      subscriptionId,
      actorId,
      changeType,
      effectiveDate: toDbDate(effectiveDate),
      previousValue: previousValue as Prisma.InputJsonValue,
      newValue: newValue as Prisma.InputJsonValue,
    },
  });
}

export interface CreateSubscriptionInput {
  productId: string;
  quantity: number;
  frequency: SubscriptionFrequency;
  weekdays?: Weekday[];
  startDate: BusinessDate;
  addressId?: string;
}

export async function createSubscription(customerId: string, actorId: string, input: CreateSubscriptionInput, now = new Date()) {
  const status = await prepare(now);
  if (input.startDate < status.earliestEditableDate) {
    throw conflict(
      `The earliest possible start date is ${prettyDate(status.earliestEditableDate)} (orders lock at ${status.cutoffLabel} IST the evening before).`,
      'CUTOFF_PASSED',
      { requestedDate: input.startDate, effectiveDate: status.earliestEditableDate },
    );
  }
  const product = await prisma.product.findFirst({ where: { id: input.productId, isActive: true, isSubscribable: true } });
  if (!product) throw badRequest('Product is not available for subscription', 'PRODUCT_UNAVAILABLE');
  if (input.frequency === 'CUSTOM_WEEKDAYS' && !input.weekdays?.length) throw badRequest('Pick at least one weekday', 'WEEKDAYS_REQUIRED');
  const address = await prisma.address.findFirst({
    where: { customerId, archivedAt: null, ...(input.addressId ? { id: input.addressId } : { isDefault: true }) },
  });
  if (!address) throw badRequest('Add a delivery address in your profile first', 'ADDRESS_REQUIRED');

  const sub = await prisma.$transaction(async (tx) => {
    const created = await tx.subscription.create({
      data: {
        customerId,
        productId: product.id,
        addressId: address.id,
        quantity: input.quantity,
        frequency: input.frequency,
        startDate: toDbDate(input.startDate),
        weekdays: input.frequency === 'CUSTOM_WEEKDAYS' ? { create: [...new Set(input.weekdays)].map((weekday) => ({ weekday })) } : undefined,
      },
    });
    await log(tx, created.id, actorId, 'CREATED', input.startDate, null, input);
    return created;
  });
  await afterChange(now);
  return { subscription: await getSubscription(customerId, sub.id, now), effectiveDate: input.startDate, message: `Subscription starts ${prettyDate(input.startDate)}.` };
}

/**
 * Change the quantity from the next editable delivery. After the cutoff the
 * customer may expect tomorrow to change, so the server answers 409
 * CUTOFF_PASSED with the real effective date and applies the change only when
 * the client confirms that date (same contract as skip, pause and add-on).
 */
export async function updateQuantity(customerId: string, actorId: string, id: string, quantity: number, now = new Date(), confirmEffectiveDate?: BusinessDate) {
  const status = await prepare(now);
  const sub = await ownedSubscription(customerId, id);
  if (sub.quantity === quantity) throw badRequest('Quantity is unchanged', 'NO_CHANGE');
  const willApplyFrom = nextDeliveryOn(toPlan({ ...sub, quantity }), status.earliestEditableDate) ?? status.earliestEditableDate;
  if (status.tomorrowLocked && confirmEffectiveDate !== willApplyFrom) {
    throw conflict(
      `It's past the ${status.cutoffLabel} IST cutoff, so tomorrow's (${prettyDate(status.tomorrow)}) delivery is already packed with the current quantity. ` +
        `The new quantity of ${quantity} can start from ${prettyDate(willApplyFrom)}.`,
      'CUTOFF_PASSED',
      { requestedDate: status.tomorrow, effectiveDate: willApplyFrom },
    );
  }
  await prisma.$transaction(async (tx) => {
    await tx.subscription.update({ where: { id }, data: { quantity, version: { increment: 1 } } });
    await log(tx, id, actorId, 'QUANTITY_CHANGED', status.earliestEditableDate, { quantity: sub.quantity }, { quantity });
  });
  await afterChange(now);
  const effective = nextDeliveryOn(toPlan({ ...sub, quantity }), status.earliestEditableDate) ?? status.earliestEditableDate;
  return {
    effectiveDate: effective,
    appliesToTomorrow: effective === status.tomorrow,
    message: status.tomorrowLocked
      ? `Tomorrow's order is already locked (cutoff ${status.cutoffLabel} IST). New quantity of ${quantity} applies from ${prettyDate(effective)}.`
      : `New quantity of ${quantity} applies from ${prettyDate(effective)}.`,
  };
}

/**
 * Skip one delivery. If the requested date is already locked, the server does
 * NOT silently move the skip: it answers 409 CUTOFF_PASSED with the next
 * eligible date, and only applies it when the client confirms that date.
 */
export async function skipDate(customerId: string, actorId: string, id: string, input: { date?: BusinessDate; confirmEffectiveDate?: BusinessDate }, now = new Date()) {
  const status = await prepare(now);
  const sub = await ownedSubscription(customerId, id);
  const plan = toPlan(sub);
  const requested = input.date ?? status.tomorrow;
  let target = requested;

  if (requested < status.earliestEditableDate) {
    const next = nextDeliveryOn(plan, status.earliestEditableDate);
    if (!next) throw conflict('No upcoming delivery to skip', 'NOTHING_TO_SKIP');
    if (input.confirmEffectiveDate !== next) {
      throw conflict(
        `It's past the ${status.cutoffLabel} IST cutoff, so the ${prettyDate(requested)} delivery is already packed and will arrive. ` +
          `You can skip your next delivery on ${prettyDate(next)} instead.`,
        'CUTOFF_PASSED',
        { requestedDate: requested, effectiveDate: next, cutoff: status.cutoffLabel },
      );
    }
    target = next;
  }

  const state = subscriptionStateOn(plan, target);
  if (state === 'SKIPPED') throw conflict(`${prettyDate(target)} is already skipped`, 'ALREADY_SKIPPED');
  if (state === 'PAUSED') throw conflict(`Subscription is paused on ${prettyDate(target)}`, 'PAUSED');
  if (state === 'NOT_SCHEDULED') throw badRequest(`No delivery is scheduled on ${prettyDate(target)}`, 'NOT_SCHEDULED');

  await prisma.$transaction(async (tx) => {
    await tx.subscriptionSkip.create({ data: { subscriptionId: id, skipDate: toDbDate(target) } });
    await log(tx, id, actorId, 'SKIPPED', target, null, { date: target, requestedDate: requested });
  });
  await afterChange(now);
  return {
    skippedDate: target,
    requestedDate: requested,
    movedByCutoff: target !== requested,
    message: `Delivery on ${prettyDate(target)} skipped. You won't be charged for it.`,
  };
}

export async function unskip(customerId: string, actorId: string, id: string, date: BusinessDate, now = new Date()) {
  const status = await prepare(now);
  await ownedSubscription(customerId, id);
  if (date < status.earliestEditableDate) {
    throw conflict(`The ${prettyDate(date)} order is locked (cutoff ${status.cutoffLabel} IST) and can no longer be changed.`, 'CUTOFF_PASSED');
  }
  const deleted = await prisma.subscriptionSkip.deleteMany({ where: { subscriptionId: id, skipDate: toDbDate(date) } });
  if (!deleted.count) throw notFound('Skip');
  await prisma.subscriptionChangeLog.create({ data: { subscriptionId: id, actorId, changeType: 'UNSKIPPED', effectiveDate: toDbDate(date), newValue: { date } } });
  await afterChange(now);
  return { date, message: `Delivery on ${prettyDate(date)} restored.` };
}

export async function pause(customerId: string, actorId: string, id: string, input: { startDate: BusinessDate; endDate: BusinessDate; reason?: string; confirmEffectiveDate?: BusinessDate }, now = new Date()) {
  const status = await prepare(now);
  await ownedSubscription(customerId, id);
  let start = input.startDate;
  if (start < status.earliestEditableDate) {
    if (input.confirmEffectiveDate !== status.earliestEditableDate) {
      throw conflict(
        `Orders up to ${prettyDate(addDays(status.earliestEditableDate, -1))} are locked (cutoff ${status.cutoffLabel} IST). Your pause can start from ${prettyDate(status.earliestEditableDate)}.`,
        'CUTOFF_PASSED',
        { requestedDate: start, effectiveDate: status.earliestEditableDate },
      );
    }
    start = status.earliestEditableDate;
  }
  if (input.endDate < start) throw badRequest('Pause end date must be on or after the start date', 'INVALID_RANGE');
  const overlapping = await prisma.subscriptionPause.findFirst({
    where: { subscriptionId: id, cancelledAt: null, startDate: { lte: toDbDate(input.endDate) }, OR: [{ endDate: null }, { endDate: { gte: toDbDate(start) } }] },
  });
  if (overlapping) throw conflict('This overlaps an existing pause', 'PAUSE_OVERLAP');
  const created = await prisma.$transaction(async (tx) => {
    const p = await tx.subscriptionPause.create({
      data: { subscriptionId: id, startDate: toDbDate(start), endDate: toDbDate(input.endDate), reason: input.reason, createdById: actorId },
    });
    await log(tx, id, actorId, 'PAUSED', start, null, { startDate: start, endDate: input.endDate });
    return p;
  });
  await afterChange(now);
  return { pauseId: created.id, startDate: start, endDate: input.endDate, message: `Paused from ${prettyDate(start)} to ${prettyDate(input.endDate)}.` };
}

export async function cancelPause(customerId: string, actorId: string, id: string, pauseId: string, now = new Date()) {
  const status = await prepare(now);
  await ownedSubscription(customerId, id);
  const p = await prisma.subscriptionPause.findFirst({ where: { id: pauseId, subscriptionId: id, cancelledAt: null } });
  if (!p) throw notFound('Pause');
  const start = fromDbDate(p.startDate);
  const resumeFrom = status.earliestEditableDate;
  if (start >= resumeFrom) {
    await prisma.subscriptionPause.update({ where: { id: pauseId }, data: { cancelledAt: now } });
  } else {
    // Pause already in effect for locked dates: end it the day before the first editable date.
    await prisma.subscriptionPause.update({ where: { id: pauseId }, data: { endDate: toDbDate(addDays(resumeFrom, -1)) } });
  }
  await prisma.subscriptionChangeLog.create({ data: { subscriptionId: id, actorId, changeType: 'RESUMED', effectiveDate: toDbDate(resumeFrom) } });
  await afterChange(now);
  return { resumesFrom: resumeFrom, message: `Deliveries resume from ${prettyDate(resumeFrom)}.` };
}

export async function cancelSubscription(customerId: string, actorId: string, id: string, now = new Date()) {
  const status = await prepare(now);
  const sub = await ownedSubscription(customerId, id);
  const lastDay = addDays(status.earliestEditableDate, -1);
  await prisma.$transaction(async (tx) => {
    if (fromDbDate(sub.startDate) > lastDay) {
      await tx.subscription.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: now } });
    } else {
      await tx.subscription.update({ where: { id }, data: { endDate: toDbDate(lastDay), cancelledAt: now } });
    }
    await log(tx, id, actorId, 'CANCELLED', status.earliestEditableDate, null, null);
  });
  await afterChange(now);
  return { effectiveDate: status.earliestEditableDate, message: `Subscription ends after ${prettyDate(lastDay)}.` };
}

export async function placeAddon(
  customerId: string,
  input: { items: { productId: string; quantity: number }[]; idempotencyKey: string; date?: BusinessDate; confirmEffectiveDate?: BusinessDate },
  now = new Date(),
) {
  const existing = await prisma.addonOrder.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: { items: true } });
  if (existing) {
    if (existing.customerId !== customerId) throw conflict('Idempotency key already used', 'DUPLICATE');
    return { order: existing, deliveryDate: fromDbDate(existing.deliveryDate), duplicate: true, message: 'Order already placed.' };
  }
  const status = await prepare(now);
  const requested = input.date ?? status.tomorrow;
  let target = requested;
  if (requested < status.earliestEditableDate) {
    if (input.confirmEffectiveDate !== status.earliestEditableDate) {
      throw conflict(
        `It's past the ${status.cutoffLabel} IST cutoff for ${prettyDate(requested)}. This add-on can be delivered on ${prettyDate(status.earliestEditableDate)} instead.`,
        'CUTOFF_PASSED',
        { requestedDate: requested, effectiveDate: status.earliestEditableDate },
      );
    }
    target = status.earliestEditableDate;
  }
  const address = await prisma.address.findFirst({ where: { customerId, isDefault: true, archivedAt: null } });
  if (!address) throw badRequest('Add a delivery address in your profile first', 'ADDRESS_REQUIRED');
  const products = await prisma.product.findMany({ where: { id: { in: input.items.map((i) => i.productId) }, isActive: true, isAddonAvailable: true } });
  if (products.length !== new Set(input.items.map((i) => i.productId)).size) throw badRequest('One or more products are unavailable', 'PRODUCT_UNAVAILABLE');
  const lines = input.items.map((i) => {
    const p = products.find((x) => x.id === i.productId)!;
    return { productId: p.id, productName: p.name, unitLabel: p.unitLabel, quantity: i.quantity, unitPrice: p.unitPrice, lineTotal: money(p.unitPrice.mul(i.quantity)) };
  });
  const total = lines.reduce((s, l) => s.plus(l.lineTotal), money(0));
  const wallet = await prisma.wallet.findUniqueOrThrow({ where: { customerId } });
  if (wallet.balance.lt(total)) throw badRequest(`Wallet balance ₹${wallet.balance.toFixed(2)} is less than the add-on total ₹${total.toFixed(2)}. Please recharge.`, 'INSUFFICIENT_BALANCE');
  const order = await prisma.addonOrder.create({
    data: { customerId, addressId: address.id, deliveryDate: toDbDate(target), totalAmount: total, idempotencyKey: input.idempotencyKey, items: { create: lines } },
    include: { items: true },
  });
  await afterChange(now);
  return {
    order,
    deliveryDate: target,
    duplicate: false,
    message: `Add-on of ₹${total.toFixed(2)} will arrive with your delivery on ${prettyDate(target)}. You're charged only when it's delivered.`,
  };
}

export async function listSubscriptions(customerId: string, now = new Date()) {
  const subs = await prisma.subscription.findMany({
    where: { customerId },
    include: { product: true, weekdays: true, pauses: { where: { cancelledAt: null } }, skips: true, address: true },
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
  });
  const today = istDate(now);
  return subs.map((s) => {
    const plan = toPlan(s as never);
    const ended = s.status === 'CANCELLED' || (s.endDate !== null && fromDbDate(s.endDate) < today);
    const activePause = plan.pauses.find((p) => today >= p.startDate && (p.endDate === null || today <= p.endDate));
    return {
      id: s.id,
      product: { id: s.product.id, name: s.product.name, unitLabel: s.product.unitLabel, unitPrice: Number(s.product.unitPrice), category: s.product.category, imageUrl: s.product.imageUrl },
      quantity: s.quantity,
      frequency: s.frequency,
      weekdays: plan.weekdays,
      startDate: plan.startDate,
      endDate: plan.endDate,
      status: ended ? 'ENDED' : activePause ? 'PAUSED' : 'ACTIVE',
      pricePerDelivery: Number(s.product.unitPrice) * s.quantity,
      nextDelivery: ended ? null : nextDeliveryOn(plan, addDays(today, 1)),
    };
  });
}

export async function getSubscription(customerId: string, id: string, now = new Date()) {
  const s = await prisma.subscription.findFirst({
    where: { id, customerId },
    include: {
      product: true,
      weekdays: true,
      pauses: { where: { cancelledAt: null }, orderBy: { startDate: 'desc' } },
      skips: { orderBy: { skipDate: 'asc' } },
      address: true,
      changes: { orderBy: { createdAt: 'desc' }, take: 20 },
    },
  });
  if (!s) throw notFound('Subscription');
  const plan = toPlan(s as never);
  const today = istDate(now);
  const status = await liveCutoffStatus(now);
  const upcoming = [];
  for (let i = 1; i <= 14; i++) {
    const d = addDays(today, i);
    const state = subscriptionStateOn(plan, d);
    if (state !== 'NOT_SCHEDULED') upcoming.push({ date: d, state, locked: d < status.earliestEditableDate });
  }
  return {
    ...(await listSubscriptions(customerId, now)).find((x) => x.id === id)!,
    address: { id: s.address.id, line1: s.address.line1, city: s.address.city, deliveryInstructions: s.address.deliveryInstructions },
    pauses: s.pauses.map((p) => ({ id: p.id, startDate: fromDbDate(p.startDate), endDate: p.endDate ? fromDbDate(p.endDate) : null, reason: p.reason })),
    skips: s.skips.filter((k) => fromDbDate(k.skipDate) > today).map((k) => fromDbDate(k.skipDate)),
    upcoming,
    cutoff: status,
    history: s.changes.map((c) => ({ type: c.changeType, effectiveDate: fromDbDate(c.effectiveDate), at: c.createdAt, newValue: c.newValue })),
  };
}

/** Calendar: materialized rows for past/today/tomorrow, projection after that. */
export async function calendar(customerId: string, from: BusinessDate, to: BusinessDate, now = new Date()) {
  const tomorrow = addDays(istDate(now), 1);
  await syncLiveManifests(now);
  const deliveries = await prisma.delivery.findMany({
    where: { customerId, deliveryDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    include: { items: true },
  });
  const byDate = new Map<string, { date: string; status: string; failureReason: string | null; amount: number; items: { productName: string; quantity: number; unitLabel: string }[] }>();
  for (const d of deliveries) {
    const date = fromDbDate(d.deliveryDate);
    const status = d.status === 'FAILED' ? 'NOT_DELIVERED' : d.status;
    byDate.set(date, { date, status, failureReason: d.failureReason, amount: Number(d.totalAmount), items: d.items.map((i) => ({ productName: i.productName, quantity: i.quantity, unitLabel: i.unitLabel })) });
  }
  // A materialized SKIPPED row covers both explicit skips and vacation pauses; label
  // pause-only days as PAUSED, matching the projection used for later dates.
  const skippedDates = [...byDate.values()].filter((e) => e.status === 'SKIPPED').map((e) => e.date);
  if (skippedDates.length) {
    const [pauses, skips] = await Promise.all([
      prisma.subscriptionPause.findMany({ where: { cancelledAt: null, subscription: { customerId } }, select: { startDate: true, endDate: true } }),
      prisma.subscriptionSkip.findMany({ where: { subscription: { customerId }, skipDate: { in: skippedDates.map(toDbDate) } }, select: { skipDate: true } }),
    ]);
    const explicitlySkipped = new Set(skips.map((k) => fromDbDate(k.skipDate)));
    for (const date of skippedDates) {
      const paused = pauses.some((p) => fromDbDate(p.startDate) <= date && (!p.endDate || fromDbDate(p.endDate) >= date));
      if (paused && !explicitlySkipped.has(date)) byDate.get(date)!.status = 'PAUSED';
    }
  }
  if (to > tomorrow) {
    const projFrom = from > tomorrow ? from : addDays(tomorrow, 1);
    const { subs, addons } = await loadPlanInputs(prisma, projFrom, to, customerId);
    const products = new Map((await prisma.product.findMany()).map((p) => [p.id, p]));
    for (let d = projFrom; d <= to; d = addDays(d, 1)) {
      const items: { productName: string; quantity: number; unitLabel: string }[] = [];
      let amount = 0;
      let skipped = false;
      let paused = false;
      for (const s of subs) {
        const st = subscriptionStateOn(s, d);
        const p = products.get(s.productId)!;
        if (st === 'SCHEDULED') {
          items.push({ productName: p.name, quantity: s.quantity, unitLabel: p.unitLabel });
          amount += Number(p.unitPrice) * s.quantity;
        } else if (st === 'SKIPPED') skipped = true;
        else if (st === 'PAUSED') paused = true;
      }
      for (const a of addons.filter((x) => x.deliveryDate === d)) {
        const p = products.get(a.productId)!;
        items.push({ productName: p.name, quantity: a.quantity, unitLabel: p.unitLabel });
        amount += Number(p.unitPrice) * a.quantity;
      }
      if (items.length) byDate.set(d, { date: d, status: 'UPCOMING', failureReason: null, amount, items });
      else if (skipped || paused) byDate.set(d, { date: d, status: paused ? 'PAUSED' : 'SKIPPED', failureReason: null, amount: 0, items: [] });
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export { isDueByFrequency, formatMinutes };

/**
 * "Skip tomorrow" for the whole household: skips every subscription due on
 * the date, which removes the stop from the rider route and its units from
 * the demand sheet. Same cutoff contract as skipDate (409 + confirm).
 */
export async function skipDay(customerId: string, actorId: string, input: { date?: BusinessDate; confirmEffectiveDate?: BusinessDate }, now = new Date()) {
  const status = await prepare(now);
  const rows = await prisma.subscription.findMany({
    where: { customerId, status: { not: 'CANCELLED' } },
    include: { weekdays: true, product: true, pauses: { where: { cancelledAt: null } }, skips: true },
  });
  const plans = rows.map((r) => toPlan(r as never));
  if (!plans.length) throw conflict('You have no active subscriptions', 'NOTHING_TO_SKIP');
  const requested = input.date ?? status.tomorrow;
  let target = requested;
  if (requested < status.earliestEditableDate) {
    let next: BusinessDate | null = null;
    for (let i = 0; i < 60 && !next; i++) {
      const d = addDays(status.earliestEditableDate, i);
      if (plans.some((p) => subscriptionStateOn(p, d) === 'SCHEDULED')) next = d;
    }
    if (!next) throw conflict('No upcoming delivery to skip', 'NOTHING_TO_SKIP');
    if (input.confirmEffectiveDate !== next) {
      throw conflict(
        `It's past the ${status.cutoffLabel} IST cutoff, so the ${prettyDate(requested)} delivery is already packed and will arrive. ` +
          `You can skip your next delivery on ${prettyDate(next)} instead.`,
        'CUTOFF_PASSED',
        { requestedDate: requested, effectiveDate: next, cutoff: status.cutoffLabel },
      );
    }
    target = next;
  }
  const due = plans.filter((p) => subscriptionStateOn(p, target) === 'SCHEDULED');
  if (!due.length) throw conflict(`Nothing is scheduled on ${prettyDate(target)}`, 'NOTHING_TO_SKIP');
  await prisma.$transaction(async (tx) => {
    for (const p of due) {
      await tx.subscriptionSkip.create({ data: { subscriptionId: p.id, skipDate: toDbDate(target) } });
      await log(tx, p.id, actorId, 'SKIPPED', target, null, { date: target, requestedDate: requested, scope: 'day' });
    }
  });
  await afterChange(now);
  return {
    skippedDate: target,
    requestedDate: requested,
    movedByCutoff: target !== requested,
    skippedSubscriptions: due.length,
    message: `All deliveries on ${prettyDate(target)} skipped. You won't be charged for that day.`,
  };
}

export async function unskipDay(customerId: string, actorId: string, date: BusinessDate, now = new Date()) {
  const status = await prepare(now);
  if (date < status.earliestEditableDate) {
    throw conflict(`The ${prettyDate(date)} order is locked (cutoff ${status.cutoffLabel} IST) and can no longer be changed.`, 'CUTOFF_PASSED');
  }
  const skips = await prisma.subscriptionSkip.findMany({ where: { skipDate: toDbDate(date), subscription: { customerId } } });
  if (!skips.length) throw notFound('Skip');
  await prisma.$transaction(async (tx) => {
    for (const s of skips) {
      await tx.subscriptionSkip.delete({ where: { id: s.id } });
      await tx.subscriptionChangeLog.create({ data: { subscriptionId: s.subscriptionId, actorId, changeType: 'UNSKIPPED', effectiveDate: toDbDate(date), newValue: { date } } });
    }
  });
  await afterChange(now);
  return { date, message: `Delivery on ${prettyDate(date)} restored.` };
}
