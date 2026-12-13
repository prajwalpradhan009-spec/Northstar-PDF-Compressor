const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../config/db');
const config = require('../config/env');
const User = require('../models/User');
const Subscription = require('../models/Subscription');
const { devStore } = require('../lib/devStore');
const { requireAuth } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/subscription');
const {
  getOrCreateSubscription,
  getEffectiveCatalog,
  toSubscriptionJSON,
  adminGrantPro,
  adminExtendPro,
  adminSetExpiry,
  adminRevokePro,
  updatePlanConfig,
} = require('../lib/subscriptionService');
const { DEFAULT_PRO_FEATURES } = require('../lib/featureCatalog');
const { HttpError } = require('../lib/validate');

const router = express.Router();

const adminLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many admin requests. Please slow down.' },
});

router.use(adminLimiter, requireAuth, requireAdmin);

async function resolveTargetUser(userId) {
  if (!userId) throw new HttpError(400, 'User ID is required.');
  let user = null;
  if (db.isConnected()) {
    try {
      user = await User.findById(userId);
    } catch {
      user = null;
    }
  } else if (!config.isProduction) {
    user = await devStore.findById(userId);
  }
  if (!user) throw new HttpError(404, 'Target user account not found.');
  return user;
}

/**
 * GET /api/admin/users
 * List users with their subscription state, source, and expiry.
 */
router.get('/users', async (req, res, next) => {
  try {
    const search = String(req.query?.search || '').trim().toLowerCase();
    const catalog = await getEffectiveCatalog();

    let users = [];
    let subsByUser = new Map();

    if (db.isConnected()) {
      const filter = search
        ? {
          $or: [
            { email: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
            { name: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
          ],
        }
        : {};
      users = await User.find(filter).sort({ createdAt: -1 }).limit(100);
      const userIds = users.map((u) => u._id);
      const subs = await Subscription.find({ user: { $in: userIds } });
      subsByUser = new Map(subs.map((s) => [s.user.toString(), s]));
    } else if (!config.isProduction) {
      const all = await devStore.listUsers();
      users = search
        ? all.filter((u) => u.email.includes(search) || u.name.toLowerCase().includes(search))
        : all;
      const subs = await devStore.listSubscriptions();
      subsByUser = new Map(subs.map((s) => [s.user.toString(), s]));
    }

    const rows = await Promise.all(users.map(async (u) => {
      const sub = subsByUser.get(u._id.toString()) || await getOrCreateSubscription(u._id);
      const summary = toSubscriptionJSON(sub, catalog.limits);
      return {
        ...u.toPublicJSON(summary),
        historyCount: Array.isArray(sub.history) ? sub.history.length : 0,
      };
    }));

    return res.json({ users: rows });
  } catch (error) {
    return next(error);
  }
});

/**
 * GET /api/admin/subscriptions/:userId/history
 */
router.get('/subscriptions/:userId/history', async (req, res, next) => {
  try {
    const target = await resolveTargetUser(req.params.userId);
    const [sub, catalog] = await Promise.all([
      getOrCreateSubscription(target._id),
      getEffectiveCatalog(),
    ]);
    return res.json({
      user: target.toPublicJSON(toSubscriptionJSON(sub, catalog.limits)),
      history: Array.isArray(sub.history) ? [...sub.history].reverse() : [],
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * POST /api/admin/subscriptions/:userId/grant
 * Grant admin-issued beta Pro access.
 */
router.post('/subscriptions/:userId/grant', async (req, res, next) => {
  try {
    const target = await resolveTargetUser(req.params.userId);
    const { durationDays = 30, expiresAt = null, reason = 'Beta tester Pro access' } = req.body || {};

    if (expiresAt && Number.isNaN(new Date(expiresAt).getTime())) {
      throw new HttpError(400, 'Invalid expiry date.');
    }

    const sub = await adminGrantPro({
      userId: target._id,
      durationDays,
      expiresAt,
      reason,
      actor: req.user,
    });
    const catalog = await getEffectiveCatalog();
    return res.json({
      message: `Pro access granted to ${target.email}.`,
      subscription: toSubscriptionJSON(sub, catalog.limits),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * POST /api/admin/subscriptions/:userId/extend
 */
router.post('/subscriptions/:userId/extend', async (req, res, next) => {
  try {
    const target = await resolveTargetUser(req.params.userId);
    const additionalDays = Number(req.body?.additionalDays);
    if (!Number.isFinite(additionalDays) || additionalDays < 1 || additionalDays > 3650) {
      throw new HttpError(400, 'additionalDays must be between 1 and 3650.');
    }

    const sub = await adminExtendPro({
      userId: target._id,
      additionalDays,
      reason: req.body?.reason || `Extended by ${additionalDays} days`,
      actor: req.user,
    });
    const catalog = await getEffectiveCatalog();
    return res.json({
      message: `Extended ${target.email} by ${additionalDays} days.`,
      subscription: toSubscriptionJSON(sub, catalog.limits),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * PATCH /api/admin/subscriptions/:userId/expiry
 */
router.patch('/subscriptions/:userId/expiry', async (req, res, next) => {
  try {
    const target = await resolveTargetUser(req.params.userId);
    const rawDate = req.body?.expiresAt;
    const parsed = rawDate ? new Date(rawDate) : null;
    if (!parsed || Number.isNaN(parsed.getTime())) {
      throw new HttpError(400, 'Provide a valid ISO expiry date.');
    }

    const sub = await adminSetExpiry({
      userId: target._id,
      expiresAt: parsed,
      reason: req.body?.reason || 'Expiry date updated by administrator',
      actor: req.user,
    });
    const catalog = await getEffectiveCatalog();
    return res.json({
      message: `Updated expiry date for ${target.email}.`,
      subscription: toSubscriptionJSON(sub, catalog.limits),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * POST /api/admin/subscriptions/:userId/revoke
 */
router.post('/subscriptions/:userId/revoke', async (req, res, next) => {
  try {
    const target = await resolveTargetUser(req.params.userId);
    const sub = await adminRevokePro({
      userId: target._id,
      reason: req.body?.reason || 'Revoked by administrator',
      actor: req.user,
    });
    const catalog = await getEffectiveCatalog();
    return res.json({
      message: `Pro access revoked for ${target.email}.`,
      subscription: toSubscriptionJSON(sub, catalog.limits),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * GET /api/admin/config
 */
router.get('/config', async (req, res, next) => {
  try {
    const catalog = await getEffectiveCatalog();
    return res.json({
      limits: catalog.limits,
      proFeatures: catalog.proFeatures,
      freeFeatures: catalog.freeFeatures,
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * PATCH /api/admin/config
 * Update plan limits or toggle implemented Pro features.
 */
router.patch('/config', async (req, res, next) => {
  try {
    const { limits, featureOverrides } = req.body || {};
    const sanitizedOverrides = {};

    if (featureOverrides && typeof featureOverrides === 'object') {
      const byKey = new Map(DEFAULT_PRO_FEATURES.map((f) => [f.key, f]));
      for (const [key, val] of Object.entries(featureOverrides)) {
        const feat = byKey.get(key);
        if (!feat) continue;
        // Unimplemented features cannot be enabled as operational.
        if (!feat.implemented) {
          sanitizedOverrides[key] = { enabled: false, status: 'coming_soon' };
        } else {
          const enabled = Boolean(val?.enabled);
          sanitizedOverrides[key] = {
            enabled,
            status: enabled ? 'active' : 'disabled',
          };
        }
      }
    }

    const sanitizedLimits = {};
    for (const tier of ['FREE', 'PRO']) {
      if (limits?.[tier] && typeof limits[tier] === 'object') {
        sanitizedLimits[tier] = {};
        for (const field of [
          'pdfMaxFiles', 'pdfMaxUploadMb', 'pdfMaxPages',
          'imageMaxFiles', 'imageMaxUploadMb', 'imageMaxDimension', 'dailyProOps',
        ]) {
          const num = Number(limits[tier][field]);
          if (Number.isFinite(num) && num >= 0 && num <= 100000) {
            sanitizedLimits[tier][field] = Math.floor(num);
          }
        }
      }
    }

    const updated = await updatePlanConfig({
      limits: Object.keys(sanitizedLimits).length ? sanitizedLimits : null,
      featureOverrides: Object.keys(sanitizedOverrides).length ? sanitizedOverrides : null,
      actor: req.user,
    });

    return res.json({
      message: 'Plan configuration updated.',
      limits: updated.limits,
      proFeatures: updated.proFeatures,
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
