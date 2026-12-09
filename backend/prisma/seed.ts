/**
 * Subah seed — realistic but entirely fictional test data.
 * Re-runnable: truncates all domain tables first.
 *
 *   npm run prisma:seed
 *   SEED_LOCKOUT=23:30 npm run prisma:seed   # widen the rider window for demos outside 05:00–07:00
 *   SEED_CUTOFF=23:30  npm run prisma:seed   # keep tomorrow editable for an evening demo (max 23:30)
 */
import { PrismaClient, SubscriptionFrequency, Weekday } from '@prisma/client';
import { addDays, istDate, istInstant, parseHHMM, toDbDate } from '../src/utils/time';
import { syncManifest } from '../src/modules/deliveries/manifest.service';
import { recordOutcome } from '../src/modules/deliveries/delivery.service';
import { postLedgerEntry } from '../src/modules/wallet/wallet.service';
import { recomputeStreak } from '../src/modules/streaks/streak.service';
import { hashPassword } from '../src/utils/password';

const prisma = new PrismaClient();
const HISTORY_DAYS = 8;

const PRODUCTS = [
  { sku: 'MLK-TONED-500', name: 'Toned Milk', category: 'Milk', unitLabel: '500 ml pouch', unitPrice: 28, description: 'Fresh pasteurised toned milk, 3% fat.' },
  { sku: 'MLK-FULL-1L', name: 'Full Cream Milk', category: 'Milk', unitLabel: '1 L bottle', unitPrice: 68, description: 'Creamy full cream milk, 6% fat, glass bottle.' },
  { sku: 'CRD-400', name: 'Fresh Curd', category: 'Curd', unitLabel: '400 g cup', unitPrice: 45, description: 'Thick set curd made every night.' },
  { sku: 'PNR-200', name: 'Malai Paneer', category: 'Paneer', unitLabel: '200 g pack', unitPrice: 90, description: 'Soft paneer from full cream milk.' },
  { sku: 'GHE-500', name: 'Desi Cow Ghee', category: 'Ghee', unitLabel: '500 ml jar', unitPrice: 320, description: 'Slow-cooked, granular desi ghee.' },
  { sku: 'BTR-100', name: 'White Butter', category: 'Butter', unitLabel: '100 g pack', unitPrice: 58, description: 'Unsalted hand-churned butter.', isSubscribable: true },
];

const FIRST = ['Priya', 'Arjun', 'Meera', 'Rahul', 'Ananya', 'Vikram', 'Kavya', 'Rohan', 'Sneha', 'Aditya', 'Divya', 'Karthik', 'Pooja', 'Nikhil', 'Ishita', 'Siddharth', 'Neha', 'Varun', 'Lakshmi', 'Manish'];
const LAST = ['Sharma', 'Iyer', 'Nair', 'Gupta', 'Reddy', 'Menon', 'Rao', 'Kulkarni', 'Pillai', 'Joshi', 'Shetty', 'Das', 'Bhat', 'Verma', 'Kapoor', 'Hegde', 'Mishra', 'Agarwal', 'Krishnan', 'Patel'];
const INSTRUCTIONS = ['Ring the bell', 'Leave at the door', 'Hang the bag on the gate', 'Call on arrival', 'Leave at the door', 'Hand to security'];
const AREAS = [
  { route: 'R1', area: 'Koramangala 5th Block', pincode: '560095', lat: 12.9352, lng: 77.6245 },
  { route: 'R2', area: 'HSR Layout Sector 2', pincode: '560102', lat: 12.9116, lng: 77.6474 },
];

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

async function truncate() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
}

async function main() {
  const now = new Date();
  const today = istDate(now);
  console.log(`Seeding for business date ${today} (IST)…`);
  await truncate();

  const admin = await prisma.user.create({ data: { phone: '+919000000001', fullName: 'Subah Admin', email: 'admin@subah.test', passwordHash: hashPassword(process.env.SEED_ADMIN_PASSWORD || 'SubahDemo@2026'), role: 'ADMIN' } });
  await prisma.deliveryConfiguration.create({
    data: {
      subscriptionCutoffMinutes: process.env.SEED_CUTOFF ? parseHHMM(process.env.SEED_CUTOFF) : 20 * 60,
      deliveryLockMinutes: process.env.SEED_LOCKOUT ? parseHHMM(process.env.SEED_LOCKOUT) : 7 * 60,
      lowBalanceThreshold: 100,
      effectiveFrom: new Date(now.getTime() - 60 * 86_400_000),
      updatedById: admin.id,
    },
  });

  const products = [];
  for (const [i, p] of PRODUCTS.entries()) products.push(await prisma.product.create({ data: { ...p, sortOrder: i + 1 } }));
  const bySku = Object.fromEntries(products.map((p) => [p.sku, p]));

  const riders = [];
  for (const [i, r] of [
    { name: 'Ravi Kumar', phone: '+919000000101', vehicle: 'KA01AB1234' },
    { name: 'Suresh Yadav', phone: '+919000000102', vehicle: 'KA05CD5678' },
  ].entries()) {
    const u = await prisma.user.create({ data: { phone: r.phone, fullName: r.name, role: 'RIDER', riderProfile: { create: { vehicleNumber: r.vehicle } } }, include: { riderProfile: true } });
    riders.push({ ...u.riderProfile!, index: i });
  }
  const routes = [
    await prisma.route.create({ data: { code: 'R1', name: 'Koramangala morning loop', description: '5th–7th Block', defaultRiderId: riders[0].id } }),
    await prisma.route.create({ data: { code: 'R2', name: 'HSR Layout loop', description: 'Sectors 1–3', defaultRiderId: riders[1].id } }),
  ];
  // Explicit dated assignments for today and tomorrow.
  for (const d of [today, addDays(today, 1)]) {
    for (const [i, r] of routes.entries()) {
      await prisma.riderAssignment.create({ data: { routeId: r.id, riderId: riders[i].id, deliveryDate: toDbDate(d), createdById: admin.id } });
    }
  }

  const rewards = [
    { code: 'STREAK_7', name: '7-day streak', description: 'A week of uninterrupted mornings', streakThreshold: 7, points: 70, walletCredit: 25 },
    { code: 'STREAK_30', name: '30-day streak', description: 'A full month with Subah', streakThreshold: 30, points: 300, walletCredit: 100 },
    { code: 'STREAK_90', name: '90-day streak', description: 'Three months of fresh mornings', streakThreshold: 90, points: 900, walletCredit: 300 },
  ];
  for (const r of rewards) await prisma.reward.create({ data: { ...r, type: 'STREAK_MILESTONE' } });

  const rechargeOffer = await prisma.offer.create({
    data: {
      code: 'RECHARGE100',
      title: '₹100 bonus on ₹2,000 recharge',
      description: 'Recharge your wallet with ₹2,000 or more and get ₹100 extra credit instantly.',
      type: 'RECHARGE_BONUS',
      value: 100,
      minTransactionAmount: 2000,
      validFrom: new Date(now.getTime() - 30 * 86_400_000),
      validUntil: new Date(now.getTime() + 60 * 86_400_000),
      perCustomerLimit: 1,
      eligibility: 'ALL_CUSTOMERS',
      createdById: admin.id,
    },
  });
  await prisma.offer.create({
    data: {
      code: 'CASHBACK5',
      title: '5% cashback on recharges',
      description: '5% extra credit (up to ₹150) on recharges of ₹1,000 or more. Up to 3 times.',
      type: 'WALLET_CASHBACK',
      value: 5,
      maxDiscountAmount: 150,
      minTransactionAmount: 1000,
      validFrom: new Date(now.getTime() - 30 * 86_400_000),
      validUntil: new Date(now.getTime() + 45 * 86_400_000),
      perCustomerLimit: 3,
      eligibility: 'ALL_CUSTOMERS',
      createdById: admin.id,
    },
  });

  // ---- Customers ----
  const customers = [];
  for (let i = 0; i < 20; i++) {
    const area = AREAS[i % 2];
    const phone = `+9198000000${String(i + 1).padStart(2, '0')}`;
    const user = await prisma.user.create({ data: { phone, fullName: `${FIRST[i]} ${LAST[i]}`, role: 'CONSUMER', email: `${FIRST[i].toLowerCase()}@example.test` } });
    const profile = await prisma.customerProfile.create({ data: { userId: user.id } });
    await prisma.wallet.create({ data: { customerId: profile.id } });
    await prisma.customerStreak.create({ data: { customerId: profile.id } });
    const address = await prisma.address.create({
      data: {
        customerId: profile.id,
        label: 'Home',
        line1: `Flat ${101 + i * 7}, ${['Sunrise', 'Lakeview', 'Green Meadows', 'Palm Court', 'Silver Oak'][i % 5]} Apartments`,
        line2: `${ordinal((i % 9) + 1)} Cross, ${area.area}`,
        landmark: ['Near BDA complex', 'Opp. park', 'Behind temple', 'Near bakery'][i % 4],
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: area.pincode,
        latitude: area.lat + (i % 10) * 0.0011,
        longitude: area.lng + (i % 7) * 0.0012,
        deliveryInstructions: INSTRUCTIONS[i % INSTRUCTIONS.length],
        isDefault: true,
      },
    });
    const route = routes[i % 2];
    await prisma.routeStop.create({ data: { routeId: route.id, addressId: address.id, sequence: Math.floor(i / 2) + 1 } });

    // Subscriptions: varied frequencies, started a month ago.
    const start = addDays(today, -30);
    const subs: { sku: string; qty: number; freq: SubscriptionFrequency; weekdays?: Weekday[] }[] = [];
    if (i % 4 === 3) subs.push({ sku: 'MLK-FULL-1L', qty: 1, freq: 'ALTERNATE_DAYS' });
    else subs.push({ sku: i % 3 === 0 ? 'MLK-TONED-500' : 'MLK-FULL-1L', qty: i % 3 === 0 ? 2 : 1, freq: 'DAILY' });
    if (i % 5 === 0) subs.push({ sku: 'CRD-400', qty: 1, freq: 'DAILY' });
    if (i % 6 === 1) subs.push({ sku: 'PNR-200', qty: 1, freq: 'CUSTOM_WEEKDAYS', weekdays: ['WEDNESDAY', 'SATURDAY'] });
    if (i % 7 === 2) subs.push({ sku: 'BTR-100', qty: 1, freq: 'CUSTOM_WEEKDAYS', weekdays: ['SUNDAY'] });
    for (const s of subs) {
      await prisma.subscription.create({
        data: {
          customerId: profile.id,
          productId: bySku[s.sku].id,
          addressId: address.id,
          quantity: s.qty,
          frequency: s.freq,
          startDate: toDbDate(start),
          weekdays: s.weekdays ? { create: s.weekdays.map((weekday) => ({ weekday })) } : undefined,
          changes: { create: { changeType: 'CREATED', effectiveDate: toDbDate(start), actorId: user.id, newValue: { quantity: s.qty, frequency: s.freq } } },
        },
      });
    }

    // Opening balance: recorded as a MANUAL payment (seed data, not a Razorpay transaction).
    const opening = i === 5 ? 150 : i === 9 ? 90 : 1500 + (i % 4) * 500;
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { customerId: profile.id } });
    const at = istInstant(addDays(today, -HISTORY_DAYS - 2), 18 * 60 + i);
    const payment = await prisma.payment.create({
      data: { customerId: profile.id, walletId: wallet.id, provider: 'MANUAL', providerOrderId: `seed-opening-${i + 1}`, amount: opening, status: 'SUCCEEDED', succeededAt: at, createdAt: at },
    });
    await prisma.$transaction((tx) =>
      postLedgerEntry(tx, { customerId: profile.id, type: 'CREDIT', category: 'TOP_UP', amount: opening, description: 'Opening wallet balance (seed data)', idempotencyKey: `payment:${payment.id}`, paymentId: payment.id, at }),
    );
    if (i === 2) {
      // A previously used recharge offer, so admin offer stats are non-zero.
      await prisma.$transaction(async (tx) => {
        const bonusAt = new Date(at.getTime() + 60_000);
        const e = await postLedgerEntry(tx, { customerId: profile.id, type: 'CREDIT', category: 'OFFER_CASHBACK', amount: 100, description: `${rechargeOffer.title} (RECHARGE100) on ₹2000 recharge`, idempotencyKey: `offer-bonus:${payment.id}`, at: bonusAt });
        await tx.offerRedemption.create({ data: { offerId: rechargeOffer.id, customerId: profile.id, walletTransactionId: e.transaction.id, benefitAmount: 100, redeemedAt: bonusAt } });
      });
    }
    customers.push({ profile, user, address, index: i });
  }

  // A few historical skips so the calendar shows them.
  const skipFor = async (ci: number, date: string) => {
    const sub = await prisma.subscription.findFirst({ where: { customerId: customers[ci].profile.id } });
    if (sub) await prisma.subscriptionSkip.create({ data: { subscriptionId: sub.id, skipDate: toDbDate(date) } });
  };
  await skipFor(3, addDays(today, -4));
  await skipFor(7, addDays(today, -2));
  await skipFor(11, addDays(today, -6));
  // Vacation pause for one customer spanning the past few days and the next two.
  const vacSub = await prisma.subscription.findFirst({ where: { customerId: customers[13].profile.id } });
  await prisma.subscriptionPause.create({ data: { subscriptionId: vacSub!.id, startDate: toDbDate(addDays(today, -3)), endDate: toDbDate(addDays(today, 2)), reason: 'Out of town', createdById: customers[13].user.id } });

  // ---- 8 days of delivery history, run through the real engine ----
  for (let back = HISTORY_DAYS; back >= 1; back--) {
    const date = addDays(today, -back);
    await syncManifest(date, istInstant(addDays(date, -1), 20 * 60 + 5));
    const rows = await prisma.delivery.findMany({ where: { deliveryDate: toDbDate(date), status: 'SCHEDULED' }, include: { customer: true }, orderBy: { stopSequence: 'asc' } });
    for (const [k, d] of rows.entries()) {
      const ci = customers.findIndex((c) => c.profile.id === d.customerId);
      const occurredAt = istInstant(date, 5 * 60 + 10 + k * 4);
      // Deterministic misses: a few customer-side failures, one rider miss.
      const fail = ci !== 0 && (ci * 7 + back) % 17 === 0 ? 'CUSTOMER_UNAVAILABLE' : ci === 4 && back === 3 ? 'GATE_LOCKED' : null;
      await prisma.$transaction((tx) =>
        recordOutcome(tx, {
          deliveryId: d.id,
          outcome: fail ? 'NOT_DELIVERED' : 'DELIVERED',
          reason: fail ?? undefined,
          source: 'RIDER_APP',
          riderId: d.riderId!,
          occurredAt,
          ledgerAt: occurredAt,
          proof: { clientProofId: `seed-${d.id}`, capturedAt: occurredAt, latitude: 12.92 + Math.random() * 0.02, longitude: 77.62 + Math.random() * 0.03 },
        }),
        { timeout: 30000 },
      );
    }
  }

  // Intro offer is created after the history so seeded customers aren't "new".
  await prisma.offer.create({
    data: {
      code: 'MILK7AT1',
      title: 'First 7 days of milk at ₹1',
      description: 'New customers pay just ₹1 per milk pack for their first 7 delivered days. Applied automatically at delivery.',
      type: 'INTRO_PRICE',
      value: 1,
      productCategory: 'Milk',
      validFrom: new Date(now.getTime() - 86_400_000),
      validUntil: new Date(now.getTime() + 90 * 86_400_000),
      perCustomerLimit: 7,
      eligibility: 'NEW_CUSTOMERS',
      createdById: admin.id,
    },
  });

  for (const c of customers) await prisma.$transaction((tx) => recomputeStreak(tx, c.profile.id));

  // Today's and tomorrow's manifests.
  await syncManifest(today, now);
  await syncManifest(addDays(today, 1), now);

  // Fresh consumer with no subscription/address (the "new account" demo login).
  const fresh = await prisma.user.create({ data: { phone: '+919800000099', role: 'CONSUMER' } });
  const freshProfile = await prisma.customerProfile.create({ data: { userId: fresh.id } });
  await prisma.wallet.create({ data: { customerId: freshProfile.id } });
  await prisma.customerStreak.create({ data: { customerId: freshProfile.id } });

  const counts = {
    products: await prisma.product.count(),
    customers: await prisma.customerProfile.count(),
    riders: await prisma.riderProfile.count(),
    subscriptions: await prisma.subscription.count(),
    deliveries: await prisma.delivery.count(),
    walletTransactions: await prisma.walletTransaction.count(),
    offers: await prisma.offer.count(),
    rewardsEarned: await prisma.rewardTransaction.count(),
  };
  const priya = await prisma.customerStreak.findUnique({ where: { customerId: customers[0].profile.id } });
  console.log('Seed complete:', counts, `Priya streak=${priya?.currentStreak}`);
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
