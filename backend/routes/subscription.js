const express = require('express');
const rateLimit = require('express-rate-limit');
const config = require('../config/env');
const { requireAuth, requireVerified } = require('../middleware/auth');
const {
  getOrCreateSubscription,
  getEffectiveCatalog,
  toSubscriptionJSON,
} = require('../lib/subscriptionService');
const { verifyWebhookSignature } = require('../lib/razorpayService');
const { HttpError } = require('../lib/validate');

const router = express.Router();

const readLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many subscription requests. Please slow down.' },
});

/**
 * GET /api/subscription/catalog
 * Public catalog of Free & Pro features, tool availability, and plan limits.
 */
router.get('/catalog', readLimiter, async (req, res, next) => {
  try {
    const catalog = await getEffectiveCatalog();
    return res.json({
      plans: {
        FREE: {
          name: 'Free',
          priceMonthlyInr: 0,
          limits: catalog.limits.FREE,
          features: catalog.freeFeatures,
        },
        PRO: {
          name: 'Pro',
          priceMonthlyInr: 299,
          priceAnnualInr: 2499,
          limits: catalog.limits.PRO,
          features: catalog.proFeatures,
        },
      },
      paymentGateway: {
        provider: 'razorpay',
        enabled: config.razorpay.configured,
        mode: config.razorpay.configured ? 'live' : 'beta_admin_only',
      },
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * GET /api/subscription/me
 * Current authenticated user's server-verified subscription status & history.
 */
router.get('/me', readLimiter, requireAuth, async (req, res, next) => {
  try {
    const [sub, catalog] = await Promise.all([
      getOrCreateSubscription(req.user._id),
      getEffectiveCatalog(),
    ]);
    const summary = toSubscriptionJSON(sub, catalog.limits);
    const history = Array.isArray(sub.history)
      ? [...sub.history].reverse().slice(0, 20)
      : [];

    return res.json({
      subscription: summary,
      history,
      paymentGatewayEnabled: config.razorpay.configured,
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * POST /api/subscription/checkout/intent
 * Future Razorpay checkout order endpoint.
 */
router.post('/checkout/intent', requireAuth, requireVerified, (req, res, next) => {
  if (!config.razorpay.configured) {
    const err = new HttpError(
      501,
      'Online Razorpay checkout is not enabled yet. Administrators can grant Pro access for beta testers.',
    );
    err.code = 'PAYMENT_GATEWAY_NOT_ENABLED';
    return next(err);
  }
  return res.status(501).json({
    code: 'PAYMENT_GATEWAY_NOT_ENABLED',
    error: 'Checkout creation will be enabled when Razorpay billing is activated.',
  });
});

/**
 * POST /api/subscription/webhooks/razorpay
 * Future Razorpay webhook receiver with HMAC-SHA256 signature verification.
 */
router.post('/webhooks/razorpay', (req, res, next) => {
  if (!config.razorpay.webhookSecret) {
    const err = new HttpError(501, 'Razorpay webhooks are not configured yet.');
    err.code = 'PAYMENT_GATEWAY_NOT_ENABLED';
    return next(err);
  }
  const signature = req.headers['x-razorpay-signature'];
  const rawBody = req.rawBody || JSON.stringify(req.body || {});
  if (!verifyWebhookSignature({ rawBody, signature })) {
    return next(new HttpError(400, 'Invalid Razorpay webhook signature.'));
  }
  return res.json({ received: true });
});

module.exports = router;
