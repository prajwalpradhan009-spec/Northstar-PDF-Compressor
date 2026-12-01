const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const config = require('../config/env');

/**
 * JWT + HTTP-only cookie helpers.
 *
 * The token only ever travels inside an HttpOnly cookie: the browser stores it
 * in the cookie jar where JavaScript cannot read it, so an XSS bug cannot steal
 * a session the way it could from localStorage.
 */

function hashSessionId(sessionId) {
  return crypto.createHash('sha256').update(String(sessionId)).digest('hex');
}

function generateSessionId() {
  return crypto.randomBytes(32).toString('base64url');
}

function signToken(user, { sessionId = null, rememberMe = false } = {}) {
  const payload = {
    sub: user._id.toString(),
    email: user.email,
    name: user.name,
    // Bumping `tokenVersion` on the user immediately invalidates old cookies.
    tv: user.tokenVersion || 0,
  };
  if (sessionId) payload.sid = sessionId;

  return jwt.sign(payload, config.auth.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: rememberMe ? `${config.auth.sessionMaxAgeDays}d` : '24h',
    issuer: 'northstar',
    audience: 'northstar-web',
  });
}

function verifyToken(token) {
  return jwt.verify(token, config.auth.jwtSecret, {
    algorithms: ['HS256'], // pinned: blocks `alg: none` and RS/HS confusion
    issuer: 'northstar',
    audience: 'northstar-web',
  });
}

function cookieOptions({ rememberMe = true } = {}) {
  const options = {
    httpOnly: true,
    secure: config.isProduction, // requires HTTPS in production
    sameSite: 'lax', // blocks cross-site POSTs while allowing normal top-level navigation
    path: '/',
  };
  if (rememberMe) {
    options.maxAge = config.auth.maxAgeMs;
  }
  return options;
}

function setSessionCookie(res, token, { rememberMe = false } = {}) {
  res.cookie(config.auth.cookieName, token, cookieOptions({ rememberMe }));
}

function clearSessionCookie(res) {
  // Match the same attributes as setSessionCookie, otherwise some browsers keep
  // the original cookie. maxAge 0 expires it immediately.
  res.clearCookie(config.auth.cookieName, { ...cookieOptions({ rememberMe: true }), maxAge: 0 });
}

module.exports = {
  hashSessionId,
  generateSessionId,
  signToken,
  verifyToken,
  setSessionCookie,
  clearSessionCookie,
  cookieOptions,
};
