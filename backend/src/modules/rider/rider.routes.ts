import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole, riderId } from '../../middleware/auth';
import { asyncHandler, ok } from '../../utils/http';
import { addDays, istDate } from '../../utils/time';
import * as rider from './rider.service';
import { NOT_DELIVERED_REASONS } from '../deliveries/delivery.service';

export const riderRouter = Router();
riderRouter.use(authenticate, requireRole('RIDER'));

const proof = z.object({
  clientProofId: z.string().min(8).max(64),
  capturedAt: z.coerce.date(),
  latitude: z.number().min(-90).max(90).nullish(),
  longitude: z.number().min(-180).max(180).nullish(),
  photoBase64: z.string().max(2_000_000).nullish(),
  photoMime: z.enum(['image/jpeg', 'image/png', 'image/webp']).nullish(),
}).refine((p) => (p.latitude != null && p.longitude != null) || p.photoBase64, 'Proof needs GPS coordinates or a photo');

const action = z
  .object({
    deliveryId: z.string().uuid(),
    action: z.enum(['DELIVERED', 'NOT_DELIVERED']),
    reason: z.enum(NOT_DELIVERED_REASONS).optional(),
    clientMutationId: z.string().min(8).max(64),
    proof: proof.optional(),
  })
  .refine((a) => a.action === 'DELIVERED' || a.reason, { message: 'Reason is required for Not Delivered', path: ['reason'] });

riderRouter.get(
  '/route',
  asyncHandler(async (req, res) => {
    const today = istDate(new Date());
    const q = z.object({ day: z.enum(['today', 'tomorrow']).default('today') }).parse(req.query);
    ok(res, await rider.getRoute(riderId(req), q.day === 'today' ? today : addDays(today, 1)));
  }),
);

riderRouter.post(
  '/shift/start',
  asyncHandler(async (req, res) => {
    const body = z.object({ deviceTime: z.coerce.date() }).parse(req.body);
    ok(res, await rider.startShift(riderId(req), body.deviceTime));
  }),
);

riderRouter.post(
  '/deliveries/status',
  asyncHandler(async (req, res) => {
    const body = action.parse(req.body);
    ok(res, await rider.markOnline(riderId(req), req.auth!.userId, body));
  }),
);

riderRouter.post(
  '/sync',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        deviceId: z.string().min(1).max(128),
        shiftToken: z.string().min(20),
        actions: z.array(z.intersection(action, z.object({ deviceRecordedAt: z.coerce.date() }))).min(1).max(200),
      })
      .parse(req.body);
    ok(res, await rider.syncOffline(riderId(req), req.auth!.userId, body.deviceId, body.shiftToken, body.actions));
  }),
);
