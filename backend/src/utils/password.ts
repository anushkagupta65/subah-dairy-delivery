import crypto from 'node:crypto';

const KEYLEN = 64;

/** scrypt hash, stored as `scrypt$<saltB64>$<hashB64>`. */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, KEYLEN);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  const parts = stored?.split('$');
  if (!parts || parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const expected = Buffer.from(parts[2], 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(parts[1], 'base64'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}
