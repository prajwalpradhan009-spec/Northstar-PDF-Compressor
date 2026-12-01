const express = require('express');
const rateLimit = require('express-rate-limit');
const controller = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');
const { HttpError } = require('../lib/validate');

const router = express.Router();

const isProd = process.env.NODE_ENV === 'production';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isProd ? 40 : 200,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
});

const passwordResetRequestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: isProd ? 5 : 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many reset requests. Please wait before requesting another email.' },
});

const passwordResetVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isProd ? 20 : 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many password reset attempts. Please wait a few minutes and try again.' },
});

const passwordResetResendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: isProd ? 5 : 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many verification code requests. Please wait before trying again.' },
});

const verificationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: isProd ? 10 : 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many verification requests. Please wait before trying again.' },
});

router.post('/signup', authLimiter, controller.signup);
router.post('/signin', authLimiter, controller.signin);
router.post('/verify-email', verificationLimiter, controller.verifyEmail);
router.post('/resend-verification', verificationLimiter, controller.resendVerification);
router.post('/forgot-password', passwordResetRequestLimiter, controller.forgotPassword);
router.post('/verify-otp', passwordResetVerifyLimiter, controller.verifyOtp);
router.post('/resend-otp', passwordResetResendLimiter, controller.resendOtp);
router.post('/reset-password', passwordResetVerifyLimiter, controller.resetPassword);
router.post('/logout', controller.logout);

router.get('/me', requireAuth, controller.me);
router.patch('/me', requireAuth, controller.updateProfile);
router.get('/sessions', requireAuth, controller.listSessions);
router.delete('/sessions/:id', requireAuth, controller.revokeSession);
router.post('/logout-all', requireAuth, controller.logoutAll);
router.delete('/account', requireAuth, controller.deleteAccount);

router.all('/', (req) => {
  throw new HttpError(404, 'Unknown auth endpoint.');
});

module.exports = router;
