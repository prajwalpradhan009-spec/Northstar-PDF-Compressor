const mongoose = require('mongoose');

/**
 * PaymentTransaction — idempotent ledger for future Razorpay payments & webhooks.
 * `paymentId` and `webhookEventId` are unique sparse indexes to prevent duplicate
 * processing of retries or replayed webhooks.
 */
const paymentTransactionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    subscription: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subscription',
      default: null,
    },
    provider: {
      type: String,
      enum: ['razorpay'],
      default: 'razorpay',
    },
    orderId: { type: String, default: null, index: true },
    paymentId: { type: String, default: null, unique: true, sparse: true },
    subscriptionId: { type: String, default: null, index: true },
    webhookEventId: { type: String, default: null, unique: true, sparse: true },
    eventType: { type: String, default: null },
    amount: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: 'INR' },
    status: {
      type: String,
      enum: ['created', 'pending', 'captured', 'failed', 'refunded'],
      default: 'created',
      index: true,
    },
    signatureVerified: { type: Boolean, default: false },
    failureReason: { type: String, default: null },
    refundId: { type: String, default: null },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

module.exports = mongoose.models.PaymentTransaction || mongoose.model('PaymentTransaction', paymentTransactionSchema);
