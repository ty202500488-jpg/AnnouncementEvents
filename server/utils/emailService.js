const nodemailer = require('nodemailer');
const MailComposer = require('nodemailer/lib/mail-composer');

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
  const from = explicitFrom || (user ? `"CRIMSON — WMSU" <${user}>` : '');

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
  const gcfg = resolveGmailApiConfig();
  if (gcfg.configured) {
    return {
      configured: true,
      transportMode: 'gmail_api',
      host: 'gmail.googleapis.com',
      port: 443,
      secure: true,
      hasUser: true,
      hasFrom: true,
      devFallbackEnabled: isDevFallbackEnabled(),
    };
  }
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

/**
 * Gmail API (HTTPS / port 443) configuration via OAuth2 refresh token.
 * Preferred on hosts that block outbound SMTP (e.g. Render free tier).
 */
function resolveGmailApiConfig() {
  const clientId = String(process.env.GMAIL_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.GMAIL_CLIENT_SECRET || '').trim();
  const refreshToken = String(process.env.GMAIL_REFRESH_TOKEN || '').trim();
  const sender = String(
    process.env.GMAIL_SENDER || process.env.SMTP_USER || process.env.EMAIL_USER || ''
  ).trim();
  return {
    configured: Boolean(clientId && clientSecret && refreshToken && sender),
    clientId,
    clientSecret,
    refreshToken,
    sender,
  };
}

function createGmailApiTransport(gcfg) {
  let accessToken = null;
  let accessTokenExpiresAt = 0;

  async function getAccessToken(forceRefresh = false) {
    if (!forceRefresh && accessToken && Date.now() < accessTokenExpiresAt - 60 * 1000) {
      return accessToken;
    }
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: gcfg.clientId,
        client_secret: gcfg.clientSecret,
        refresh_token: gcfg.refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      const err = new Error(
        `Gmail OAuth token refresh failed: ${data.error || res.status} ${data.error_description || ''}`.trim()
      );
      err.code = 'GMAIL_OAUTH_FAILED';
      throw err;
    }
    accessToken = data.access_token;
    accessTokenExpiresAt = Date.now() + Number(data.expires_in || 3600) * 1000;
    return accessToken;
  }

  async function sendMail(mailOptions) {
    const raw = await new MailComposer({
      ...mailOptions,
      from: mailOptions.from || gcfg.sender,
    })
      .compile()
      .build();

    const encoded = raw
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const doSend = async (token) =>
      fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ raw: encoded }),
        signal: AbortSignal.timeout(20000),
      });

    let res = await doSend(await getAccessToken());
    if (res.status === 401) {
      res = await doSend(await getAccessToken(true));
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(
        `Gmail API send failed: ${res.status} ${data?.error?.message || ''}`.trim()
      );
      err.code = 'GMAIL_API_SEND_FAILED';
      throw err;
    }
    return { messageId: data.id, threadId: data.threadId };
  }

  async function verify() {
    await getAccessToken(true);
    return true;
  }

  return { sendMail, verify, isGmailApi: true };
}

function getTransporter() {
  const gcfg = resolveGmailApiConfig();
  if (gcfg.configured) {
    const gKey = `gmail_api|${gcfg.clientId}|${gcfg.sender}|${gcfg.refreshToken.length}`;
    if (cachedTransporter && cachedConfigKey === gKey) {
      return cachedTransporter;
    }
    cachedTransporter = createGmailApiTransport(gcfg);
    cachedConfigKey = gKey;
    return cachedTransporter;
  }

  const cfg = resolveSmtpConfig();
  if (!cfg.configured) {
    return null;
  }

  const configKey = `${cfg.transportMode}|${cfg.host}|${cfg.port}|${cfg.secure}|${cfg.user}|${cfg.pass.length}`;
  if (cachedTransporter && cachedConfigKey === configKey) {
    return cachedTransporter;
  }

  const transportOptions =
    cfg.transportMode === 'gmail_smtp'
      ? {
          service: 'gmail',
          auth: {
            user: cfg.user,
            pass: cfg.pass,
          },
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          socketTimeout: 15000,
        }
      : {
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
        };

  cachedTransporter = nodemailer.createTransport(transportOptions);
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
  if (cfg.from) return cfg.from;
  const gcfg = resolveGmailApiConfig();
  if (gcfg.sender) return `"CRIMSON — WMSU" <${gcfg.sender}>`;
  return '"CRIMSON — WMSU" <no-reply@wmsu.edu.ph>';
}

/**
 * Builds the Gmail-safe, CRIMSON-branded OTP email HTML modeled after the
 * reference card layout (crimson top bar, 6 individual dark-crimson digit tiles,
 * easy-select copy pill, clear expiry notice, and automated security footer).
 */
function buildCrimsonOtpEmailHtml({
  heading,
  recipientName,
  introHtml,
  codeLabel,
  otpCode,
  footerNoteHtml,
}) {
  const safeName = escapeHtml(recipientName || 'Campus User');
  const cleanCode = String(otpCode || '').trim();
  const digits = cleanCode.split('');
  const year = new Date().getFullYear();

  const digitCellsHtml = digits
    .map(
      (digit) => `
        <td style="padding: 0 4px;">
          <div style="width: 44px; height: 52px; line-height: 52px; text-align: center; background-color: #4a0714; border: 2px solid #9f1239; border-radius: 10px; color: #ffffff; font-size: 22px; font-weight: 800; font-family: 'Segoe UI', Arial, sans-serif;">
            ${escapeHtml(digit)}
          </div>
        </td>
      `
    )
    .join('');

  return `
    <div style="background-color: #f3f5f9; padding: 28px 14px; font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #334155;">
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width: 580px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden;">
        <tr>
          <td style="height: 5px; background-color: #7B0D1E; font-size: 0; line-height: 0;">&nbsp;</td>
        </tr>
        <tr>
          <td style="padding: 32px 32px 26px;">
            <h1 style="margin: 0 0 14px; color: #3a0711; font-size: 23px; font-weight: 800; letter-spacing: -0.02em;">
              ${escapeHtml(heading)}
            </h1>
            <p style="margin: 0 0 14px; color: #334155; font-size: 15px; line-height: 1.6;">
              Hello <strong style="color: #0f172a;">${safeName}</strong>,
            </p>
            <p style="margin: 0 0 24px; color: #475569; font-size: 14.5px; line-height: 1.65;">
              ${introHtml}
            </p>

            <!-- Dashed Blush OTP Container -->
            <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color: #fff5f6; border: 1.5px dashed #d48a96; border-radius: 14px;">
              <tr>
                <td style="padding: 24px 18px 22px; text-align: center;">
                  <div style="font-size: 11.5px; font-weight: 800; letter-spacing: 1.4px; text-transform: uppercase; color: #881337; margin-bottom: 16px;">
                    ${escapeHtml(codeLabel)}
                  </div>

                  <!-- 6 Individual Dark-Crimson Digit Tiles -->
                  <table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin: 0 auto 18px;">
                    <tr>
                      ${digitCellsHtml}
                    </tr>
                  </table>

                  <!-- Easy-Select Copy Pill -->
                  <table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin: 0 auto 12px; background-color: #ffffff; border: 1px solid #f1c6cd; border-radius: 10px;">
                    <tr>
                      <td style="padding: 10px 14px 10px 18px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 16px; font-weight: 700; letter-spacing: 4px; color: #0f172a; user-select: all; -webkit-user-select: all;">
                        ${escapeHtml(cleanCode)}
                      </td>
                      <td style="padding: 6px 8px 6px 4px;">
                        <span style="display: inline-block; background-color: #7B0D1E; color: #ffffff; font-size: 12px; font-weight: 700; padding: 7px 14px; border-radius: 7px; letter-spacing: 0.02em;">
                          Copy Code
                        </span>
                      </td>
                    </tr>
                  </table>

                  <div style="font-size: 12px; color: #64748b; line-height: 1.5;">
                    Click the code above to select all digits, then press <strong style="color: #334155;">Ctrl+C</strong>.
                  </div>
                </td>
              </tr>
            </table>

            <p style="margin: 22px 0 0; color: #64748b; font-size: 13px; line-height: 1.65;">
              ${footerNoteHtml}
            </p>
          </td>
        </tr>
        <tr>
          <td style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 32px; text-align: center; font-size: 12px; color: #64748b;">
            &copy; ${year} <strong style="color: #7B0D1E;">CRIMSON</strong> &mdash; Western Mindanao State University. Automated Security Notification &mdash; Please do not reply to this email.
          </td>
        </tr>
      </table>
    </div>
  `;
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
    ? 'CRIMSON — Verify Your Email Address'
    : 'CRIMSON — Confirm Your WMSU Email Address';

  const html = isOtp
    ? buildCrimsonOtpEmailHtml({
        heading: 'Verify Your Email Address',
        recipientName: firstName || 'Student',
        introHtml:
          'We received an account registration request for <strong style="color: #7B0D1E;">CRIMSON</strong> (Western Mindanao State University). To verify your official WMSU school email address, please enter the six-digit One-Time Password (OTP) below:',
        codeLabel: 'YOUR 6-DIGIT VERIFICATION CODE',
        otpCode: otpOrUrl,
        footerNoteHtml:
          'This code expires in <strong style="color: #334155;">10 minutes</strong> and can only be used once. After verifying your email address, your account will proceed according to WMSU student verification requirements. If you did not request this account, please disregard this email.',
      })
    : `
    <div style="background-color: #f3f5f9; padding: 28px 14px; font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #334155;">
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width: 580px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden;">
        <tr>
          <td style="height: 5px; background-color: #7B0D1E; font-size: 0; line-height: 0;">&nbsp;</td>
        </tr>
        <tr>
          <td style="padding: 32px;">
            <h1 style="margin: 0 0 14px; color: #3a0711; font-size: 23px; font-weight: 800;">Confirm Your Email Address</h1>
            <p style="margin: 0 0 14px; color: #334155; font-size: 15px; line-height: 1.6;">Hello <strong>${safeName}</strong>,</p>
            <p style="margin: 0 0 24px; color: #475569; font-size: 14.5px; line-height: 1.65;">
              Please confirm your official WMSU school email address for <strong style="color: #7B0D1E;">CRIMSON</strong> by clicking the button below:
            </p>
            <div style="text-align: center; margin: 24px 0;">
              <a href="${escapeHtml(otpOrUrl)}" style="display: inline-block; background-color: #7B0D1E; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14.5px; padding: 13px 32px; border-radius: 10px;">
                Confirm Email Address
              </a>
            </div>
            <p style="margin: 18px 0 0; color: #64748b; font-size: 12.5px; line-height: 1.6;">
              This link expires in 24 hours. If you did not create this account, please disregard this email.
            </p>
          </td>
        </tr>
        <tr>
          <td style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 32px; text-align: center; font-size: 12px; color: #64748b;">
            &copy; ${new Date().getFullYear()} <strong style="color: #7B0D1E;">CRIMSON</strong> &mdash; Western Mindanao State University. Automated Security Notification &mdash; Please do not reply to this email.
          </td>
        </tr>
      </table>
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
    if (isDevFallbackEnabled()) {
      console.warn('📧 [DEV FALLBACK] SMTP delivery failed in dev mode; verification email simulated (OTP redacted).');
      return { sent: true, fallback: true };
    }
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

  const subject = 'CRIMSON — Password Reset Verification Code';
  const html = buildCrimsonOtpEmailHtml({
    heading: 'Reset Your Password',
    recipientName: firstName || 'Campus User',
    introHtml:
      'We received a password recovery request for your <strong style="color: #7B0D1E;">CRIMSON</strong> (Western Mindanao State University) account. To verify your identity and set a new password, please enter the six-digit One-Time Password (OTP) below:',
    codeLabel: 'YOUR 6-DIGIT PASSWORD RESET CODE',
    otpCode,
    footerNoteHtml:
      'This code expires in <strong style="color: #334155;">10 minutes</strong> and can only be used once. If you did not request a password reset, you can safely disregard this email &mdash; your password will remain unchanged.',
  });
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
    if (isDevFallbackEnabled()) {
      console.warn('📧 [DEV FALLBACK] SMTP delivery failed in dev mode; password reset email simulated (OTP redacted).');
      return { sent: true, fallback: true };
    }
    throw new EmailDeliveryError(
      'Unable to send password reset email via WMSU mail server. Please try again later.',
      'SMTP_SEND_FAILED'
    );
  }
}

module.exports = {
  EmailDeliveryError,
  resolveSmtpConfig,
  resolveGmailApiConfig,
  getEmailConfigStatus,
  resetTransporterCache,
  verifyEmailTransport,
  sendVerificationEmail,
  sendPasswordResetEmail,
};
