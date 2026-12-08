import { prisma } from '../../database/prisma';
import { evaluateIntroPrice, evaluateRechargeOffer, isRechargeOffer } from './offer.engine';
import { toRule, usageFor } from './offers.repository';

/** Offers visible to a consumer, with server-computed eligibility and savings. */
export async function offersForCustomer(customerId: string, rechargeAmount?: number, now = new Date()) {
  const offers = await prisma.offer.findMany({
    where: { isActive: true, validUntil: { gt: now } },
    orderBy: { createdAt: 'asc' },
  });
  const result = [];
  for (const o of offers) {
    const rule = toRule(o);
    const usage = await usageFor(prisma, o.id, customerId);
    let eligible: boolean;
    let reason: string | null;
    let benefitPreview: number | null = null;
    if (isRechargeOffer(rule)) {
      const amount = rechargeAmount ?? rule.minTransactionAmount ?? 0;
      const ev = evaluateRechargeOffer(rule, amount, now, usage);
      eligible = ev.eligible;
      reason = ev.reason;
      benefitPreview = ev.benefit || null;
      if (!ev.eligible && rechargeAmount === undefined && rule.minTransactionAmount) {
        const atMin = evaluateRechargeOffer(rule, rule.minTransactionAmount, now, usage);
        benefitPreview = atMin.benefit || null;
      }
      // Shown as "Save up to …": without a specific amount, a capped percentage
      // cashback is worth up to its cap, not the value at the minimum recharge.
      if (rechargeAmount === undefined && rule.type === 'WALLET_CASHBACK' && rule.maxDiscountAmount) benefitPreview = rule.maxDiscountAmount;
    } else {
      // Intro price: preview savings on one unit of the matching category.
      const sample = await prisma.product.findFirst({ where: { isActive: true, ...(rule.productCategory ? { category: rule.productCategory } : {}) }, orderBy: { sortOrder: 'asc' } });
      const ev = evaluateIntroPrice(rule, sample ? [{ category: sample.category, unitPrice: Number(sample.unitPrice), quantity: 1 }] : [], now, usage);
      eligible = ev.eligible;
      reason = ev.reason;
      benefitPreview = ev.benefit ? Math.round(ev.benefit * Math.max(0, rule.perCustomerLimit - usage.customerUses) * 100) / 100 : null;
    }
    result.push({
      id: o.id,
      code: o.code,
      title: o.title,
      description: o.description,
      type: o.type,
      value: Number(o.value),
      minTransactionAmount: rule.minTransactionAmount,
      maxDiscountAmount: rule.maxDiscountAmount,
      validFrom: o.validFrom,
      validUntil: o.validUntil,
      perCustomerLimit: o.perCustomerLimit,
      usedCount: usage.customerUses,
      remainingUses: Math.max(0, o.perCustomerLimit - usage.customerUses),
      eligibility: o.eligibility,
      eligible,
      ineligibleReason: reason,
      estimatedSavings: benefitPreview,
      appliesTo: isRechargeOffer(rule) ? 'RECHARGE' : 'DELIVERY',
      startsInFuture: o.validFrom > now,
    });
  }
  return result;
}

export async function offerStats() {
  const offers = await prisma.offer.findMany({ orderBy: { createdAt: 'desc' } });
  const grouped = await prisma.offerRedemption.groupBy({ by: ['offerId'], _sum: { benefitAmount: true }, _count: { _all: true } });
  const customers = await prisma.offerRedemption.groupBy({ by: ['offerId', 'customerId'] });
  return offers.map((o) => {
    const g = grouped.find((x) => x.offerId === o.id);
    return {
      ...o,
      value: Number(o.value),
      maxDiscountAmount: o.maxDiscountAmount === null ? null : Number(o.maxDiscountAmount),
      minTransactionAmount: o.minTransactionAmount === null ? null : Number(o.minTransactionAmount),
      redemptions: g?._count._all ?? 0,
      customersUsed: customers.filter((c) => c.offerId === o.id).length,
      totalBenefit: Number(g?._sum.benefitAmount ?? 0),
    };
  });
}
