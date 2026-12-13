const mongoose = require('mongoose');
const { SUBSCRIPTION_STATES, SUBSCRIPTION_SOURCES } = require('../lib/featureCatalog');

const subscriptionHistoryEntrySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      enum: [
        'CREATED',
        'ADMIN_GRANTED',
        'ADMIN_EXTENDED',
        'ADMIN_REVOKED',
        'ADMIN_EXPIRY_UPDATED',
        'PAYMENT_PENDING',
        'PAYMENT_ACTIVATED',
        'PAYMENT_FAILED',
        'PAYMENT_REFUNDED',
        'CANCELLED',
        'EXPIRED',
      ],
    },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, required: true },
    source: {
      type: String,
      enum: Object.values(SUBSCRIPTION_SOURCES),
      default: SUBSCRIPTION_SOURCES.NONE,
    },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorEmail: { type: String, default: null },
    note: { type: String, default: '' },
    expiresAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const subscriptionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    plan: {
      type: String,
      enum: ['FREE', 'PRO'],
      default: 'FREE',
    },
    status: {
      type: String,
      enum: Object.values(SUBSCRIPTION_STATES),
      default: SUBSCRIPTION_STATES.FREE,
      index: true,
    },
    source: {
      type: String,
      enum: Object.values(SUBSCRIPTION_SOURCES),
      default: SUBSCRIPTION_SOURCES.NONE,
    },
    startedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null, index: true },
    cancelledAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    grantedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    grantedByEmail: { type: String, default: null },
    grantReason: { type: String, default: '' },
    dailyProOpsCount: { type: Number, default: 0 },
    dailyAiDate: { type: String, default: '' },
    dailyAiCount: { type: Number, default: 0 },
    dailyProOpsDate: { type: String, default: '' }, // YYYY-MM-DD UTC
    razorpay: {
      customerId: { type: String, default: null },
      subscriptionId: { type: String, default: null, index: true },
      orderId: { type: String, default: null },
      paymentId: { type: String, default: null },
      planId: { type: String, default: null },
      signatureVerified: { type: Boolean, default: false },
      lastWebhookEventId: { type: String, default: null },
    },
    history: {
      type: [subscriptionHistoryEntrySchema],
      default: [],
    },
  },
  { timestamps: true },
);

module.exports = mongoose.models.Subscription || mongoose.model('Subscription', subscriptionSchema);
