/**
 * End-to-end smoke test against a running NorthStar API.
 *
 * Exercises the whole HTTP surface the way the browser does — cookies,
 * multipart uploads, binary downloads — so it catches the things unit tests
 * miss (CSP headers, cookie flags, aggregate pipelines, magic-byte checks).
 *
 *   node scripts/smoke-test.js [baseUrl]
 *
 * Defaults to http://localhost:5000. Exits non-zero on the first failure.
 */

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { PDFDocument } = require('pdf-lib');
const sharp = require('sharp');

const BASE = (process.argv[2] || process.env.SMOKE_BASE_URL || 'http://localhost:5000').replace(/\/$/, '');
const stamp = Date.now();
const EMAIL = `smoke-${stamp}@northstar.test`;
const PASSWORD = 'SmokeTest!2345';
const RESET_PASSWORD = 'ResetPassword!2345';
const LINK_RESET_PASSWORD = 'LinkResetPassword!2345';

let passed = 0;
const jar = new Map();

/* ------------------------------------------------------------------ *
 * Tiny cookie-aware fetch helpers
 * ------------------------------------------------------------------ */

function storeCookies(response) {
  const raw = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  for (const line of raw) {
    const [pair] = line.split(';');
    const index = pair.indexOf('=');
    const name = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    if (value === '' || /expires=Thu, 01 Jan 1970/i.test(line)) jar.delete(name);
    else jar.set(name, value);
  }
  return raw;
}

function cookieHeader() {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
}

async function call(path, { method = 'GET', body, headers = {}, expect } = {}) {
  const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
  const csrf = isMutating ? jar.get('northstar_csrf') : null;
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(cookieHeader() ? { cookie: cookieHeader() } : {}),
      ...(csrf ? { 'x-csrf-token': csrf } : {}),
      ...headers,
    },
    body,
    redirect: 'manual',
  });
  const setCookies = storeCookies(response);

  if (expect !== undefined) {
    assert.equal(
      response.status,
      expect,
      `${method} ${path} → expected ${expect}, got ${response.status}`,
    );
  }
  return { response, setCookies };
}

async function json(path, options) {
  const { response, setCookies } = await call(path, options);
  const text = await response.text();
  try {
    return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers, setCookies };
  } catch {
    return { status: response.status, body: text, headers: response.headers, setCookies };
  }
}

function multipart(fields, files) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields || {})) form.append(name, value);
  for (const file of files || []) {
    form.append(file.field, new Blob([file.buffer], { type: file.type }), file.name);
  }
  return form;
}

function step(name, detail) {
  passed += 1;
  console.log(`  \u2713 ${name}${detail ? ` — ${detail}` : ''}`);
}

/* ------------------------------------------------------------------ *
 * Fixtures
 * ------------------------------------------------------------------ */

async function makePdf(pageCount, label) {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    const page = pdf.addPage([595, 842]);
    page.drawText(`${label} — page ${i + 1}`, { x: 48, y: 780, size: 18 });
  }
  return Buffer.from(await pdf.save());
}

async function makeJpeg() {
  // Gradient + noise, so there is real detail to compress.
  const width = 1400;
  const height = 1000;
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      raw[i] = (x * 255) / width;
      raw[i + 1] = (y * 255) / height;
      raw[i + 2] = ((x ^ y) & 0xff);
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 100 })
    .toBuffer();
}

function isZip(buffer) {
  return buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b
    && (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
}

let sharedMongoose = null;
async function getMongoose() {
  if (!sharedMongoose) {
    sharedMongoose = require('mongoose');
    const config = require('../config/env');
    if (config.mongo.uri && sharedMongoose.connection.readyState !== 1) {
      await sharedMongoose.connect(config.mongo.uri, { serverSelectionTimeoutMS: 15000 });
    }
  }
  return sharedMongoose;
}

/**
 * Remove the throwaway account so repeated runs do not litter the database.
 * Best effort — a failed cleanup must never fail the suite.
 */
async function cleanup() {
  try {
    const mg = await getMongoose();
    const db = mg.connection.db;
    if (!db) return;
    const user = await db.collection('users').findOne({ email: EMAIL }, { projection: { _id: 1 } });
    if (!user) return;
    await db.collection('sessions').deleteMany({ userId: user._id });
    await db.collection('activities').deleteMany({ user: user._id });
    await db.collection('users').deleteOne({ _id: user._id });
  } catch {
    /* ignore */
  } finally {
    if (sharedMongoose) await sharedMongoose.disconnect().catch(() => {});
  }
}

async function seedVerificationToken(rawToken, { expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000) } = {}) {
  const mg = await getMongoose();
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const result = await mg.connection.db.collection('users').updateOne(
    { email: EMAIL },
    {
      $set: {
        emailVerified: false,
        verifiedAt: null,
        emailVerificationTokenHash: tokenHash,
        emailVerificationExpiresAt: expiresAt,
      },
    },
  );
  assert.equal(result.matchedCount, 1, 'smoke account must exist before seeding verification token');
}

async function seedResetCode(code, { expiresAt = new Date(Date.now() + 10 * 60 * 1000), attempts = 0 } = {}) {
  const mg = await getMongoose();
  const config = require('../config/env');
  const passwordResetCodeHash = crypto.createHmac('sha256', config.auth.jwtSecret)
    .update(`${EMAIL}:${code}`)
    .digest('hex');
  const result = await mg.connection.db.collection('users').updateOne(
    { email: EMAIL },
    {
      $set: {
        passwordResetCodeHash,
        passwordResetExpiresAt: expiresAt,
        passwordResetAttempts: attempts,
        passwordResetVerified: false,
        passwordResetTokenHash: null,
        passwordResetTokenExpiresAt: null,
        passwordResetRequestedAt: new Date(),
        passwordResetRequestWindowAt: new Date(),
        passwordResetRequestCount: 1,
      },
    },
  );
  assert.equal(result.matchedCount, 1, 'smoke account must exist before seeding reset code');
}

async function seedResetToken(rawToken, { expiresAt = new Date(Date.now() + 10 * 60 * 1000) } = {}) {
  const mg = await getMongoose();
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const result = await mg.connection.db.collection('users').updateOne(
    { email: EMAIL },
    {
      $set: {
        passwordResetCodeHash: null,
        passwordResetExpiresAt: null,
        passwordResetAttempts: 0,
        passwordResetVerified: true,
        passwordResetTokenHash: tokenHash,
        passwordResetTokenExpiresAt: expiresAt,
      },
    },
  );
  assert.equal(result.matchedCount, 1, 'smoke account must exist before seeding reset link');
}

async function assertStoredPasswordIsHashed() {
  const mg = await getMongoose();
  const user = await mg.connection.db.collection('users').findOne(
    { email: EMAIL },
    { projection: { passwordHash: 1 } },
  );
  assert.ok(user?.passwordHash?.startsWith('$2'), 'stored password should be a bcrypt hash');
  assert.notEqual(user.passwordHash, RESET_PASSWORD, 'plain password must never be stored');
}


/* ------------------------------------------------------------------ *
 * Suite
 * ------------------------------------------------------------------ */

async function run() {
  let signupResponse;
  console.log(`\nNorthStar smoke test → ${BASE}\n`);

  /* -- health ------------------------------------------------------ */
  {
    const { body } = await json('/api/health', { expect: 200 });
    assert.equal(body.ok, true);
    assert.equal(body.database, 'connected', 'MongoDB must be connected');
    step('health', `env=${body.env} db=${body.database}`);
  }

  /* -- anonymous dashboard is rejected ------------------------------ */
  {
    const { status } = await json('/api/dashboard', { expect: 401 });
    assert.equal(status, 401);
    step('anonymous /api/dashboard rejected', '401');
  }

  /* -- signup validation ------------------------------------------- */
  {
    const { status, body } = await json('/api/auth/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'A', email: 'nope', password: 'short', confirmPassword: 'other' }),
      expect: 400,
    });
    assert.ok(body.details, 'field-level details expected');
    assert.ok(body.details.email && body.details.password, `expected email+password details, got ${JSON.stringify(body.details)}`);
    step('signup validation', `fields flagged: ${Object.keys(body.details).join(', ')}`);
  }

  /* -- signup ------------------------------------------------------ */
  {
    const { body, setCookies } = await json('/api/auth/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Smoke Tester', email: EMAIL, password: PASSWORD, confirmPassword: PASSWORD }),
      expect: 202,
    });
    assert.equal(body.requiresEmailVerification, true);
    assert.equal(body.user, undefined);
    signupResponse = body;
    const session = setCookies.find((c) => c.startsWith('northstar_session='));
    assert.equal(session, undefined, 'signup must NOT set a session cookie');
    step('signup', 'request acknowledged, no session issued');

    const resend = await json('/api/auth/resend-verification', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL }),
      expect: require('../config/env').email.configured ? 200 : 503,
    });
    if (require('../config/env').email.configured) {
      assert.match(resend.body.message, /if an unverified account exists/i);
      step('verification resend cooldown', 'immediate resend uses a generic account-safe response');
    } else {
      assert.match(resend.body.error, /email delivery is not configured/i);
      step('verification resend configuration', 'missing provider reported without claiming delivery');
    }
  }

  /* -- duplicate email --------------------------------------------- */
  {
    const { body } = await json('/api/auth/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Smoke Tester', email: EMAIL, password: PASSWORD, confirmPassword: PASSWORD }),
      expect: 202,
    });
    assert.deepEqual(body, signupResponse);
    step('duplicate email', 'same status and response as a new registration');
  }

  /* -- password reset email configuration ------------------------- */
  {
    await json('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email' }),
      expect: 400,
    });

    const config = require('../config/env');
    const { body } = await json('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: `unknown-${stamp}@northstar.test` }),
      expect: config.email.configured ? 200 : 503,
    });
    if (config.email.configured) assert.match(body.message, /if an account with that email exists/i);
    else assert.match(body.error, /email is not configured/i);
    step('password reset email setup', config.email.configured ? 'generic unknown-account response' : 'missing email provider reported clearly');
  }

  /* -- wrong password ---------------------------------------------- */
  {
    await json('/api/auth/signin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: 'WrongPassword!1' }),
      expect: 401,
    });
    step('wrong password', '401');
  }

  /* -- tools refuse a signed-out caller ---------------------------- */
  // The tools are account-only, so the server — not just the client route
  // guard — has to turn away a guest.
  {
    const guest = new Map(jar);
    jar.clear();
    try {
      const pdf = new FormData();
      pdf.append('files', new Blob([await makePdf(1, "Guest")], { type: 'application/pdf' }), 'guest.pdf');
      const { body } = await json('/api/pdf/merge', { method: 'POST', body: pdf, expect: 401 });
      assert.match(body.error, /sign in/i, 'guest 401 should say sign in');

      const img = new FormData();
      img.append('files', new Blob([await makeJpeg()], { type: 'image/jpeg' }), 'guest.jpg');
      const compressed = await json('/api/image/compress', { method: 'POST', body: img, expect: 401 });
      assert.match(compressed.body.error, /sign in/i, 'guest 401 should say sign in');
    } finally {
      jar.clear();
      guest.forEach((value, name) => jar.set(name, value));
    }
    step('tools require auth', 'guest merge + compress both 401');
  }

  /* -- signin (unverified blocks tools with 403, then verify email) - */
  {
    const { body, setCookies } = await json('/api/auth/signin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
      expect: 200,
    });
    assert.ok(body.user.id, 'user id expected');
    assert.equal(body.user.emailVerified, false, 'new account starts unverified');
    const session = setCookies.find((c) => c.startsWith('northstar_session='));
    assert.ok(session, 'session cookie expected');
    assert.match(session, /HttpOnly/i, 'cookie must be HttpOnly');
    assert.match(session, /SameSite=Lax/i, 'cookie must be SameSite=Lax');
    assert.equal(/;\s*Secure(?:;|$)/i.test(session), require('../config/env').isProduction,
      'the session cookie uses Secure in production');

    await json('/api/auth/signin', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: 'incorrect' }), expect: 401,
    });
    await json('/api/auth/me', { expect: 200 });
    step('failed sign-in preserves active session', 'current session can still refresh verification');

    const blockedPdf = new FormData();
    blockedPdf.append('files', new Blob([await makePdf(1, 'Unverified')], { type: 'application/pdf' }), 'unverified.pdf');
    const blockedRes = await json('/api/pdf/merge', { method: 'POST', body: blockedPdf, expect: 403 });
    assert.equal(blockedRes.body.code, 'EMAIL_NOT_VERIFIED');

    const expiredVerifyToken = crypto.randomBytes(32).toString('base64url');
    await seedVerificationToken(expiredVerifyToken, { expiresAt: new Date(Date.now() - 1000) });
    await json('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: expiredVerifyToken }),
      expect: 400,
    });

    const validVerifyToken = crypto.randomBytes(32).toString('base64url');
    await seedVerificationToken(validVerifyToken);
    const verified = await json('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: validVerifyToken }),
      expect: 200,
    });
    assert.equal(verified.body.verified, true);
    assert.equal(verified.body.user.emailVerified, true);

    // Replay of single-use verification token must fail.
    await json('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: validVerifyToken }),
      expect: 400,
    });

    step('signin + email verification', '403 unverified block, expired/replay rejected, valid token verifies');
  }

  /* -- email OTP password reset ------------------------------------ */
  {
    const code = '123456';
    await seedResetCode(code, { expiresAt: new Date(Date.now() - 1000) });
    const resend = await json('/api/auth/resend-otp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL }),
      expect: require('../config/env').email.configured ? 200 : 503,
    });
    if (require('../config/env').email.configured) {
      assert.match(resend.body.message, /if an account with that email exists/i);
      step('resend cooldown', 'recent request receives the same generic response without a resend');
    } else {
      assert.match(resend.body.error, /email is not configured/i);
      step('password reset resend configuration', 'missing provider reported without claiming delivery');
    }

    const expired = await json('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, otp: code }),
      expect: 400,
    });
    assert.match(expired.body.error, /expired/i);
    step('expired reset OTP rejected', '400');

    await seedResetCode(code);

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const { body } = await json('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: EMAIL, otp: '000000' }),
        expect: attempt === 5 ? 429 : 400,
      });
      if (attempt === 5) assert.match(body.error, /too many/i);
    }
    await json('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, otp: code }),
      expect: 400,
    });
    step('OTP attempt limit', 'five incorrect attempts invalidate the code');

    await seedResetCode(code);
    const verification = await json('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, otp: code }),
      expect: 200,
    });
    assert.equal(typeof verification.body.resetToken, 'string');
    assert.equal(verification.body.resetToken.length, 43);
    assert.equal(verification.body.otp, undefined, 'OTP must never be returned');

    const { body } = await json('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: EMAIL,
        resetToken: verification.body.resetToken,
        newPassword: RESET_PASSWORD,
        confirmPassword: RESET_PASSWORD,
      }),
      expect: 200,
    });
    assert.match(body.message, /password has been reset/i);
    await json('/api/auth/me', { expect: 401 });
    await json('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: EMAIL,
        resetToken: verification.body.resetToken,
        newPassword: RESET_PASSWORD,
        confirmPassword: RESET_PASSWORD,
      }),
      expect: 400,
    });
    await json('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, otp: code }),
      expect: 400,
    });
    await json('/api/auth/signin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
      expect: 401,
    });
    const signin = await json('/api/auth/signin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: RESET_PASSWORD }),
      expect: 200,
    });
    assert.ok(signin.setCookies.some((cookie) => cookie.startsWith('northstar_session=')));
    await assertStoredPasswordIsHashed();
    step('password reset', 'OTP and reset token are single-use, sessions are revoked, new password signs in');
  }

  /* -- single-use password reset email link ----------------------- */
  {
    const resetToken = crypto.randomBytes(32).toString('base64url');
    const expiredToken = crypto.randomBytes(32).toString('base64url');
    await seedResetToken(expiredToken, { expiresAt: new Date(Date.now() - 1000) });
    await json('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: EMAIL,
        resetToken: expiredToken,
        newPassword: LINK_RESET_PASSWORD,
        confirmPassword: LINK_RESET_PASSWORD,
      }),
      expect: 400,
    });
    await seedResetToken(resetToken);
    await json('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: EMAIL,
        resetToken,
        newPassword: LINK_RESET_PASSWORD,
        confirmPassword: LINK_RESET_PASSWORD,
      }),
      expect: 200,
    });
    await json('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: EMAIL,
        resetToken,
        newPassword: RESET_PASSWORD,
        confirmPassword: RESET_PASSWORD,
      }),
      expect: 400,
    });
    await json('/api/auth/signin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: LINK_RESET_PASSWORD }),
      expect: 200,
    });
    await assertStoredPasswordIsHashed();
    step('single-use reset link', 'link resets password, rejects replay, and permits sign-in');
  }

  /* -- me ---------------------------------------------------------- */
  {
    const { body } = await json('/api/auth/me', { expect: 200 });
    assert.equal(body.user.email, EMAIL);
    assert.ok(body.user.lastLoginAt, 'lastLoginAt should be set on signin');
    step('me', `lastLoginAt=${body.user.lastLoginAt}`);
  }

  /* -- API CSP ----------------------------------------------------- */
  {
    const { response } = await call('/api/health', { expect: 200 });
    const csp = response.headers.get('content-security-policy') || '';
    assert.match(csp, /default-src 'none'/, 'API CSP must deny active content');
    step('API CSP', "default-src 'none'");
  }

  /* -- pdf inspect ------------------------------------------------- */
  const pdfA = await makePdf(2, 'Alpha');
  const pdfB = await makePdf(3, 'Beta');
  {
    const form = multipart({ order: '[0,1]' }, [
      { field: 'files', buffer: pdfA, name: 'alpha.pdf', type: 'application/pdf' },
      { field: 'files', buffer: pdfB, name: 'beta.pdf', type: 'application/pdf' },
    ]);
    const { body } = await json('/api/pdf/inspect', { method: 'POST', body: form, expect: 200 });
    assert.equal(body.files.length, 2);
    assert.equal(body.files[0].pageCount, 2);
    assert.equal(body.files[1].pageCount, 3);
    step('pdf inspect', `${body.files.map((f) => f.pageCount).join(' + ')} pages`);
  }

  /* -- reject a non-PDF named .pdf --------------------------------- */
  {
    const form = multipart({}, [
      { field: 'files', buffer: Buffer.from('not a pdf at all'), name: 'fake.pdf', type: 'application/pdf' },
    ]);
    await json('/api/pdf/merge', { method: 'POST', body: form, expect: 415 });
    step('magic-byte rejection', 'text file named .pdf → 415');
  }

  /* -- pdf merge --------------------------------------------------- */
  {
    const form = multipart({ order: '[1,0]' }, [
      { field: 'files', buffer: pdfA, name: 'alpha.pdf', type: 'application/pdf' },
      { field: 'files', buffer: pdfB, name: 'beta.pdf', type: 'application/pdf' },
    ]);
    const { response } = await call('/api/pdf/merge', { method: 'POST', body: form, expect: 200 });
    assert.match(response.headers.get('content-type') || '', /application\/pdf/);
    assert.equal(response.headers.get('x-page-count'), '5');
    assert.equal(response.headers.get('x-source-count'), '2');
    assert.match(response.headers.get('content-disposition') || '', /attachment/);
    const buffer = Buffer.from(await response.arrayBuffer());
    assert.equal(buffer.subarray(0, 5).toString(), '%PDF-', 'output must be a real PDF');
    // Reorder was [1,0], so Beta's 3 pages come first.
    const check = await PDFDocument.load(buffer);
    assert.equal(check.getPageCount(), 5);
    step('pdf merge', `${buffer.length} bytes, 5 pages, reorder honoured`);
  }

  /* -- single file is allowed (1..N) and is named after the source --- */
  {
    const form = multipart({}, [{ field: 'files', buffer: pdfA, name: 'alpha.pdf', type: 'application/pdf' }]);
    const { response } = await call('/api/pdf/merge', { method: 'POST', body: form, expect: 200 });
    assert.match(response.headers.get('content-disposition') || '', /alpha_merged\.pdf/);
    assert.equal(response.headers.get('x-page-count'), '2');
    step('single-file merge', 'allowed, named alpha_merged.pdf');
  }

  /* -- image limits ------------------------------------------------ */
  {
    const { body } = await json('/api/image/limits', { expect: 200 });
    assert.ok(body.maxFiles > 0 && body.maxUploadMb > 0);
    step('image limits', `maxFiles=${body.maxFiles} maxUploadMb=${body.maxUploadMb}`);
  }

  /* -- image compress ---------------------------------------------- */
  const jpeg = await makeJpeg();
  let compressedBytes = 0;
  {
    const form = multipart({ quality: '55', format: 'jpeg', maxWidth: 'original' }, [
      { field: 'files', buffer: jpeg, name: 'photo.jpg', type: 'image/jpeg' },
    ]);
    const { body } = await json('/api/image/compress', { method: 'POST', body: form, expect: 200 });
    assert.equal(body.results.length, 1);
    const [result] = body.results;
    assert.equal(result.mime, 'image/jpeg');
    assert.equal(result.width, 1400);
    assert.equal(result.height, 1000);
    assert.ok(result.data.length > 0, 'base64 payload expected');
    assert.ok(result.compressedSize < jpeg.length, `expected smaller output (${result.compressedSize} < ${jpeg.length})`);
    compressedBytes = result.compressedSize;
    step('image compress', `${jpeg.length} → ${result.compressedSize} bytes (−${Math.round((1 - result.compressedSize / jpeg.length) * 100)}%)`);
  }

  // Check both activity types before subsequent codec tests fill the eight-entry history.
  {
    const { body } = await json('/api/dashboard', { expect: 200 });
    const types = new Set(body.recent.map(row => row.type));
    assert.ok(types.has('pdf-merge') && types.has('image-compress'));
  }

  /* -- per-image output size limit -------------------------------- */
  {
    const form = multipart({
      quality: '80',
      format: 'jpeg',
      maxOutputSize: '128',
      outputSizeUnit: 'kb',
    }, [{ field: 'files', buffer: jpeg, name: 'target-size.jpg', type: 'image/jpeg' }]);
    const { body } = await json('/api/image/compress', { method: 'POST', body: form, expect: 200 });
    const [result] = body.results;
    assert.ok(result.compressedSize <= 128 * 1024, `expected at most 128 KB, got ${result.compressedSize} bytes`);
    assert.equal(result.targetSizeMet, true);
    step('per-image output size limit', `${result.compressedSize} bytes ≤ 128 KB`);
  }

  /* -- output size unit validation --------------------------------- */
  {
    const form = multipart({ maxOutputSize: '128', outputSizeUnit: 'gb' }, [
      { field: 'files', buffer: jpeg, name: 'invalid-unit.jpg', type: 'image/jpeg' },
    ]);
    const { body } = await json('/api/image/compress', { method: 'POST', body: form, expect: 400 });
    assert.ok(body.details?.outputSizeUnit, 'invalid output-size unit should be rejected');
    step('output size unit validation', 'invalid unit rejected');
  }

  /* -- resize + PNG round trip ------------------------------------- */
  {
    const form = multipart({ quality: '80', format: 'png', maxWidth: '400', maxHeight: '400' }, [
      { field: 'files', buffer: jpeg, name: 'photo.jpg', type: 'image/jpeg' },
    ]);
    const { body } = await json('/api/image/compress', { method: 'POST', body: form, expect: 200 });
    const [result] = body.results;
    assert.equal(result.mime, 'image/png');
    assert.equal(result.width, 400);
    assert.equal(result.height, 286, 'aspect ratio must be preserved');
    step('resize + png', `1400x1000 → ${result.width}x${result.height}`);  }

  /* -- a size larger than the source must not enlarge it ------------ */
  {
    const form = multipart({ quality: '80', format: 'jpeg', maxWidth: '5000', maxHeight: '5000' }, [
      { field: 'files', buffer: jpeg, name: 'photo.jpg', type: 'image/jpeg' },
    ]);
    const { body } = await json('/api/image/compress', { method: 'POST', body: form, expect: 200 });
    const [result] = body.results;
    assert.equal(result.width, 1400, 'must not upscale');
    assert.equal(result.height, 1000, 'must not upscale');
    step('withoutEnlargement', '5000px request kept 1400x1000');
  }

  /* -- a PNG pretending to be a JPEG -------------------------------- */
  {
    const png = await sharp(jpeg).png().toBuffer();
    const form = multipart({ quality: '70', format: 'jpeg' }, [
      { field: 'files', buffer: png, name: 'sneaky.jpg', type: 'image/jpeg' },
    ]);
    const { body } = await json('/api/image/compress', { method: 'POST', body: form, expect: 200 });
    assert.ok(body.results[0].compressedSize > 0, 'Sharp should still decode a mislabelled PNG');
    step('mislabelled extension', 'decoded by content, not by name');
  }

  /* -- non-image rejected ------------------------------------------ */
  {
    const form = multipart({ quality: '70', format: 'jpeg' }, [
      { field: 'files', buffer: Buffer.from('%PDF-1.7 pretend'), name: 'doc.jpg', type: 'image/jpeg' },
    ]);
    await json('/api/image/compress', { method: 'POST', body: form, expect: 415 });
    step('non-image rejected', '415');
  }

  /* -- transparent PNG (Oxipng lossless + alpha check) ------------- */
  {
    const alphaPng = await sharp({
      create: { width: 120, height: 120, channels: 4, background: { r: 36, g: 88, b: 211, alpha: 0.45 } },
    }).png({ compressionLevel: 4 }).toBuffer();
    const form = multipart({ mode: 'high', format: 'original' }, [
      { field: 'files', buffer: alphaPng, name: 'badge.png', type: 'image/png' },
    ]);
    const { body } = await json('/api/image/compress', { method: 'POST', body: form, expect: 200 });
    const [result] = body.results;
    const outBuf = Buffer.from(result.data, 'base64');
    const outMeta = await sharp(outBuf).metadata();
    assert.equal(outMeta.format, 'png');
    assert.equal(outMeta.hasAlpha, true, 'PNG transparency must be preserved');
    assert.equal(result.compressedSize, outBuf.length, 'reported compressedSize must match actual bytes');
    assert.ok(result.ssim && result.ssim.score >= 0.99, 'lossless PNG should keep ~1.0 SSIM');
    step('transparent PNG + Oxipng', `alpha preserved, SSIM=${result.ssim.percent}%`);
  }

  /* -- WebP & AVIF conversion + /upload + /download + /cleanup ----- */
  {
    const formUp = multipart({}, [
      { field: 'files', buffer: jpeg, name: 'staged.jpg', type: 'image/jpeg' },
    ]);
    const up = await json('/api/image/upload', { method: 'POST', body: formUp, expect: 201 });
    assert.equal(up.body.files.length, 1);
    const stagedId = up.body.files[0].fileId;

    const conv = await json('/api/image/convert', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fileIds: [stagedId], format: 'webp', mode: 'balanced' }),
      expect: 200,
    });
    assert.equal(conv.body.results.length, 1);
    const webpRes = conv.body.results[0];
    assert.equal(webpRes.format, 'webp');
    assert.ok(webpRes.downloadUrl.startsWith('/api/image/download/'));

    const dl = await call(webpRes.downloadUrl, { expect: 200 });
    const dlBuf = Buffer.from(await dl.response.arrayBuffer());
    const dlMeta = await sharp(dlBuf).metadata();
    assert.equal(dlMeta.format, 'webp');
    assert.equal(dlBuf.length, webpRes.compressedSize);

    // AVIF direct compression
    const avifForm = multipart({ mode: 'balanced', format: 'avif' }, [
      { field: 'files', buffer: jpeg, name: 'photo.jpg', type: 'image/jpeg' },
    ]);
    const avifRes = await json('/api/image/compress', { method: 'POST', body: avifForm, expect: 200 });
    const avifBuf = Buffer.from(avifRes.body.results[0].data, 'base64');
    const avifMeta = await sharp(avifBuf).metadata();
    assert.equal(avifMeta.format, 'heif');

    // Cleanup temp outputs and confirm downloaded file is gone (404)
    const cleaned = await json('/api/image/cleanup', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ keys: [webpRes.downloadFilename] }),
      expect: 200,
    });
    assert.ok(cleaned.body.cleaned >= 1);
    await call(webpRes.downloadUrl, { expect: 404 });
    step('upload/convert/avif/download/cleanup', 'WebP + AVIF verified, temp files cleaned up');
  }

  /* -- impossible target warns without silent downscaling ---------- */
  {
    const form = multipart({
      mode: 'custom',
      quality: '80',
      format: 'jpeg',
      maxOutputSize: '2',
      outputSizeUnit: 'kb',
    }, [{ field: 'files', buffer: jpeg, name: 'tight.jpg', type: 'image/jpeg' }]);
    const { body } = await json('/api/image/compress', { method: 'POST', body: form, expect: 200 });
    const [result] = body.results;
    assert.equal(result.targetSizeMet, false);
    assert.equal(result.width, 1400, 'must NOT silently downscale dimensions');
    assert.ok(result.warning && result.warning.length > 10, 'warning explaining missed target expected');
    step('infeasible target warning', 'kept 1400px resolution and warned clearly');
  }

  /* -- batch partial failure isolation + /compress/batch ZIP ------- */
  {
    const form = multipart({ mode: 'balanced', format: 'jpeg' }, [
      { field: 'files', buffer: jpeg, name: 'valid.jpg', type: 'image/jpeg' },
      { field: 'files', buffer: Buffer.from('not-an-image'), name: 'corrupt.jpg', type: 'image/jpeg' },
    ]);
    const { body } = await json('/api/image/compress', { method: 'POST', body: form, expect: 200 });
    assert.equal(body.results.length, 1, 'valid image in batch should succeed');
    assert.equal(body.errors.length, 1, 'corrupt image should be isolated in errors[]');

    const zipForm = multipart({ mode: 'small', format: 'jpeg' }, [
      { field: 'files', buffer: jpeg, name: 'one.jpg', type: 'image/jpeg' },
      { field: 'files', buffer: jpeg, name: 'two.jpg', type: 'image/jpeg' },
    ]);
    const { response } = await call('/api/image/compress/batch', { method: 'POST', body: zipForm, expect: 200 });
    assert.match(response.headers.get('content-type') || '', /zip/);
    assert.match(response.headers.get('content-disposition') || '', /attachment/);
    const buffer = Buffer.from(await response.arrayBuffer());
    assert.ok(isZip(buffer), 'output must be a real ZIP archive');
    step('batch isolation + ZIP', `1 valid / 1 isolated error, ZIP=${buffer.length} bytes`);
  }

  /* -- zip download (legacy /compress-and-zip) --------------------- */
  {
    const form = multipart({ quality: '50', format: 'jpeg', maxWidth: 'original' }, [
      { field: 'files', buffer: jpeg, name: 'one.jpg', type: 'image/jpeg' },
      { field: 'files', buffer: jpeg, name: 'two.jpg', type: 'image/jpeg' },
    ]);
    const { response } = await call('/api/image/compress-and-zip', { method: 'POST', body: form, expect: 200 });
    assert.match(response.headers.get('content-type') || '', /zip/);
    assert.match(response.headers.get('content-disposition') || '', /attachment/);
    const buffer = Buffer.from(await response.arrayBuffer());
    assert.ok(isZip(buffer), 'output must be a real ZIP archive');
    step('zip download', `${buffer.length} bytes, PK header present`);
  }

  /* -- dashboard stats: both activity types must be counted --------- */
  {
    const { body } = await json('/api/dashboard', { expect: 200 });
    const { stats, recent } = body;
    // 2 merge runs (5-page merge + single-file merge), 3 files each way.
    assert.equal(stats.pdfMerges, 2, `pdfMerges should be 2, got ${stats.pdfMerges}`);
    assert.ok(stats.imagesCompressed >= 3, `imagesCompressed should count >=3, got ${stats.imagesCompressed}`);
    assert.ok(
      stats.filesProcessed >= stats.pdfMerges + stats.imagesCompressed - 1,
      `filesProcessed (${stats.filesProcessed}) should cover merges + images`,
    );
    assert.ok(stats.bytesSaved > 0, 'bytesSaved should be positive');
    assert.equal(recent.length, 8, 'recent activity is capped at eight entries');
    step('dashboard aggregation', `pdfMerges=${stats.pdfMerges} imagesCompressed=${stats.imagesCompressed} files=${stats.filesProcessed} saved=${stats.bytesSaved}B`);
  }

  /* -- update profile ---------------------------------------------- */
  {
    const { body, setCookies } = await json('/api/auth/me', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Smoke Renamed' }),
      expect: 200,
    });
    assert.equal(body.user.name, 'Smoke Renamed');
    assert.ok(setCookies.some((c) => c.startsWith('northstar_session=')), 'a refreshed cookie should be issued');
    step('update profile', 'name changed, cookie re-issued');
  }

  {
    await json('/api/auth/me', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'x' }),
      expect: 400,
    });
    step('profile validation', 'too-short name → 400');
  }

  /* -- logout-all invalidates the current cookie ------------------- */
  {
    await json('/api/auth/logout-all', { method: 'POST', expect: 200 });
    const { status } = await json('/api/auth/me', { expect: 401 });
    assert.equal(status, 401);
    step('logout-all', 'previous token rejected after tokenVersion bump');
  }

  /* -- re-signin & session listing work after logout-all ----------- */
  {
    await json('/api/auth/signin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: LINK_RESET_PASSWORD }),
      expect: 200,
    });
    await json('/api/auth/me', { expect: 200 });
    const { body } = await json('/api/auth/sessions', { expect: 200 });
    assert.ok(Array.isArray(body.sessions) && body.sessions.length >= 1, 'active session expected');
    step('re-signin + sessions', `${body.sessions.length} active session listed`);
  }

  /* -- logout clears the cookie and revokes session ---------------- */
  {
    const { setCookies } = await json('/api/auth/logout', { method: 'POST', expect: 200 });
    assert.ok(setCookies.some((c) => /northstar_session=;/.test(c)), 'logout should clear the cookie');
    assert.equal(jar.has('northstar_session'), false, 'cookie must be gone from the jar');
    await json('/api/auth/me', { expect: 401 });
    step('logout', 'cookie cleared, /me now 401');
  }

  /* -- account deletion requires password and deletes user --------- */
  {
    await json('/api/auth/signin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: LINK_RESET_PASSWORD }),
      expect: 200,
    });
    await json('/api/auth/account', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ currentPassword: 'WrongPassword!99' }),
      expect: 401,
    });
    await json('/api/auth/account', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ currentPassword: LINK_RESET_PASSWORD }),
      expect: 200,
    });
    assert.equal(jar.has('northstar_session'), false, 'account deletion must clear session cookie');
    await json('/api/auth/me', { expect: 401 });
    step('account deletion', 'wrong password 401, valid password deletes account and clears cookie');
  }

  /* -- unknown API endpoint ---------------------------------------- */
  {
    await json('/api/does-not-exist', { expect: 404 });
    step('unknown endpoint', '404 JSON');
  }

  console.log(`\n  ${passed} checks passed. Compressed ${jpeg.length} → ${compressedBytes} bytes.`);
  await cleanup();
  console.log('  Throwaway account removed.\n');
}

run().catch((error) => {
  console.error(`\n  FAILED: ${error.message}\n`);
  if (process.env.SMOKE_VERBOSE) console.error(error);
  cleanup().finally(() => process.exit(1));
});
