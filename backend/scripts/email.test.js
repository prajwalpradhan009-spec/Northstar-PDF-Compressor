const assert = require('node:assert/strict');
const { test } = require('node:test');

Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: ' ',
  JWT_SECRET: 'test-only-jwt-secret-with-at-least-32-characters',
  EMAIL_PROVIDER: 'brevo',
  BREVO_API_KEY: 'test-brevo-key',
  EMAIL_FROM: 'verified-sender@example.test',
  EMAIL_FROM_NAME: 'NorthStar',
  FRONTEND_URL: 'https://northstar.example.test',
});

const {
  sendEmailVerificationLink,
  sendPasswordResetCode,
} = require('../lib/email');

function fakeResponse({ ok = true, status = 201, body = {} } = {}) {
  return {
    ok,
    status,
    json: async () => body,
  };
}

test('Brevo submissions use the HTTPS API, brand templates, and validate acceptance', async (t) => {
  const originalFetch = global.fetch;
  const originalInfo = console.info;
  const originalError = console.error;
  const requests = [];
  const infoLogs = [];
  const errorLogs = [];

  t.after(() => {
    global.fetch = originalFetch;
    console.info = originalInfo;
    console.error = originalError;
  });

  console.info = (line) => infoLogs.push(line);
  console.error = (line) => errorLogs.push(line);
  global.fetch = async (url, options) => {
    requests.push({ url, options });
    if (requests.length === 1) return fakeResponse({ body: { messageId: '<verification-123>' } });
    if (requests.length === 2) return fakeResponse({ body: { messageId: '<reset-456>' } });
    if (requests.length === 3) {
      return fakeResponse({
        ok: false,
        status: 401,
        body: { message: 'Invalid key test-brevo-key for person@example.test' },
      });
    }
    return fakeResponse({ body: { success: true } });
  };

  const verifyUrl = 'https://northstar.example.test/verify-email?token=single-use-token';
  const accepted = await sendEmailVerificationLink('person@example.test', verifyUrl);
  assert.equal(accepted.messageId, '<verification-123>');
  assert.equal(requests[0].url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[0].options.headers['api-key'], 'test-brevo-key');
  assert.equal(requests[0].options.headers['content-type'], 'application/json');
  assert.ok(requests[0].options.signal instanceof AbortSignal);

  const verificationPayload = JSON.parse(requests[0].options.body);
  assert.deepEqual(verificationPayload.sender, {
    name: 'NorthStar',
    email: 'verified-sender@example.test',
  });
  assert.deepEqual(verificationPayload.to, [{ email: 'person@example.test' }]);
  assert.ok(verificationPayload.htmlContent.includes('https://northstar.example.test/logo-128.png'));
  assert.ok(verificationPayload.htmlContent.includes('#FFFFFF'));
  assert.ok(verificationPayload.htmlContent.includes('#0D0D0D'));
  assert.ok(verificationPayload.htmlContent.includes('#FF531A'));
  assert.ok(verificationPayload.htmlContent.includes('Verify Email Address'));
  assert.ok(verificationPayload.htmlContent.includes(verifyUrl));
  assert.ok(verificationPayload.textContent.includes(verifyUrl));
  assert.match(infoLogs[0], /Brevo accepted message id=<verification-123>/);

  const resetUrl = 'https://northstar.example.test/forgot-password?token=reset-token';
  await sendPasswordResetCode('person@example.test', '123456', resetUrl);
  const resetPayload = JSON.parse(requests[1].options.body);
  assert.equal(resetPayload.subject, 'Reset your NorthStar password');
  assert.ok(resetPayload.htmlContent.includes('Reset Password'));
  assert.ok(resetPayload.htmlContent.includes(resetUrl));
  assert.ok(resetPayload.htmlContent.includes('123456'));
  assert.ok(resetPayload.textContent.includes(resetUrl));

  await assert.rejects(
    sendEmailVerificationLink('person@example.test', verifyUrl),
    (error) => error.code === 'BREVO_HTTP_401'
      && !error.message.includes('test-brevo-key')
      && !error.message.includes('person@example.test'),
  );
  assert.ok(errorLogs[0].includes('code=BREVO_HTTP_401'));
  assert.ok(!errorLogs[0].includes('test-brevo-key'));
  assert.ok(!errorLogs[0].includes('person@example.test'));

  await assert.rejects(
    sendEmailVerificationLink('person@example.test', verifyUrl),
    (error) => error.code === 'BREVO_INVALID_RESPONSE',
  );
});

test('a stalled Brevo response body times out and an unexpected 2xx is rejected', async (t) => {
  const recipient = 'timeout@example.test';
  const link = 'https://northstar.example.test/verify-email#token=test';
  t.mock.method(console, 'error', () => {});
  const transport = t.mock.method(global, 'fetch', async (url, { signal }) => ({
    ok: true,
    status: 201,
    json: () => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }),
  }));
  await assert.rejects(sendEmailVerificationLink(recipient, link), { code: 'BREVO_TIMEOUT' });
  transport.mock.mockImplementation(async () => fakeResponse({ status: 200, body: { messageId: '<unexpected>' } }));
  await assert.rejects(sendEmailVerificationLink(recipient, link), { code: 'BREVO_INVALID_RESPONSE' });
});
