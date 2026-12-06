const nodemailer = require('nodemailer');

let cachedTransporter = null;
let cachedConfigKey = null;

class EmailDeliveryError extends Error {
  constructor(message, code = 'EMAIL_DELIVERY_FAILED') {
    super(message);
    this.name = 'EmailDeliveryError';
    this.code = code;
  }
}

function isDevFallbackEnabled() {
  return (
    process.env.NODE_ENV !== 'production' &&
    String(process.env.ENABLE_DEV_EMAIL_FALLBACK || '').toLowerCase() === 'true'
  );
}

/**
 * Resolves SMTP configuration from standard SMTP_* environment variables,
 * with backward-compatible fallback to legacy EMAIL_USER / EMAIL_PASS (Gmail SMTP).
 * Never returns raw secrets in status helpers.
 */
function resolveSmtpConfig() {
  const user = String(process.env.SMTP_USER || process.env.EMAIL_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || process.env.EMAIL_PASS || '').trim();
  const explicitHost = String(process.env.SMTP_HOST || '').trim();
  const host = explicitHost || (user ? 'smtp.gmail.com' : '');
  const rawPort = Number(process.env.SMTP_PORT || '');
  const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 465;

  const rawSecure = process.env.SMTP_SECURE;
  const secure =
    rawSecure !== undefined && String(rawSecure).trim() !== ''
      ? String(rawSecure).trim().toLowerCase() === 'true'
      : port === 465;

  const explicitFrom = String(process.env.EMAIL_FROM || '').trim();
  const from = explicitFrom || (user ? `"CRIMSON - WMSU Campus Portal" <${user}>` : '');

  const configured = Boolean(host && user && pass);
  const transportMode = explicitHost ? 'smtp' : configured ? 'gmail_smtp' : 'unconfigured';

  return {
    configured,
    transportMode,
    host,
    port,
    secure,
    user,
    pass,
    from,
  };
}

/**
 * Safe diagnostic snapshot for startup logs or health checks.
 * Never exposes credentials or passwords.
 */
function getEmailConfigStatus() {
  const cfg = resolveSmtpConfig();
  return {
    configured: cfg.configured,
    transportMode: cfg.transportMode,
    host: cfg.host || null,
    port: cfg.port,
    secure: cfg.secure,
    hasUser: Boolean(cfg.user),
    hasFrom: Boolean(cfg.from),
    devFallbackEnabled: isDevFallbackEnabled(),
  };
}

function resetTransporterCache() {
  cachedTransporter = null;
  cachedConfigKey = null;
}

function getTransporter() {
  const cfg = resolveSmtpConfig();
  if (!cfg.configured) {
    return null;
  }

  const configKey = `${cfg.host}|${cfg.port}|${cfg.secure}|${cfg.user}|${cfg.pass.length}`;
  if (cachedTransporter && cachedConfigKey === configKey) {
    return cachedTransporter;
  }

  cachedTransporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  cachedConfigKey = configKey;
  return cachedTransporter;
}

async function verifyEmailTransport() {
  const transporter = getTransporter();
  if (!transporter) {
    return {
      ok: false,
      code: 'SMTP_NOT_CONFIGURED',
      message: 'SMTP email transport is not configured.',
    };
  }
  try {
    await transporter.verify();
    return { ok: true, code: 'OK', message: 'SMTP transport verified.' };
  } catch (err) {
    return {
      ok: false,
      code: 'SMTP_VERIFY_FAILED',
      message: err?.message || 'SMTP verification failed.',
    };
  }
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getFromAddress() {
  const cfg = resolveSmtpConfig();
  return cfg.from || '"CRIMSON - WMSU Campus Portal" <no-reply@wmsu.edu.ph>';
}

/**
 * Sends a WMSU student email verification OTP (or legacy confirmation link) via configured SMTP.
 * Throws EmailDeliveryError when SMTP is unavailable and dev fallback is disabled.
 */
async function sendVerificationEmail(toEmail, firstName, otpOrUrl) {
  const transporter = getTransporter();
  const safeName = escapeHtml(firstName || 'Student');
  const isOtp = /^\d{6}$/.test(String(otpOrUrl || '').trim());

  const subject = isOtp
    ? 'Your CRIMSON Verification Code — Western Mindanao State University'
    : 'Confirm Your WMSU Email — CRIMSON Campus Portal';

  const html = isOtp
    ? `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #7B0D1E 0%, #520715 100%); padding: 28px 32px; text-align: center;">
        <h1 style="margin: 0; color: #ffffff; font-size: 22px; font-weight: 700; letter-spacing: 0.04em;">CRIMSON</h1>
        <p style="margin: 6px 0 0; color: #ffe4e6; font-size: 13px;">Western Mindanao State University &bull; Campus Announcements &amp; Events</p>
      </div>
      <div style="padding: 32px;">
        <h2 style="margin: 0 0 12px; color: #0f172a; font-size: 20px;">Verify Your WMSU School Email</h2>
        <p style="margin: 0 0 18px; color: #334155; font-size: 15px; line-height: 1.6;">
          Hi <strong>${safeName}</strong>,
        </p>
        <p style="margin: 0 0 24px; color: #475569; font-size: 14px; line-height: 1.6;">
          Thank you for registering with CRIMSON. Enter the 6-digit One-Time Password (OTP) below to verify your official WMSU school Gmail address:
        </p>
        <div style="text-align: center; margin: 28px 0;">
          <div style="display: inline-block; background: #fff1f2; border: 2px dashed #7B0D1E; border-radius: 10px; padding: 16px 36px; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #7B0D1E; font-family: monospace;">
            ${escapeHtml(otpOrUrl)}
          </div>
        </div>
        <p style="margin: 0 0 8px; color: #64748b; font-size: 13px; text-align: center;">
          This verification code expires in <strong>10 minutes</strong> and can only be used once.
        </p>
        <p style="margin: 18px 0 0; color: #94a3b8; font-size: 12px; line-height: 1.5; border-top: 1px solid #f1f5f9; padding-top: 16px;">
          Never share this code with anyone. If you did not create a CRIMSON account, you can safely ignore this email.
        </p>
      </div>
    </div>
    `
    : `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #7B0D1E 0%, #520715 100%); padding: 28px 32px; text-align: center;">
        <h1 style="margin: 0; color: #ffffff; font-size: 22px; font-weight: 700; letter-spacing: 0.04em;">CRIMSON</h1>
        <p style="margin: 6px 0 0; color: #ffe4e6; font-size: 13px;">Western Mindanao State University &bull; Campus Announcements &amp; Events</p>
      </div>
      <div style="padding: 32px;">
        <h2 style="margin: 0 0 12px; color: #0f172a; font-size: 20px;">Confirm Your Email Address</h2>
        <p style="margin: 0 0 16px; color: #334155; font-size: 15px; line-height: 1.6;">
          Hi <strong>${safeName}</strong>,
        </p>
        <p style="margin: 0 0 24px; color: #475569; font-size: 14px; line-height: 1.6;">
          Please confirm your official WMSU school email address by clicking the button below:
        </p>
        <div style="text-align: center; margin: 28px 0;">
          <a href="${escapeHtml(otpOrUrl)}" style="display: inline-block; background: #7B0D1E; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 15px; padding: 13px 32px; border-radius: 8px;">
            Confirm Email Address
          </a>
        </div>
        <p style="margin: 18px 0 0; color: #94a3b8; font-size: 12px; line-height: 1.5; border-top: 1px solid #f1f5f9; padding-top: 16px;">
          This link expires in 24 hours. If you did not create this account, please ignore this email.
        </p>
      </div>
    </div>
    `;

  const text = isOtp
    ? `Hi ${firstName || 'Student'}, your CRIMSON verification code is ${otpOrUrl}. It expires in 10 minutes and is single-use.`
    : `Hi ${firstName || 'Student'}, confirm your CRIMSON account using this link: ${otpOrUrl}`;

  if (!transporter) {
    if (isDevFallbackEnabled()) {
      console.log('📧 [DEV FALLBACK] Verification email simulated (OTP redacted from logs).');
      return { sent: true, fallback: true };
    }
    throw new EmailDeliveryError(
      'WMSU email delivery is not configured on the server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and EMAIL_FROM.',
      'SMTP_NOT_CONFIGURED'
    );
  }

  try {
    await transporter.sendMail({
      from: getFromAddress(),
      to: toEmail,
      subject,
      text,
      html,
    });
    return { sent: true };
  } catch (err) {
    console.error('Email delivery error (verification):', err?.code || err?.message || 'Unknown SMTP error');
    throw new EmailDeliveryError(
      'Unable to send verification email via WMSU mail server. Please try again later.',
      'SMTP_SEND_FAILED'
    );
  }
}

/**
 * Sends a 6-digit password reset OTP email to a registered WMSU user.
 * Throws EmailDeliveryError when SMTP is unavailable and dev fallback is disabled.
 */
async function sendPasswordResetEmail(toEmail, firstName, otpCode) {
  const transporter = getTransporter();
  const safeName = escapeHtml(firstName || 'User');

  const subject = 'Password Reset Code — CRIMSON (WMSU Campus Portal)';
  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #7B0D1E 0%, #520715 100%); padding: 28px 32px; text-align: center;">
        <h1 style="margin: 0; color: #ffffff; font-size: 22px; font-weight: 700; letter-spacing: 0.04em;">CRIMSON</h1>
        <p style="margin: 6px 0 0; color: #ffe4e6; font-size: 13px;">Western Mindanao State University &bull; Account Security</p>
      </div>
      <div style="padding: 32px;">
        <h2 style="margin: 0 0 12px; color: #0f172a; font-size: 20px;">Password Reset Request</h2>
        <p style="margin: 0 0 18px; color: #334155; font-size: 15px; line-height: 1.6;">
          Hi <strong>${safeName}</strong>,
        </p>
        <p style="margin: 0 0 24px; color: #475569; font-size: 14px; line-height: 1.6;">
          We received a request to reset the password for your CRIMSON account. Use the 6-digit verification code below to proceed:
        </p>
        <div style="text-align: center; margin: 28px 0;">
          <div style="display: inline-block; background: #fff1f2; border: 2px dashed #7B0D1E; border-radius: 10px; padding: 16px 36px; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #7B0D1E; font-family: monospace;">
            ${escapeHtml(otpCode)}
          </div>
        </div>
        <p style="margin: 0 0 8px; color: #64748b; font-size: 13px; text-align: center;">
          This code expires in <strong>10 minutes</strong> and can only be used once.
        </p>
        <p style="margin: 18px 0 0; color: #94a3b8; font-size: 12px; line-height: 1.5; border-top: 1px solid #f1f5f9; padding-top: 16px;">
          If you did not request a password reset, you can safely ignore this email — your password will remain unchanged and active sessions will stay protected.
        </p>
      </div>
    </div>
  `;
  const text = `Hi ${firstName || 'User'}, your CRIMSON password reset code is ${otpCode}. It expires in 10 minutes and is single-use.`;

  if (!transporter) {
    if (isDevFallbackEnabled()) {
      console.log('📧 [DEV FALLBACK] Password reset email simulated (OTP redacted from logs).');
      return { sent: true, fallback: true };
    }
    throw new EmailDeliveryError(
      'WMSU email delivery is not configured on the server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and EMAIL_FROM.',
      'SMTP_NOT_CONFIGURED'
    );
  }

  try {
    await transporter.sendMail({
      from: getFromAddress(),
      to: toEmail,
      subject,
      text,
      html,
    });
    return { sent: true };
  } catch (err) {
    console.error('Email delivery error (password reset):', err?.code || err?.message || 'Unknown SMTP error');
    throw new EmailDeliveryError(
      'Unable to send password reset email via WMSU mail server. Please try again later.',
      'SMTP_SEND_FAILED'
    );
  }
}

module.exports = {
  EmailDeliveryError,
  resolveSmtpConfig,
  getEmailConfigStatus,
  resetTransporterCache,
  verifyEmailTransport,
  sendVerificationEmail,
  sendPasswordResetEmail,
};
