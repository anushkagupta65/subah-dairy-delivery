import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { env, razorpayConfigured } from './config/env';
import { checkDatabaseConnection } from './database/prisma';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { authRouter } from './modules/auth/auth.routes';
import { consumerRouter } from './modules/consumer/consumer.routes';
import { riderRouter } from './modules/rider/rider.routes';
import { adminRouter } from './modules/admin/admin.routes';
import { paymentRouter } from './modules/payments/payment.routes';
import { catalogRouter } from './modules/catalog/catalog.routes';
import { getConfig, describeConfig } from './modules/settings/settings.service';

export const app = express();

app.set('trust proxy', 1);
const origins = env.CORS_ORIGIN.split(',').map((o) => o.trim());
app.use(cors({ origin: origins.includes('*') ? true : origins, credentials: true }));

// Payments router parses its own body (webhook needs the raw bytes).
app.use('/api/payments', paymentRouter);
app.use(express.json({ limit: '4mb' }));

app.get('/api/health', async (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    service: 'subah-backend',
    environment: env.NODE_ENV,
    database: await checkDatabaseConnection(),
    payments: razorpayConfigured() ? 'razorpay-test' : 'not-configured',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/config/public', async (_req, res) => {
  res.json({ success: true, data: describeConfig(await getConfig()) });
});

app.use('/api/auth', authRouter);
app.use('/api/products', catalogRouter);
app.use('/api/consumer', consumerRouter);
app.use('/api/rider', riderRouter);
app.use('/api/admin', adminRouter);

app.use(notFoundHandler);
app.use(errorHandler);
