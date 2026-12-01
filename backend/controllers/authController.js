const crypto = require('node:crypto');
const User = require('../models/User');
const Session = require('../models/Session');
const Activity = require('../models/Activity');
const db = require('../config/db');
const config = require('../config/env');
const { devStore } = require('../lib/devStore');
const {
  sendPasswordResetCode,
  sendEmailVerificationLink,
  sendPasswordChangedNotice,
} = require('../lib/email');
const {
  generateSessionId,
  hashSessionId,
  signToken,
  verifyToken,
  setSessionCookie,
  clearSessionCookie,
} = require('../lib/tokens');
const { ensureCsrfCookie } = require('../middleware/csrf');
const {
  HttpError,
  validateSignup,
  validateSignin,
  validateOtpVerification,
  validatePasswordReset,
  assertNoErrors,
} = require('../lib/validate');

const RESET_CODE_MAX_ATTEMPTS = 5;
const RESET_REQUEST_COOLDOWN_MS = 60 * 1000;
const RESET_REQUEST_WINDOW_MS = 60 * 60 * 1000;
const RESET_REQUEST_MAX_PER_WINDOW = 5;
const RESET_TOKEN_TTL_MS = 10 * 60 * 1000;
const VERIFY_TOKEN_TTL_HOURS = 24;
const VERIFY_TOKEN_TTL_MS = VERIFY_TOKEN_TTL_HOURS * 60 * 60 * 1000;
const GENERIC_RESET_MESSAGE = 'If an account with that email exists, a verification code has been sent.';
const GENERIC_VERIFY_MESSAGE = 'If an unverified account exists for that email, a verification link has been sent.';

function hashResetCode(email, code) {
  return crypto.createHmac('sha256', config.auth.jwtSecret)
    .update(`${email}:${code}`)
    .digest('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function safeHashMatch(expected, submitted) {
  if (typeof expected !== 'string' || typeof submitted !== 'string') return false;
  const expectedBuffer = Buffer.from(expected, 'hex');
  const submittedBuffer = Buffer.from(submitted, 'hex');
  return expectedBuffer.length === submittedBuffer.length
    && expectedBuffer.length > 0
    && crypto.timingSafeEqual(expectedBuffer, submittedBuffer);
}

function genericResetResponse(res) {
  res.json({
    message: GENERIC_RESET_MESSAGE,
    expiresInMinutes: config.email.otpExpiresMinutes,
  });
}

function clearResetAuthorization() {
  return {
    passwordResetCodeHash: null,
    passwordResetExpiresAt: null,
    passwordResetAttempts: 0,
    passwordResetVerified: false,
    passwordResetTokenHash: null,
    passwordResetTokenExpiresAt: null,
  };
}

function resolveAppOrigin(req) {
  if (config.cors.frontendUrl) return config.cors.frontendUrl;
  const host = req.headers.host;
  if (host) return `${req.protocol}://${host}`;
  return 'http://localhost:5173';
}

function buildVerifyUrl(req, rawToken, email) {
  const origin = resolveAppOrigin(req);
  const url = new URL('/verify-email', origin);
  url.searchParams.set('token', rawToken);
  if (email) url.searchParams.set('email', email);
  return url.toString();
}

async function createAndSetSession(req, res, user, { rememberMe = false } = {}) {
  const sessionId = generateSessionId();
  const tokenHash = hashSessionId(sessionId);
  const ttlMs = rememberMe ? config.auth.maxAgeMs : 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);
  const userAgent = String(req.get('user-agent') || '').slice(0, 256);

  if (db.isConnected()) {
    await Session.create({
      userId: user._id,
      tokenHash,
      rememberMe: Boolean(rememberMe),
      userAgent,
      expiresAt,
    });
  } else if (!config.isProduction) {
    await devStore.createSession({
      userId: user._id,
      tokenHash,
      rememberMe: Boolean(rememberMe),
      userAgent,
      expiresAt,
    });
  }

  const jwtToken = signToken(user, { sessionId, rememberMe });
  setSessionCookie(res, jwtToken, { rememberMe });
  ensureCsrfCookie(req, res);
}

/* ------------------------------------------------------------------ *
 * POST /api/auth/signup
 * ------------------------------------------------------------------ */
async function signup(req, res, next) {
  try {
    const { errors, value } = validateSignup(req.body || {});
    assertNoErrors(errors);

    const rawVerifyToken = crypto.randomBytes(32).toString('base64url');
    const verifyTokenHash = hashToken(rawVerifyToken);
    const verifyExpiresAt = new Date(Date.now() + VERIFY_TOKEN_TTL_MS);
    const now = new Date();

    if (!db.isConnected()) {
      if (config.isProduction) {
        throw new HttpError(503, 'The account service is temporarily unavailable. Please try again shortly.');
      }
      const existing = await devStore.findByEmail(value.email);
      if (existing) {
        throw new HttpError(409, 'An account with that email already exists.', {
          email: 'An account with that email already exists.',
        });
      }
      const user = await devStore.createUser({
        name: value.name,
        email: value.email,
        password: value.password,
      });
      user.emailVerificationTokenHash = verifyTokenHash;
      user.emailVerificationExpiresAt = verifyExpiresAt;
      user.emailVerificationRequestedAt = now;
      user.emailVerificationRequestWindowAt = now;
      user.emailVerificationRequestCount = 1;
      await user.save();

      let emailSent = false;
      if (config.email.configured) {
        try {
          await sendEmailVerificationLink(value.email, buildVerifyUrl(req, rawVerifyToken, value.email), VERIFY_TOKEN_TTL_HOURS);
          emailSent = true;
        } catch (err) {
          console.error(`[auth] verification email delivery failed: ${err.message}`);
        }
      }

      return res.status(201).json({
        message: emailSent
          ? 'Account created. Check your email for the verification link before signing in.'
          : 'Account created. Verify your email before processing files.',
        requiresEmailVerification: true,
        emailSent,
        user: user.toPublicJSON(),
      });
    }

    const existing = await User.findOne({ email: value.email }).lean();
    if (existing) {
      throw new HttpError(409, 'An account with that email already exists.', {
        email: 'An account with that email already exists.',
      });
    }

    let user;
    try {
      user = new User({
        name: value.name,
        email: value.email,
        passwordHash: value.password,
        emailVerified: false,
        verifiedAt: null,
        termsAcceptedAt: now,
        emailVerificationTokenHash: verifyTokenHash,
        emailVerificationExpiresAt: verifyExpiresAt,
        emailVerificationRequestedAt: now,
        emailVerificationRequestWindowAt: now,
        emailVerificationRequestCount: 1,
      });
      await user.save();
    } catch (error) {
      if (error && error.code === 11000) {
        throw new HttpError(409, 'An account with that email already exists.', {
          email: 'An account with that email already exists.',
        });
      }
      if (error && error.errors) {
        throw new HttpError(400, Object.values(error.errors)[0].message, error.errors);
      }
      throw error;
    }

    let emailSent = false;
    if (config.email.configured) {
      try {
        await sendEmailVerificationLink(value.email, buildVerifyUrl(req, rawVerifyToken, value.email), VERIFY_TOKEN_TTL_HOURS);
        emailSent = true;
      } catch (err) {
        console.error(`[auth] verification email delivery failed: ${err.message}`);
      }
    }

    return res.status(201).json({
      message: emailSent
        ? 'Account created. Check your email for a verification link.'
        : 'Account created. Email verification is required before processing files.',
      requiresEmailVerification: true,
      emailSent,
      user: user.toPublicJSON(),
    });
  } catch (error) {
    return next(error);
  }
}

/* ------------------------------------------------------------------ *
 * POST /api/auth/verify-email
 * ------------------------------------------------------------------ */
async function verifyEmail(req, res, next) {
  try {
    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!rawToken || rawToken.length < 24 || rawToken.length > 160) {
      throw new HttpError(400, 'This verification link is invalid or has expired.');
    }

    const tokenHash = hashToken(rawToken);
    const now = new Date();

    if (!db.isConnected()) {
      if (config.isProduction) {
        throw new HttpError(503, 'The account service is temporarily unavailable. Please try again shortly.');
      }
      const user = await devStore.findByVerificationTokenHash(tokenHash);
      if (!user || !user.emailVerificationExpiresAt || user.emailVerificationExpiresAt.getTime() <= now.getTime()) {
        throw new HttpError(400, 'This verification link is invalid or has expired. Request a new verification email.');
      }
      user.emailVerified = true;
      user.verifiedAt = now;
      user.emailVerificationTokenHash = null;
      user.emailVerificationExpiresAt = null;
      await user.save();
      return res.json({
        message: 'Email verified successfully. You can now use all NorthStar tools.',
        verified: true,
        user: user.toPublicJSON(),
      });
    }

    const user = await User.findOneAndUpdate(
      {
        emailVerificationTokenHash: tokenHash,
        emailVerificationExpiresAt: { $gt: now },
      },
      {
        $set: {
          emailVerified: true,
          verifiedAt: now,
          emailVerificationTokenHash: null,
          emailVerificationExpiresAt: null,
        },
      },
      { new: true },
    );

    if (!user) {
      throw new HttpError(400, 'This verification link is invalid or has expired. Request a new verification email.');
    }

    return res.json({
      message: 'Email verified successfully. You can now use all NorthStar tools.',
      verified: true,
      user: user.toPublicJSON(),
    });
  } catch (error) {
    return next(error);
  }
}

/* ------------------------------------------------------------------ *
 * POST /api/auth/resend-verification
 * ------------------------------------------------------------------ */
async function resendVerification(req, res, next) {
  try {
    const rawEmail = req.user?.email || req.body?.email;
    const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
    const { errors } = validateSignin({ email, password: 'unused' });
    if (errors.email || email.length > 254) {
      const message = errors.email || 'Please enter a valid email address.';
      throw new HttpError(400, message, { email: message });
    }

    if (!config.email.configured) {
      throw new HttpError(503, 'Email delivery is not configured yet. Please contact the site administrator.');
    }

    const now = new Date();
    const cooldownBefore = new Date(now.getTime() - RESET_REQUEST_COOLDOWN_MS);
    const windowBefore = new Date(now.getTime() - RESET_REQUEST_WINDOW_MS);
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(now.getTime() + VERIFY_TOKEN_TTL_MS);

    if (!db.isConnected()) {
      if (config.isProduction) {
        throw new HttpError(503, 'The account service is temporarily unavailable. Please try again shortly.');
      }
      const user = await devStore.findByEmail(email);
      if (!user || user.emailVerified) return res.json({ message: GENERIC_VERIFY_MESSAGE });
      if (user.emailVerificationRequestedAt && user.emailVerificationRequestedAt > cooldownBefore) {
        return res.json({ message: GENERIC_VERIFY_MESSAGE });
      }
      user.emailVerificationTokenHash = tokenHash;
      user.emailVerificationExpiresAt = expiresAt;
      user.emailVerificationRequestedAt = now;
      await user.save();
      try {
        await sendEmailVerificationLink(email, buildVerifyUrl(req, rawToken, email), VERIFY_TOKEN_TTL_HOURS);
      } catch (err) {
        console.error(`[auth] verification resend failed: ${err.message}`);
      }
      return res.json({ message: GENERIC_VERIFY_MESSAGE });
    }

    const newWindow = {
      $or: [
        { $eq: [{ $ifNull: ['$emailVerificationRequestWindowAt', null] }, null] },
        { $lte: ['$emailVerificationRequestWindowAt', windowBefore] },
      ],
    };

    const updated = await User.findOneAndUpdate(
      {
        email,
        emailVerified: { $ne: true },
        $and: [
          {
            $or: [
              { emailVerificationRequestedAt: { $exists: false } },
              { emailVerificationRequestedAt: null },
              { emailVerificationRequestedAt: { $lte: cooldownBefore } },
            ],
          },
          {
            $or: [
              { emailVerificationRequestWindowAt: { $exists: false } },
              { emailVerificationRequestWindowAt: null },
              { emailVerificationRequestWindowAt: { $lte: windowBefore } },
              { emailVerificationRequestCount: { $lt: RESET_REQUEST_MAX_PER_WINDOW } },
            ],
          },
        ],
      },
      [
        {
          $set: {
            emailVerificationTokenHash: tokenHash,
            emailVerificationExpiresAt: expiresAt,
            emailVerificationRequestedAt: now,
            emailVerificationRequestWindowAt: {
              $cond: [newWindow, now, '$emailVerificationRequestWindowAt'],
            },
            emailVerificationRequestCount: {
              $cond: [
                newWindow,
                1,
                { $add: [{ $ifNull: ['$emailVerificationRequestCount', 0] }, 1] },
              ],
            },
          },
        },
      ],
      { new: true },
    );

    if (!updated) return res.json({ message: GENERIC_VERIFY_MESSAGE });

    try {
      await sendEmailVerificationLink(email, buildVerifyUrl(req, rawToken, email), VERIFY_TOKEN_TTL_HOURS);
    } catch (error) {
      await User.updateOne(
        { _id: updated._id, emailVerificationTokenHash: tokenHash },
        { $set: { emailVerificationTokenHash: null, emailVerificationExpiresAt: null } },
      );
      console.error(`[auth] verification email delivery failed: ${error?.message}`);
    }

    return res.json({ message: GENERIC_VERIFY_MESSAGE });
  } catch (error) {
    return next(error);
  }
}

/* ------------------------------------------------------------------ *
 * POST /api/auth/signin
 * ------------------------------------------------------------------ */
async function signin(req, res, next) {
  try {
    const { errors, value } = validateSignin(req.body || {});
    assertNoErrors(errors);
    const rememberMe = Boolean(req.body?.rememberMe);

    // If caller already had a session cookie, revoke the previous session on rotation.
    const previousToken = req.cookies?.[config.auth.cookieName];
    if (previousToken) {
      try {
        const prev = verifyToken(previousToken);
        if (prev?.sid) {
          const prevHash = hashSessionId(prev.sid);
          if (db.isConnected()) await Session.updateOne({ tokenHash: prevHash }, { $set: { revokedAt: new Date() } });
          else if (!config.isProduction) await devStore.revokeSessionByHash(prevHash);
        }
      } catch {
        // Ignore expired/invalid old cookie during login rotation.
      }
    }

    if (!db.isConnected()) {
      if (config.isProduction) {
        throw new HttpError(503, 'The account service is temporarily unavailable. Please try again shortly.');
      }
      const user = await devStore.findByEmail(value.email);
      const ok = user ? await user.verifyPassword(value.password) : false;
      if (!user || !ok) {
        throw new HttpError(401, 'Incorrect email or password.');
      }
      user.lastLoginAt = new Date();
      await user.save();
      await createAndSetSession(req, res, user, { rememberMe });
      return res.json({ message: 'Welcome back!', user: user.toPublicJSON() });
    }

    const user = await User.findOne({ email: value.email });

    // Constant-time-style comparison even when account does not exist.
    const ok = user
      ? await user.verifyPassword(value.password)
      : await User.prototype.verifyPassword.call(
        { passwordHash: '$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinva' },
        value.password,
      );

    if (!user || !ok) {
      throw new HttpError(401, 'Incorrect email or password.');
    }

    user.lastLoginAt = new Date();
    await user.save({ validateBeforeSave: false });

    await createAndSetSession(req, res, user, { rememberMe });

    return res.json({ message: 'Welcome back!', user: user.toPublicJSON() });
  } catch (error) {
    return next(error);
  }
}

/* ------------------------------------------------------------------ *
 * POST /api/auth/forgot-password
 * ------------------------------------------------------------------ */
async function requestPasswordReset(req, res, next) {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const { errors } = validateSignin({ email, password: 'unused' });
    if (errors.email || email.length > 254) {
      const message = errors.email || 'Please enter a valid email address.';
      throw new HttpError(400, message, { email: message });
    }

    if (!db.isConnected()) {
      throw new HttpError(503, 'The account service is temporarily unavailable. Please try again shortly.');
    }
    if (!config.email.configured) {
      throw new HttpError(503, 'Password reset email is not configured yet. Please contact the site administrator.');
    }

    const user = await User.findOne({ email }).select('_id');
    if (!user) return genericResetResponse(res);

    const now = new Date();
    const cooldownBefore = new Date(now.getTime() - RESET_REQUEST_COOLDOWN_MS);
    const windowBefore = new Date(now.getTime() - RESET_REQUEST_WINDOW_MS);
    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = hashResetCode(email, code);
    const newWindow = {
      $or: [
        { $eq: [{ $ifNull: ['$passwordResetRequestWindowAt', null] }, null] },
        { $lte: ['$passwordResetRequestWindowAt', windowBefore] },
      ],
    };

    const resetUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        $and: [
          {
            $or: [
              { passwordResetRequestedAt: { $exists: false } },
              { passwordResetRequestedAt: null },
              { passwordResetRequestedAt: { $lte: cooldownBefore } },
            ],
          },
          {
            $or: [
              { passwordResetRequestWindowAt: { $exists: false } },
              { passwordResetRequestWindowAt: null },
              { passwordResetRequestWindowAt: { $lte: windowBefore } },
              { passwordResetRequestCount: { $lt: RESET_REQUEST_MAX_PER_WINDOW } },
            ],
          },
        ],
      },
      [
        {
          $set: {
            passwordResetCodeHash: codeHash,
            passwordResetExpiresAt: new Date(now.getTime() + config.email.otpExpiresMinutes * 60 * 1000),
            passwordResetAttempts: 0,
            passwordResetVerified: false,
            passwordResetTokenHash: null,
            passwordResetTokenExpiresAt: null,
            passwordResetRequestedAt: now,
            passwordResetRequestWindowAt: {
              $cond: [newWindow, now, '$passwordResetRequestWindowAt'],
            },
            passwordResetRequestCount: {
              $cond: [
                newWindow,
                1,
                { $add: [{ $ifNull: ['$passwordResetRequestCount', 0] }, 1] },
              ],
            },
          },
        },
      ],
      { new: true },
    );

    if (!resetUser) return genericResetResponse(res);

    try {
      await sendPasswordResetCode(email, code);
    } catch (error) {
      await User.updateOne(
        { _id: resetUser._id, passwordResetCodeHash: codeHash },
        { $set: clearResetAuthorization() },
      );
      const reason = [
        error?.code,
        error?.command,
        error?.responseCode,
        error?.message,
      ].filter(Boolean).join(' | ') || 'unknown error';
      const provider = config.email.provider === 'resend'
        ? 'Resend API'
        : `${config.email.smtp.host}:${config.email.smtp.port}`;
      console.error(
        `[auth] password reset email delivery failed via ${provider}: ${reason}`,
      );
    }

    return genericResetResponse(res);
  } catch (error) {
    return next(error);
  }
}

/* ------------------------------------------------------------------ *
 * POST /api/auth/verify-otp
 * ------------------------------------------------------------------ */
async function verifyOtp(req, res, next) {
  try {
    if (!db.isConnected()) {
      throw new HttpError(503, 'The account service is temporarily unavailable. Please try again shortly.');
    }

    const { errors, value } = validateOtpVerification(req.body || {});
    assertNoErrors(errors);

    const user = await User.findOne({ email: value.email }).select(
      '+passwordResetCodeHash +passwordResetExpiresAt +passwordResetAttempts +passwordResetVerified',
    );
    if (
      !user
      || !user.passwordResetCodeHash
      || !user.passwordResetExpiresAt
    ) {
      throw new HttpError(400, 'The verification code is incorrect or expired.');
    }
    if (user.passwordResetAttempts >= RESET_CODE_MAX_ATTEMPTS) {
      throw new HttpError(429, 'Too many incorrect verification codes. Request a new code.');
    }

    if (user.passwordResetExpiresAt.getTime() <= Date.now()) {
      const matchesExpiredCode = safeHashMatch(user.passwordResetCodeHash, hashResetCode(value.email, value.otp));
      await User.updateOne(
        {
          _id: user._id,
          passwordResetCodeHash: user.passwordResetCodeHash,
          passwordResetExpiresAt: { $lte: new Date() },
        },
        { $set: clearResetAuthorization() },
      );
      if (matchesExpiredCode) {
        throw new HttpError(400, 'That verification code has expired. Request a new code.');
      }
      throw new HttpError(400, 'The verification code is incorrect or expired.');
    }

    if (!safeHashMatch(user.passwordResetCodeHash, hashResetCode(value.email, value.otp))) {
      const attemptedUser = await User.findOneAndUpdate(
        {
          _id: user._id,
          passwordResetCodeHash: user.passwordResetCodeHash,
          passwordResetExpiresAt: { $gt: new Date() },
          passwordResetAttempts: { $lt: RESET_CODE_MAX_ATTEMPTS },
        },
        { $inc: { passwordResetAttempts: 1 } },
        { new: true },
      ).select('+passwordResetAttempts');

      if (attemptedUser?.passwordResetAttempts >= RESET_CODE_MAX_ATTEMPTS) {
        await User.updateOne(
          {
            _id: user._id,
            passwordResetCodeHash: user.passwordResetCodeHash,
            passwordResetAttempts: { $gte: RESET_CODE_MAX_ATTEMPTS },
          },
          { $set: clearResetAuthorization() },
        );
        throw new HttpError(429, 'Too many incorrect verification codes. Request a new code.');
      }
      throw new HttpError(400, 'That verification code is incorrect.');
    }

    const resetToken = crypto.randomBytes(32).toString('base64url');
    const verifiedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        passwordResetCodeHash: user.passwordResetCodeHash,
        passwordResetExpiresAt: { $gt: new Date() },
        passwordResetAttempts: { $lt: RESET_CODE_MAX_ATTEMPTS },
      },
      {
        $set: {
          passwordResetCodeHash: null,
          passwordResetExpiresAt: null,
          passwordResetAttempts: 0,
          passwordResetVerified: true,
          passwordResetTokenHash: hashToken(resetToken),
          passwordResetTokenExpiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        },
      },
      { new: true },
    );
    if (!verifiedUser) throw new HttpError(400, 'The verification code is incorrect or expired.');

    return res.json({ resetToken });
  } catch (error) {
    return next(error);
  }
}

/* ------------------------------------------------------------------ *
 * POST /api/auth/reset-password
 * ------------------------------------------------------------------ */
async function resetPassword(req, res, next) {
  try {
    if (!db.isConnected()) {
      throw new HttpError(503, 'The account service is temporarily unavailable. Please try again shortly.');
    }

    const { errors, value } = validatePasswordReset(req.body || {});
    assertNoErrors(errors);

    const user = await User.findOne({ email: value.email }).select(
      '+passwordResetVerified +passwordResetTokenHash +passwordResetTokenExpiresAt',
    );
    if (
      !user
      || !user.passwordResetVerified
      || !user.passwordResetTokenHash
      || !user.passwordResetTokenExpiresAt
    ) {
      throw new HttpError(400, 'Your reset authorization is invalid or expired. Verify your email code again.');
    }
    if (user.passwordResetTokenExpiresAt.getTime() <= Date.now()) {
      await User.updateOne(
        {
          _id: user._id,
          passwordResetTokenHash: user.passwordResetTokenHash,
          passwordResetTokenExpiresAt: { $lte: new Date() },
        },
        { $set: clearResetAuthorization() },
      );
      throw new HttpError(400, 'Your reset authorization is invalid or expired. Verify your email code again.');
    }
    if (!safeHashMatch(user.passwordResetTokenHash, hashToken(value.resetToken))) {
      throw new HttpError(400, 'Your reset authorization is invalid or expired. Verify your email code again.');
    }

    const passwordHash = await User.hashPassword(value.newPassword);
    const update = await User.updateOne(
      {
        _id: user._id,
        passwordResetVerified: true,
        passwordResetTokenHash: user.passwordResetTokenHash,
        passwordResetTokenExpiresAt: { $gt: new Date() },
      },
      {
        $set: {
          passwordHash,
          ...clearResetAuthorization(),
        },
        $inc: { tokenVersion: 1 },
      },
    );
    if (update.modifiedCount !== 1) {
      throw new HttpError(400, 'Your reset authorization is invalid or expired. Verify your email code again.');
    }

    await Session.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    ).catch(() => {});

    clearSessionCookie(res);

    if (config.email.configured) {
      sendPasswordChangedNotice(value.email).catch((err) => {
        console.warn(`[auth] could not send password changed notice: ${err.message}`);
      });
    }

    return res.json({ message: 'Your password has been reset. Sign in with your new password.' });
  } catch (error) {
    return next(error);
  }
}

const forgotPassword = (req, res, next) => requestPasswordReset(req, res, next);
const resendOtp = (req, res, next) => requestPasswordReset(req, res, next);

/* ------------------------------------------------------------------ *
 * POST /api/auth/logout
 * ------------------------------------------------------------------ */
async function logout(req, res, next) {
  try {
    const token = req.cookies?.[config.auth.cookieName];
    if (token) {
      try {
        const payload = verifyToken(token);
        if (payload?.sid) {
          const sessionHash = hashSessionId(payload.sid);
          if (db.isConnected()) {
            await Session.updateOne({ tokenHash: sessionHash }, { $set: { revokedAt: new Date() } });
          } else if (!config.isProduction) {
            await devStore.revokeSessionByHash(sessionHash);
          }
        }
      } catch {
        // Always clear the cookie even if the token already expired.
      }
    }
    clearSessionCookie(res);
    return res.json({ message: 'You have been signed out.' });
  } catch (error) {
    return next(error);
  }
}

/* ------------------------------------------------------------------ *
 * GET /api/auth/me — restore valid session & refresh CSRF cookie
 * ------------------------------------------------------------------ */
async function me(req, res, next) {
  try {
    if (!db.isConnected() && config.isProduction) {
      throw new HttpError(503, 'The account service is temporarily unavailable.');
    }
    ensureCsrfCookie(req, res);
    return res.json({ user: req.user.toPublicJSON() });
  } catch (error) {
    return next(error);
  }
}

/* ------------------------------------------------------------------ *
 * PATCH /api/auth/me — update display name
 * ------------------------------------------------------------------ */
async function updateProfile(req, res, next) {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (name.length < 2) throw new HttpError(400, 'Full name must be at least 2 characters.', { name: 'Full name must be at least 2 characters.' });
    if (name.length > 80) throw new HttpError(400, 'Full name must be 80 characters or fewer.', { name: 'Full name must be 80 characters or fewer.' });

    req.user.name = name;
    await req.user.save();

    // Re-issue cookie preserving current session ID if present.
    let sessionId = null;
    let rememberMe = false;
    const token = req.cookies?.[config.auth.cookieName];
    if (token) {
      try {
        const payload = verifyToken(token);
        sessionId = payload?.sid || null;
      } catch {
        sessionId = null;
      }
    }
    if (db.isConnected() && req.sessionHash) {
      const currentSession = await Session.findOne({ tokenHash: req.sessionHash }).lean();
      rememberMe = Boolean(currentSession?.rememberMe);
    }
    setSessionCookie(res, signToken(req.user, { sessionId, rememberMe }), { rememberMe });

    return res.json({ message: 'Profile updated.', user: req.user.toPublicJSON() });
  } catch (error) {
    return next(error);
  }
}

/* ------------------------------------------------------------------ *
 * GET /api/auth/sessions & DELETE /api/auth/sessions/:id
 * ------------------------------------------------------------------ */
async function listSessions(req, res, next) {
  try {
    let sessions = [];
    if (db.isConnected()) {
      sessions = await Session.find({
        userId: req.user._id,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      })
        .sort({ lastUsedAt: -1 })
        .limit(20)
        .lean();
    } else if (!config.isProduction) {
      sessions = await devStore.listSessions(req.user._id);
    }

    return res.json({
      sessions: sessions.map((s) => ({
        id: s._id.toString(),
        userAgent: s.userAgent || 'Browser session',
        rememberMe: Boolean(s.rememberMe),
        createdAt: s.createdAt,
        lastUsedAt: s.lastUsedAt,
        expiresAt: s.expiresAt,
        current: Boolean(req.sessionHash && s.tokenHash === req.sessionHash),
      })),
    });
  } catch (error) {
    return next(error);
  }
}

async function revokeSession(req, res, next) {
  try {
    const id = String(req.params.id || '');
    if (!id) throw new HttpError(400, 'Session ID is required.');

    let revokedCurrent = false;
    if (db.isConnected()) {
      const session = await Session.findOneAndUpdate(
        { _id: id, userId: req.user._id, revokedAt: null },
        { $set: { revokedAt: new Date() } },
        { new: true },
      );
      if (!session) throw new HttpError(404, 'Session not found.');
      revokedCurrent = Boolean(req.sessionHash && session.tokenHash === req.sessionHash);
    } else if (!config.isProduction) {
      const sessions = await devStore.listSessions(req.user._id);
      const target = sessions.find((s) => s._id === id);
      if (!target) throw new HttpError(404, 'Session not found.');
      revokedCurrent = Boolean(req.sessionHash && target.tokenHash === req.sessionHash);
      await devStore.revokeSessionById(req.user._id, id);
    }

    if (revokedCurrent) clearSessionCookie(res);
    return res.json({ message: 'Session revoked.', revokedCurrent });
  } catch (error) {
    return next(error);
  }
}

/* ------------------------------------------------------------------ *
 * POST /api/auth/logout-all
 * ------------------------------------------------------------------ */
async function logoutAll(req, res, next) {
  try {
    req.user.tokenVersion = (req.user.tokenVersion || 0) + 1;
    await req.user.save({ validateBeforeSave: false });
    if (db.isConnected()) {
      await Session.updateMany({ userId: req.user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    } else if (!config.isProduction) {
      await devStore.revokeAllSessions(req.user._id);
    }
    clearSessionCookie(res);
    return res.json({ message: 'Signed out of all devices.' });
  } catch (error) {
    return next(error);
  }
}

/* ------------------------------------------------------------------ *
 * DELETE /api/auth/account (and DELETE /api/account)
 * Requires password reauthentication.
 * ------------------------------------------------------------------ */
async function deleteAccount(req, res, next) {
  try {
    const password = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    if (!password) {
      throw new HttpError(400, 'Enter your current password to delete your account.', {
        currentPassword: 'Current password is required.',
      });
    }

    const ok = await req.user.verifyPassword(password);
    if (!ok) {
      throw new HttpError(401, 'Current password is incorrect.', {
        currentPassword: 'Current password is incorrect.',
      });
    }

    if (db.isConnected()) {
      const userId = req.user._id;
      await Promise.all([
        Session.deleteMany({ userId }),
        Activity.deleteMany({ user: userId }),
        User.deleteOne({ _id: userId }),
      ]);
    } else if (!config.isProduction) {
      await devStore.deleteUserAndData(req.user._id);
    } else {
      throw new HttpError(503, 'The account service is temporarily unavailable.');
    }

    clearSessionCookie(res);
    return res.json({ message: 'Your account and associated metadata have been permanently deleted.' });
  } catch (error) {
    return next(error);
  }
}

/* ------------------------------------------------------------------ *
 * GET /api/dashboard — protected stats
 * ------------------------------------------------------------------ */
async function dashboard(req, res, next) {
  try {
    const userId = req.user._id;

    if (!db.isConnected()) {
      if (!config.isProduction) {
        const devDash = await devStore.getDashboard(userId);
        return res.json(devDash);
      }
      throw new HttpError(503, 'Dashboard statistics are temporarily unavailable.');
    }

    const rows = await Activity.aggregate([
      { $match: { user: userId } },
      {
        $group: {
          _id: '$type',
          runs: { $sum: 1 },
          files: { $sum: '$fileCount' },
          inputBytes: { $sum: '$inputBytes' },
          outputBytes: { $sum: '$outputBytes' },
        },
      },
    ]);

    const byType = Object.fromEntries(rows.map((row) => [row._id, row]));
    const empty = { runs: 0, files: 0, inputBytes: 0, outputBytes: 0 };
    const merge = byType['pdf-merge'] || empty;
    const image = byType['image-compress'] || empty;

    const recent = await Activity.find({ user: userId })
      .sort({ createdAt: -1 })
      .limit(8)
      .lean();

    return res.json({
      user: req.user.toPublicJSON(),
      stats: {
        pdfMerges: merge.runs,
        imagesCompressed: image.files,
        filesProcessed: merge.files + image.files,
        bytesSaved: Math.max(0, (merge.inputBytes - merge.outputBytes) + (image.inputBytes - image.outputBytes)),
      },
      recent: recent.map((row) => ({
        id: row._id.toString(),
        type: row.type,
        fileCount: row.fileCount,
        inputBytes: row.inputBytes,
        outputBytes: row.outputBytes,
        createdAt: row.createdAt,
      })),
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  signup,
  verifyEmail,
  resendVerification,
  signin,
  forgotPassword,
  verifyOtp,
  resendOtp,
  resetPassword,
  logout,
  me,
  updateProfile,
  listSessions,
  revokeSession,
  logoutAll,
  deleteAccount,
  dashboard,
};
