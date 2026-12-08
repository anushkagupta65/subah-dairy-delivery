import { prisma } from '../src/database/prisma';
import { addDays, toDbDate } from '../src/utils/time';
import { postLedgerEntry } from '../src/modules/wallet/wallet.service';

export async function resetDb() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
}

let seq = 0;
const nextPhone = () => `+9197${String(10_000_000 + ++seq).slice(-8)}`;

/** Minimal world: admin, config (20:00 / 07:00), milk product, rider, route, one subscribed customer. */
export async function world(opts: { today: string; balance?: number; lockout?: number; cutoff?: number }) {
  const admin = await prisma.user.create({ data: { phone: nextPhone(), role: 'ADMIN', fullName: 'Admin' } });
  await prisma.deliveryConfiguration.create({
    data: {
      subscriptionCutoffMinutes: opts.cutoff ?? 1200,
      deliveryLockMinutes: opts.lockout ?? 420,
      effectiveFrom: new Date('2020-01-01T00:00:00Z'),
      updatedById: admin.id,
    },
  });
  const milk = await prisma.product.create({ data: { sku: `MILK-${seq}`, name: 'Toned Milk', category: 'Milk', unitLabel: '500 ml', unitPrice: 28 } });
  const curd = await prisma.product.create({ data: { sku: `CURD-${seq}`, name: 'Curd', category: 'Curd', unitLabel: '400 g', unitPrice: 45 } });
  const riderUser = await prisma.user.create({ data: { phone: nextPhone(), role: 'RIDER', fullName: 'Rider', riderProfile: { create: {} } }, include: { riderProfile: true } });
  const rider = riderUser.riderProfile!;
  const route = await prisma.route.create({ data: { code: `R${seq}`, name: 'Route', defaultRiderId: rider.id } });
  const customer = await makeCustomer({ routeId: route.id, sequence: 1, startDate: addDays(opts.today, -10), productId: milk.id, quantity: 2, balance: opts.balance ?? 1000 });
  return { admin, milk, curd, rider, riderUser, route, customer };
}

export async function makeCustomer(o: { routeId: string; sequence: number; startDate: string; productId: string; quantity: number; balance: number }) {
  const user = await prisma.user.create({ data: { phone: nextPhone(), role: 'CONSUMER', fullName: `Customer ${seq}` } });
  const profile = await prisma.customerProfile.create({ data: { userId: user.id } });
  await prisma.wallet.create({ data: { customerId: profile.id } });
  await prisma.customerStreak.create({ data: { customerId: profile.id } });
  const address = await prisma.address.create({
    data: { customerId: profile.id, line1: '1 Test Street', city: 'Bengaluru', state: 'KA', pincode: '560001', isDefault: true, deliveryInstructions: 'Ring the bell' },
  });
  await prisma.routeStop.create({ data: { routeId: o.routeId, addressId: address.id, sequence: o.sequence } });
  const subscription = await prisma.subscription.create({
    data: { customerId: profile.id, productId: o.productId, addressId: address.id, quantity: o.quantity, frequency: 'DAILY', startDate: toDbDate(o.startDate) },
  });
  if (o.balance > 0) {
    await prisma.$transaction((tx) =>
      postLedgerEntry(tx, { customerId: profile.id, type: 'CREDIT', category: 'TOP_UP', amount: o.balance, description: 'test top-up', idempotencyKey: `test-topup:${profile.id}` }),
    );
  }
  return { user, profile, address, subscription };
}

export const balanceOf = async (customerId: string) => Number((await prisma.wallet.findUniqueOrThrow({ where: { customerId } })).balance);
