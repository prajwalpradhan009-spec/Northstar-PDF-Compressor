const nodemailer = require('nodemailer');
const config = require('../config/env');

let transporter;

// Fail quickly on blocked SMTP ports or an unresponsive email API so delivery
// errors are logged promptly instead of leaving requests hanging.
const EMAIL_REQUEST_TIMEOUT_MS = 10000;

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      ...config.email.smtp,
      connectionTimeout: EMAIL_REQUEST_TIMEOUT_MS,
      greetingTimeout: EMAIL_REQUEST_TIMEOUT_MS,
      socketTimeout: EMAIL_REQUEST_TIMEOUT_MS,
    });
  }
  return transporter;
}

async function deliverEmail(email, message) {
  if (!config.email.configured) {
    throw new Error(`${config.email.provider} email delivery is not configured.`);
  }

  if (config.email.provider === 'resend') {
    let response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.email.resend.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...message,
          from: config.email.resend.from,
          to: [email],
        }),
        signal: AbortSignal.timeout(EMAIL_REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      const deliveryError = new Error(error.message);
      deliveryError.code = error.code || 'RESEND_REQUEST_FAILED';
      throw deliveryError;
    }

    if (!response.ok) {
      const responseText = await response.text();
      let responseMessage = '';
      try {
        responseMessage = JSON.parse(responseText).message || '';
      } catch {
        responseMessage = '';
      }
      const error = new Error(responseMessage || `Resend API returned HTTP ${response.status}.`);
      error.code = `RESEND_HTTP_${response.status}`;
      error.responseCode = response.status;
      throw error;
    }
    return;
  }

  if (config.email.provider !== 'smtp') {
    throw new Error(`Unsupported email provider: ${config.email.provider}.`);
  }

  await getTransporter().sendMail({
    ...message,
    from: config.email.from,
    to: email,
  });
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapEmailLayout({ eyebrow, title, lead, bodyHtml, footerNote }) {
  return [
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>',
    '<body style="margin:0;background:#F5F7FA;font-family:Inter,Arial,Helvetica,sans-serif;color:#101820">',
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F5F7FA;padding:32px 12px"><tr><td align="center">',
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#FFFFFF;border:1px solid #DCE2E9;border-radius:16px;overflow:hidden">',
    `<tr><td style="padding:28px 32px 12px"><div style="font-size:12px;letter-spacing:1.8px;text-transform:uppercase;color:#2458D3;font-weight:700">${escapeHtml(eyebrow)}</div>`,
    `<h1 style="font-size:24px;line-height:1.3;margin:14px 0 8px;color:#101820">${escapeHtml(title)}</h1>`,
    `<p style="font-size:15px;line-height:1.6;color:#465460;margin:0">${escapeHtml(lead)}</p></td></tr>`,
    bodyHtml,
    `<tr><td style="padding:8px 32px 28px"><div style="border-top:1px solid #DCE2E9;padding-top:16px"><p style="font-size:12px;line-height:1.6;color:#465460;margin:0">${escapeHtml(footerNote)}</p></div></td></tr>`,
    '</table><p style="font-size:11px;color:#64748b;margin:16px 0 0">NorthStar File Utilities</p></td></tr></table></body></html>',
  ].join('');
}

async function sendPasswordResetCode(email, code) {
  const message = {
    subject: 'NorthStar — Password Reset Verification Code',
    text: [
      `Your NorthStar password reset verification code is: ${code}`,
      `This code will expire in ${config.email.otpExpiresMinutes} minutes.`,
      'Do not share this code with anyone.',
      'If you did not request a password reset, you can ignore this email.',
    ].join('\n\n'),
    html: wrapEmailLayout({
      eyebrow: 'NorthStar Security',
      title: 'Reset your password',
      lead: 'Use this single-use verification code to continue resetting your password.',
      bodyHtml: [
        `<tr><td align="center" style="padding:20px 32px"><div style="display:inline-block;background:#F5F7FA;border:1px solid #DCE2E9;border-radius:12px;padding:16px 24px;font-size:32px;letter-spacing:10px;font-weight:700;color:#2458D3;font-variant-numeric:tabular-nums">${escapeHtml(code)}</div>`,
        `<p style="font-size:14px;color:#465460;margin:14px 0 0">This code expires in <strong style="color:#101820">${config.email.otpExpiresMinutes} minutes</strong>.</p></td></tr>`,
      ].join(''),
      footerNote: 'Do not share this code with anyone. If you did not request a password reset, you can safely ignore this email.',
    }),
  };

  await deliverEmail(email, message);
}

async function sendEmailVerificationLink(email, verifyUrl, expiresHours = 24) {
  const safeUrl = escapeHtml(verifyUrl);
  const message = {
    subject: 'Verify your NorthStar email address',
    text: [
      'Welcome to NorthStar.',
      `Verify your email address by opening this single-use link (valid for ${expiresHours} hours):`,
      verifyUrl,
      'If you did not create a NorthStar account, you can ignore this email.',
    ].join('\n\n'),
    html: wrapEmailLayout({
      eyebrow: 'NorthStar Account',
      title: 'Verify your email address',
      lead: 'Confirm your email address to unlock image resizing, compression and PDF merging.',
      bodyHtml: [
        `<tr><td align="center" style="padding:22px 32px"><a href="${safeUrl}" style="display:inline-block;background:#2458D3;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:13px 26px;border-radius:10px">Verify Email Address</a>`,
        `<p style="font-size:13px;color:#465460;margin:16px 0 0">This single-use link expires in <strong style="color:#101820">${expiresHours} hours</strong>.</p></td></tr>`,
      ].join(''),
      footerNote: 'If you did not create a NorthStar account, you can safely ignore this email.',
    }),
  };

  await deliverEmail(email, message);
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
      lead: 'Your NorthStar password has been updated and all previous sessions have been revoked.',
      bodyHtml: '<tr><td style="padding:12px 32px"><p style="font-size:14px;line-height:1.6;color:#101820;margin:0">If this was you, no further action is needed. If not, reset your password immediately.</p></td></tr>',
      footerNote: 'Never share your password or verification codes with anyone.',
    }),
  };

  await deliverEmail(email, message);
}

module.exports = {
  sendPasswordResetCode,
  sendEmailVerificationLink,
  sendPasswordChangedNotice,
};
