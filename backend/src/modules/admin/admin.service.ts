import { prisma } from '../../database/prisma';
import { addDays, BusinessDate, formatMinutes, fromDbDate, istDate, orderCutoffInstant, isOrderLocked, toDbDate } from '../../utils/time';
import { resolveRouteRiders, syncManifest } from '../deliveries/manifest.service';
import { applyLockout } from '../deliveries/delivery.service';
import { getConfig } from '../settings/settings.service';
import { dailySubscriptionSpend } from '../wallet/wallet.service';

const ACTIVE = ['SCHEDULED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED'] as const;

/** Re-point open stops at current route/rider assignments (routing is not packing, so allowed after freeze). */
export async function refreshRouting(date: BusinessDate) {
  const riders = await resolveRouteRiders(prisma, date);
  const open = await prisma.delivery.findMany({
    where: { deliveryDate: toDbDate(date), status: { in: ['SCHEDULED', 'OUT_FOR_DELIVERY'] } },
    include: { address: { include: { routeStop: true } } },
  });
  for (const d of open) {
    const routeId = d.address.routeStop?.routeId ?? null;
    const r = routeId ? riders.get(routeId) : undefined;
    await prisma.delivery.update({
      where: { id: d.id },
      data: { routeId, riderId: r?.riderId ?? null, riderAssignmentId: r?.assignmentId ?? null, stopSequence: d.address.routeStop?.sequence ?? null },
    });
  }
}

export async function demandSheet(date: BusinessDate, now = new Date()) {
  const { frozen } = await syncManifest(date, now);
  const config = await getConfig(prisma, now);
  const manifest = await prisma.deliveryManifest.findUnique({ where: { deliveryDate: toDbDate(date) } });
  const items = await prisma.deliveryItem.findMany({
    where: { delivery: { deliveryDate: toDbDate(date), status: { in: [...ACTIVE] } } },
    include: { delivery: { select: { routeId: true } } },
  });
  const products = await prisma.product.findMany({ orderBy: { sortOrder: 'asc' } });
  const routes = await prisma.route.findMany();
  const rows = products
    .map((p) => {
      const mine = items.filter((i) => i.productId === p.id);
      const byRoute: Record<string, number> = {};
      for (const i of mine) {
        const code = routes.find((r) => r.id === i.delivery.routeId)?.code ?? 'UNASSIGNED';
        byRoute[code] = (byRoute[code] ?? 0) + i.quantity;
      }
      return {
        productId: p.id,
        name: p.name,
        unitLabel: p.unitLabel,
        subscriptionQuantity: mine.filter((i) => i.subscriptionId).reduce((s, i) => s + i.quantity, 0),
        addonQuantity: mine.filter((i) => i.addonOrderItemId).reduce((s, i) => s + i.quantity, 0),
        totalQuantity: mine.reduce((s, i) => s + i.quantity, 0),
        byRoute,
      };
    })
    .filter((r) => r.totalQuantity > 0);
  const stops = await prisma.delivery.count({ where: { deliveryDate: toDbDate(date), status: { in: [...ACTIVE] } } });
  const skipped = await prisma.delivery.count({ where: { deliveryDate: toDbDate(date), status: 'SKIPPED' } });
  return {
    date,
    locked: frozen || isOrderLocked(date, now, config.cutoffMinutes),
    lockedAt: manifest?.frozenAt ?? null,
    cutoffAt: orderCutoffInstant(date, config.cutoffMinutes).toISOString(),
    cutoffLabel: formatMinutes(config.cutoffMinutes),
    stops,
    skippedStops: skipped,
    totalUnits: rows.reduce((s, r) => s + r.totalQuantity, 0),
    products: rows,
    routes: routes.map((r) => r.code),
  };
}

export async function deliveryStatus(date: BusinessDate, now = new Date()) {
  await syncManifest(date, now);
  await applyLockout(date, now);
  const deliveries = await prisma.delivery.findMany({
    where: { deliveryDate: toDbDate(date), status: { notIn: ['CANCELLED'] } },
    include: { route: true, rider: { include: { user: { select: { fullName: true } } } }, items: true, proofs: { select: { type: true, latitude: true, longitude: true, capturedAt: true, id: true } } },
    orderBy: [{ routeId: 'asc' }, { stopSequence: 'asc' }],
  });
  const routes = new Map<string, { routeId: string | null; code: string; name: string; riderName: string | null; total: number; delivered: number; pending: number; notDelivered: number; skipped: number }>();
  for (const d of deliveries) {
    const key = d.routeId ?? 'UNASSIGNED';
    const r = routes.get(key) ?? { routeId: d.routeId, code: d.route?.code ?? 'UNASSIGNED', name: d.route?.name ?? 'No route', riderName: d.rider?.user.fullName ?? null, total: 0, delivered: 0, pending: 0, notDelivered: 0, skipped: 0 };
    if (d.status === 'SKIPPED') r.skipped++;
    else {
      r.total++;
      if (d.status === 'DELIVERED') r.delivered++;
      else if (d.status === 'FAILED') r.notDelivered++;
      else r.pending++;
    }
    routes.set(key, r);
  }
  const counted = deliveries.filter((d) => d.status !== 'SKIPPED');
  return {
    date,
    counts: {
      total: counted.length,
      delivered: counted.filter((d) => d.status === 'DELIVERED').length,
      pending: counted.filter((d) => d.status === 'SCHEDULED' || d.status === 'OUT_FOR_DELIVERY').length,
      notDelivered: counted.filter((d) => d.status === 'FAILED').length,
      skipped: deliveries.length - counted.length,
    },
    routes: [...routes.values()],
    deliveries: deliveries.map((d) => {
      const snap = d.addressSnapshot as Record<string, string | null>;
      return {
        id: d.id,
        status: d.status === 'FAILED' ? 'NOT_DELIVERED' : d.status,
        failureReason: d.failureReason,
        routeCode: d.route?.code ?? null,
        riderName: d.rider?.user.fullName ?? null,
        sequence: d.stopSequence,
        customerName: snap.customerName,
        address: [snap.line1, snap.city].filter(Boolean).join(', '),
        items: d.items.map((i) => `${i.quantity}× ${i.productName}`).join(', '),
        amount: Number(d.totalAmount),
        completedAt: d.completedAt,
        proof: d.proofs[0] ? { id: d.proofs[0].id, type: d.proofs[0].type, latitude: d.proofs[0].latitude ? Number(d.proofs[0].latitude) : null, longitude: d.proofs[0].longitude ? Number(d.proofs[0].longitude) : null, capturedAt: d.proofs[0].capturedAt } : null,
      };
    }),
  };
}

export async function dashboard(now = new Date()) {
  const today = istDate(now);
  const tomorrow = addDays(today, 1);
  const [status, demand, config] = await Promise.all([deliveryStatus(today, now), demandSheet(tomorrow, now), getConfig(prisma, now)]);
  const wallets = await prisma.wallet.findMany({ include: { customer: { include: { subscriptions: { where: { status: { not: 'CANCELLED' } } } } } } });
  let lowBalance = 0;
  for (const w of wallets) {
    if (!w.customer.subscriptions.length) continue;
    const daily = await dailySubscriptionSpend(w.customerId);
    if (daily > 0 && Number(w.balance) < daily * 2) lowBalance++;
  }
  const unassigned = await prisma.delivery.count({ where: { deliveryDate: toDbDate(tomorrow), status: 'SCHEDULED', OR: [{ routeId: null }, { riderId: null }] } });
  const failedPayments = await prisma.payment.count({ where: { status: 'FAILED', createdAt: { gte: new Date(now.getTime() - 86_400_000) } } });
  const missedWindow = status.deliveries.filter((d) => d.failureReason === 'MISSED_DELIVERY_WINDOW').length;
  const alerts: { level: 'danger' | 'warning' | 'info'; message: string }[] = [];
  if (unassigned) alerts.push({ level: 'danger', message: `${unassigned} stop(s) for tomorrow have no route or rider` });
  if (missedWindow) alerts.push({ level: 'danger', message: `${missedWindow} stop(s) today missed the ${formatMinutes(config.lockoutMinutes)} delivery window` });
  if (lowBalance) alerts.push({ level: 'warning', message: `${lowBalance} subscriber(s) have less than 2 days of wallet balance` });
  if (failedPayments) alerts.push({ level: 'warning', message: `${failedPayments} failed payment(s) in the last 24 hours` });
  if (!demand.locked) alerts.push({ level: 'info', message: `Tomorrow's orders lock at ${demand.cutoffLabel} IST — demand may still change` });
  const total = status.counts.total || 1;
  return {
    today,
    tomorrow,
    onTimeDeliveryRate: Math.round((status.counts.delivered / total) * 1000) / 10,
    today_counts: status.counts,
    routes: status.routes,
    tomorrowDemand: { locked: demand.locked, totalUnits: demand.totalUnits, stops: demand.stops, products: demand.products },
    alerts,
    settings: { orderCutoff: formatMinutes(config.cutoffMinutes), riderLockout: formatMinutes(config.lockoutMinutes) },
  };
}

export async function customers(search?: string) {
  const list = await prisma.customerProfile.findMany({
    where: search ? { user: { OR: [{ fullName: { contains: search, mode: 'insensitive' } }, { phone: { contains: search } }] } } : {},
    include: {
      user: true,
      wallet: true,
      streak: true,
      subscriptions: { where: { status: { not: 'CANCELLED' } }, include: { product: true } },
      addresses: { where: { isDefault: true }, include: { routeStop: { include: { route: true } } } },
    },
    orderBy: { createdAt: 'asc' },
  });
  return Promise.all(
    list.map(async (c) => {
      const daily = await dailySubscriptionSpend(c.id);
      const balance = Number(c.wallet?.balance ?? 0);
      return {
        id: c.id,
        userId: c.userId,
        name: c.user.fullName,
        phone: c.user.phone,
        status: c.user.status,
        walletBalance: balance,
        lowBalance: daily > 0 && balance < daily * 2,
        activeSubscriptions: c.subscriptions.length,
        subscriptionSummary: c.subscriptions.map((s) => `${s.quantity}× ${s.product.name}`).join(', '),
        streak: c.streak?.currentStreak ?? 0,
        address: c.addresses[0] ? `${c.addresses[0].line1}, ${c.addresses[0].city}` : null,
        addressId: c.addresses[0]?.id ?? null,
        route: c.addresses[0]?.routeStop?.route.code ?? null,
        routeSequence: c.addresses[0]?.routeStop?.sequence ?? null,
      };
    }),
  );
}

export async function customerDetail(customerId: string) {
  const c = await prisma.customerProfile.findUniqueOrThrow({
    where: { id: customerId },
    include: {
      user: true,
      wallet: { include: { transactions: { orderBy: { createdAt: 'desc' }, take: 30 } } },
      streak: true,
      subscriptions: { include: { product: true, weekdays: true, pauses: { where: { cancelledAt: null } } }, orderBy: { createdAt: 'desc' } },
      addresses: { where: { archivedAt: null }, include: { routeStop: { include: { route: true } } } },
      deliveries: { orderBy: { deliveryDate: 'desc' }, take: 14, include: { items: true } },
      walletAdjustments: { include: { admin: { select: { fullName: true } } }, orderBy: { createdAt: 'desc' } },
    },
  });
  return {
    id: c.id,
    name: c.user.fullName,
    phone: c.user.phone,
    email: c.user.email,
    status: c.user.status,
    walletBalance: Number(c.wallet?.balance ?? 0),
    streak: c.streak?.currentStreak ?? 0,
    addresses: c.addresses.map((a) => ({ id: a.id, line1: a.line1, line2: a.line2, city: a.city, pincode: a.pincode, deliveryInstructions: a.deliveryInstructions, route: a.routeStop?.route.code ?? null })),
    subscriptions: c.subscriptions.map((s) => ({
      id: s.id,
      product: s.product.name,
      unitLabel: s.product.unitLabel,
      quantity: s.quantity,
      frequency: s.frequency,
      weekdays: s.weekdays.map((w) => w.weekday),
      status: s.status,
      startDate: fromDbDate(s.startDate),
      endDate: s.endDate ? fromDbDate(s.endDate) : null,
      pauses: s.pauses.map((p) => ({ startDate: fromDbDate(p.startDate), endDate: p.endDate ? fromDbDate(p.endDate) : null })),
    })),
    transactions: (c.wallet?.transactions ?? []).map((t) => ({ id: t.id, type: t.type, category: t.category, amount: Number(t.amount), balanceAfter: Number(t.balanceAfter), description: t.description, reference: t.idempotencyKey, createdAt: t.createdAt })),
    deliveries: c.deliveries.map((d) => ({ id: d.id, date: fromDbDate(d.deliveryDate), status: d.status === 'FAILED' ? 'NOT_DELIVERED' : d.status, failureReason: d.failureReason, amount: Number(d.totalAmount), items: d.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ') })),
    adjustments: c.walletAdjustments.map((a) => ({ id: a.id, type: a.type, amount: Number(a.amount), reason: a.reason, admin: a.admin.fullName, createdAt: a.createdAt })),
  };
}

export async function riders() {
  const list = await prisma.riderProfile.findMany({ include: { user: true, defaultRoutes: true }, orderBy: { createdAt: 'asc' } });
  const today = istDate(new Date());
  return Promise.all(
    list.map(async (r) => ({
      id: r.id,
      name: r.user.fullName,
      phone: r.user.phone,
      status: r.user.status,
      vehicleNumber: r.vehicleNumber,
      routes: r.defaultRoutes.map((x) => x.code),
      todayStops: await prisma.delivery.count({ where: { riderId: r.id, deliveryDate: toDbDate(today), status: { notIn: ['SKIPPED', 'CANCELLED'] } } }),
    })),
  );
}

export async function routes() {
  const list = await prisma.route.findMany({
    include: {
      defaultRider: { include: { user: { select: { fullName: true } } } },
      stops: { orderBy: { sequence: 'asc' }, include: { address: { include: { customer: { include: { user: { select: { fullName: true, phone: true } } } } } } } },
      assignments: { where: { deliveryDate: { gte: toDbDate(istDate(new Date())) } }, include: { rider: { include: { user: { select: { fullName: true } } } } }, orderBy: { deliveryDate: 'asc' } },
    },
    orderBy: { code: 'asc' },
  });
  return list.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description,
    isActive: r.isActive,
    defaultRiderId: r.defaultRiderId,
    defaultRiderName: r.defaultRider?.user.fullName ?? null,
    assignments: r.assignments.map((a) => ({ id: a.id, date: fromDbDate(a.deliveryDate), riderId: a.riderId, riderName: a.rider.user.fullName })),
    stops: r.stops.map((s) => ({ id: s.id, sequence: s.sequence, addressId: s.addressId, customerId: s.address.customerId, customerName: s.address.customer.user.fullName, phone: s.address.customer.user.phone, address: `${s.address.line1}, ${s.address.city}` })),
  }));
}
