import { describe, expect, it } from 'vitest';
import { evaluateIntroPrice, evaluateRechargeOffer, OfferRule } from '../../src/modules/offers/offer.engine';

const now = new Date('2026-12-08T10:00:00Z');
const bonus: OfferRule = {
  id: 'o1', code: 'RECHARGE100', title: '₹100 on ₹2000', type: 'RECHARGE_BONUS', value: 100, maxDiscountAmount: null,
  minTransactionAmount: 2000, validFrom: new Date('2026-12-01T00:00:00Z'), validUntil: new Date('2026-12-31T00:00:00Z'),
  perCustomerLimit: 1, totalRedemptionLimit: null, isActive: true, eligibility: 'ALL_CUSTOMERS', productCategory: null,
};
const fresh = { customerUses: 0, totalUses: 0, hasPriorDeliveries: false };

describe('recharge bonus offer', () => {
  it('₹1,999 is below the minimum; ₹2,000 earns exactly ₹100', () => {
    expect(evaluateRechargeOffer(bonus, 1999, now, fresh)).toMatchObject({ eligible: false, benefit: 0 });
    expect(evaluateRechargeOffer(bonus, 2000, now, fresh)).toMatchObject({ eligible: true, benefit: 100 });
    expect(evaluateRechargeOffer(bonus, 5000, now, fresh).benefit).toBe(100);
  });
  it('enforces the per-customer usage limit', () => {
    const r = evaluateRechargeOffer(bonus, 2000, now, { ...fresh, customerUses: 1 });
    expect(r.eligible).toBe(false);
    expect(r.reason).toMatch(/already used/);
  });
  it('enforces the total redemption limit', () => {
    expect(evaluateRechargeOffer({ ...bonus, totalRedemptionLimit: 50 }, 2000, now, { ...fresh, totalUses: 50 }).eligible).toBe(false);
    expect(evaluateRechargeOffer({ ...bonus, totalRedemptionLimit: 50 }, 2000, now, { ...fresh, totalUses: 49 }).eligible).toBe(true);
  });
  it('respects the schedule window (start inclusive, end exclusive) and the on/off switch', () => {
    expect(evaluateRechargeOffer(bonus, 2000, new Date('2026-11-30T23:59:59Z'), fresh).eligible).toBe(false);
    expect(evaluateRechargeOffer(bonus, 2000, new Date('2026-12-01T00:00:00Z'), fresh).eligible).toBe(true);
    expect(evaluateRechargeOffer(bonus, 2000, new Date('2026-12-31T00:00:00Z'), fresh).eligible).toBe(false);
    expect(evaluateRechargeOffer({ ...bonus, isActive: false }, 2000, now, fresh).eligible).toBe(false);
  });
  it('percentage cashback is capped', () => {
    const cb: OfferRule = { ...bonus, type: 'WALLET_CASHBACK', value: 5, maxDiscountAmount: 150, minTransactionAmount: 1000, perCustomerLimit: 3 };
    expect(evaluateRechargeOffer(cb, 1000, now, fresh).benefit).toBe(50);
    expect(evaluateRechargeOffer(cb, 10000, now, fresh).benefit).toBe(150);
    expect(evaluateRechargeOffer(cb, 2000, now, { ...fresh, customerUses: 2 }).eligible).toBe(true);
    expect(evaluateRechargeOffer(cb, 2000, now, { ...fresh, customerUses: 3 }).eligible).toBe(false);
  });
});

describe('intro price offer (first 7 days of milk at ₹1)', () => {
  const intro: OfferRule = { ...bonus, type: 'INTRO_PRICE', value: 1, minTransactionAmount: null, perCustomerLimit: 7, eligibility: 'NEW_CUSTOMERS', productCategory: 'Milk' };
  const lines = [{ category: 'Milk', unitPrice: 28, quantity: 2 }, { category: 'Curd', unitPrice: 45, quantity: 1 }];
  it('saves (price − ₹1) × qty on milk only', () => {
    expect(evaluateIntroPrice(intro, lines, now, fresh)).toMatchObject({ eligible: true, benefit: 54 });
  });
  it('day 7 still applies, day 8 does not', () => {
    expect(evaluateIntroPrice(intro, lines, now, { customerUses: 6, totalUses: 6, hasPriorDeliveries: true }).eligible).toBe(true);
    expect(evaluateIntroPrice(intro, lines, now, { customerUses: 7, totalUses: 7, hasPriorDeliveries: true }).eligible).toBe(false);
  });
  it('existing customers (deliveries before first use) are not eligible', () => {
    expect(evaluateIntroPrice(intro, lines, now, { customerUses: 0, totalUses: 0, hasPriorDeliveries: true }).eligible).toBe(false);
  });
  it('no benefit when there are no matching items', () => {
    expect(evaluateIntroPrice(intro, [lines[1]], now, fresh).eligible).toBe(false);
  });
});
