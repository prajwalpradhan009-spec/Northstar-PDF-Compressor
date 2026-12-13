const config = require('../config/env');
const { HttpError } = require('../lib/validate');
const {
  getOrCreateSubscription,
  getEffectiveCatalog,
  isProActive,
  toSubscriptionJSON,
  checkFeatureEntitlement,
  recordProUsage,
} = require('../lib/subscriptionService');
const { SUBSCRIPTION_STATES } = require('../lib/featureCatalog');

/**
 * Attach `req.subscription`, `req.subscriptionSummary`, and `req.planLimits`
 * for the authenticated user without blocking Free users.
 */
async function attachSubscription(req, res, next) {
  try {
    if (!req.user) {
      return next(new HttpError(401, 'You need to sign in to continue.'));
    }
    const [sub, catalog] = await Promise.all([
      getOrCreateSubscription(req.user._id),
      getEffectiveCatalog(),
    ]);
    const summary = toSubscriptionJSON(sub, catalog.limits);
    req.subscription = sub;
    req.subscriptionSummary = summary;
    req.planLimits = summary.limits;
    req.effectiveCatalog = catalog;
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * Require an active, non-expired Pro subscription.
 */
async function requireProSubscription(req, res, next) {
  try {
    if (!req.user) {
      return next(new HttpError(401, 'You need to sign in to continue.'));
    }
    const [sub, catalog] = await Promise.all([
      getOrCreateSubscription(req.user._id),
      getEffectiveCatalog(),
    ]);

    if (!isProActive(sub)) {
      let code = 'PRO_REQUIRED';
      let message = 'This feature requires an active NorthStar Pro subscription.';
      if (sub.status === SUBSCRIPTION_STATES.PRO_EXPIRED) {
        code = 'PRO_EXPIRED';
        message = 'Your NorthStar Pro subscription has expired. Renew to regain access.';
      } else if (sub.status === SUBSCRIPTION_STATES.PRO_PENDING) {
        code = 'PRO_PENDING';
        message = 'Your Pro payment is pending verification. Access will unlock once confirmed.';
      } else if (sub.status === SUBSCRIPTION_STATES.PRO_CANCELLED) {
        code = 'PRO_CANCELLED';
        message = 'Your NorthStar Pro subscription has been cancelled.';
      }
      const err = new HttpError(403, message, {
        subscriptionStatus: sub.status,
        upgradeUrl: '/pricing',
      });
      err.code = code;
      return next(err);
    }

    const summary = toSubscriptionJSON(sub, catalog.limits);
    req.subscription = sub;
    req.subscriptionSummary = summary;
    req.planLimits = summary.limits;
    req.effectiveCatalog = catalog;
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * Centralized feature entitlement middleware.
 * Verifies:
 *  1. User authentication
 *  2. Active subscription status
 *  3. Subscription expiry
 *  4. Required feature entitlement (implemented + enabled)
 *  5. Applicable daily usage limits
 */
function requireFeature(featureKey, { consumeQuota = true } = {}) {
  return async function featureGate(req, res, next) {
    try {
      if (!req.user) {
        return next(new HttpError(401, 'You need to sign in to continue.'));
      }

      const result = await checkFeatureEntitlement(req.user._id, featureKey);
      if (!result.allowed) {
        const err = new HttpError(result.httpStatus || 403, result.reason, {
          feature: featureKey,
          featureName: result.feature?.name || featureKey,
          subscriptionStatus: result.sub?.status || SUBSCRIPTION_STATES.FREE,
          upgradeUrl: '/pricing',
        });
        err.code = result.code;
        return next(err);
      }

      const summary = toSubscriptionJSON(result.sub, result.catalog.limits);
      req.subscription = result.sub;
      req.subscriptionSummary = summary;
      req.planLimits = summary.limits;
      req.effectiveCatalog = result.catalog;
      req.entitledFeature = result.feature;

      if (consumeQuota) {
        await recordProUsage(req.user._id);
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
}

/**
 * Require administrator privileges (`user.role === 'admin'` or `ADMIN_EMAILS`).
 */
function requireAdmin(req, res, next) {
  if (!req.user) {
    return next(new HttpError(401, 'You need to sign in to continue.'));
  }
  const email = String(req.user.email || '').toLowerCase();
  const isAdmin = req.user.role === 'admin' || config.auth.adminEmails.has(email);
  if (!isAdmin) {
    const err = new HttpError(403, 'Administrator access is required for this action.');
    err.code = 'ADMIN_REQUIRED';
    return next(err);
  }
  return next();
}

module.exports = {
  attachSubscription,
  requireProSubscription,
  requireFeature,
  requireAdmin,
};
