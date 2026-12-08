import crypto from 'node:crypto';
import { env, razorpayConfigured } from '../../config/env';
import { AppError } from '../../utils/http';

/** Constant-time HMAC-SHA256 check used for both checkout and webhook signatures. */
export function hmacMatches(payload: string, signature: string, secret: string): boolean {
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Razorpay checkout signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string, secret = env.RAZORPAY_KEY_SECRET) {
  return hmacMatches(`${orderId}|${paymentId}`, signature, secret);
}

export function verifyWebhookSignature(rawBody: string, signature: string, secret = env.RAZORPAY_WEBHOOK_SECRET) {
  return hmacMatches(rawBody, signature, secret);
}

export function assertConfigured() {
  if (!razorpayConfigured()) {
    throw new AppError(
      'Online recharge is not configured on this server (Razorpay test keys missing). See README › Razorpay.',
      503,
      'PAYMENTS_NOT_CONFIGURED',
    );
  }
}

/** Creates a Razorpay order via the REST API (test mode keys). */
export async function createRazorpayOrder(amountPaise: number, receipt: string, notes: Record<string, string>) {
  assertConfigured();
  const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, notes }),
  });
  const body = (await res.json()) as { id?: string; error?: { description?: string } };
  if (!res.ok || !body.id) throw new AppError(`Payment gateway error: ${body.error?.description ?? res.status}`, 502, 'GATEWAY_ERROR');
  return { id: body.id };
}
