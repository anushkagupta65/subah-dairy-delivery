import { execSync } from 'node:child_process';
import dotenv from 'dotenv';
import { testDatabaseUrl } from './testDb';

export default function setup() {
  dotenv.config();
  const url = testDatabaseUrl();
  execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: url }, stdio: 'ignore' });
}
