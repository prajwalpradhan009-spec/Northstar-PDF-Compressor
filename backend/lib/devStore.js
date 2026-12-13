const crypto = require('node:crypto');
const bcrypt = require('bcrypt');

const SALT_ROUNDS = 12;

/**
 * Resilient In-Memory Development Store.
 *
 * Mirrors the Mongoose User, Session, and Activity models when MongoDB is
 * offline in non-production environments so developers can test locally.
 */

const { SUBSCRIPTION_STATES, SUBSCRIPTION_SOURCES, DEFAULT_PLAN_LIMITS, DEFAULT_PRO_FEATURES } = require('./featureCatalog');

class DevUser {
  constructor({ id, name, email, passwordHash, role = 'user' }) {
    this._id = id || crypto.randomUUID();
    this.name = name;
    this.email = email.toLowerCase().trim();
    this.passwordHash = passwordHash;
    this.tokenVersion = 0;
    this.role = role;
    this.emailVerified = false;
    this.verifiedAt = null;
    this.termsAcceptedAt = new Date();
    this.createdAt = new Date();
    this.updatedAt = new Date();
    this.lastLoginAt = null;
    this.emailVerificationTokenHash = null;
    this.emailVerificationExpiresAt = null;
    this.emailVerificationRequestedAt = null;
    this.emailVerificationRequestWindowAt = null;
    this.emailVerificationRequestCount = 0;
    this.passwordResetCodeHash = null;
    this.passwordResetExpiresAt = null;
    this.passwordResetAttempts = 0;
    this.passwordResetVerified = false;
    this.passwordResetTokenHash = null;
    this.passwordResetTokenExpiresAt = null;
  }

  async verifyPassword(candidate) {
    if (!candidate || !this.passwordHash) return false;
    return bcrypt.compare(candidate, this.passwordHash);
  }

  toPublicJSON(subscriptionSummary = null) {
    const isVerified = Boolean(this.emailVerified || this.verifiedAt);
    const config = require('../config/env');
    const isAdmin = this.role === 'admin' || config.auth.adminEmails.has(String(this.email || '').toLowerCase());
    const payload = {
      id: this._id.toString(),
      name: this.name,
      email: this.email,
      role: isAdmin ? 'admin' : 'user',
      emailVerified: isVerified,
      verifiedAt: this.verifiedAt || null,
      createdAt: this.createdAt,
      lastLoginAt: this.lastLoginAt,
    };
    if (subscriptionSummary) {
      payload.subscription = subscriptionSummary;
    }
    return payload;
  }

  async save() {
    this.updatedAt = new Date();
    devUsers.set(this.email, this);
    devUsersById.set(this._id.toString(), this);
    return this;
  }
}

const devUsers = new Map();
const devUsersById = new Map();
const devSessions = new Map();
const devActivities = [];
const devSubscriptions = new Map();
const devPaymentTransactions = new Map();
let devPlanConfig = {
  key: 'default',
  limits: JSON.parse(JSON.stringify(DEFAULT_PLAN_LIMITS)),
  featureOverrides: Object.fromEntries(
    DEFAULT_PRO_FEATURES.map((f) => [f.key, { enabled: f.enabled, status: f.status }]),
  ),
  updatedAt: new Date(),
};

const devStore = {
  async createUser({ name, email, password }) {
    const normalizedEmail = email.toLowerCase().trim();
    const hash = await bcrypt.hash(password, SALT_ROUNDS);
    if (devUsers.has(normalizedEmail)) {
      const err = new Error('An account with that email already exists.');
      err.code = 11000;
      throw err;
    }
    const user = new DevUser({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash: hash,
    });
    devUsers.set(normalizedEmail, user);
    devUsersById.set(user._id.toString(), user);
    return user;
  },

  async findByEmail(email) {
    if (!email) return null;
    return devUsers.get(email.toLowerCase().trim()) || null;
  },

  async findById(id) {
    if (!id) return null;
    return devUsersById.get(id.toString()) || null;
  },

  async findByVerificationTokenHash(hash) {
    if (!hash) return null;
    for (const user of devUsers.values()) {
      if (user.emailVerificationTokenHash === hash) return user;
    }
    return null;
  },

  async createSession({ userId, tokenHash, rememberMe, userAgent, expiresAt }) {
    const session = {
      _id: crypto.randomUUID(),
      userId: userId.toString(),
      tokenHash,
      rememberMe: Boolean(rememberMe),
      userAgent: (userAgent || '').slice(0, 256),
      expiresAt,
      revokedAt: null,
      lastUsedAt: new Date(),
      createdAt: new Date(),
    };
    devSessions.set(tokenHash, session);
    return session;
  },

  async findActiveSession(tokenHash) {
    const session = devSessions.get(tokenHash);
    if (!session || session.revokedAt) return null;
    if (session.expiresAt.getTime() <= Date.now()) return null;
    return session;
  },

  async listSessions(userId) {
    const uid = userId.toString();
    const now = Date.now();
    return [...devSessions.values()]
      .filter((s) => s.userId === uid && !s.revokedAt && s.expiresAt.getTime() > now)
      .sort((a, b) => b.lastUsedAt - a.lastUsedAt);
  },

  async revokeSessionById(userId, id) {
    const uid = userId.toString();
    for (const s of devSessions.values()) {
      if (s._id === id && s.userId === uid && !s.revokedAt) {
        s.revokedAt = new Date();
        return true;
      }
    }
    return false;
  },

  async revokeSessionByHash(tokenHash) {
    const session = devSessions.get(tokenHash);
    if (session) session.revokedAt = new Date();
  },

  async revokeAllSessions(userId) {
    const uid = userId.toString();
    const now = new Date();
    for (const s of devSessions.values()) {
      if (s.userId === uid && !s.revokedAt) s.revokedAt = now;
    }
  },

  async deleteUserAndData(userId) {
    const uid = userId.toString();
    const user = devUsersById.get(uid);
    if (user) {
      devUsers.delete(user.email);
      devUsersById.delete(uid);
    }
    for (const [k, s] of devSessions.entries()) {
      if (s.userId === uid) devSessions.delete(k);
    }
    for (let i = devActivities.length - 1; i >= 0; i -= 1) {
      if (devActivities[i].userId === uid) devActivities.splice(i, 1);
    }
    devSubscriptions.delete(uid);
  },

  async listUsers() {
    return [...devUsersById.values()];
  },

  async getSubscriptionByUserId(userId) {
    return devSubscriptions.get(userId.toString()) || null;
  },

  async saveSubscription(sub) {
    const uid = sub.user.toString();
    if (!sub._id) sub._id = crypto.randomUUID();
    sub.updatedAt = new Date();
    if (!sub.createdAt) sub.createdAt = new Date();
    devSubscriptions.set(uid, sub);
    return sub;
  },

  async listSubscriptions() {
    return [...devSubscriptions.values()];
  },

  async getPlanConfig() {
    return devPlanConfig;
  },

  async savePlanConfig(nextConfig) {
    devPlanConfig = { ...nextConfig, updatedAt: new Date() };
    return devPlanConfig;
  },

  async findPaymentByKey({ paymentId, webhookEventId }) {
    for (const tx of devPaymentTransactions.values()) {
      if (paymentId && tx.paymentId === paymentId) return tx;
      if (webhookEventId && tx.webhookEventId === webhookEventId) return tx;
    }
    return null;
  },

  async savePaymentTransaction(tx) {
    const id = tx._id || crypto.randomUUID();
    const record = { ...tx, _id: id, updatedAt: new Date(), createdAt: tx.createdAt || new Date() };
    devPaymentTransactions.set(id, record);
    return record;
  },

  async logActivity({ userId, type, fileCount = 0, inputBytes = 0, outputBytes = 0 }) {
    devActivities.push({
      id: crypto.randomUUID(),
      userId: userId ? userId.toString() : null,
      type,
      fileCount,
      inputBytes,
      outputBytes,
      createdAt: new Date(),
    });
  },

  async getDashboard(userId) {
    const uid = userId.toString();
    const user = await this.findById(uid);
    const items = devActivities.filter((a) => a.userId === uid);
    const merge = items.filter((a) => a.type === 'pdf-merge');
    const image = items.filter((a) => a.type === 'image-compress');

    const sum = (list, key) => list.reduce((acc, row) => acc + (row[key] || 0), 0);
    const mergeFiles = sum(merge, 'fileCount');
    const imageFiles = sum(image, 'fileCount');
    const bytesSaved = Math.max(
      0,
      (sum(merge, 'inputBytes') - sum(merge, 'outputBytes'))
        + (sum(image, 'inputBytes') - sum(image, 'outputBytes')),
    );

    return {
      user: user ? user.toPublicJSON() : null,
      stats: {
        pdfMerges: merge.length,
        imagesCompressed: imageFiles,
        filesProcessed: mergeFiles + imageFiles,
        bytesSaved,
      },
      recent: items.slice(-8).reverse().map((row) => ({
        id: row.id,
        type: row.type,
        fileCount: row.fileCount,
        inputBytes: row.inputBytes,
        outputBytes: row.outputBytes,
        createdAt: row.createdAt,
      })),
    };
  },
};

module.exports = { devStore, DevUser };
