import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth';
import { prisma } from '../../database/prisma';
import { asyncHandler, ok } from '../../utils/http';
import * as auth from './auth.service';

export const authRouter = Router();

authRouter.post(
  '/request-otp',
  asyncHandler(async (req, res) => {
    const body = z.object({ phone: z.string().min(10).max(16) }).parse(req.body);
    ok(res, await auth.requestOtp(body.phone, req.ip));
  }),
);

authRouter.post(
  '/verify-otp',
  asyncHandler(async (req, res) => {
    const body = z
      .object({ phone: z.string().min(10).max(16), otp: z.string().regex(/^\d{6}$/, 'OTP must be 6 digits'), challengeId: z.string().uuid().optional(), deviceId: z.string().max(128).optional() })
      .parse(req.body);
    ok(res, await auth.verifyOtp({ ...body, userAgent: req.headers['user-agent'] }));
  }),
);

authRouter.post(
  '/admin/login',
  asyncHandler(async (req, res) => {
    const body = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(200) }).parse(req.body);
    ok(res, await auth.adminPasswordLogin({ ...body, userAgent: req.headers['user-agent'] }));
  }),
);

authRouter.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const body = z.object({ refreshToken: z.string().min(20) }).parse(req.body);
    ok(res, await auth.refresh(body.refreshToken));
  }),
);

authRouter.post(
  '/logout',
  authenticate,
  asyncHandler(async (req, res) => {
    await auth.logout(req.auth!.sessionId);
    ok(res, { loggedOut: true });
  }),
);

authRouter.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.auth!.userId },
      select: { id: true, phone: true, fullName: true, email: true, role: true },
    });
    ok(res, user);
  }),
);
