import { Prisma, type Offer } from '@prisma/client';
import { prisma } from '../../database/prisma';
import type { OfferRule, OfferUsage } from './offer.engine';

type Db = Prisma.TransactionClient | typeof prisma;

export function toRule(o: Offer): OfferRule {
  return {
    id: o.id,
    code: o.code,
    title: o.title,
    type: o.type,
    value: Number(o.value),
    maxDiscountAmount: o.maxDiscountAmount === null ? null : Number(o.maxDiscountAmount),
    minTransactionAmount: o.minTransactionAmount === null ? null : Number(o.minTransactionAmount),
    validFrom: o.validFrom,
    validUntil: o.validUntil,
    perCustomerLimit: o.perCustomerLimit,
    totalRedemptionLimit: o.totalRedemptionLimit,
    isActive: o.isActive,
    eligibility: o.eligibility,
    productCategory: o.productCategory,
  };
}

export async function usageFor(db: Db, offerId: string, customerId: string): Promise<OfferUsage> {
  const [customerUses, totalUses, prior] = await Promise.all([
    db.offerRedemption.count({ where: { offerId, customerId } }),
    db.offerRedemption.count({ where: { offerId } }),
    db.delivery.count({ where: { customerId, status: 'DELIVERED' } }),
  ]);
  return { customerUses, totalUses, hasPriorDeliveries: prior > 0 };
}
