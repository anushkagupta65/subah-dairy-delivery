import { Prisma } from '@prisma/client';
import { fromDbDate, istDate } from '../../utils/time';
import { postLedgerEntry } from '../wallet/wallet.service';

type Tx = Prisma.TransactionClient;

export interface StreakDay {
  date: string;
  status: 'DELIVERED' | 'FAILED' | 'SKIPPED' | string;
  failureReason: string | null;
}

/**
 * Pure streak rule. Walks back from the most recent delivery:
 *  - DELIVERED (and no failed payment that day) extends the streak;
 *  - SKIPPED / paused days are neutral (vacation never breaks a streak but
 *    doesn't extend it either);
 *  - Not delivered because of the rider (missed window) is neutral — the
 *    customer is not punished for our failure;
 *  - Not delivered for a customer-side reason, or a failed payment, breaks it.
 */
export function computeStreak(daysDesc: StreakDay[], failedPaymentDates: Set<string>): number {
  let streak = 0;
  for (const d of daysDesc) {
    if (d.status === 'SKIPPED' || d.status === 'CANCELLED') continue;
    if (d.status === 'FAILED') {
      if (d.failureReason === 'MISSED_DELIVERY_WINDOW') continue;
      break;
    }
    if (d.status === 'DELIVERED') {
      if (failedPaymentDates.has(d.date)) break;
      streak++;
      continue;
    }
    // SCHEDULED/OUT_FOR_DELIVERY: today's outcome not known yet — neutral.
  }
  return streak;
}

export async function recomputeStreak(tx: Tx, customerId: string, at?: Date) {
  const deliveries = await tx.delivery.findMany({
    where: { customerId },
    orderBy: { deliveryDate: 'desc' },
    take: 400,
    select: { deliveryDate: true, status: true, failureReason: true },
  });
  const failedPayments = await tx.payment.findMany({ where: { customerId, status: 'FAILED' }, select: { createdAt: true } });
  const current = computeStreak(
    deliveries.map((d) => ({ date: fromDbDate(d.deliveryDate), status: d.status, failureReason: d.failureReason })),
    new Set(failedPayments.map((p) => istDate(p.createdAt))),
  );
  const lastDelivered = deliveries.find((d) => d.status === 'DELIVERED');
  const existing = await tx.customerStreak.upsert({ where: { customerId }, create: { customerId }, update: {} });
  await tx.customerStreak.update({
    where: { customerId },
    data: {
      currentStreak: current,
      longestStreak: Math.max(existing.longestStreak, current),
      lastQualifyingDate: lastDelivered?.deliveryDate ?? null,
    },
  });
  await awardMilestones(tx, customerId, current, at);
  return current;
}

/** Each milestone is awarded at most once per customer, ever. */
export async function awardMilestones(tx: Tx, customerId: string, streak: number, at?: Date) {
  const rewards = await tx.reward.findMany({
    where: { isActive: true, type: 'STREAK_MILESTONE', streakThreshold: { lte: streak } },
  });
  const awarded = [];
  for (const reward of rewards) {
    const key = `streak-milestone:${customerId}:${reward.code}`;
    const already = await tx.rewardTransaction.findUnique({ where: { idempotencyKey: key } });
    if (already) continue;
    let walletTransactionId: string | undefined;
    if (reward.walletCredit && reward.walletCredit.gt(0)) {
      const entry = await postLedgerEntry(tx, {
        customerId,
        type: 'CREDIT',
        category: 'REWARD_REDEMPTION',
        amount: reward.walletCredit,
        description: `Streak reward: ${reward.name}`,
        idempotencyKey: `reward:${key}`,
        at,
      });
      walletTransactionId = entry.transaction.id;
    }
    await tx.rewardTransaction.create({
      data: { customerId, rewardId: reward.id, type: 'EARNED', points: reward.points, idempotencyKey: key, walletTransactionId, note: reward.name, ...(at ? { createdAt: at } : {}) },
    });
    await tx.customerStreak.update({ where: { customerId }, data: { rewardPointsBalance: { increment: reward.points } } });
    awarded.push(reward.code);
  }
  return awarded;
}
