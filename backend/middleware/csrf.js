const crypto = require('node:crypto');
const config = require('../config/env');
const { HttpError } = require('../lib/validate');

const CSRF_COOKIE_NAME = 'northstar_csrf';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function issueCsrfToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function setCsrfCookie(res, token) {
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false, // readable by same-origin JS to echo in X-CSRF-Token header
    secure: config.isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: config.auth.maxAgeMs,
  });
}

function ensureCsrfCookie(req, res) {
  let token = req.cookies?.[CSRF_COOKIE_NAME];
  if (!token || typeof token !== 'string' || token.length < 16) {
    token = issueCsrfToken();
    setCsrfCookie(res, token);
  }
  return token;
}

function isTrustedOrigin(req, value) {
  if (!value) return false;
  let parsed;
  try {
    parsed = new URL(value).origin;
  } catch {
    return false;
  }
  if (config.cors.origins.has(parsed)) return true;
  const host = req.headers.host;
  if (!host) return false;
  return parsed === `http://${host}` || parsed === `https://${host}` || parsed === `${req.protocol}://${host}`;
}

/**
 * CSRF protection for cookie-authenticated state-changing requests.
 *
 * 1. Always validates Origin/Referer when present on mutating API calls.
 * 2. When a session cookie is sent alongside the `northstar_csrf` cookie,
 *    requires the matching `X-CSRF-Token` header (double-submit pattern).
 */
function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = req.headers.origin;
  const referer = req.headers.referer;
  if (origin && !isTrustedOrigin(req, origin)) {
    return next(new HttpError(403, 'Request origin is not permitted.'));
  }
  if (!origin && referer && !isTrustedOrigin(req, referer)) {
    return next(new HttpError(403, 'Request referer is not permitted.'));
  }

  const hasSessionCookie = Boolean(req.cookies?.[config.auth.cookieName]);
  const csrfCookie = req.cookies?.[CSRF_COOKIE_NAME];
  if (hasSessionCookie && csrfCookie) {
    const headerToken = req.get('x-csrf-token') || '';
    const a = Buffer.from(String(csrfCookie));
    const b = Buffer.from(String(headerToken));
    if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return next(new HttpError(403, 'Invalid or missing CSRF token. Refresh the page and try again.'));
    }
  }

  return next();
}

module.exports = {
  CSRF_COOKIE_NAME,
  issueCsrfToken,
  setCsrfCookie,
  ensureCsrfCookie,
  csrfProtection,
};
