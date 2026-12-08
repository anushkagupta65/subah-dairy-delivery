import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../database/prisma';
import { forbidden, unauthorized } from '../utils/http';

export interface AuthContext {
  userId: string;
  role: UserRole;
  sessionId: string;
  customerId?: string;
  riderId?: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
  }
}

/** Verifies the bearer JWT and that its session has not been revoked (logout). */
export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(unauthorized());
  let payload: { sub: string; role: UserRole; sid: string };
  try {
    payload = jwt.verify(header.slice(7), env.JWT_SECRET) as typeof payload;
  } catch {
    return next(unauthorized('Session expired. Please log in again.'));
  }
  prisma.authSession
    .findUnique({
      where: { id: payload.sid },
      select: {
        revokedAt: true,
        user: { select: { status: true, role: true, customerProfile: { select: { id: true } }, riderProfile: { select: { id: true } } } },
      },
    })
    .then((session) => {
      if (!session || session.revokedAt || session.user.status !== 'ACTIVE') return next(unauthorized('Session ended. Please log in again.'));
      req.auth = {
        userId: payload.sub,
        role: session.user.role,
        sessionId: payload.sid,
        customerId: session.user.customerProfile?.id,
        riderId: session.user.riderProfile?.id,
      };
      next();
    })
    .catch(next);
}

export const requireRole =
  (...roles: UserRole[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(unauthorized());
    if (!roles.includes(req.auth.role)) return next(forbidden());
    next();
  };

export function customerId(req: Request): string {
  if (!req.auth?.customerId) throw forbidden('Consumer profile required');
  return req.auth.customerId;
}

export function riderId(req: Request): string {
  if (!req.auth?.riderId) throw forbidden('Rider profile required');
  return req.auth.riderId;
}
