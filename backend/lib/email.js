const config = require('../config/env');

const BREVO_EMAIL_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const EMAIL_REQUEST_TIMEOUT_MS = 10000;

class EmailDeliveryError extends Error {
  constructor(message, code, status) {
    super(message);
    this.name = 'EmailDeliveryError';
    this.code = code;
    if (status) this.status = status;
  }
}

function sanitizeLogValue(value) {
  const text = String(value || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const withoutApiKey = config.email.brevo.apiKey
    ? text.split(config.email.brevo.apiKey).join('[redacted]')
    : text;
  return withoutApiKey.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]').slice(0, 240);
}

function deliveryError(message, code, status) {
  const safeMessage = sanitizeLogValue(message);
  console.error(`[email] Brevo delivery failed code=${code} message=${safeMessage}`);
  return new EmailDeliveryError(message, code, status);
}

async function deliverEmail(email, message) {
  if (config.email.provider !== 'brevo') {
    throw deliveryError('Brevo is the only supported email provider.', 'EMAIL_PROVIDER_UNSUPPORTED');
  }
  if (!config.email.configured) {
    throw deliveryError('Brevo email delivery is not configured.', 'BREVO_NOT_CONFIGURED');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), EMAIL_REQUEST_TIMEOUT_MS);
  let response;
  let body;

  try {
    response = await fetch(BREVO_EMAIL_ENDPOINT, {
      method: 'POST',
      redirect: 'error',
      headers: {
        accept: 'application/json',
        'api-key': config.email.brevo.apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: config.email.brevo.fromName,
          email: config.email.brevo.from,
        },
        to: [{ email }],
        subject: message.subject,
        htmlContent: message.html,
        textContent: message.text,
      }),
      signal: controller.signal,
    });

    try {
      body = await response.json();
    } catch (error) {
      if (controller.signal.aborted) throw error;
      body = null;
    }
  } catch (error) {
    const timedOut = controller.signal.aborted;
    throw deliveryError(
      timedOut ? 'Brevo email request timed out.' : 'Could not reach the Brevo email API.',
      timedOut ? 'BREVO_TIMEOUT' : 'BREVO_REQUEST_FAILED',
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw deliveryError(
      `Brevo rejected the email request (HTTP ${response.status}).`,
      `BREVO_HTTP_${response.status}`,
      response.status,
    );
  }

  if (response.status !== 201 || !body || typeof body.messageId !== 'string' || !body.messageId.trim()) {
    throw deliveryError(
      'Brevo did not confirm submission with HTTP 201 and a message ID.',
      'BREVO_INVALID_RESPONSE',
      response.status,
    );
  }

  // Brevo's numeric relay IDs allow correlation with its transactional logs.
  const messageId = /^<[0-9.]+@[a-z0-9.-]+>$/i.test(body.messageId)
    ? body.messageId
    : sanitizeLogValue(body.messageId);
  console.info(`[email] Brevo accepted message id=${messageId}`);
  return { messageId: body.messageId };
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapEmailLayout({ eyebrow, title, lead, bodyHtml, footerNote }) {
  const logoUrl = escapeHtml(`${config.cors.frontendUrl}/logo-128.png`);
  return [
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    '<style>@media only screen and (max-width:600px){.email-card{width:100%!important}.email-pad{padding-left:22px!important;padding-right:22px!important}.email-title{font-size:25px!important}}</style></head>',
    '<body style="margin:0;padding:0;background:#FFFFFF;font-family:Arial,Helvetica,sans-serif;color:#0D0D0D">',
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FFFFFF;padding:28px 12px"><tr><td align="center">',
    '<table class="email-card" role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#FFFFFF;border:1px solid #E8E8E8;border-radius:14px;overflow:hidden">',
    '<tr><td class="email-pad" style="padding:28px 38px 16px">',
    `<img src="${logoUrl}" alt="NorthStar" width="54" height="54" style="display:block;width:54px;height:54px;margin-bottom:22px">`,
    `<div style="font-size:11px;letter-spacing:1.6px;text-transform:uppercase;color:#FF531A;font-weight:700">${escapeHtml(eyebrow)}</div>`,
    `<h1 class="email-title" style="font-size:29px;line-height:1.2;margin:12px 0 10px;color:#0D0D0D;font-weight:750">${escapeHtml(title)}</h1>`,
    `<p style="font-size:15px;line-height:1.65;color:#414141;margin:0">${escapeHtml(lead)}</p></td></tr>`,
    bodyHtml,
    `<tr><td class="email-pad" style="padding:12px 38px 30px"><div style="border-top:1px solid #E8E8E8;padding-top:17px"><p style="font-size:12px;line-height:1.65;color:#666;margin:0">${escapeHtml(footerNote)}</p></div></td></tr>`,
    '</table><p style="font-size:11px;color:#777;margin:16px 0 0">NorthStar · Simple tools, thoughtfully made.</p>',
    '</td></tr></table></body></html>',
  ].join('');
}

function actionButton(url, label) {
  return `<a href="${escapeHtml(url)}" style="display:inline-block;background:#FF531A;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:15px;padding:14px 26px;border-radius:7px">${escapeHtml(label)}</a>`;
}

async function sendPasswordResetCode(email, code, resetUrl) {
  const safeUrl = escapeHtml(resetUrl);
  const message = {
    subject: 'Reset your NorthStar password',
    text: [
      'We received a request to reset your NorthStar password.',
      `Open this single-use reset link (valid for ${config.email.otpExpiresMinutes} minutes):`,
      resetUrl,
      `Or enter this verification code: ${code}`,
      `The code expires in ${config.email.otpExpiresMinutes} minutes.`,
      'If you did not request a password reset, you can ignore this email.',
    ].join('\n\n'),
    html: wrapEmailLayout({
      eyebrow: 'NorthStar Security',
      title: 'Reset your password',
      lead: 'Use the secure link below to choose a new password. The link can only be used once.',
      bodyHtml: [
        `<tr><td class="email-pad" align="center" style="padding:22px 38px 10px">${actionButton(resetUrl, 'Reset Password')}`,
        '<p style="font-size:13px;line-height:1.6;color:#555;margin:19px 0 8px">Or enter this single-use code on the password reset page:</p>',
        `<div style="display:inline-block;background:#FFF4EF;border:1px solid #FFD8C9;border-radius:8px;padding:12px 20px;font-size:28px;letter-spacing:8px;font-weight:700;color:#0D0D0D;font-variant-numeric:tabular-nums">${escapeHtml(code)}</div>`,
        `<p style="font-size:13px;color:#555;margin:14px 0 0">This link and code expire in <strong style="color:#0D0D0D">${config.email.otpExpiresMinutes} minutes</strong>.</p></td></tr>`,
        `<tr><td class="email-pad" style="padding:8px 38px 20px"><p style="font-size:12px;line-height:1.6;color:#666;margin:0">If the button does not work, copy and paste this link into your browser:<br><a href="${safeUrl}" style="color:#FF531A;word-break:break-all">${safeUrl}</a></p></td></tr>`,
      ].join(''),
      footerNote: 'Never share your verification code. If you did not request a password reset, you can safely ignore this email.',
    }),
  };

  return deliverEmail(email, message);
}

async function sendEmailVerificationLink(email, verifyUrl, expiresHours = 24) {
  const safeUrl = escapeHtml(verifyUrl);
  const message = {
    subject: 'Verify your NorthStar email address',
    text: [
      'Welcome to NorthStar.',
      `Verify your email address using this single-use link (valid for ${expiresHours} hours):`,
      verifyUrl,
      'If you did not create a NorthStar account, you can ignore this email.',
    ].join('\n\n'),
    html: wrapEmailLayout({
      eyebrow: 'NorthStar Account',
      title: 'Verify your email',
      lead: 'Confirm your email address to unlock NorthStar’s image tools and PDF utilities.',
      bodyHtml: [
        `<tr><td class="email-pad" align="center" style="padding:22px 38px">${actionButton(verifyUrl, 'Verify Email Address')}`,
        `<p style="font-size:13px;color:#555;margin:17px 0 0">This single-use link expires in <strong style="color:#0D0D0D">${expiresHours} hours</strong>.</p></td></tr>`,
        `<tr><td class="email-pad" style="padding:8px 38px 20px"><p style="font-size:12px;line-height:1.6;color:#666;margin:0">If the button does not work, copy and paste this link into your browser:<br><a href="${safeUrl}" style="color:#FF531A;word-break:break-all">${safeUrl}</a></p></td></tr>`,
      ].join(''),
      footerNote: 'If you did not create a NorthStar account, you can safely ignore this email.',
    }),
  };

  return deliverEmail(email, message);
}

async function sendPasswordChangedNotice(email) {
  const message = {
    subject: 'Your NorthStar password was changed',
    text: [
      'Your NorthStar account password was just changed, and all active sessions have been signed out.',
      'If you did not make this change, use Forgot Password immediately to recover your account.',
    ].join('\n\n'),
    html: wrapEmailLayout({
      eyebrow: 'NorthStar Security Alert',
      title: 'Password changed',
      lead: 'Your password has been updated and all previous sessions have been revoked.',
      bodyHtml: '<tr><td class="email-pad" style="padding:12px 38px"><p style="font-size:14px;line-height:1.6;color:#0D0D0D;margin:0">If this was you, no further action is needed. If not, reset your password immediately.</p></td></tr>',
      footerNote: 'Never share your password or verification codes with anyone.',
    }),
  };

  return deliverEmail(email, message);
}

module.exports = {
  EmailDeliveryError,
  sendPasswordResetCode,
  sendEmailVerificationLink,
  sendPasswordChangedNotice,
};
