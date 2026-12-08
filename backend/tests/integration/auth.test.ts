import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app';
import { prisma } from '../../src/database/prisma';
import { hashPassword } from '../../src/utils/password';
import { resetDb } from '../fixtures';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const PASSWORD = 'Test-Admin-Pass-1';

async function users() {
  await prisma.user.create({ data: { phone: '+919000000001', email: 'admin@subah.test', passwordHash: hashPassword(PASSWORD), role: 'ADMIN' } });
  // A consumer with an email + password must still be refused by the admin login.
  await prisma.user.create({ data: { phone: '+919800000001', email: 'c@subah.test', passwordHash: hashPassword(PASSWORD), role: 'CONSUMER' } });
  const rider = await prisma.user.create({ data: { phone: '+919000000101', role: 'RIDER' } });
  await prisma.riderProfile.create({ data: { userId: rider.id } });
}

async function otpLogin(phone: string) {
  await request(app).post('/api/auth/request-otp').send({ phone }).expect(200);
  const r = await request(app).post('/api/auth/verify-otp').send({ phone, otp: '123456' }).expect(200);
  return r.body.data.accessToken as string;
}

describe('admin email/password login', () => {
  it('accepts the admin with the right password (case-insensitive email)', async () => {
    await users();
    const r = await request(app).post('/api/auth/admin/login').send({ email: 'Admin@Subah.test', password: PASSWORD }).expect(200);
    expect(r.body.data.user.role).toBe('ADMIN');
    await request(app).get('/api/admin/dashboard').set('Authorization', `Bearer ${r.body.data.accessToken}`).expect(200);
  });

  it('rejects a wrong password, an unknown email and a non-admin account with the same message', async () => {
    await users();
    for (const body of [
      { email: 'admin@subah.test', password: 'wrong' },
      { email: 'nobody@subah.test', password: PASSWORD },
      { email: 'c@subah.test', password: PASSWORD },
    ]) {
      const r = await request(app).post('/api/auth/admin/login').send(body).expect(401);
      expect(r.body.message).toBe('Incorrect email or password');
    }
  });

  it('rate-limits repeated failures for one email', async () => {
    await users();
    for (let i = 0; i < 10; i++) await request(app).post('/api/auth/admin/login').send({ email: 'limit@subah.test', password: 'x' }).expect(401);
    await request(app).post('/api/auth/admin/login').send({ email: 'limit@subah.test', password: 'x' }).expect(429);
  });
});

describe('role-based access', () => {
  it('each role reaches only its own API surface', async () => {
    await users();
    const admin = await otpLogin('+919000000001');
    const consumer = await otpLogin('+919800000001');
    const rider = await otpLogin('+919000000101');
    const get = (path: string, token: string) => request(app).get(path).set('Authorization', `Bearer ${token}`);

    expect((await get('/api/admin/dashboard', consumer)).status).toBe(403);
    expect((await get('/api/admin/dashboard', rider)).status).toBe(403);
    expect((await get('/api/rider/route', consumer)).status).toBe(403);
    expect((await get('/api/consumer/wallet', rider)).status).toBe(403);
    expect((await get('/api/consumer/wallet', admin)).status).toBe(403);
    expect((await request(app).get('/api/admin/dashboard')).status).toBe(401);
    expect((await get('/api/admin/settings', admin)).status).toBe(200);
  });

  it('logout revokes the refresh session', async () => {
    await users();
    await request(app).post('/api/auth/request-otp').send({ phone: '+919800000001' });
    const login = (await request(app).post('/api/auth/verify-otp').send({ phone: '+919800000001', otp: '123456' })).body.data;
    await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${login.accessToken}`).expect(200);
    await request(app).post('/api/auth/refresh').send({ refreshToken: login.refreshToken }).expect(401);
  });
});
