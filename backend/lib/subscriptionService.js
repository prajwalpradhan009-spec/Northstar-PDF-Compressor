const db = require('../config/db');
const config = require('../config/env');
const Subscription = require('../models/Subscription');
const PlanConfig = require('../models/PlanConfig');
const { devStore } = require('./devStore');
const {
  SUBSCRIPTION_STATES,
  SUBSCRIPTION_SOURCES,
  DEFAULT_PLAN_LIMITS,
  FREE_FEATURES,
  DEFAULT_PRO_FEATURES,
} = require('./featureCatalog');

function todayUtcKey() {
  return new Date().toISOString().slice(0, 10);
}

function makeDefaultSubscription(userId) {
  return {
    user: userId,
    plan: 'FREE',
    status: SUBSCRIPTION_STATES.FREE,
    source: SUBSCRIPTION_SOURCES.NONE,
    startedAt: null,
    expiresAt: null,
    cancelledAt: null,
    revokedAt: null,
    grantedBy: null,
    grantedByEmail: null,
    grantReason: '',
    dailyProOpsCount: 0,
    dailyProOpsDate: todayUtcKey(),
    razorpay: {
      customerId: null,
      subscriptionId: null,
      orderId: null,
      paymentId: null,
      planId: null,
      signatureVerified: false,
      lastWebhookEventId: null,
    },
    history: [
      {
        action: 'CREATED',
        fromStatus: null,
        toStatus: SUBSCRIPTION_STATES.FREE,
        source: SUBSCRIPTION_SOURCES.NONE,
        note: 'Default Free plan initialized',
        createdAt: new Date(),
      },
    ],
  };
}

async function saveSubRecord(sub) {
  if (db.isConnected()) {
    if (typeof sub.save === 'function') {
      return sub.save();
    }
    return Subscription.create(sub);
  }
  if (!config.isProduction) {
    return devStore.saveSubscription(sub);
  }
  throw new Error('Subscription database is unavailable.');
}

async function getOrCreateSubscription(userId) {
  let sub;
  if (db.isConnected()) {
    sub = await Subscription.findOne({ user: userId });
    if (!sub) {
      sub = await Subscription.create(makeDefaultSubscription(userId));
    }
  } else if (!config.isProduction) {
    sub = await devStore.getSubscriptionByUserId(userId);
    if (!sub) {
      sub = await devStore.saveSubscription(makeDefaultSubscription(userId.toString()));
    }
  } else {
    throw new Error('Subscription database is unavailable.');
  }

  return normalizeExpiryIfNeeded(sub);
}

/**
 * Automatically transition an expired PRO_ACTIVE subscription to PRO_EXPIRED
 * on the server before any entitlement decision is made.
 */
async function normalizeExpiryIfNeeded(sub) {
  if (!sub) return sub;
  const now = Date.now();
  const expiresMs = sub.expiresAt ? new Date(sub.expiresAt).getTime() : null;

  if (sub.status === SUBSCRIPTION_STATES.PRO_ACTIVE && expiresMs !== null && expiresMs <= now) {
    const prev = sub.status;
    sub.status = SUBSCRIPTION_STATES.PRO_EXPIRED;
    sub.plan = 'FREE';
    sub.history = sub.history || [];
    sub.history.push({
      action: 'EXPIRED',
      fromStatus: prev,
      toStatus: SUBSCRIPTION_STATES.PRO_EXPIRED,
      source: sub.source || SUBSCRIPTION_SOURCES.NONE,
      note: 'Subscription expiry timestamp reached',
      expiresAt: sub.expiresAt,
      createdAt: new Date(),
    });
    await saveSubRecord(sub);
  }
  return sub;
}

function isProActive(sub) {
  if (!sub) return false;
  if (sub.status !== SUBSCRIPTION_STATES.PRO_ACTIVE) return false;
  if (sub.expiresAt && new Date(sub.expiresAt).getTime() <= Date.now()) return false;
  return true;
}

function toSubscriptionJSON(sub, limitsConfig = DEFAULT_PLAN_LIMITS) {
  const active = isProActive(sub);
  const tier = active ? 'PRO' : 'FREE';
  const limits = limitsConfig[tier] || DEFAULT_PLAN_LIMITS[tier];
  const today = todayUtcKey();
  const usedToday = sub?.dailyProOpsDate === today ? (sub.dailyProOpsCount || 0) : 0;

  return {
    plan: tier,
    status: sub?.status || SUBSCRIPTION_STATES.FREE,
    isPro: active,
    source: sub?.source || SUBSCRIPTION_SOURCES.NONE,
    isBetaGrant: active && sub?.source === SUBSCRIPTION_SOURCES.ADMIN_BETA,
    isPaid: active && sub?.source === SUBSCRIPTION_SOURCES.RAZORPAY,
    startedAt: sub?.startedAt || null,
    expiresAt: sub?.expiresAt || null,
    cancelledAt: sub?.cancelledAt || null,
    revokedAt: sub?.revokedAt || null,
    grantReason: sub?.grantReason || '',
    grantedByEmail: sub?.grantedByEmail || null,
    usage: {
      dailyProOpsUsed: usedToday,
      dailyProOpsLimit: limits.dailyProOps,
    },
    limits,
  };
}

async function getPlanConfigRecord() {
  if (db.isConnected()) {
    let cfg = await PlanConfig.findOne({ key: 'default' });
    if (!cfg) {
      cfg = await PlanConfig.create({ key: 'default' });
    }
    return cfg;
  }
  if (!config.isProduction) {
    return devStore.getPlanConfig();
  }
  return {
    limits: DEFAULT_PLAN_LIMITS,
    featureOverrides: {},
  };
}

async function getEffectiveCatalog() {
  const cfg = await getPlanConfigRecord();
  const limits = {
    FREE: { ...DEFAULT_PLAN_LIMITS.FREE, ...(cfg?.limits?.FREE || {}) },
    PRO: { ...DEFAULT_PLAN_LIMITS.PRO, ...(cfg?.limits?.PRO || {}) },
  };
  const overrides = cfg?.featureOverrides || {};

  const proFeatures = DEFAULT_PRO_FEATURES.map((feat) => {
    const stored = overrides[feat.key] || {};
    // Older plan records persisted the roadmap defaults before these tools shipped.
    const ov = feat.category === 'ai' && feat.implemented && stored.status === 'coming_soon' ? {} : stored;
    const implemented = feat.implemented;
    // Unfinished tools can never be marked operational.
    const status = implemented ? (ov.status === 'disabled' ? 'disabled' : feat.status) : 'coming_soon';
    const enabled = implemented ? (typeof ov.enabled === 'boolean' ? ov.enabled : feat.enabled) : false;
    return {
      ...feat,
      enabled,
      status,
    };
  });

  return {
    states: SUBSCRIPTION_STATES,
    limits,
    freeFeatures: FREE_FEATURES,
    proFeatures,
  };
}

async function checkFeatureEntitlement(userId, featureKey) {
  const [sub, catalog] = await Promise.all([
    getOrCreateSubscription(userId),
    getEffectiveCatalog(),
  ]);

  const feature = catalog.proFeatures.find((f) => f.key === featureKey);
  if (!feature) {
    return {
      allowed: false,
      httpStatus: 404,
      code: 'UNKNOWN_FEATURE',
      reason: 'This feature does not exist.',
      sub,
      catalog,
    };
  }

  if (!feature.implemented || feature.status === 'coming_soon') {
    return {
      allowed: false,
      httpStatus: 501,
      code: 'FEATURE_COMING_SOON',
      reason: `${feature.name} is currently in development and not yet available.`,
      sub,
      feature,
      catalog,
    };
  }

  if (!feature.enabled) {
    return {
      allowed: false,
      httpStatus: 403,
      code: 'FEATURE_DISABLED',
      reason: `${feature.name} is currently disabled by an administrator.`,
      sub,
      feature,
      catalog,
    };
  }

  if (!isProActive(sub)) {
    let code = 'PRO_REQUIRED';
    let reason = `${feature.name} requires an active NorthStar Pro subscription.`;
    if (sub.status === SUBSCRIPTION_STATES.PRO_EXPIRED) {
      code = 'PRO_EXPIRED';
      reason = 'Your NorthStar Pro subscription has expired. Renew to regain access.';
    } else if (sub.status === SUBSCRIPTION_STATES.PRO_PENDING) {
      code = 'PRO_PENDING';
      reason = 'Your Pro payment is still pending confirmation. Access unlocks once verified.';
    } else if (sub.status === SUBSCRIPTION_STATES.PRO_CANCELLED) {
      code = 'PRO_CANCELLED';
      reason = 'Your NorthStar Pro subscription was cancelled.';
    }
    return {
      allowed: false,
      httpStatus: 403,
      code,
      reason,
      sub,
      feature,
      catalog,
    };
  }

  const today = todayUtcKey();
  const used = sub.dailyProOpsDate === today ? (sub.dailyProOpsCount || 0) : 0;
  const maxOps = catalog.limits.PRO.dailyProOps;
  if (maxOps > 0 && used >= maxOps) {
    return {
      allowed: false,
      httpStatus: 429,
      code: 'PRO_QUOTA_EXCEEDED',
      reason: `Daily Pro operation limit (${maxOps}) reached. Resets at 00:00 UTC.`,
      sub,
      feature,
      catalog,
    };
  }

  return {
    allowed: true,
    httpStatus: 200,
    code: 'OK',
    reason: null,
    sub,
    feature,
    catalog,
  };
}

async function recordProUsage(userId) {
  const today = todayUtcKey();
  if (db.isConnected()) {
    // Other Pro jobs share this counter with atomic AI reservations.
    await Subscription.updateOne({ user: userId }, [{ $set: {
      dailyProOpsDate: today,
      dailyProOpsCount: { $cond: [
        { $eq: ['$dailyProOpsDate', today] }, { $add: [{ $ifNull: ['$dailyProOpsCount', 0] }, 1] }, 1,
      ] },
    } }]);
    return;
  }
  const sub = await getOrCreateSubscription(userId);
  if (sub.dailyProOpsDate !== today) {
    sub.dailyProOpsDate = today;
    sub.dailyProOpsCount = 1;
  } else {
    sub.dailyProOpsCount = (sub.dailyProOpsCount || 0) + 1;
  }
  await saveSubRecord(sub);
}

/* ------------------------------------------------------------------ *
 * Admin Operations
 * ------------------------------------------------------------------ */

async function adminGrantPro({ userId, expiresAt, durationDays = 30, reason = 'Beta tester Pro access', actor }) {
  const sub = await getOrCreateSubscription(userId);
  const prevStatus = sub.status;
  const now = new Date();
  const targetExpiry = expiresAt
    ? new Date(expiresAt)
    : new Date(now.getTime() + Math.max(1, Number(durationDays) || 30) * 24 * 60 * 60 * 1000);

  sub.plan = 'PRO';
  sub.status = SUBSCRIPTION_STATES.PRO_ACTIVE;
  sub.source = SUBSCRIPTION_SOURCES.ADMIN_BETA;
  sub.startedAt = sub.startedAt || now;
  sub.expiresAt = targetExpiry;
  sub.cancelledAt = null;
  sub.revokedAt = null;
  sub.grantedBy = actor?._id || null;
  sub.grantedByEmail = actor?.email || null;
  sub.grantReason = String(reason || 'Beta tester Pro access').slice(0, 240);
  sub.history = sub.history || [];
  sub.history.push({
    action: 'ADMIN_GRANTED',
    fromStatus: prevStatus,
    toStatus: SUBSCRIPTION_STATES.PRO_ACTIVE,
    source: SUBSCRIPTION_SOURCES.ADMIN_BETA,
    actorId: actor?._id || null,
    actorEmail: actor?.email || null,
    note: sub.grantReason,
    expiresAt: targetExpiry,
    createdAt: now,
  });

  await saveSubRecord(sub);
  return sub;
}

async function adminExtendPro({ userId, additionalDays = 30, reason = 'Subscription extended by admin', actor }) {
  const sub = await getOrCreateSubscription(userId);
  const prevStatus = sub.status;
  const now = Date.now();
  const baseMs = sub.expiresAt && new Date(sub.expiresAt).getTime() > now
    ? new Date(sub.expiresAt).getTime()
    : now;
  const nextExpiry = new Date(baseMs + Math.max(1, Number(additionalDays) || 30) * 24 * 60 * 60 * 1000);

  sub.plan = 'PRO';
  sub.status = SUBSCRIPTION_STATES.PRO_ACTIVE;
  if (!sub.source || sub.source === SUBSCRIPTION_SOURCES.NONE) {
    sub.source = SUBSCRIPTION_SOURCES.ADMIN_BETA;
  }
  sub.startedAt = sub.startedAt || new Date();
  sub.expiresAt = nextExpiry;
  sub.revokedAt = null;
  sub.cancelledAt = null;
  sub.history = sub.history || [];
  sub.history.push({
    action: 'ADMIN_EXTENDED',
    fromStatus: prevStatus,
    toStatus: SUBSCRIPTION_STATES.PRO_ACTIVE,
    source: sub.source,
    actorId: actor?._id || null,
    actorEmail: actor?.email || null,
    note: String(reason || `Extended by ${additionalDays} days`).slice(0, 240),
    expiresAt: nextExpiry,
    createdAt: new Date(),
  });

  await saveSubRecord(sub);
  return sub;
}

async function adminSetExpiry({ userId, expiresAt, reason = 'Expiry updated by admin', actor }) {
  const sub = await getOrCreateSubscription(userId);
  const prevStatus = sub.status;
  const target = new Date(expiresAt);
  const expired = target.getTime() <= Date.now();

  sub.expiresAt = target;
  if (expired) {
    sub.status = SUBSCRIPTION_STATES.PRO_EXPIRED;
    sub.plan = 'FREE';
  } else if (sub.status === SUBSCRIPTION_STATES.FREE || sub.status === SUBSCRIPTION_STATES.PRO_EXPIRED) {
    sub.status = SUBSCRIPTION_STATES.PRO_ACTIVE;
    sub.plan = 'PRO';
    if (sub.source === SUBSCRIPTION_SOURCES.NONE) {
      sub.source = SUBSCRIPTION_SOURCES.ADMIN_BETA;
    }
  }

  sub.history = sub.history || [];
  sub.history.push({
    action: 'ADMIN_EXPIRY_UPDATED',
    fromStatus: prevStatus,
    toStatus: sub.status,
    source: sub.source,
    actorId: actor?._id || null,
    actorEmail: actor?.email || null,
    note: String(reason).slice(0, 240),
    expiresAt: target,
    createdAt: new Date(),
  });

  await saveSubRecord(sub);
  return sub;
}

async function adminRevokePro({ userId, reason = 'Revoked by administrator', actor }) {
  const sub = await getOrCreateSubscription(userId);
  const prevStatus = sub.status;
  const now = new Date();

  sub.plan = 'FREE';
  sub.status = SUBSCRIPTION_STATES.PRO_CANCELLED;
  sub.revokedAt = now;
  sub.cancelledAt = now;
  sub.history = sub.history || [];
  sub.history.push({
    action: 'ADMIN_REVOKED',
    fromStatus: prevStatus,
    toStatus: SUBSCRIPTION_STATES.PRO_CANCELLED,
    source: sub.source,
    actorId: actor?._id || null,
    actorEmail: actor?.email || null,
    note: String(reason).slice(0, 240),
    expiresAt: sub.expiresAt,
    createdAt: now,
  });

  await saveSubRecord(sub);
  return sub;
}

async function updatePlanConfig({ limits, featureOverrides, actor }) {
  const cfg = await getPlanConfigRecord();
  if (limits) {
    if (limits.FREE) {
      cfg.limits.FREE = { ...cfg.limits.FREE, ...limits.FREE };
    }
    if (limits.PRO) {
      cfg.limits.PRO = { ...cfg.limits.PRO, ...limits.PRO };
    }
  }
  if (featureOverrides && typeof featureOverrides === 'object') {
    cfg.featureOverrides = {
      ...(cfg.featureOverrides || {}),
      ...featureOverrides,
    };
  }
  if (actor?._id) cfg.updatedBy = actor._id;

  if (db.isConnected() && typeof cfg.save === 'function') {
    if (typeof cfg.markModified === 'function') cfg.markModified('featureOverrides');
    await cfg.save();
  } else if (!config.isProduction) {
    await devStore.savePlanConfig(cfg);
  }
  return getEffectiveCatalog();
}

module.exports = {
  getOrCreateSubscription,
  normalizeExpiryIfNeeded,
  isProActive,
  toSubscriptionJSON,
  getEffectiveCatalog,
  checkFeatureEntitlement,
  recordProUsage,
  saveSubRecord,
  adminGrantPro,
  adminExtendPro,
  adminSetExpiry,
  adminRevokePro,
  updatePlanConfig,
};
