import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { addDays, BusinessDate, fromDbDate, istDate, isOrderLocked, toDbDate } from '../../utils/time';
import { money } from '../../utils/money';
import { getConfig } from '../settings/settings.service';
import { PlanAddonItem, PlanSubscription, planDate } from './planner';

type Tx = Prisma.TransactionClient;

/** Loads planner inputs for one date (or a date range for calendars). */
export async function loadPlanInputs(
  db: Tx | typeof prisma,
  from: BusinessDate,
  to: BusinessDate,
  customerId?: string,
): Promise<{ subs: PlanSubscription[]; addons: (PlanAddonItem & { deliveryDate: BusinessDate })[] }> {
  const subs = await db.subscription.findMany({
    where: {
      status: { not: 'CANCELLED' },
      startDate: { lte: toDbDate(to) },
      OR: [{ endDate: null }, { endDate: { gte: toDbDate(from) } }],
      ...(customerId ? { customerId } : {}),
      product: { isActive: true },
    },
    include: {
      weekdays: true,
      skips: { where: { skipDate: { gte: toDbDate(from), lte: toDbDate(to) } } },
      pauses: { where: { cancelledAt: null } },
    },
  });
  const addonItems = await db.addonOrderItem.findMany({
    where: {
      addonOrder: {
        status: { in: ['PLACED', 'FULFILLED'] },
        deliveryDate: { gte: toDbDate(from), lte: toDbDate(to) },
        ...(customerId ? { customerId } : {}),
      },
    },
    include: { addonOrder: true },
  });
  return {
    subs: subs.map((s) => ({
      id: s.id,
      customerId: s.customerId,
      addressId: s.addressId,
      productId: s.productId,
      quantity: s.quantity,
      frequency: s.frequency,
      status: s.status,
      startDate: fromDbDate(s.startDate),
      endDate: s.endDate ? fromDbDate(s.endDate) : null,
      weekdays: s.weekdays.map((w) => w.weekday),
      skipDates: s.skips.map((k) => fromDbDate(k.skipDate)),
      pauses: s.pauses.map((p) => ({ startDate: fromDbDate(p.startDate), endDate: p.endDate ? fromDbDate(p.endDate) : null })),
    })),
    addons: addonItems.map((i) => ({
      addonOrderItemId: i.id,
      customerId: i.addonOrder.customerId,
      addressId: i.addonOrder.addressId,
      productId: i.productId,
      quantity: i.quantity,
      deliveryDate: fromDbDate(i.addonOrder.deliveryDate),
    })),
  };
}

/** Which rider runs a route on a date: dated assignment, else the route default. */
export async function resolveRouteRiders(db: Tx | typeof prisma, date: BusinessDate) {
  const routes = await db.route.findMany({
    where: { isActive: true },
    include: { assignments: { where: { deliveryDate: toDbDate(date) } } },
  });
  return new Map(
    routes.map((r) => [r.id, { riderId: r.assignments[0]?.riderId ?? r.defaultRiderId, assignmentId: r.assignments[0]?.id ?? null }]),
  );
}

/**
 * Brings the deliveries table for `date` in line with the plan.
 * Frozen dates (cutoff passed and manifest locked) are never touched, so a
 * post-cutoff change can never alter a manifest the dairy already packed for.
 * Delivered/failed rows are never rewritten.
 */
export async function syncManifest(date: BusinessDate, now = new Date()): Promise<{ frozen: boolean }> {
  return prisma.$transaction(
    async (tx) => {
      // Serialize manifest writers per date.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'manifest:' + date}))`;
      const manifest = await tx.deliveryManifest.findUnique({ where: { deliveryDate: toDbDate(date) } });
      if (manifest) return { frozen: true };

      const { subs, addons } = await loadPlanInputs(tx, date, date);
      const plan = planDate(date, subs, addons);
      const productIds = [...new Set(plan.flatMap((s) => [...s.lines, ...s.skippedLines].map((l) => l.productId)))];
      const products = new Map((await tx.product.findMany({ where: { id: { in: productIds } } })).map((p) => [p.id, p]));
      const addresses = new Map(
        (
          await tx.address.findMany({
            where: { id: { in: plan.map((p) => p.addressId) } },
            include: { routeStop: true, customer: { include: { user: { select: { fullName: true, phone: true } } } } },
          })
        ).map((a) => [a.id, a]),
      );
      const riders = await resolveRouteRiders(tx, date);
      const existing = await tx.delivery.findMany({ where: { deliveryDate: toDbDate(date) } });
      const existingByAddress = new Map(existing.map((d) => [d.addressId, d]));
      const plannedAddressIds = new Set<string>();

      for (const stop of plan) {
        plannedAddressIds.add(stop.addressId);
        const current = existingByAddress.get(stop.addressId);
        if (current && !['SCHEDULED', 'SKIPPED'].includes(current.status)) continue; // already in progress/final
        const address = addresses.get(stop.addressId)!;
        const isSkippedOnly = stop.lines.length === 0;
        const linesToStore = isSkippedOnly ? stop.skippedLines : stop.lines;
        const items = linesToStore.map((l) => {
          const p = products.get(l.productId)!;
          return {
            productId: l.productId,
            subscriptionId: l.subscriptionId ?? null,
            addonOrderItemId: l.addonOrderItemId ?? null,
            productName: p.name,
            unitLabel: p.unitLabel,
            quantity: l.quantity,
            unitPrice: p.unitPrice,
            lineTotal: money(p.unitPrice.mul(l.quantity)),
          };
        });
        const total = isSkippedOnly ? money(0) : items.reduce((s, i) => s.plus(i.lineTotal), money(0));
        const routeId = address.routeStop?.routeId ?? null;
        const rider = routeId ? riders.get(routeId) : undefined;
        const data = {
          status: isSkippedOnly ? ('SKIPPED' as const) : ('SCHEDULED' as const),
          routeId,
          riderId: rider?.riderId ?? null,
          riderAssignmentId: rider?.assignmentId ?? null,
          stopSequence: address.routeStop?.sequence ?? null,
          addressSnapshot: {
            customerName: address.customer.user.fullName,
            phone: address.customer.user.phone,
            line1: address.line1,
            line2: address.line2,
            landmark: address.landmark,
            city: address.city,
            pincode: address.pincode,
            latitude: address.latitude ? Number(address.latitude) : null,
            longitude: address.longitude ? Number(address.longitude) : null,
            deliveryInstructions: address.deliveryInstructions,
          },
          totalAmount: total,
        };
        if (current) {
          await tx.deliveryItem.deleteMany({ where: { deliveryId: current.id } });
          await tx.delivery.update({ where: { id: current.id }, data: { ...data, version: { increment: 1 }, items: { create: items } } });
          if (current.status !== data.status) {
            await tx.deliveryEvent.create({
              data: { deliveryId: current.id, fromStatus: current.status, toStatus: data.status, source: 'SYSTEM', note: 'Manifest recalculated', occurredAt: now },
            });
          }
        } else {
          await tx.delivery.create({
            data: { ...data, customerId: stop.customerId, addressId: stop.addressId, deliveryDate: toDbDate(date), items: { create: items } },
          });
        }
      }

      // Addresses no longer in the plan at all (e.g. subscription cancelled).
      for (const d of existing) {
        if (plannedAddressIds.has(d.addressId) || d.status !== 'SCHEDULED') continue;
        await tx.delivery.update({ where: { id: d.id }, data: { status: 'CANCELLED', totalAmount: 0, version: { increment: 1 } } });
        await tx.deliveryEvent.create({
          data: { deliveryId: d.id, fromStatus: d.status, toStatus: 'CANCELLED', source: 'SYSTEM', note: 'No longer in plan', occurredAt: now },
        });
      }

      const config = await getConfig(tx, now);
      if (isOrderLocked(date, now, config.cutoffMinutes)) {
        await tx.deliveryManifest.create({ data: { deliveryDate: toDbDate(date), frozenAt: now } });
        return { frozen: true };
      }
      return { frozen: false };
    },
    { timeout: 30_000 },
  );
}

/** Today and tomorrow are the only dates with live manifests. */
export async function syncLiveManifests(now = new Date()) {
  const today = istDate(now);
  await syncManifest(today, now);
  await syncManifest(addDays(today, 1), now);
}
