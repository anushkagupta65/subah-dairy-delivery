import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { formatMinutes } from '../../utils/time';
import { badRequest } from '../../utils/http';

type Db = PrismaClient | Prisma.TransactionClient;

export interface BusinessConfig {
  cutoffMinutes: number;
  lockoutMinutes: number;
  lowBalanceThreshold: number;
}

export const DEFAULT_CONFIG: BusinessConfig = { cutoffMinutes: 1200, lockoutMinutes: 420, lowBalanceThreshold: 100 };

/** Latest configuration row in force (versioned; old rows kept for audit). */
export async function getConfig(db: Db = prisma, now = new Date()): Promise<BusinessConfig> {
  const row = await db.deliveryConfiguration.findFirst({
    where: { effectiveFrom: { lte: now } },
    orderBy: { effectiveFrom: 'desc' },
  });
  if (!row) return DEFAULT_CONFIG;
  return {
    cutoffMinutes: row.subscriptionCutoffMinutes,
    lockoutMinutes: row.deliveryLockMinutes,
    lowBalanceThreshold: Number(row.lowBalanceThreshold),
  };
}

export function describeConfig(c: BusinessConfig) {
  return {
    orderCutoff: formatMinutes(c.cutoffMinutes),
    riderLockout: formatMinutes(c.lockoutMinutes),
    cutoffMinutes: c.cutoffMinutes,
    lockoutMinutes: c.lockoutMinutes,
    lowBalanceThreshold: c.lowBalanceThreshold,
    timezone: 'Asia/Kolkata',
  };
}

/**
 * Validates and stores a new configuration version. Rules:
 *  - lockout must fall after deliveries start (05:00) — riders need a window;
 *  - cutoff must leave at least 4 hours before midnight-of-delivery packing,
 *    i.e. between 12:00 and 23:30 the previous evening.
 */
export async function updateConfig(adminId: string, input: { cutoffMinutes: number; lockoutMinutes: number; lowBalanceThreshold?: number }) {
  if (input.lockoutMinutes < 5 * 60 + 15 || input.lockoutMinutes > 23 * 60 + 59) {
    throw badRequest('Rider lockout must be between 05:15 and 23:59 IST (deliveries start at 05:00).', 'INVALID_LOCKOUT');
  }
  if (input.cutoffMinutes < 12 * 60 || input.cutoffMinutes > 23 * 60 + 30) {
    throw badRequest('Order cutoff must be between 12:00 and 23:30 IST on the day before delivery.', 'INVALID_CUTOFF');
  }
  const current = await getConfig();
  await prisma.deliveryConfiguration.create({
    data: {
      subscriptionCutoffMinutes: input.cutoffMinutes,
      deliveryLockMinutes: input.lockoutMinutes,
      lowBalanceThreshold: input.lowBalanceThreshold ?? current.lowBalanceThreshold,
      effectiveFrom: new Date(),
      updatedById: adminId,
    },
  });
  await prisma.auditLog.create({
    data: {
      actorId: adminId,
      action: 'SETTINGS_UPDATED',
      entityType: 'DeliveryConfiguration',
      entityId: 'current',
      before: current as unknown as Prisma.InputJsonValue,
      after: input as unknown as Prisma.InputJsonValue,
    },
  });
  return getConfig();
}
