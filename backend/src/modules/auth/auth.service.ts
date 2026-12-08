import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { env } from '../../config/env';
import { AppError, badRequest, unauthorized } from '../../utils/http';
import { hashPassword, verifyPassword } from '../../utils/password';

const OTP_TTL_MS = 5 * 60_000;
const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('hex');

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  throw badRequest('Enter a valid 10-digit Indian mobile number', 'INVALID_PHONE');
}

/** Creates an OTP challenge. The code is the fixed mock OTP; no SMS is sent. */
export async function requestOtp(rawPhone: string, ip?: string) {
  const phone = normalizePhone(rawPhone);
  const recent = await prisma.otpChallenge.count({
    where: { phone, createdAt: { gte: new Date(Date.now() - 60_000) } },
  });
  if (recent >= 5) throw new AppError('Too many OTP requests. Try again in a minute.', 429, 'RATE_LIMITED');
  const challenge = await prisma.otpChallenge.create({
    data: { phone, codeHash: sha256(`${phone}:${env.MOCK_OTP}`), expiresAt: new Date(Date.now() + OTP_TTL_MS), requestIp: ip },
  });
  const existing = await prisma.user.findUnique({ where: { phone }, select: { role: true } });
  return { challengeId: challenge.id, phone, expiresInSeconds: OTP_TTL_MS / 1000, isNewUser: !existing, mockOtpHint: 'Use the documented mock OTP' };
}

export function signAccessToken(user: { id: string; role: UserRole }, sessionId: string) {
  return jwt.sign({ sub: user.id, role: user.role, sid: sessionId }, env.JWT_SECRET, {
    expiresIn: `${env.ACCESS_TOKEN_TTL_MINUTES}m`,
  });
}

async function issueSession(user: { id: string; role: UserRole }, deviceId?: string, userAgent?: string) {
  const refreshToken = crypto.randomBytes(32).toString('base64url');
  const session = await prisma.authSession.create({
    data: {
      userId: user.id,
      refreshTokenHash: sha256(refreshToken),
      deviceId,
      userAgent: userAgent?.slice(0, 500),
      expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
    },
  });
  return { accessToken: signAccessToken(user, session.id), refreshToken, sessionId: session.id };
}

export async function verifyOtp(input: { phone: string; otp: string; challengeId?: string; deviceId?: string; userAgent?: string }) {
  const phone = normalizePhone(input.phone);
  const challenge = await prisma.otpChallenge.findFirst({
    where: { phone, consumedAt: null, ...(input.challengeId ? { id: input.challengeId } : {}) },
    orderBy: { createdAt: 'desc' },
  });
  if (!challenge || challenge.expiresAt < new Date()) throw badRequest('OTP expired. Request a new one.', 'OTP_EXPIRED');
  if (challenge.attempts >= challenge.maxAttempts) throw badRequest('Too many attempts. Request a new OTP.', 'OTP_LOCKED');
  if (sha256(`${phone}:${input.otp}`) !== challenge.codeHash) {
    await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
    throw badRequest('Incorrect OTP', 'OTP_INVALID');
  }
  await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });

  let user = await prisma.user.findUnique({ where: { phone } });
  let isNewUser = false;
  if (!user) {
    // Unknown numbers become new consumers. Riders and admins are created by an admin.
    isNewUser = true;
    user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { phone, role: UserRole.CONSUMER } });
      const profile = await tx.customerProfile.create({ data: { userId: created.id } });
      await tx.wallet.create({ data: { customerId: profile.id } });
      await tx.customerStreak.create({ data: { customerId: profile.id } });
      return created;
    });
  }
  if (user.status !== 'ACTIVE') throw unauthorized('This account is not active. Contact support.');
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  const tokens = await issueSession(user, input.deviceId, input.userAgent);
  return { ...tokens, isNewUser, user: { id: user.id, phone: user.phone, fullName: user.fullName, role: user.role } };
}

// Burns comparable CPU when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString('hex'));

/** Admin-panel login with email + password. Only ADMIN accounts with a password set can use it. */
const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_MAX_FAILURES = 10;
const loginFailures = new Map<string, number[]>(); // per-process; fine for a single instance

export async function adminPasswordLogin(input: { email: string; password: string; userAgent?: string }) {
  const email = input.email.trim().toLowerCase();
  const recent = (loginFailures.get(email) ?? []).filter((t) => t > Date.now() - LOGIN_WINDOW_MS);
  if (recent.length >= LOGIN_MAX_FAILURES) throw new AppError('Too many failed attempts. Try again in 15 minutes.', 429, 'RATE_LIMITED');
  const user = await prisma.user.findUnique({ where: { email } });
  const valid = verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH) && !!user?.passwordHash;
  if (!user || !valid || user.role !== UserRole.ADMIN) {
    loginFailures.set(email, [...recent, Date.now()]);
    throw unauthorized('Incorrect email or password');
  }
  loginFailures.delete(email);
  if (user.status !== 'ACTIVE') throw unauthorized('This account is not active. Contact support.');
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  const tokens = await issueSession(user, undefined, input.userAgent);
  return { ...tokens, isNewUser: false, user: { id: user.id, phone: user.phone, fullName: user.fullName, role: user.role } };
}

export async function refresh(refreshToken: string) {
  const session = await prisma.authSession.findUnique({
    where: { refreshTokenHash: sha256(refreshToken) },
    include: { user: true },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date() || session.user.status !== 'ACTIVE') {
    throw unauthorized('Session expired. Please log in again.');
  }
  // Rotate: revoke old session, issue a new one.
  await prisma.authSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
  const tokens = await issueSession(session.user, session.deviceId ?? undefined, session.userAgent ?? undefined);
  return { ...tokens, user: { id: session.user.id, phone: session.user.phone, fullName: session.user.fullName, role: session.user.role } };
}

export async function logout(sessionId: string) {
  await prisma.authSession.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
}
