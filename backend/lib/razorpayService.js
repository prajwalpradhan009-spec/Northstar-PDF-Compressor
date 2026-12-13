const crypto = require('node:crypto');
const db = require('../config/db');
const config = require('../config/env');
const PaymentTransaction = require('../models/PaymentTransaction');
const { devStore } = require('./devStore');
const { SUBSCRIPTION_STATES, SUBSCRIPTION_SOURCES } = require('./featureCatalog');
const { getOrCreateSubscription, saveSubRecord } = require('./subscriptionService');

/**
 * Razorpay-ready Payment & Webhook Architecture (Future Gateway Integration).
 *
 * All cryptographic verification uses constant-time comparison (`crypto.timingSafeEqual`).
 * Every webhook event and payment ID is deduplicated via `PaymentTransaction`
 * so retries or replayed callbacks never double-activate or corrupt state.
 */

function timingSafeHexEqual(expectedHex, providedHex) {
  if (typeof expectedHex !== 'string' || typeof providedHex !== 'string') return false;
  const a = Buffer.from(expectedHex.trim().toLowerCase(), 'utf8');
  const b = Buffer.from(providedHex.trim().toLowerCase(), 'utf8');
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

function verifyPaymentSignature({ orderId, paymentId, signature, secret = config.razorpay.keySecret }) {
  if (!secret || !orderId || !paymentId || !signature) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return timingSafeHexEqual(expected, signature);
}

function verifyWebhookSignature({ rawBody, signature, secret = config.razorpay.webhookSecret }) {
  if (!secret || !rawBody || !signature) return false;
  const payload = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  const expected = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
  return timingSafeHexEqual(expected, signature);
}

async function findExistingTransaction({ paymentId, webhookEventId }) {
  if (db.isConnected()) {
    const query = [];
    if (paymentId) query.push({ paymentId });
    if (webhookEventId) query.push({ webhookEventId });
    if (!query.length) return null;
    return PaymentTransaction.findOne({ $or: query });
  }
  if (!config.isProduction) {
    return devStore.findPaymentByKey({ paymentId, webhookEventId });
  }
  return null;
}

async function recordTransaction(tx) {
  if (db.isConnected()) {
    return PaymentTransaction.create(tx);
  }
  if (!config.isProduction) {
    return devStore.savePaymentTransaction(tx);
  }
  return tx;
}

/**
 * Mark subscription as PRO_PENDING while awaiting Razorpay payment confirmation.
 * Crucial invariant: PRO_PENDING NEVER grants Pro feature access.
 */
async function markPaymentPending({ userId, orderId, planId, amount = 0, currency = 'INR' }) {
  const sub = await getOrCreateSubscription(userId);
  const prev = sub.status;

  sub.status = SUBSCRIPTION_STATES.PRO_PENDING;
  sub.plan = 'FREE';
  sub.razorpay = {
    ...(sub.razorpay || {}),
    orderId: orderId || sub.razorpay?.orderId || null,
    planId: planId || sub.razorpay?.planId || null,
    signatureVerified: false,
  };
  sub.history = sub.history || [];
  sub.history.push({
    action: 'PAYMENT_PENDING',
    fromStatus: prev,
    toStatus: SUBSCRIPTION_STATES.PRO_PENDING,
    source: SUBSCRIPTION_SOURCES.RAZORPAY,
    note: `Awaiting payment confirmation for order ${orderId || 'pending'}`,
    createdAt: new Date(),
  });

  await saveSubRecord(sub);
  await recordTransaction({
    user: userId,
    subscription: sub._id || null,
    provider: 'razorpay',
    orderId,
    amount,
    currency,
    status: 'pending',
    signatureVerified: false,
  });

  return sub;
}

/**
 * Activate Pro ONLY after cryptographic signature verification & idempotency check.
 */
async function activatePaidSubscription({
  userId,
  orderId,
  paymentId,
  subscriptionId = null,
  signature,
  webhookEventId = null,
  amount = 0,
  currency = 'INR',
  durationDays = 30,
  secret = config.razorpay.keySecret,
}) {
  if (!verifyPaymentSignature({ orderId, paymentId, signature, secret })) {
    const err = new Error('Invalid Razorpay payment signature.');
    err.status = 400;
    err.code = 'INVALID_PAYMENT_SIGNATURE';
    throw err;
  }

  const duplicate = await findExistingTransaction({ paymentId, webhookEventId });
  if (duplicate && duplicate.status === 'captured') {
    const existingSub = await getOrCreateSubscription(userId);
    return { duplicate: true, subscription: existingSub, transaction: duplicate };
  }

  const sub = await getOrCreateSubscription(userId);
  const prev = sub.status;
  const now = new Date();
  const baseMs = sub.expiresAt && new Date(sub.expiresAt).getTime() > now.getTime()
    ? new Date(sub.expiresAt).getTime()
    : now.getTime();
  const expiresAt = new Date(baseMs + Math.max(1, durationDays) * 24 * 60 * 60 * 1000);

  sub.plan = 'PRO';
  sub.status = SUBSCRIPTION_STATES.PRO_ACTIVE;
  sub.source = SUBSCRIPTION_SOURCES.RAZORPAY;
  sub.startedAt = sub.startedAt || now;
  sub.expiresAt = expiresAt;
  sub.cancelledAt = null;
  sub.revokedAt = null;
  sub.razorpay = {
    ...(sub.razorpay || {}),
    orderId,
    paymentId,
    subscriptionId,
    signatureVerified: true,
    lastWebhookEventId: webhookEventId || sub.razorpay?.lastWebhookEventId || null,
  };
  sub.history = sub.history || [];
  sub.history.push({
    action: 'PAYMENT_ACTIVATED',
    fromStatus: prev,
    toStatus: SUBSCRIPTION_STATES.PRO_ACTIVE,
    source: SUBSCRIPTION_SOURCES.RAZORPAY,
    note: `Verified Razorpay payment ${paymentId}`,
    expiresAt,
    createdAt: now,
  });

  await saveSubRecord(sub);
  const tx = await recordTransaction({
    user: userId,
    subscription: sub._id || null,
    provider: 'razorpay',
    orderId,
    paymentId,
    subscriptionId,
    webhookEventId,
    eventType: 'payment.captured',
    amount,
    currency,
    status: 'captured',
    signatureVerified: true,
  });

  return { duplicate: false, subscription: sub, transaction: tx };
}

async function handlePaymentFailed({ userId, orderId, paymentId, webhookEventId = null, reason = 'Payment failed' }) {
  const duplicate = await findExistingTransaction({ webhookEventId });
  if (duplicate) {
    return { duplicate: true };
  }

  const sub = await getOrCreateSubscription(userId);
  const prev = sub.status;
  if (sub.status === SUBSCRIPTION_STATES.PRO_PENDING) {
    sub.status = SUBSCRIPTION_STATES.FREE;
    sub.plan = 'FREE';
  }
  sub.history = sub.history || [];
  sub.history.push({
    action: 'PAYMENT_FAILED',
    fromStatus: prev,
    toStatus: sub.status,
    source: SUBSCRIPTION_SOURCES.RAZORPAY,
    note: reason,
    createdAt: new Date(),
  });
  await saveSubRecord(sub);

  await recordTransaction({
    user: userId,
    subscription: sub._id || null,
    provider: 'razorpay',
    orderId,
    paymentId,
    webhookEventId,
    eventType: 'payment.failed',
    status: 'failed',
    failureReason: reason,
  });

  return { duplicate: false, subscription: sub };
}

async function handlePaymentRefunded({ userId, paymentId, refundId = null, webhookEventId = null }) {
  const duplicate = await findExistingTransaction({ webhookEventId });
  if (duplicate) {
    return { duplicate: true };
  }

  const sub = await getOrCreateSubscription(userId);
  const prev = sub.status;
  const now = new Date();
  sub.plan = 'FREE';
  sub.status = SUBSCRIPTION_STATES.PRO_CANCELLED;
  sub.cancelledAt = now;
  sub.revokedAt = now;
  sub.history = sub.history || [];
  sub.history.push({
    action: 'PAYMENT_REFUNDED',
    fromStatus: prev,
    toStatus: SUBSCRIPTION_STATES.PRO_CANCELLED,
    source: SUBSCRIPTION_SOURCES.RAZORPAY,
    note: `Refund processed (${refundId || paymentId || 'razorpay'})`,
    createdAt: now,
  });
  await saveSubRecord(sub);

  await recordTransaction({
    user: userId,
    subscription: sub._id || null,
    provider: 'razorpay',
    paymentId,
    refundId,
    webhookEventId,
    eventType: 'payment.refunded',
    status: 'refunded',
  });

  return { duplicate: false, subscription: sub };
}

module.exports = {
  verifyPaymentSignature,
  verifyWebhookSignature,
  markPaymentPending,
  activatePaidSubscription,
  handlePaymentFailed,
  handlePaymentRefunded,
};
