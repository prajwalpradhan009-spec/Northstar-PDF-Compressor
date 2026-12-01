const { verifyToken, hashSessionId } = require('../lib/tokens');
const User = require('../models/User');
const Session = require('../models/Session');
const { HttpError } = require('../lib/validate');
const db = require('../config/db');
const config = require('../config/env');

/**
 * Require a valid session cookie.
 *
 * The JWT is only accepted if the user still exists, its `tokenVersion` still
 * matches, and (when `sid` is present) its persisted Session record has not
 * been revoked or expired.
 */
async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[config.auth.cookieName];
    if (!token) throw new HttpError(401, 'You need to sign in to continue.');

    let payload;
    try {
      payload = verifyToken(token);
    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        throw new HttpError(401, 'Your session has expired. Please sign in again.');
      }
      throw new HttpError(401, 'Your session is no longer valid. Please sign in again.');
    }

    const sessionHash = payload.sid ? hashSessionId(payload.sid) : null;
    let user;

    if (db.isConnected()) {
      user = await User.findById(payload.sub);
      if (user && sessionHash) {
        const session = await Session.findOne({ tokenHash: sessionHash, userId: user._id });
        if (!session || !session.isActive()) {
          throw new HttpError(401, 'Your session has expired or was signed out. Please sign in again.');
        }
        // Touch lastUsedAt periodically without delaying the request.
        if (!session.lastUsedAt || Date.now() - session.lastUsedAt.getTime() > 60 * 1000) {
          Session.updateOne({ _id: session._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {});
        }
      }
    } else if (!config.isProduction) {
      const { devStore } = require('../lib/devStore');
      user = await devStore.findById(payload.sub);
      if (user && sessionHash) {
        const session = await devStore.findActiveSession(sessionHash);
        if (!session || session.userId !== user._id.toString()) {
          throw new HttpError(401, 'Your session has expired or was signed out. Please sign in again.');
        }
        session.lastUsedAt = new Date();
      }
    } else {
      throw new HttpError(503, 'The account service is temporarily unavailable. Please try again shortly.');
    }

    if (!user) throw new HttpError(401, 'Your account could not be found. Please sign in again.');
    if ((user.tokenVersion || 0) !== (payload.tv || 0)) {
      throw new HttpError(401, 'Your session has been revoked. Please sign in again.');
    }

    req.user = user;
    req.sessionHash = sessionHash;
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * Require a verified email address on protected file processing & download endpoints.
 */
function requireVerified(req, res, next) {
  if (!req.user) {
    return next(new HttpError(401, 'You need to sign in to continue.'));
  }
  const verified = Boolean(req.user.emailVerified || req.user.verifiedAt);
  if (!verified) {
    const err = new HttpError(
      403,
      'Please verify your email address before processing files.',
      { emailVerified: false },
    );
    err.code = 'EMAIL_NOT_VERIFIED';
    return next(err);
  }
  return next();
}

module.exports = { requireAuth, requireVerified };
