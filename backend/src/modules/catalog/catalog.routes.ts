import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { prisma } from '../../database/prisma';
import { asyncHandler, ok } from '../../utils/http';

export const catalogRouter = Router();

export const serializeProduct = (p: { unitPrice: unknown } & Record<string, unknown>) => ({ ...p, unitPrice: Number(p.unitPrice) });

catalogRouter.get(
  '/',
  authenticate,
  asyncHandler(async (_req, res) => {
    const products = await prisma.product.findMany({ where: { isActive: true, archivedAt: null }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
    ok(res, products.map(serializeProduct));
  }),
);
