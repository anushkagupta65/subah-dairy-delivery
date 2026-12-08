import dotenv from 'dotenv';
import { testDatabaseUrl } from './testDb';

dotenv.config();
process.env.DATABASE_URL = testDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.ENABLE_JOBS = 'false';
process.env.RAZORPAY_KEY_SECRET = 'test_key_secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret';
process.env.OFFLINE_SYNC_GRACE_MINUTES = '180';
