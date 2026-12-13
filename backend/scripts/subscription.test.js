const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { PDFDocument } = require('pdf-lib');
const sharp = require('sharp');

// Force test mode & in-memory devStore before requiring app/config
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_for_subscription_tests_32chars_min!';
process.env.MONGODB_URI = '';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.ALLOWED_ORIGINS = 'http://localhost:5173';
process.env.ADMIN_EMAILS = 'admin@northstar.test';
process.env.PORT = '0';

const express = require('express');
const cookieParser = require('cookie-parser');
const authRouter = require('../routes/auth');
const pdfRouter = require('../routes/pdf');
const imageRouter = require('../routes/image');
const dashboardRouter = require('../routes/dashboard');
const subscriptionRouter = require('../routes/subscription');
const adminRouter = require('../routes/admin');
const aiRouter = require('../routes/ai');
const { csrfProtection, ensureCsrfCookie } = require('../middleware/csrf');
const { uploadErrorHandler } = require('../middleware/upload');
const { HttpError } = require('../lib/validate');
const { devStore } = require('../lib/devStore');
const razorpayService = require('../lib/razorpayService');
const { SUBSCRIPTION_STATES } = require('../lib/featureCatalog');

function createTestApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api', csrfProtection);
  app.get('/api/ping', (req, res) => {
    ensureCsrfCookie(req, res);
    res.json({ ok: true });
  });
  app.use('/api/auth', authRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/pdf', pdfRouter);
  app.use('/api/image', imageRouter);
  app.use('/api/subscription', subscriptionRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api', uploadErrorHandler);
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    const status = err instanceof HttpError ? err.status : err?.status || 500;
    const body = { error: err?.message || 'Server error' };
    if (err?.code) body.code = err.code;
    if (err?.details) body.details = err.details;
    res.status(status).json(body);
  });
  return app;
}

class Client {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }

  storeCookies(res) {
    const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const line of raw) {
      const [pair] = line.split(';');
      const idx = pair.indexOf('=');
      const name = pair.slice(0, idx).trim();
      const value = pair.slice(idx + 1).trim();
      if (!value) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  cookieHeader() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async request(path, { method = 'GET', body, headers = {} } = {}) {
    const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
    if (isMutating && !this.cookies.has('northstar_csrf')) {
      await this.request('/api/ping');
    }
    const csrf = isMutating ? this.cookies.get('northstar_csrf') : null;
    const isForm = body instanceof FormData;
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        ...(this.cookieHeader() ? { cookie: this.cookieHeader() } : {}),
        ...(csrf ? { 'x-csrf-token': csrf } : {}),
        ...(!isForm && body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
    this.storeCookies(res);
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, data, headers: res.headers };
  }
}

async function makeSamplePdf(pageCount = 3) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    const page = doc.addPage([200, 200]);
    page.drawText(`Page ${i + 1}`, { x: 20, y: 100 });
  }
  return Buffer.from(await doc.save());
}

async function makeSamplePng() {
  return sharp({
    create: {
      width: 64,
      height: 64,
      channels: 3,
      background: { r: 29, g: 78, b: 216 },
    },
  }).png().toBuffer();
}

describe('NorthStar Free + Pro Subscription & Feature Locking System', () => {
  let server;
  let baseUrl;
  let freeClient;
  let adminClient;
  let freeUser;
  let samplePdfBytes;
  let samplePngBytes;

  before(async () => {
    const app = createTestApp();
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    samplePdfBytes = await makeSamplePdf(3);
    samplePngBytes = await makeSamplePng();

    // Create verified Free user and verified Admin user in devStore
    freeUser = await devStore.createUser({
      name: 'Free Tester',
      email: 'free@northstar.test',
      password: 'Password!1234',
    });
    freeUser.emailVerified = true;
    freeUser.verifiedAt = new Date();
    await freeUser.save();

    const adminUser = await devStore.createUser({
      name: 'Admin User',
      email: 'admin@northstar.test',
      password: 'Password!1234',
      role: 'admin',
    });
    adminUser.emailVerified = true;
    adminUser.verifiedAt = new Date();
    await adminUser.save();

    freeClient = new Client(baseUrl);
    await freeClient.request('/api/auth/signin', {
      method: 'POST',
      body: { email: 'free@northstar.test', password: 'Password!1234' },
    });

    adminClient = new Client(baseUrl);
    await adminClient.request('/api/auth/signin', {
      method: 'POST',
      body: { email: 'admin@northstar.test', password: 'Password!1234' },
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('exposes Free and Pro catalog with unfinished tools marked non-operational', async () => {
    const res = await freeClient.request('/api/subscription/catalog');
    assert.equal(res.status, 200);
    assert.ok(res.data.plans.FREE.features.some((f) => f.key === 'pdf_merge'));
    const ocr = res.data.plans.PRO.features.find((f) => f.key === 'ocr');
    assert.equal(ocr.implemented, false);
    assert.equal(ocr.status, 'coming_soon');
    const split = res.data.plans.PRO.features.find((f) => f.key === 'pdf_split');
    assert.equal(split.implemented, true);
    assert.equal(split.status, 'active');
  });

  it('allows Free users to access PDF Merger, Basic Image Compressor, Convert, and Dashboard', async () => {
    const me = await freeClient.request('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.data.user.subscription.plan, 'FREE');
    assert.equal(me.data.user.subscription.isPro, false);

    // PDF Merge
    const pdfForm = new FormData();
    pdfForm.append('files', new Blob([samplePdfBytes], { type: 'application/pdf' }), 'a.pdf');
    pdfForm.append('files', new Blob([samplePdfBytes], { type: 'application/pdf' }), 'b.pdf');
    const merge = await freeClient.request('/api/pdf/merge', { method: 'POST', body: pdfForm });
    assert.equal(merge.status, 200);

    // Basic Image Compress
    const imgForm = new FormData();
    imgForm.append('files', new Blob([samplePngBytes], { type: 'image/png' }), 'test.png');
    imgForm.append('mode', 'balanced');
    const comp = await freeClient.request('/api/image/compress', { method: 'POST', body: imgForm });
    assert.equal(comp.status, 200);
    assert.equal(comp.data.results.length, 1);

    // Basic Format Conversion
    const convForm = new FormData();
    convForm.append('files', new Blob([samplePngBytes], { type: 'image/png' }), 'test.png');
    convForm.append('format', 'webp');
    const conv = await freeClient.request('/api/image/convert', { method: 'POST', body: convForm });
    assert.equal(conv.status, 200);
    assert.equal(conv.data.results[0].format, 'webp');

    // Dashboard & Recent Activity
    const dash = await freeClient.request('/api/dashboard');
    assert.equal(dash.status, 200);
    assert.ok(dash.data.stats.pdfMerges >= 1);
    assert.ok(dash.data.recent.length >= 2);
  });

  it('blocks Free users from all Pro PDF, Image, AI, and Admin APIs', async () => {
    const endpoints = [
      '/api/pdf/compress',
      '/api/pdf/split',
      '/api/pdf/rotate',
      '/api/pdf/extract',
      '/api/pdf/organize',
    ];

    for (const ep of endpoints) {
      const form = new FormData();
      form.append('files', new Blob([samplePdfBytes], { type: 'application/pdf' }), 'doc.pdf');
      const res = await freeClient.request(ep, { method: 'POST', body: form });
      assert.equal(res.status, 403, `${ep} should return 403 for Free user`);
      assert.equal(res.data.code, 'PRO_REQUIRED');
    }

    // Pro Image endpoints & lossless flag
    const bulkForm = new FormData();
    bulkForm.append('files', new Blob([samplePngBytes], { type: 'image/png' }), 'test.png');
    const bulk = await freeClient.request('/api/image/bulk-compress', { method: 'POST', body: bulkForm });
    assert.equal(bulk.status, 403);
    assert.equal(bulk.data.code, 'PRO_REQUIRED');

    const losslessForm = new FormData();
    losslessForm.append('files', new Blob([samplePngBytes], { type: 'image/png' }), 'test.png');
    losslessForm.append('lossless', 'true');
    const adv = await freeClient.request('/api/image/compress', { method: 'POST', body: losslessForm });
    assert.equal(adv.status, 403);
    assert.equal(adv.data.code, 'PRO_REQUIRED');

    // Unimplemented AI endpoint cannot be accessed
    const ai = await freeClient.request('/api/ai/summarize', { method: 'POST', body: {} });
    assert.equal(ai.status, 501);
    assert.equal(ai.data.code, 'FEATURE_COMING_SOON');

    // Admin endpoint blocked for non-admin
    const adminAttempt = await freeClient.request('/api/admin/users');
    assert.equal(adminAttempt.status, 403);
    assert.equal(adminAttempt.data.code, 'ADMIN_REQUIRED');
  });

  it('grants Admin Beta Pro access, unlocks Pro tools, and tracks history', async () => {
    const grant = await adminClient.request(`/api/admin/subscriptions/${freeUser._id}/grant`, {
      method: 'POST',
      body: { durationDays: 30, reason: 'Beta Cohort #1' },
    });
    assert.equal(grant.status, 200);
    assert.equal(grant.data.subscription.status, SUBSCRIPTION_STATES.PRO_ACTIVE);
    assert.equal(grant.data.subscription.isBetaGrant, true);
    assert.equal(grant.data.subscription.isPaid, false);

    // Pro PDF Split
    const splitForm = new FormData();
    splitForm.append('files', new Blob([samplePdfBytes], { type: 'application/pdf' }), 'doc.pdf');
    splitForm.append('ranges', '1-2,3');
    const split = await freeClient.request('/api/pdf/split', { method: 'POST', body: splitForm });
    assert.equal(split.status, 200);
    assert.ok(split.headers.get('content-type').includes('application/zip'));

    // Pro PDF Rotate
    const rotForm = new FormData();
    rotForm.append('files', new Blob([samplePdfBytes], { type: 'application/pdf' }), 'doc.pdf');
    rotForm.append('angle', '90');
    rotForm.append('pages', '1,3');
    const rot = await freeClient.request('/api/pdf/rotate', { method: 'POST', body: rotForm });
    assert.equal(rot.status, 200);

    // Pro PDF Extract
    const extForm = new FormData();
    extForm.append('files', new Blob([samplePdfBytes], { type: 'application/pdf' }), 'doc.pdf');
    extForm.append('pages', '1-2');
    const ext = await freeClient.request('/api/pdf/extract', { method: 'POST', body: extForm });
    assert.equal(ext.status, 200);
    assert.equal(ext.headers.get('x-page-count'), '2');

    // Pro PDF Organize
    const orgForm = new FormData();
    orgForm.append('files', new Blob([samplePdfBytes], { type: 'application/pdf' }), 'doc.pdf');
    orgForm.append('order', JSON.stringify([3, 1]));
    const org = await freeClient.request('/api/pdf/organize', { method: 'POST', body: orgForm });
    assert.equal(org.status, 200);
    assert.equal(org.headers.get('x-page-count'), '2');

    // Pro PDF Compress
    const cmpForm = new FormData();
    cmpForm.append('files', new Blob([samplePdfBytes], { type: 'application/pdf' }), 'doc.pdf');
    const cmp = await freeClient.request('/api/pdf/compress', { method: 'POST', body: cmpForm });
    assert.equal(cmp.status, 200);

    // Pro Advanced Image Optimization
    const advForm = new FormData();
    advForm.append('files', new Blob([samplePngBytes], { type: 'image/png' }), 'test.png');
    advForm.append('format', 'webp');
    advForm.append('lossless', 'true');
    advForm.append('computeSsim', 'true');
    const adv = await freeClient.request('/api/image/advanced-optimize', { method: 'POST', body: advForm });
    assert.equal(adv.status, 200);
    assert.equal(adv.data.results.length, 1);

    // Admin extends & checks history
    const extSub = await adminClient.request(`/api/admin/subscriptions/${freeUser._id}/extend`, {
      method: 'POST',
      body: { additionalDays: 15, reason: 'Extra beta days' },
    });
    assert.equal(extSub.status, 200);

    const hist = await adminClient.request(`/api/admin/subscriptions/${freeUser._id}/history`);
    assert.equal(hist.status, 200);
    assert.ok(hist.data.history.some((h) => h.action === 'ADMIN_GRANTED'));
    assert.ok(hist.data.history.some((h) => h.action === 'ADMIN_EXTENDED'));
  });

  it('revokes access when Pro subscription expires or is cancelled', async () => {
    // Set expiry in the past
    const past = new Date(Date.now() - 60 * 1000).toISOString();
    const expRes = await adminClient.request(`/api/admin/subscriptions/${freeUser._id}/expiry`, {
      method: 'PATCH',
      body: { expiresAt: past, reason: 'Simulate expiry' },
    });
    assert.equal(expRes.status, 200);
    assert.equal(expRes.data.subscription.status, SUBSCRIPTION_STATES.PRO_EXPIRED);
    assert.equal(expRes.data.subscription.isPro, false);

    // Pro API must now reject with PRO_EXPIRED
    const form = new FormData();
    form.append('files', new Blob([samplePdfBytes], { type: 'application/pdf' }), 'doc.pdf');
    form.append('angle', '90');
    const denied = await freeClient.request('/api/pdf/rotate', { method: 'POST', body: form });
    assert.equal(denied.status, 403);
    assert.equal(denied.data.code, 'PRO_EXPIRED');

    // Grant then revoke
    await adminClient.request(`/api/admin/subscriptions/${freeUser._id}/grant`, {
      method: 'POST',
      body: { durationDays: 10 },
    });
    const rev = await adminClient.request(`/api/admin/subscriptions/${freeUser._id}/revoke`, {
      method: 'POST',
      body: { reason: 'Beta ended' },
    });
    assert.equal(rev.status, 200);
    assert.equal(rev.data.subscription.status, SUBSCRIPTION_STATES.PRO_CANCELLED);
    assert.equal(rev.data.subscription.isPro, false);
  });

  it('denies Pro access for PRO_PENDING and activates only on verified Razorpay signature + idempotency', async () => {
    await razorpayService.markPaymentPending({
      userId: freeUser._id,
      orderId: 'order_test_001',
      planId: 'plan_pro_monthly',
      amount: 29900,
    });

    const form = new FormData();
    form.append('files', new Blob([samplePdfBytes], { type: 'application/pdf' }), 'doc.pdf');
    const pendingDenied = await freeClient.request('/api/pdf/split', { method: 'POST', body: form });
    assert.equal(pendingDenied.status, 403);
    assert.equal(pendingDenied.data.code, 'PRO_PENDING');

    const secret = 'rzp_test_secret_12345';
    const orderId = 'order_test_001';
    const paymentId = 'pay_test_001';
    const validSig = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

    // Invalid signature must fail
    await assert.rejects(
      () => razorpayService.activatePaidSubscription({
        userId: freeUser._id,
        orderId,
        paymentId,
        signature: 'deadbeef',
        secret,
      }),
      { code: 'INVALID_PAYMENT_SIGNATURE' },
    );

    // Valid signature activates paid Pro
    const activated = await razorpayService.activatePaidSubscription({
      userId: freeUser._id,
      orderId,
      paymentId,
      signature: validSig,
      webhookEventId: 'evt_001',
      amount: 29900,
      secret,
    });
    assert.equal(activated.duplicate, false);
    assert.equal(activated.subscription.status, SUBSCRIPTION_STATES.PRO_ACTIVE);

    // Duplicate payment is idempotently ignored
    const dup = await razorpayService.activatePaidSubscription({
      userId: freeUser._id,
      orderId,
      paymentId,
      signature: validSig,
      webhookEventId: 'evt_001',
      amount: 29900,
      secret,
    });
    assert.equal(dup.duplicate, true);

    // Paid Pro user can access Pro endpoint
    const form2 = new FormData();
    form2.append('files', new Blob([samplePdfBytes], { type: 'application/pdf' }), 'doc.pdf');
    const ok = await freeClient.request('/api/pdf/split', { method: 'POST', body: form2 });
    assert.equal(ok.status, 200);

    // Refund revokes Pro access
    await razorpayService.handlePaymentRefunded({
      userId: freeUser._id,
      paymentId,
      refundId: 'rfnd_001',
      webhookEventId: 'evt_refund_001',
    });
    const afterRefund = await freeClient.request('/api/auth/me');
    assert.equal(afterRefund.data.user.subscription.isPro, false);
    assert.equal(afterRefund.data.user.subscription.status, SUBSCRIPTION_STATES.PRO_CANCELLED);
  });
});
