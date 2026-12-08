import express, { Router } from 'express';
import { z } from 'zod';
import { authenticate, customerId, requireRole } from '../../middleware/auth';
import { env, razorpayConfigured } from '../../config/env';
import { asyncHandler, ok } from '../../utils/http';
import * as payments from './payment.service';
import { verifyWebhookSignature } from './razorpay';

export const paymentRouter = Router();

/** Razorpay webhook: raw body needed for signature verification. */
paymentRouter.post(
  '/webhook',
  express.raw({ type: '*/*', limit: '1mb' }),
  asyncHandler(async (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    const signature = String(req.headers['x-razorpay-signature'] ?? '');
    const valid = Boolean(env.RAZORPAY_WEBHOOK_SECRET) && verifyWebhookSignature(raw, signature);
    const result = await payments.handleWebhook(raw, valid);
    res.status(valid ? 200 : 400).json({ success: valid, data: result });
  }),
);

paymentRouter.use(express.json());
paymentRouter.use(authenticate, requireRole('CONSUMER'));

paymentRouter.get('/config', (_req, res) => ok(res, { enabled: razorpayConfigured(), keyId: razorpayConfigured() ? env.RAZORPAY_KEY_ID : null, minAmount: payments.MIN_RECHARGE, maxAmount: payments.MAX_RECHARGE }));

paymentRouter.get(
  '/preview',
  asyncHandler(async (req, res) => {
    const q = z.object({ amount: z.coerce.number().min(1), offerCode: z.string().max(30).optional() }).parse(req.query);
    ok(res, await payments.previewRecharge(customerId(req), q.amount, q.offerCode));
  }),
);

paymentRouter.post(
  '/orders',
  asyncHandler(async (req, res) => {
    const body = z.object({ amount: z.number().int(), offerCode: z.string().max(30).optional() }).parse(req.body);
    ok(res, await payments.createOrder(customerId(req), body.amount, body.offerCode), 201);
  }),
);

paymentRouter.post(
  '/verify',
  asyncHandler(async (req, res) => {
    const body = z.object({ razorpay_order_id: z.string().min(5), razorpay_payment_id: z.string().min(5), razorpay_signature: z.string().min(10) }).parse(req.body);
    ok(res, await payments.verifyCheckout(customerId(req), body));
  }),
);

paymentRouter.post(
  '/failed',
  asyncHandler(async (req, res) => {
    const body = z.object({ orderId: z.string().min(5), reason: z.string().max(300).default('Payment failed or cancelled'), cancelled: z.boolean().default(false) }).parse(req.body);
    ok(res, await payments.markFailed(customerId(req), body.orderId, body.reason, body.cancelled));
  }),
);
