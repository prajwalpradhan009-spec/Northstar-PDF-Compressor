const mongoose = require('mongoose');

/**
 * Persistent server-side session metadata.
 *
 * The cookie holds a signed JWT containing `sid` (the hashed session ID stored
 * here). Storing a hash of the session token ID allows per-session revocation,
 * session rotation on login, and listing active sessions in Account Settings
 * without ever persisting raw tokens in the database.
 */
const sessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    rememberMe: {
      type: Boolean,
      default: false,
    },
    userAgent: {
      type: String,
      default: '',
      maxlength: 256,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    lastUsedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
);

sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

sessionSchema.methods.isActive = function isActive() {
  if (this.revokedAt) return false;
  return this.expiresAt && this.expiresAt.getTime() > Date.now();
};

module.exports = mongoose.models.Session || mongoose.model('Session', sessionSchema);
