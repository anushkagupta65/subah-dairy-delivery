import { Prisma, WalletTransactionCategory, WalletTransactionType } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { badRequest, notFound } from '../../utils/http';
import { money } from '../../utils/money';

type Tx = Prisma.TransactionClient;

export interface LedgerEntryInput {
  customerId: string;
  type: WalletTransactionType;
  category: WalletTransactionCategory;
  amount: Prisma.Decimal.Value;
  description: string;
  /** Deterministic business key, e.g. `delivery:<id>`. Applied at most once. */
  idempotencyKey: string;
  paymentId?: string;
  createdById?: string;
  /** Refuse a debit that would take the balance below zero. */
  disallowNegative?: boolean;
  /** Override the entry timestamp (seed/backfill only). */
  at?: Date;
}

export interface LedgerResult {
  transaction: Prisma.WalletTransactionGetPayload<object>;
  duplicate: boolean;
}

/**
 * The only way money moves. Must run inside a DB transaction:
 *  1. lock the wallet row (SELECT … FOR UPDATE) so concurrent writers serialize;
 *  2. return the existing entry if this idempotency key was already applied;
 *  3. insert the immutable ledger row and update the cached balance.
 * The unique index on idempotencyKey is the final guard against double posting.
 */
export async function postLedgerEntry(tx: Tx, input: LedgerEntryInput): Promise<LedgerResult> {
  const amount = money(input.amount);
  if (amount.lte(0)) throw badRequest('Amount must be positive', 'INVALID_AMOUNT');

  const wallets = await tx.$queryRaw<{ id: string; balance: Prisma.Decimal }[]>`
    SELECT id, balance FROM wallets WHERE "customerId" = ${input.customerId}::uuid FOR UPDATE`;
  const wallet = wallets[0];
  if (!wallet) throw notFound('Wallet');

  const existing = await tx.walletTransaction.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
  if (existing) return { transaction: existing, duplicate: true };

  const before = money(wallet.balance);
  const after = input.type === 'CREDIT' ? before.plus(amount) : before.minus(amount);
  if (input.disallowNegative && after.lt(0)) {
    throw badRequest(`Insufficient wallet balance (₹${before.toFixed(2)})`, 'INSUFFICIENT_BALANCE');
  }

  const transaction = await tx.walletTransaction.create({
    data: {
      walletId: wallet.id,
      type: input.type,
      category: input.category,
      amount,
      balanceBefore: before,
      balanceAfter: after,
      description: input.description.slice(0, 300),
      idempotencyKey: input.idempotencyKey,
      paymentId: input.paymentId,
      createdById: input.createdById,
      ...(input.at ? { createdAt: input.at } : {}),
    },
  });
  await tx.wallet.update({ where: { id: wallet.id }, data: { balance: after, version: { increment: 1 } } });
  return { transaction, duplicate: false };
}

/** Admin manual credit/debit: requires a reason and writes an audit record. */
export async function adminAdjust(input: {
  adminId: string;
  customerId: string;
  type: WalletTransactionType;
  amount: number;
  reason: string;
  idempotencyKey: string;
}) {
  return prisma.$transaction(async (tx) => {
    const result = await postLedgerEntry(tx, {
      customerId: input.customerId,
      type: input.type,
      category: input.type === 'CREDIT' ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT',
      amount: input.amount,
      description: `${input.type === 'CREDIT' ? 'Manual credit' : 'Manual debit'}: ${input.reason}`,
      idempotencyKey: `admin-adjust:${input.idempotencyKey}`,
      createdById: input.adminId,
    });
    if (!result.duplicate) {
      await tx.walletAdjustment.create({
        data: {
          customerId: input.customerId,
          adminId: input.adminId,
          walletTransactionId: result.transaction.id,
          type: input.type,
          amount: money(input.amount),
          reason: input.reason,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: input.adminId,
          action: `WALLET_${input.type}`,
          entityType: 'Wallet',
          entityId: input.customerId,
          after: { amount: input.amount, reason: input.reason, transactionId: result.transaction.id },
        },
      });
    }
    return result;
  });
}

/** Expected daily spend across active subscriptions (for the low-balance warning). */
export async function dailySubscriptionSpend(customerId: string): Promise<number> {
  const subs = await prisma.subscription.findMany({
    where: { customerId, status: { not: 'CANCELLED' } },
    include: { product: true, weekdays: true },
  });
  let perWeek = 0;
  for (const s of subs) {
    const perDelivery = Number(s.product.unitPrice) * s.quantity;
    const deliveriesPerWeek = s.frequency === 'DAILY' ? 7 : s.frequency === 'ALTERNATE_DAYS' ? 3.5 : s.weekdays.length;
    perWeek += perDelivery * deliveriesPerWeek;
  }
  return Math.round((perWeek / 7) * 100) / 100;
}

export async function walletSummary(customerId: string) {
  const wallet = await prisma.wallet.findUniqueOrThrow({ where: { customerId } });
  const daily = await dailySubscriptionSpend(customerId);
  const balance = Number(wallet.balance);
  const daysCovered = daily > 0 ? Math.floor((balance / daily) * 10) / 10 : null;
  return {
    balance,
    currency: wallet.currency,
    dailySpend: daily,
    daysCovered,
    lowBalance: daily > 0 && balance < daily * 2,
    lowBalanceMessage:
      daily > 0 && balance < daily * 2
        ? `Your balance covers less than 2 days of deliveries (₹${daily.toFixed(0)}/day). Recharge to avoid interruptions.`
        : null,
  };
}

export async function listTransactions(customerId: string, take = 50, cursor?: string) {
  const wallet = await prisma.wallet.findUniqueOrThrow({ where: { customerId } });
  const rows = await prisma.walletTransaction.findMany({
    where: { walletId: wallet.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: take + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    include: {
      delivery: { select: { id: true, deliveryDate: true } },
      payment: { select: { id: true, providerPaymentId: true } },
      offerRedemption: { select: { offer: { select: { code: true, title: true } } } },
    },
  });
  const hasMore = rows.length > take;
  return {
    items: rows.slice(0, take).map((t) => ({
      id: t.id,
      type: t.type,
      category: t.category,
      amount: Number(t.amount),
      balanceAfter: Number(t.balanceAfter),
      description: t.description,
      reference: t.idempotencyKey,
      createdAt: t.createdAt,
      deliveryId: t.delivery?.id ?? null,
      deliveryDate: t.delivery?.deliveryDate.toISOString().slice(0, 10) ?? null,
      paymentId: t.payment?.id ?? null,
      providerPaymentId: t.payment?.providerPaymentId ?? null,
      offer: t.offerRedemption?.offer ?? null,
    })),
    nextCursor: hasMore ? rows[take - 1].id : null,
  };
}
