import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { env } from '../../config/env';
import { AppError, badRequest, conflict } from '../../utils/http';
import { BusinessDate, addDays, formatMinutes, fromDbDate, istDate, isRiderLockedOut, riderLockoutInstant, toDbDate } from '../../utils/time';
import { syncManifest } from '../deliveries/manifest.service';
import { applyLockout, NotDeliveredReason, ProofInput, recordOutcome } from '../deliveries/delivery.service';
import { getConfig } from '../settings/settings.service';
import { decodeShiftToken, signShiftToken, verifyOfflineEvidence, ShiftRecord } from './shift';

export async function getRoute(riderId: string, date: BusinessDate, now = new Date()) {
  await syncManifest(date, now);
  await applyLockout(date, now);
  const config = await getConfig(prisma, now);
  const deliveries = await prisma.delivery.findMany({
    where: { riderId, deliveryDate: toDbDate(date), status: { notIn: ['SKIPPED', 'CANCELLED'] } },
    include: { items: true, route: true, proofs: { select: { id: true, type: true, capturedAt: true } } },
    orderBy: [{ stopSequence: 'asc' }, { createdAt: 'asc' }],
  });
  const load = new Map<string, { productName: string; unitLabel: string; total: number; remaining: number; toReturn: number }>();
  for (const d of deliveries) {
    for (const i of d.items) {
      const k = i.productId;
      const row = load.get(k) ?? { productName: i.productName, unitLabel: i.unitLabel, total: 0, remaining: 0, toReturn: 0 };
      row.total += i.quantity;
      if (d.status === 'SCHEDULED' || d.status === 'OUT_FOR_DELIVERY') row.remaining += i.quantity;
      // Not delivered (incl. missed window): still physically on the bike, goes back to the hub.
      else if (d.status === 'FAILED') row.toReturn += i.quantity;
      load.set(k, row);
    }
  }
  const lockoutAt = riderLockoutInstant(date, config.lockoutMinutes);
  return {
    date,
    serverTime: now.toISOString(),
    lockoutAt: lockoutAt.toISOString(),
    lockoutLabel: formatMinutes(config.lockoutMinutes),
    lockedOut: isRiderLockedOut(date, now, config.lockoutMinutes),
    route: deliveries[0]?.route ? { id: deliveries[0].route.id, code: deliveries[0].route.code, name: deliveries[0].route.name } : null,
    counts: {
      total: deliveries.length,
      delivered: deliveries.filter((d) => d.status === 'DELIVERED').length,
      notDelivered: deliveries.filter((d) => d.status === 'FAILED').length,
      pending: deliveries.filter((d) => d.status === 'SCHEDULED' || d.status === 'OUT_FOR_DELIVERY').length,
    },
    loadSummary: [...load.values()].map((l) => ({ productName: l.productName, unitLabel: l.unitLabel, totalQuantity: l.total, remainingQuantity: l.remaining, returnQuantity: l.toReturn })),
    stops: deliveries.map((d) => {
      const snap = d.addressSnapshot as Record<string, string | number | null>;
      return {
        deliveryId: d.id,
        sequence: d.stopSequence,
        status: d.status,
        failureReason: d.failureReason,
        completedAt: d.completedAt,
        customerName: snap.customerName,
        phone: snap.phone,
        address: [snap.line1, snap.line2, snap.landmark, snap.city, snap.pincode].filter(Boolean).join(', '),
        latitude: snap.latitude,
        longitude: snap.longitude,
        deliveryInstructions: snap.deliveryInstructions,
        items: d.items.map((i) => ({ productName: i.productName, unitLabel: i.unitLabel, quantity: i.quantity })),
        hasProof: d.proofs.length > 0,
      };
    }),
  };
}

/** Issues the signed shift authorization used to verify offline actions. */
export async function startShift(riderId: string, deviceClock: Date, now = new Date()) {
  const date = istDate(now);
  const config = await getConfig(prisma, now);
  const windowEndsAt = riderLockoutInstant(date, config.lockoutMinutes);
  if (now >= windowEndsAt) {
    throw conflict(`Today's delivery window closed at ${formatMinutes(config.lockoutMinutes)} IST`, 'LOCKOUT');
  }
  const shift = await prisma.riderShift.create({
    data: {
      riderId,
      deliveryDate: toDbDate(date),
      issuedAt: now,
      deviceClockAtIssue: deviceClock,
      windowEndsAt,
      syncDeadline: new Date(windowEndsAt.getTime() + env.OFFLINE_SYNC_GRACE_MINUTES * 60_000),
    },
  });
  const record = toShiftRecord(shift);
  return {
    shiftId: shift.id,
    token: signShiftToken(record),
    deliveryDate: date,
    issuedAt: shift.issuedAt.toISOString(),
    windowEndsAt: windowEndsAt.toISOString(),
    syncDeadline: shift.syncDeadline.toISOString(),
  };
}

function toShiftRecord(s: Prisma.RiderShiftGetPayload<object>): ShiftRecord {
  return { ...s, deliveryDate: fromDbDate(s.deliveryDate) };
}

export interface RiderActionInput {
  deliveryId: string;
  action: 'DELIVERED' | 'NOT_DELIVERED';
  reason?: NotDeliveredReason;
  clientMutationId: string;
  proof?: ProofInput;
}

/** Online action: the server clock is the only clock that matters. */
export async function markOnline(riderId: string, userId: string, input: RiderActionInput, now = new Date()) {
  const delivery = await prisma.delivery.findUnique({ where: { id: input.deliveryId }, select: { deliveryDate: true, riderId: true } });
  if (!delivery || delivery.riderId !== riderId) throw conflict('This stop is not on your route', 'NOT_ASSIGNED');
  const date = fromDbDate(delivery.deliveryDate);
  const config = await getConfig(prisma, now);
  if (date !== istDate(now)) throw conflict('Only today\'s stops can be updated', 'NOT_TODAY');

  const prior = await prisma.deliverySyncRecord.findUnique({ where: { riderId_clientMutationId: { riderId, clientMutationId: input.clientMutationId } } });
  if (prior) return { status: 'DUPLICATE' as const, deliveryStatus: (await prisma.delivery.findUniqueOrThrow({ where: { id: input.deliveryId } })).status };

  if (isRiderLockedOut(date, now, config.lockoutMinutes)) {
    await applyLockout(date, now);
    throw new AppError(`Delivery window closed at ${formatMinutes(config.lockoutMinutes)} IST. Open stops were marked Not Delivered (missed delivery window).`, 409, 'LOCKOUT');
  }
  return prisma.$transaction(async (tx) => {
    const result = await recordOutcome(tx, {
      deliveryId: input.deliveryId,
      outcome: input.action,
      reason: input.reason,
      source: 'RIDER_APP',
      actorUserId: userId,
      riderId,
      occurredAt: now,
      proof: input.proof,
    });
    await tx.deliverySyncRecord.create({
      data: {
        riderId,
        deviceId: 'online',
        clientMutationId: input.clientMutationId,
        deliveryId: input.deliveryId,
        action: input.action === 'DELIVERED' ? 'MARK_DELIVERED' : 'MARK_FAILED',
        payload: { reason: input.reason ?? null },
        clientRecordedAt: now,
        status: result.status === 'APPLIED' ? 'APPLIED' : 'DUPLICATE',
      },
    });
    return result;
  });
}

export interface OfflineActionInput extends RiderActionInput {
  deviceRecordedAt: Date;
}

export type SyncResult = {
  clientMutationId: string;
  status: 'APPLIED' | 'DUPLICATE' | 'REJECTED' | 'CONFLICT';
  code?: string;
  message?: string;
  deliveryStatus?: string;
  verifiedOccurredAt?: string;
};

/** Replays queued offline actions, verifying each against the shift evidence. */
export async function syncOffline(riderId: string, userId: string, deviceId: string, shiftToken: string, actions: OfflineActionInput[], now = new Date()) {
  const claims = decodeShiftToken(shiftToken);
  if (!claims || claims.rid !== riderId) throw badRequest('Invalid or expired shift authorization', 'INVALID_SHIFT_TOKEN');
  const shiftRow = await prisma.riderShift.findUnique({ where: { id: claims.sid } });
  if (!shiftRow) throw badRequest('Unknown shift', 'INVALID_SHIFT_TOKEN');
  const issued = toShiftRecord(shiftRow);
  // Judge actions against the earlier of the window promised at shift start and the
  // lockout configured now: if an admin moves the lockout earlier mid-shift, the
  // offline path must agree with the online path and applyLockout (which use the
  // current setting). A later lockout needs a new shift to take effect.
  const config = await getConfig(prisma, now);
  const currentLockout = riderLockoutInstant(issued.deliveryDate, config.lockoutMinutes);
  const shift: ShiftRecord = { ...issued, windowEndsAt: new Date(Math.min(issued.windowEndsAt.getTime(), currentLockout.getTime())) };

  // Make sure the automatic lockout ran, so late-but-verified actions are judged against final state.
  await applyLockout(shift.deliveryDate, now);

  const results: SyncResult[] = [];
  for (const action of actions) {
    const prior = await prisma.deliverySyncRecord.findUnique({ where: { riderId_clientMutationId: { riderId, clientMutationId: action.clientMutationId } } });
    if (prior) {
      const d = await prisma.delivery.findUnique({ where: { id: prior.deliveryId } });
      results.push({ clientMutationId: action.clientMutationId, status: 'DUPLICATE', message: `Already processed (${prior.status})`, deliveryStatus: d?.status });
      continue;
    }
    const delivery = await prisma.delivery.findUnique({ where: { id: action.deliveryId } });
    if (!delivery || delivery.riderId !== riderId) {
      results.push({ clientMutationId: action.clientMutationId, status: 'REJECTED', code: 'NOT_ASSIGNED', message: 'Stop is not on your route' });
      continue;
    }
    const record = (status: 'APPLIED' | 'DUPLICATE' | 'REJECTED' | 'CONFLICT', message: string | null, tx: Prisma.TransactionClient | typeof prisma = prisma) =>
      tx.deliverySyncRecord.create({
        data: {
          riderId,
          deviceId,
          clientMutationId: action.clientMutationId,
          deliveryId: action.deliveryId,
          action: action.action === 'DELIVERED' ? 'MARK_DELIVERED' : 'MARK_FAILED',
          payload: { reason: action.reason ?? null, shiftId: shift.id, deviceRecordedAt: action.deviceRecordedAt.toISOString() },
          clientRecordedAt: action.deviceRecordedAt,
          status,
          resultMessage: message?.slice(0, 500),
        },
      });

    const evidence = verifyOfflineEvidence({ shift, riderId, deliveryDate: fromDbDate(delivery.deliveryDate), deviceRecordedAt: action.deviceRecordedAt, receivedAt: now });
    if (!evidence.ok) {
      await record('REJECTED', `${evidence.code}: ${evidence.reason}`);
      results.push({ clientMutationId: action.clientMutationId, status: 'REJECTED', code: evidence.code, message: evidence.reason, deliveryStatus: delivery.status });
      continue;
    }
    try {
      const outcome = await prisma.$transaction(async (tx) => {
        const r = await recordOutcome(tx, {
          deliveryId: action.deliveryId,
          outcome: action.action,
          reason: action.reason,
          source: 'OFFLINE_SYNC',
          actorUserId: userId,
          riderId,
          occurredAt: evidence.occurredAt,
          proof: action.proof,
          allowOverrideMissedWindow: true,
          note: `Offline action verified at ${evidence.occurredAt.toISOString()} (synced ${now.toISOString()})`,
        });
        await record(r.status === 'APPLIED' ? 'APPLIED' : 'DUPLICATE', `verifiedOccurredAt=${evidence.occurredAt.toISOString()}`, tx);
        return r;
      });
      results.push({
        clientMutationId: action.clientMutationId,
        status: outcome.status,
        deliveryStatus: outcome.deliveryStatus,
        verifiedOccurredAt: evidence.occurredAt.toISOString(),
      });
    } catch (e) {
      const err = e as AppError;
      await record('CONFLICT', err.message);
      const fresh = await prisma.delivery.findUnique({ where: { id: action.deliveryId } });
      results.push({ clientMutationId: action.clientMutationId, status: 'CONFLICT', code: err.code ?? 'ERROR', message: err.message, deliveryStatus: fresh?.status });
    }
  }
  return { serverTime: now.toISOString(), results };
}

export const tomorrowOf = (now = new Date()) => addDays(istDate(now), 1);
