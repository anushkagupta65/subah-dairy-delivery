import { DeliveryEventSource, Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { conflict, notFound, badRequest } from '../../utils/http';
import { money } from '../../utils/money';
import { BusinessDate, fromDbDate, isRiderLockedOut, prettyDate, toDbDate } from '../../utils/time';
import { evaluateIntroPrice } from '../offers/offer.engine';
import { toRule, usageFor } from '../offers/offers.repository';
import { getConfig } from '../settings/settings.service';
import { recomputeStreak } from '../streaks/streak.service';
import { postLedgerEntry } from '../wallet/wallet.service';

type Tx = Prisma.TransactionClient;

export const NOT_DELIVERED_REASONS = ['CUSTOMER_UNAVAILABLE', 'GATE_LOCKED', 'ADDRESS_NOT_FOUND'] as const;
export type NotDeliveredReason = (typeof NOT_DELIVERED_REASONS)[number];

export interface ProofInput {
  clientProofId: string;
  capturedAt: Date;
  latitude?: number | null;
  longitude?: number | null;
  photoBase64?: string | null;
  photoMime?: string | null;
}

export interface OutcomeInput {
  deliveryId: string;
  outcome: 'DELIVERED' | 'NOT_DELIVERED';
  reason?: NotDeliveredReason;
  source: DeliveryEventSource;
  actorUserId?: string;
  riderId?: string;
  /** Server-trusted time the action happened (server clock or verified evidence). */
  occurredAt: Date;
  proof?: ProofInput;
  /** Offline sync with verified evidence may overturn the automatic missed-window failure. */
  allowOverrideMissedWindow?: boolean;
  note?: string;
  /** Seed/backfill only: timestamp for the ledger entry. */
  ledgerAt?: Date;
}

export type OutcomeResult = { status: 'APPLIED' | 'DUPLICATE'; deliveryStatus: string; chargedAmount: number | null };

/**
 * Charges a delivered order exactly once. The ledger idempotency key
 * `delivery:<id>` plus the unique Delivery.chargeTransactionId make a second
 * charge impossible even if this is called twice concurrently.
 */
export async function chargeDelivery(tx: Tx, deliveryId: string, now: Date, ledgerAt?: Date) {
  const delivery = await tx.delivery.findUniqueOrThrow({
    where: { id: deliveryId },
    include: { items: { include: { product: { select: { category: true } } } } },
  });
  if (delivery.chargeTransactionId) return { duplicate: true, amount: null };
  const total = money(delivery.totalAmount);
  if (total.lte(0)) return { duplicate: false, amount: 0 };

  // Intro-price offer (e.g. first 7 days of milk at ₹1) — evaluated server-side only.
  let savings = 0;
  let appliedOffer: { id: string; title: string } | null = null;
  const introOffers = await tx.offer.findMany({ where: { type: 'INTRO_PRICE', isActive: true }, orderBy: { createdAt: 'asc' } });
  for (const offer of introOffers) {
    const usage = await usageFor(tx, offer.id, delivery.customerId);
    const lines = delivery.items.map((i) => ({ category: i.product.category, unitPrice: Number(i.unitPrice), quantity: i.quantity }));
    const evaluation = evaluateIntroPrice(toRule(offer), lines, now, usage);
    if (evaluation.eligible) {
      savings = evaluation.benefit;
      appliedOffer = { id: offer.id, title: offer.title };
      break;
    }
  }
  const amount = total.minus(savings);
  const itemsText = delivery.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ');
  const entry = await postLedgerEntry(tx, {
    customerId: delivery.customerId,
    type: 'DEBIT',
    category: 'DELIVERY_CHARGE',
    amount,
    description: `Delivery ${prettyDate(fromDbDate(delivery.deliveryDate))}: ${itemsText}${appliedOffer ? ` · ${appliedOffer.title} saved ₹${savings.toFixed(2)}` : ''}`,
    idempotencyKey: `delivery:${delivery.id}`,
    at: ledgerAt,
  });
  if (entry.duplicate) return { duplicate: true, amount: null };
  await tx.delivery.update({ where: { id: delivery.id }, data: { chargeTransactionId: entry.transaction.id } });
  if (appliedOffer) {
    await tx.offerRedemption.create({
      data: { offerId: appliedOffer.id, customerId: delivery.customerId, walletTransactionId: entry.transaction.id, benefitAmount: savings },
    });
  }
  return { duplicate: false, amount: Number(amount) };
}

export async function recordOutcome(tx: Tx, input: OutcomeInput): Promise<OutcomeResult> {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM deliveries WHERE id = ${input.deliveryId}::uuid FOR UPDATE`;
  if (!rows[0]) throw notFound('Delivery');
  const delivery = await tx.delivery.findUniqueOrThrow({ where: { id: input.deliveryId } });
  if (input.riderId && delivery.riderId !== input.riderId) throw conflict('This stop is not on your route', 'NOT_ASSIGNED');

  const target = input.outcome === 'DELIVERED' ? 'DELIVERED' : 'FAILED';
  if (delivery.status === target && (target === 'DELIVERED' || delivery.failureReason === (input.reason ?? null))) {
    return { status: 'DUPLICATE', deliveryStatus: delivery.status, chargedAmount: null };
  }
  const isOpen = delivery.status === 'SCHEDULED' || delivery.status === 'OUT_FOR_DELIVERY';
  const isMissedWindow = delivery.status === 'FAILED' && delivery.failureReason === 'MISSED_DELIVERY_WINDOW';
  if (!isOpen && !(isMissedWindow && input.allowOverrideMissedWindow)) {
    throw conflict(`Stop is already ${delivery.status === 'FAILED' ? 'marked Not Delivered' : delivery.status.toLowerCase()}`, 'ALREADY_FINAL', {
      deliveryStatus: delivery.status,
      failureReason: delivery.failureReason,
    });
  }
  if (target === 'FAILED' && !input.reason) throw badRequest('A reason is required for Not Delivered', 'REASON_REQUIRED');
  if (target === 'DELIVERED' && input.source !== 'ADMIN' && !input.proof) throw badRequest('Proof of delivery is required', 'PROOF_REQUIRED');

  await tx.delivery.update({
    where: { id: delivery.id },
    data: {
      status: target,
      failureReason: target === 'FAILED' ? input.reason : null,
      completedAt: input.occurredAt,
      notes: input.note,
      version: { increment: 1 },
    },
  });
  await tx.deliveryEvent.create({
    data: {
      deliveryId: delivery.id,
      fromStatus: delivery.status,
      toStatus: target,
      source: input.source,
      actorId: input.actorUserId,
      note: input.note ?? (target === 'FAILED' ? input.reason : null),
      occurredAt: input.occurredAt,
    },
  });

  if (input.proof && input.riderId) {
    const p = input.proof;
    const existingProof = await tx.deliveryProof.findUnique({ where: { clientProofId: p.clientProofId } });
    if (!existingProof) {
      await tx.deliveryProof.create({
        data: {
          deliveryId: delivery.id,
          riderId: input.riderId,
          type: p.photoBase64 ? 'PHOTO' : 'GPS',
          latitude: p.latitude ?? null,
          longitude: p.longitude ?? null,
          capturedAt: p.capturedAt,
          clientProofId: p.clientProofId,
          photoData: p.photoBase64 ? Buffer.from(p.photoBase64, 'base64') : null,
          photoMime: p.photoBase64 ? (p.photoMime ?? 'image/jpeg') : null,
        },
      });
    }
  }

  let chargedAmount: number | null = null;
  const addonItemIds = (await tx.deliveryItem.findMany({ where: { deliveryId: delivery.id, addonOrderItemId: { not: null } } })).map(
    (i) => i.addonOrderItemId!,
  );
  if (target === 'DELIVERED') {
    const charge = await chargeDelivery(tx, delivery.id, input.occurredAt, input.ledgerAt);
    chargedAmount = charge.amount;
  }
  // Not delivered → no charge. Nothing was debited, so nothing to refund.
  if (addonItemIds.length) {
    await tx.addonOrder.updateMany({
      where: { items: { some: { id: { in: addonItemIds } } } },
      data: { status: target === 'DELIVERED' ? 'FULFILLED' : 'FAILED' },
    });
  }
  await recomputeStreak(tx, delivery.customerId, input.ledgerAt ? new Date(input.ledgerAt.getTime() + 1000) : undefined);
  return { status: 'APPLIED', deliveryStatus: target, chargedAmount };
}

/**
 * Strict rider lockout: at the configured time (default 07:00 IST) every stop
 * still open for that date becomes Not Delivered / missed delivery window.
 * No charge is made. Runs from the ticker and lazily before any rider read.
 */
export async function applyLockout(date: BusinessDate, now = new Date()) {
  const config = await getConfig(prisma, now);
  if (!isRiderLockedOut(date, now, config.lockoutMinutes)) return { applied: false, count: 0 };
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'lockout:' + date}))`;
    const open = await tx.delivery.findMany({
      where: { deliveryDate: toDbDate(date), status: { in: ['SCHEDULED', 'OUT_FOR_DELIVERY'] } },
      select: { id: true, status: true, customerId: true },
    });
    for (const d of open) {
      await tx.delivery.update({
        where: { id: d.id },
        data: { status: 'FAILED', failureReason: 'MISSED_DELIVERY_WINDOW', lockedAt: now, completedAt: now, version: { increment: 1 } },
      });
      await tx.deliveryEvent.create({
        data: { deliveryId: d.id, fromStatus: d.status, toStatus: 'FAILED', source: 'SYSTEM', note: 'missed delivery window', occurredAt: now },
      });
    }
    await tx.deliveryManifest.updateMany({ where: { deliveryDate: toDbDate(date), lockoutAppliedAt: null }, data: { lockoutAppliedAt: now } });
    return { applied: true, count: open.length };
  });
}

export async function recordOutcomeTx(input: OutcomeInput) {
  return prisma.$transaction((tx) => recordOutcome(tx, input), { timeout: 20_000 });
}
