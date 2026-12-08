/**
 * Pure offer evaluation. The server is the only place offers are evaluated;
 * clients receive the result for display but never send benefit amounts.
 */
export interface OfferRule {
  id: string;
  code: string;
  title: string;
  type: 'PERCENT_DISCOUNT' | 'FLAT_DISCOUNT' | 'WALLET_CASHBACK' | 'RECHARGE_BONUS' | 'INTRO_PRICE';
  value: number;
  maxDiscountAmount: number | null;
  minTransactionAmount: number | null;
  validFrom: Date;
  validUntil: Date;
  perCustomerLimit: number;
  totalRedemptionLimit: number | null;
  isActive: boolean;
  eligibility: 'ALL_CUSTOMERS' | 'NEW_CUSTOMERS';
  productCategory: string | null;
}

export interface OfferUsage {
  customerUses: number;
  totalUses: number;
  /** Customer had a delivered order before ever using this offer. */
  hasPriorDeliveries: boolean;
}

export interface Evaluation {
  eligible: boolean;
  reason: string | null;
  benefit: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Status checks common to every offer type. */
export function checkCommon(offer: OfferRule, now: Date, usage: OfferUsage): string | null {
  if (!offer.isActive) return 'This offer is switched off';
  if (now < offer.validFrom) return `Starts on ${offer.validFrom.toISOString().slice(0, 10)}`;
  if (now >= offer.validUntil) return 'This offer has expired';
  if (usage.customerUses >= offer.perCustomerLimit) return 'You have already used this offer the maximum number of times';
  if (offer.totalRedemptionLimit !== null && usage.totalUses >= offer.totalRedemptionLimit) return 'This offer is fully redeemed';
  if (offer.eligibility === 'NEW_CUSTOMERS' && usage.customerUses === 0 && usage.hasPriorDeliveries) return 'Only for new customers';
  return null;
}

export const isRechargeOffer = (o: Pick<OfferRule, 'type'>) => o.type === 'RECHARGE_BONUS' || o.type === 'WALLET_CASHBACK';

/** Benefit of a recharge offer for a given recharge amount (INR). */
export function evaluateRechargeOffer(offer: OfferRule, amount: number, now: Date, usage: OfferUsage): Evaluation {
  if (!isRechargeOffer(offer)) return { eligible: false, reason: 'Not a recharge offer', benefit: 0 };
  const common = checkCommon(offer, now, usage);
  if (common) return { eligible: false, reason: common, benefit: 0 };
  if (offer.minTransactionAmount !== null && amount < offer.minTransactionAmount) {
    return { eligible: false, reason: `Recharge ₹${offer.minTransactionAmount} or more to unlock`, benefit: 0 };
  }
  let benefit = offer.type === 'RECHARGE_BONUS' ? offer.value : (amount * offer.value) / 100;
  if (offer.maxDiscountAmount !== null) benefit = Math.min(benefit, offer.maxDiscountAmount);
  benefit = round2(Math.max(0, benefit));
  return { eligible: benefit > 0, reason: benefit > 0 ? null : 'No benefit for this amount', benefit };
}

export interface ChargeLine {
  category: string;
  unitPrice: number;
  quantity: number;
}

/**
 * Intro-price offer (e.g. "first 7 days of milk at ₹1"): matching lines are
 * charged `value` per unit. Each delivered day consumes one use.
 */
export function evaluateIntroPrice(offer: OfferRule, lines: ChargeLine[], now: Date, usage: OfferUsage): Evaluation {
  if (offer.type !== 'INTRO_PRICE') return { eligible: false, reason: 'Not an intro-price offer', benefit: 0 };
  const common = checkCommon(offer, now, usage);
  if (common) return { eligible: false, reason: common, benefit: 0 };
  const matching = lines.filter((l) => !offer.productCategory || l.category.toLowerCase() === offer.productCategory.toLowerCase());
  const savings = matching.reduce((s, l) => s + Math.max(0, l.unitPrice - offer.value) * l.quantity, 0);
  let benefit = savings;
  if (offer.maxDiscountAmount !== null) benefit = Math.min(benefit, offer.maxDiscountAmount);
  benefit = round2(benefit);
  return { eligible: benefit > 0, reason: benefit > 0 ? null : 'No eligible items in this delivery', benefit };
}
