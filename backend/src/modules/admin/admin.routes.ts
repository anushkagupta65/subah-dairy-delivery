import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth';
import { prisma } from '../../database/prisma';
import { asyncHandler, badRequest, conflict, notFound, ok } from '../../utils/http';
import { addDays, istDate, parseHHMM, toDbDate } from '../../utils/time';
import { normalizePhone } from '../auth/auth.service';
import { serializeProduct } from '../catalog/catalog.routes';
import { syncLiveManifests } from '../deliveries/manifest.service';
import { offerStats } from '../offers/offers.service';
import { describeConfig, getConfig, updateConfig } from '../settings/settings.service';
import { adminAdjust } from '../wallet/wallet.service';
import * as admin from './admin.service';

export const adminRouter = Router();
adminRouter.use(authenticate, requireRole('ADMIN'));

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const today = () => istDate(new Date());

async function afterRoutingChange() {
  await syncLiveManifests();
  await admin.refreshRouting(today());
  await admin.refreshRouting(addDays(today(), 1));
}

adminRouter.get('/dashboard', asyncHandler(async (_req, res) => ok(res, await admin.dashboard())));

adminRouter.get(
  '/demand',
  asyncHandler(async (req, res) => {
    const q = z.object({ date: date.optional() }).parse(req.query);
    ok(res, await admin.demandSheet(q.date ?? addDays(today(), 1)));
  }),
);

adminRouter.get(
  '/deliveries',
  asyncHandler(async (req, res) => {
    const q = z.object({ date: date.optional() }).parse(req.query);
    ok(res, await admin.deliveryStatus(q.date ?? today()));
  }),
);

adminRouter.get(
  '/proofs/:id/photo',
  asyncHandler(async (req, res) => {
    const p = await prisma.deliveryProof.findUnique({ where: { id: req.params.id } });
    if (!p?.photoData) throw notFound('Photo');
    res.setHeader('Content-Type', p.photoMime ?? 'image/jpeg');
    res.send(Buffer.from(p.photoData));
  }),
);

// ---- Products ----
const productBody = z.object({
  sku: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  description: z.string().max(1000).optional().nullable(),
  category: z.string().trim().min(2).max(60),
  unitLabel: z.string().trim().min(1).max(30),
  unitPrice: z.number().min(0).max(100000),
  imageUrl: z.string().url().max(1024).optional().nullable(),
  isActive: z.boolean().default(true),
  isSubscribable: z.boolean().default(true),
  isAddonAvailable: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
});

adminRouter.get('/products', asyncHandler(async (_req, res) => ok(res, (await prisma.product.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] })).map(serializeProduct))));
adminRouter.post(
  '/products',
  asyncHandler(async (req, res) => {
    const body = productBody.parse(req.body);
    const p = await prisma.product.create({ data: { ...body, sku: body.sku.toUpperCase() } });
    ok(res, serializeProduct(p), 201);
  }),
);
adminRouter.patch(
  '/products/:id',
  asyncHandler(async (req, res) => {
    const body = productBody.partial().parse(req.body);
    const before = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!before) throw notFound('Product');
    const p = await prisma.product.update({ where: { id: req.params.id }, data: body });
    await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'PRODUCT_UPDATED', entityType: 'Product', entityId: p.id, before: serializeProduct(before), after: serializeProduct(p) } });
    await syncLiveManifests();
    ok(res, serializeProduct(p));
  }),
);

// ---- Customers & wallet adjustments ----
adminRouter.get('/customers', asyncHandler(async (req, res) => ok(res, await admin.customers(typeof req.query.search === 'string' ? req.query.search : undefined))));
adminRouter.get('/customers/:id', asyncHandler(async (req, res) => ok(res, await admin.customerDetail(req.params.id))));
adminRouter.patch(
  '/customers/:id/status',
  asyncHandler(async (req, res) => {
    const body = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) }).parse(req.body);
    const c = await prisma.customerProfile.findUniqueOrThrow({ where: { id: req.params.id } });
    await prisma.user.update({ where: { id: c.userId }, data: { status: body.status } });
    if (body.status !== 'ACTIVE') await prisma.authSession.updateMany({ where: { userId: c.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'CUSTOMER_STATUS', entityType: 'CustomerProfile', entityId: c.id, after: body } });
    ok(res, { status: body.status });
  }),
);
adminRouter.post(
  '/customers/:id/wallet-adjustments',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        type: z.enum(['CREDIT', 'DEBIT']),
        amount: z.number().positive().max(100000),
        reason: z.string().trim().min(5, 'Reason must be at least 5 characters').max(500),
        idempotencyKey: z.string().min(8).max(64),
      })
      .parse(req.body);
    const result = await adminAdjust({ adminId: req.auth!.userId, customerId: req.params.id, ...body });
    ok(res, { duplicate: result.duplicate, transactionId: result.transaction.id, balanceAfter: Number(result.transaction.balanceAfter) }, result.duplicate ? 200 : 201);
  }),
);

// ---- Riders & routes ----
adminRouter.get('/riders', asyncHandler(async (_req, res) => ok(res, await admin.riders())));
adminRouter.post(
  '/riders',
  asyncHandler(async (req, res) => {
    const body = z.object({ fullName: z.string().trim().min(2).max(120), phone: z.string(), vehicleNumber: z.string().max(20).optional() }).parse(req.body);
    const phone = normalizePhone(body.phone);
    if (await prisma.user.findUnique({ where: { phone } })) throw conflict('A user with this phone already exists', 'PHONE_TAKEN');
    const user = await prisma.user.create({ data: { phone, fullName: body.fullName, role: 'RIDER', riderProfile: { create: { vehicleNumber: body.vehicleNumber } } }, include: { riderProfile: true } });
    ok(res, { id: user.riderProfile!.id, name: user.fullName, phone: user.phone }, 201);
  }),
);
adminRouter.get('/routes', asyncHandler(async (_req, res) => ok(res, await admin.routes())));
adminRouter.post(
  '/routes',
  asyncHandler(async (req, res) => {
    const body = z.object({ code: z.string().trim().min(2).max(20), name: z.string().trim().min(2).max(120), description: z.string().max(500).optional(), defaultRiderId: z.string().uuid().nullable().optional() }).parse(req.body);
    const r = await prisma.route.create({ data: { ...body, code: body.code.toUpperCase() } });
    ok(res, r, 201);
  }),
);
adminRouter.patch(
  '/routes/:id',
  asyncHandler(async (req, res) => {
    const body = z.object({ name: z.string().trim().min(2).max(120).optional(), defaultRiderId: z.string().uuid().nullable().optional(), isActive: z.boolean().optional() }).parse(req.body);
    const r = await prisma.route.update({ where: { id: req.params.id }, data: body });
    await afterRoutingChange();
    ok(res, r);
  }),
);
adminRouter.post(
  '/routes/:id/assignments',
  asyncHandler(async (req, res) => {
    const body = z.object({ date, riderId: z.string().uuid() }).parse(req.body);
    if (body.date < today()) throw badRequest('Cannot assign riders to past dates');
    const a = await prisma.riderAssignment.upsert({
      where: { routeId_deliveryDate: { routeId: req.params.id, deliveryDate: toDbDate(body.date) } },
      create: { routeId: req.params.id, riderId: body.riderId, deliveryDate: toDbDate(body.date), createdById: req.auth!.userId },
      update: { riderId: body.riderId },
    });
    await afterRoutingChange();
    ok(res, a, 201);
  }),
);
/** Assign a customer's delivery address to a route at a stop position. */
adminRouter.post(
  '/routes/:id/stops',
  asyncHandler(async (req, res) => {
    const body = z.object({ addressId: z.string().uuid(), sequence: z.number().int().min(1).max(999).optional() }).parse(req.body);
    const routeId = req.params.id;
    await prisma.$transaction(async (tx) => {
      const existing = await tx.routeStop.findUnique({ where: { addressId: body.addressId } });
      if (existing) await tx.routeStop.delete({ where: { id: existing.id } });
      const stops = await tx.routeStop.findMany({ where: { routeId }, orderBy: { sequence: 'asc' } });
      const pos = Math.min(body.sequence ?? stops.length + 1, stops.length + 1);
      // Re-number: insert at pos, shift the rest (two-phase to avoid collisions).
      const ordered = [...stops.map((s) => s.addressId)];
      ordered.splice(pos - 1, 0, body.addressId);
      for (const s of stops) await tx.routeStop.update({ where: { id: s.id }, data: { sequence: 1000 + s.sequence } });
      for (let i = 0; i < ordered.length; i++) {
        const addressId = ordered[i];
        const s = stops.find((x) => x.addressId === addressId);
        if (s) await tx.routeStop.update({ where: { id: s.id }, data: { sequence: i + 1 } });
        else await tx.routeStop.create({ data: { routeId, addressId, sequence: i + 1 } });
      }
      if (existing && existing.routeId !== routeId) {
        const old = await tx.routeStop.findMany({ where: { routeId: existing.routeId }, orderBy: { sequence: 'asc' } });
        for (let i = 0; i < old.length; i++) await tx.routeStop.update({ where: { id: old[i].id }, data: { sequence: i + 1 } });
      }
    });
    await afterRoutingChange();
    ok(res, (await admin.routes()).find((r) => r.id === routeId));
  }),
);
adminRouter.delete(
  '/routes/:id/stops/:stopId',
  asyncHandler(async (req, res) => {
    await prisma.routeStop.delete({ where: { id: req.params.stopId } });
    const rest = await prisma.routeStop.findMany({ where: { routeId: req.params.id }, orderBy: { sequence: 'asc' } });
    for (let i = 0; i < rest.length; i++) await prisma.routeStop.update({ where: { id: rest[i].id }, data: { sequence: i + 1 } });
    await afterRoutingChange();
    ok(res, { removed: true });
  }),
);

// ---- Offers ----
const offerBody = z
  .object({
    code: z.string().trim().min(3).max(30).regex(/^[A-Z0-9_]+$/i),
    title: z.string().trim().min(3).max(120),
    description: z.string().max(500).optional().nullable(),
    type: z.enum(['RECHARGE_BONUS', 'WALLET_CASHBACK', 'INTRO_PRICE']),
    value: z.number().positive(),
    maxDiscountAmount: z.number().positive().nullable().optional(),
    minTransactionAmount: z.number().positive().nullable().optional(),
    validFrom: z.coerce.date(),
    validUntil: z.coerce.date(),
    perCustomerLimit: z.number().int().min(1).max(365),
    totalRedemptionLimit: z.number().int().min(1).nullable().optional(),
    eligibility: z.enum(['ALL_CUSTOMERS', 'NEW_CUSTOMERS']),
    productCategory: z.string().max(60).nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .refine((o) => o.validUntil > o.validFrom, { message: 'End must be after start', path: ['validUntil'] })
  .refine((o) => o.type !== 'WALLET_CASHBACK' || o.value <= 100, { message: 'Cashback percent must be ≤ 100', path: ['value'] });

adminRouter.get('/offers', asyncHandler(async (_req, res) => ok(res, await offerStats())));
adminRouter.post(
  '/offers',
  asyncHandler(async (req, res) => {
    const body = offerBody.parse(req.body);
    const o = await prisma.offer.create({ data: { ...body, code: body.code.toUpperCase(), createdById: req.auth!.userId } });
    ok(res, o, 201);
  }),
);
adminRouter.patch(
  '/offers/:id',
  asyncHandler(async (req, res) => {
    const body = z.object({}).passthrough().parse(req.body);
    const current = await prisma.offer.findUnique({ where: { id: req.params.id } });
    if (!current) throw notFound('Offer');
    const merged = offerBody.parse({
      ...current,
      value: Number(current.value),
      maxDiscountAmount: current.maxDiscountAmount === null ? null : Number(current.maxDiscountAmount),
      minTransactionAmount: current.minTransactionAmount === null ? null : Number(current.minTransactionAmount),
      type: current.type === 'PERCENT_DISCOUNT' || current.type === 'FLAT_DISCOUNT' ? 'RECHARGE_BONUS' : current.type,
      ...body,
    });
    const o = await prisma.offer.update({ where: { id: current.id }, data: { ...merged, code: merged.code.toUpperCase() } });
    await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'OFFER_UPDATED', entityType: 'Offer', entityId: o.id, after: body as object } });
    ok(res, o);
  }),
);

// ---- Settings ----
adminRouter.get('/settings', asyncHandler(async (_req, res) => ok(res, describeConfig(await getConfig()))));
adminRouter.put(
  '/settings',
  asyncHandler(async (req, res) => {
    const body = z
      .object({ orderCutoff: z.string().regex(/^\d{2}:\d{2}$/), riderLockout: z.string().regex(/^\d{2}:\d{2}$/), lowBalanceThreshold: z.number().min(0).optional() })
      .parse(req.body);
    const updated = await updateConfig(req.auth!.userId, {
      cutoffMinutes: parseHHMM(body.orderCutoff),
      lockoutMinutes: parseHHMM(body.riderLockout),
      lowBalanceThreshold: body.lowBalanceThreshold,
    });
    await syncLiveManifests();
    ok(res, describeConfig(updated));
  }),
);
