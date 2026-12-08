import { Router } from 'express';
import { z } from 'zod';
import { authenticate, customerId, requireRole } from '../../middleware/auth';
import { prisma } from '../../database/prisma';
import { asyncHandler, badRequest, ok } from '../../utils/http';
import { addDays, fromDbDate, istDate, toDbDate } from '../../utils/time';
import * as subs from '../subscriptions/subscription.service';
import { liveCutoffStatus } from '../subscriptions/subscription.service';
import { getConfig } from '../settings/settings.service';
import { listTransactions, walletSummary } from '../wallet/wallet.service';
import { offersForCustomer } from '../offers/offers.service';
import { syncLiveManifests } from '../deliveries/manifest.service';

export const consumerRouter = Router();
consumerRouter.use(authenticate, requireRole('CONSUMER'));

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const weekday = z.enum(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']);
export const INSTRUCTION_PRESETS = ['Ring the bell', 'Leave at the door', 'Hang the bag on the gate', 'Call on arrival', 'Hand to security'];

consumerRouter.get(
  '/cutoff',
  asyncHandler(async (_req, res) => {
    ok(res, await liveCutoffStatus());
  }),
);

consumerRouter.get(
  '/home',
  asyncHandler(async (req, res) => {
    const cid = customerId(req);
    const now = new Date();
    await syncLiveManifests(now);
    const tomorrow = addDays(istDate(now), 1);
    const [user, subscriptions, wallet, streak, offers, recent, tomorrowDelivery, config, rewards] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { fullName: true, phone: true } }),
      subs.listSubscriptions(cid, now),
      walletSummary(cid),
      prisma.customerStreak.findUnique({ where: { customerId: cid } }),
      offersForCustomer(cid, undefined, now),
      prisma.delivery.findMany({
        where: { customerId: cid, deliveryDate: { lte: toDbDate(istDate(now)) }, status: { in: ['DELIVERED', 'FAILED', 'SKIPPED'] } },
        orderBy: { deliveryDate: 'desc' },
        take: 5,
        include: { items: true },
      }),
      prisma.delivery.findFirst({ where: { customerId: cid, deliveryDate: toDbDate(tomorrow) }, include: { items: true } }),
      getConfig(prisma, now),
      prisma.reward.findMany({ where: { isActive: true, type: 'STREAK_MILESTONE' }, orderBy: { streakThreshold: 'asc' } }),
    ]);
    const hour = Number(new Date(now.getTime() + 330 * 60_000).getUTCHours());
    const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const current = streak?.currentStreak ?? 0;
    const nextMilestone = rewards.find((r) => (r.streakThreshold ?? 0) > current);
    ok(res, {
      greeting: `${greeting}${user.fullName ? `, ${user.fullName.split(' ')[0]}` : ''}`,
      user,
      cutoff: await liveCutoffStatus(now),
      activeSubscriptions: subscriptions.filter((s) => s.status !== 'ENDED'),
      tomorrow: {
        date: tomorrow,
        status: tomorrowDelivery?.status ?? 'NONE',
        amount: tomorrowDelivery ? Number(tomorrowDelivery.totalAmount) : 0,
        items: tomorrowDelivery?.items.map((i) => ({ productName: i.productName, quantity: i.quantity, unitLabel: i.unitLabel })) ?? [],
      },
      wallet,
      streak: {
        current,
        longest: streak?.longestStreak ?? 0,
        nextMilestone: nextMilestone ? { days: nextMilestone.streakThreshold, name: nextMilestone.name, walletCredit: Number(nextMilestone.walletCredit ?? 0) } : null,
      },
      offers: offers.filter((o) => o.eligible || o.startsInFuture).slice(0, 3),
      recentDeliveries: recent.map((d) => ({
        id: d.id,
        date: fromDbDate(d.deliveryDate),
        status: d.status === 'FAILED' ? 'NOT_DELIVERED' : d.status,
        failureReason: d.failureReason,
        completedAt: d.completedAt,
        amount: Number(d.totalAmount),
        items: d.items.map((i) => `${i.quantity}× ${i.productName}`).join(', '),
      })),
    });
  }),
);

consumerRouter.get(
  '/subscriptions',
  asyncHandler(async (req, res) => ok(res, await subs.listSubscriptions(customerId(req)))),
);

consumerRouter.post(
  '/subscriptions',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(1).max(10),
        frequency: z.enum(['DAILY', 'ALTERNATE_DAYS', 'CUSTOM_WEEKDAYS']),
        weekdays: z.array(weekday).optional(),
        startDate: date,
      })
      .parse(req.body);
    ok(res, await subs.createSubscription(customerId(req), req.auth!.userId, body), 201);
  }),
);

consumerRouter.get('/subscriptions/:id', asyncHandler(async (req, res) => ok(res, await subs.getSubscription(customerId(req), req.params.id))));

consumerRouter.patch(
  '/subscriptions/:id',
  asyncHandler(async (req, res) => {
    const body = z.object({ quantity: z.number().int().min(1).max(10), confirmEffectiveDate: date.optional() }).parse(req.body);
    ok(res, await subs.updateQuantity(customerId(req), req.auth!.userId, req.params.id, body.quantity, new Date(), body.confirmEffectiveDate));
  }),
);

consumerRouter.post(
  '/subscriptions/:id/skip',
  asyncHandler(async (req, res) => {
    const body = z.object({ date: date.optional(), confirmEffectiveDate: date.optional() }).parse(req.body ?? {});
    ok(res, await subs.skipDate(customerId(req), req.auth!.userId, req.params.id, body));
  }),
);

consumerRouter.post(
  '/skip-day',
  asyncHandler(async (req, res) => {
    const body = z.object({ date: date.optional(), confirmEffectiveDate: date.optional() }).parse(req.body ?? {});
    ok(res, await subs.skipDay(customerId(req), req.auth!.userId, body));
  }),
);

consumerRouter.delete(
  '/skip-day/:date',
  asyncHandler(async (req, res) => ok(res, await subs.unskipDay(customerId(req), req.auth!.userId, date.parse(req.params.date)))),
);

consumerRouter.delete(
  '/subscriptions/:id/skip/:date',
  asyncHandler(async (req, res) => ok(res, await subs.unskip(customerId(req), req.auth!.userId, req.params.id, date.parse(req.params.date)))),
);

consumerRouter.post(
  '/subscriptions/:id/pause',
  asyncHandler(async (req, res) => {
    const body = z.object({ startDate: date, endDate: date, reason: z.string().max(300).optional(), confirmEffectiveDate: date.optional() }).parse(req.body);
    ok(res, await subs.pause(customerId(req), req.auth!.userId, req.params.id, body));
  }),
);

consumerRouter.delete(
  '/subscriptions/:id/pause/:pauseId',
  asyncHandler(async (req, res) => ok(res, await subs.cancelPause(customerId(req), req.auth!.userId, req.params.id, req.params.pauseId))),
);

consumerRouter.post(
  '/subscriptions/:id/cancel',
  asyncHandler(async (req, res) => ok(res, await subs.cancelSubscription(customerId(req), req.auth!.userId, req.params.id))),
);

consumerRouter.post(
  '/addons',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        items: z.array(z.object({ productId: z.string().uuid(), quantity: z.number().int().min(1).max(10) })).min(1).max(10),
        idempotencyKey: z.string().min(8).max(64),
        date: date.optional(),
        confirmEffectiveDate: date.optional(),
      })
      .parse(req.body);
    ok(res, await subs.placeAddon(customerId(req), body), 201);
  }),
);

consumerRouter.get(
  '/calendar',
  asyncHandler(async (req, res) => {
    const today = istDate(new Date());
    const q = z.object({ from: date.optional(), to: date.optional() }).parse(req.query);
    const from = q.from ?? addDays(today, -14);
    const to = q.to ?? addDays(today, 14);
    if (from > to || addDays(from, 92) < to) throw badRequest('Range must be at most 92 days');
    ok(res, { today, days: await subs.calendar(customerId(req), from, to) });
  }),
);

consumerRouter.get('/wallet', asyncHandler(async (req, res) => ok(res, await walletSummary(customerId(req)))));

consumerRouter.get(
  '/wallet/transactions',
  asyncHandler(async (req, res) => {
    const q = z.object({ cursor: z.string().uuid().optional(), take: z.coerce.number().int().min(1).max(100).default(50) }).parse(req.query);
    ok(res, await listTransactions(customerId(req), q.take, q.cursor));
  }),
);

consumerRouter.get(
  '/offers',
  asyncHandler(async (req, res) => {
    const q = z.object({ amount: z.coerce.number().positive().optional() }).parse(req.query);
    ok(res, await offersForCustomer(customerId(req), q.amount));
  }),
);

consumerRouter.get(
  '/rewards',
  asyncHandler(async (req, res) => {
    const cid = customerId(req);
    const [streak, rewards, earned] = await Promise.all([
      prisma.customerStreak.findUnique({ where: { customerId: cid } }),
      prisma.reward.findMany({ where: { isActive: true, type: 'STREAK_MILESTONE' }, orderBy: { streakThreshold: 'asc' } }),
      prisma.rewardTransaction.findMany({ where: { customerId: cid }, include: { reward: true, walletTransaction: true }, orderBy: { createdAt: 'desc' } }),
    ]);
    ok(res, {
      currentStreak: streak?.currentStreak ?? 0,
      longestStreak: streak?.longestStreak ?? 0,
      points: streak?.rewardPointsBalance ?? 0,
      rules: 'A streak day is a successful delivery with no failed payment. Skips and vacation pauses neither break nor extend it; a missed window caused by us never breaks it.',
      milestones: rewards.map((r) => ({
        code: r.code,
        name: r.name,
        description: r.description,
        days: r.streakThreshold,
        walletCredit: Number(r.walletCredit ?? 0),
        achieved: earned.some((e) => e.rewardId === r.id),
      })),
      history: earned.map((e) => ({ name: e.reward?.name ?? e.note, points: e.points, walletCredit: e.walletTransaction ? Number(e.walletTransaction.amount) : 0, at: e.createdAt })),
    });
  }),
);

consumerRouter.get(
  '/profile',
  asyncHandler(async (req, res) => {
    const cid = customerId(req);
    const [user, address] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { fullName: true, phone: true, email: true } }),
      prisma.address.findFirst({ where: { customerId: cid, isDefault: true, archivedAt: null } }),
    ]);
    ok(res, { ...user, address, instructionPresets: INSTRUCTION_PRESETS });
  }),
);

consumerRouter.put(
  '/profile',
  asyncHandler(async (req, res) => {
    const cid = customerId(req);
    const body = z
      .object({
        fullName: z.string().trim().min(2).max(120),
        email: z.string().email().max(254).optional().or(z.literal('')),
        address: z
          .object({
            line1: z.string().trim().min(3).max(200),
            line2: z.string().trim().max(200).optional(),
            landmark: z.string().trim().max(120).optional(),
            city: z.string().trim().min(2).max(80),
            state: z.string().trim().min(2).max(80),
            pincode: z.string().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
            latitude: z.number().min(-90).max(90).optional(),
            longitude: z.number().min(-180).max(180).optional(),
            deliveryInstructions: z.string().trim().max(500).optional(),
          })
          .optional(),
      })
      .parse(req.body);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: req.auth!.userId }, data: { fullName: body.fullName, email: body.email || null } });
      if (body.address) {
        const existing = await tx.address.findFirst({ where: { customerId: cid, isDefault: true, archivedAt: null } });
        if (existing) await tx.address.update({ where: { id: existing.id }, data: body.address });
        else await tx.address.create({ data: { ...body.address, customerId: cid, isDefault: true, label: 'Home' } });
      }
    });
    await syncLiveManifests();
    const address = await prisma.address.findFirst({ where: { customerId: cid, isDefault: true, archivedAt: null } });
    ok(res, { fullName: body.fullName, email: body.email, address });
  }),
);
