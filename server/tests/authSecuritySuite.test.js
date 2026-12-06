const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_suite_jwt_secret_wmsu_crimson_2026';
process.env.ENABLE_DEV_EMAIL_FALLBACK = 'true';

const pool = require('../db');
const emailService = require('../utils/emailService');
const { JWT_SECRET } = require('../middleware/auth');

function createMockDbState() {
  const state = {
    users: new Map(),
    pending: new Map(),
    authTokens: [],
    nextUserId: 100,
    nextPendingId: 1,
    nextTokenId: 1,
  };

  function seedUser({
    user_id,
    first_name = 'Juan',
    last_name = 'Dela Cruz',
    email,
    passwordHash,
    role_id = 3,
    role_name = 'student',
    is_email_verified = true,
    account_status = 'Active',
    token_version = 1,
    verification_status = 'Verified',
  }) {
    const id = user_id || state.nextUserId++;
    state.users.set(id, {
      user_id: id,
      first_name,
      middle_initial: null,
      last_name,
      email,
      password_hash: passwordHash,
      role_id,
      role_name,
      is_email_verified,
      account_status,
      token_version,
      failed_login_attempts: 0,
      locked_until: null,
      student_id: role_name === 'student' ? `2026-${String(id).padStart(5, '0')}` : null,
      department_id: 1,
      program_id: 1,
      year_level: '2nd Year',
      verification_status,
      verification_remarks: null,
      department_name: 'CCS',
      program_name: 'BSCS',
    });
    return state.users.get(id);
  }

  async function query(sql, params = []) {
    const text = String(sql).replace(/\s+/g, ' ').trim();
    const upper = text.toUpperCase();

    if (upper === 'BEGIN' || upper === 'COMMIT' || upper === 'ROLLBACK') {
      return { rows: [], rowCount: 0 };
    }
    if (upper.startsWith('ALTER TABLE') || upper.startsWith('CREATE ') || upper.startsWith('DO $$')) {
      return { rows: [], rowCount: 0 };
    }
    if (upper.includes('INSERT INTO AUDIT_LOGS')) {
      return { rows: [], rowCount: 1 };
    }
    if (upper.includes('FROM SYSTEM_SETTINGS')) {
      return { rows: [{ setting_value: true }], rowCount: 1 };
    }

    // Login & User lookup by email
    if (upper.includes('FROM USERS U') && upper.includes('WHERE LOWER(U.EMAIL) = LOWER($1)')) {
      const target = String(params[0] || '').trim().toLowerCase();
      const found = [...state.users.values()].find((u) => u.email.toLowerCase() === target);
      if (!found) return { rows: [], rowCount: 0 };
      return { rows: [{ ...found, status: found.account_status }], rowCount: 1 };
    }
    if (upper.includes('FROM USERS U') && upper.includes('WHERE LOWER(U.EMAIL) = $1')) {
      const target = String(params[0] || '').trim().toLowerCase();
      const found = [...state.users.values()].find((u) => u.email.toLowerCase() === target);
      if (!found) return { rows: [], rowCount: 0 };
      return { rows: [{ ...found, status: found.account_status }], rowCount: 1 };
    }
    if (upper.includes('FROM USERS U') && upper.includes('WHERE U.USER_ID = $1')) {
      const found = state.users.get(Number(params[0]));
      if (!found) return { rows: [], rowCount: 0 };
      return { rows: [{ ...found, status: found.account_status }], rowCount: 1 };
    }

    // Pending registrations lookup
    if (upper.includes('FROM PENDING_REGISTRATIONS') && upper.includes('LOWER(EMAIL)')) {
      const target = String(params[0] || '').trim().toLowerCase();
      const found = [...state.pending.values()].find((p) => p.email.toLowerCase() === target);
      return found ? { rows: [found], rowCount: 1 } : { rows: [], rowCount: 0 };
    }

    // Check existing student_number
    if (upper.includes('FROM STUDENT_PROFILES') && upper.includes('STUDENT_NUMBER')) {
      return { rows: [], rowCount: 0 };
    }

    // Insert pending_registrations
    if (upper.includes('INSERT INTO PENDING_REGISTRATIONS')) {
      const id = state.nextPendingId++;
      const row = {
        pending_id: id,
        student_number: params[0],
        first_name: params[1],
        last_name: params[3],
        email: params[11],
        password_hash: params[12],
        token_hash: params[13],
        expires_at: params[14],
        otp_attempts: 0,
        last_sent_at: new Date(),
        created_at: new Date(),
      };
      state.pending.set(id, row);
      return { rows: [{ pending_id: id }], rowCount: 1 };
    }

    // Auth tokens: revoked_jwt lookup
    if (upper.includes("TOKEN_TYPE = 'REVOKED_JWT'")) {
      if (upper.startsWith('INSERT')) {
        state.authTokens.push({
          token_id: state.nextTokenId++,
          user_id: params[0],
          token_type: 'revoked_jwt',
          token_hash: params[1],
          expires_at: params[2],
          used_at: null,
        });
        return { rows: [], rowCount: 1 };
      }
      const hash = params[0];
      const hit = state.authTokens.find(
        (t) => t.token_type === 'revoked_jwt' && t.token_hash === hash && new Date(t.expires_at) > new Date()
      );
      return hit ? { rows: [{ 1: 1 }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }

    // Auth tokens: password_reset queries
    if (upper.includes("'PASSWORD_RESET'")) {
      if (upper.startsWith('SELECT')) {
        const userId = Number(params[0]);
        const unusedOnly = upper.includes('USED_AT IS NULL');
        const matches = state.authTokens
          .filter((t) => t.user_id === userId && t.token_type === 'password_reset' && (!unusedOnly || !t.used_at))
          .sort((a, b) => b.token_id - a.token_id);
        return matches.length > 0 ? { rows: [matches[0]], rowCount: 1 } : { rows: [], rowCount: 0 };
      }
      if (upper.startsWith('DELETE')) {
        const userId = Number(params[0]);
        state.authTokens = state.authTokens.filter(
          (t) => !(t.user_id === userId && t.token_type === 'password_reset')
        );
        return { rows: [], rowCount: 1 };
      }
      if (upper.startsWith('INSERT')) {
        const tok = {
          token_id: state.nextTokenId++,
          user_id: Number(params[0]),
          token_type: 'password_reset',
          token_hash: params[1],
          expires_at: params[2],
          otp_attempts: 0,
          last_sent_at: new Date(),
          created_at: new Date(),
          used_at: null,
        };
        state.authTokens.push(tok);
        return { rows: [tok], rowCount: 1 };
      }
      if (upper.startsWith('UPDATE AUTH_TOKENS') && upper.includes('SET USED_AT = NOW()')) {
        const userId = Number(params[0]);
        for (const t of state.authTokens) {
          if (t.user_id === userId && t.token_type === 'password_reset' && !t.used_at) {
            t.used_at = new Date();
          }
        }
        return { rows: [], rowCount: 1 };
      }
    }

    if (upper.startsWith('UPDATE AUTH_TOKENS SET OTP_ATTEMPTS = $1 WHERE TOKEN_ID = $2')) {
      const tok = state.authTokens.find((t) => t.token_id === Number(params[1]));
      if (tok) tok.otp_attempts = Number(params[0]);
      return { rows: [], rowCount: 1 };
    }

    // Update user password & token_version on reset
    if (upper.startsWith('UPDATE USERS SET PASSWORD_HASH = $1, TOKEN_VERSION = COALESCE(TOKEN_VERSION, 1) + 1')) {
      const user = state.users.get(Number(params[1]));
      if (user) {
        user.password_hash = params[0];
        user.token_version = Number(user.token_version || 1) + 1;
        user.failed_login_attempts = 0;
        user.locked_until = null;
      }
      return { rows: [{ token_version: user?.token_version }], rowCount: 1 };
    }

    if (upper.startsWith('UPDATE USERS SET FAILED_LOGIN_ATTEMPTS = $1')) {
      const user = state.users.get(Number(params[2]));
      if (user) {
        user.failed_login_attempts = Number(params[0]);
        user.locked_until = params[1] ? new Date(Date.now() + 15 * 60 * 1000) : null;
      }
      return { rows: [], rowCount: 1 };
    }

    if (upper.startsWith('UPDATE USERS SET FAILED_LOGIN_ATTEMPTS = 0, LOCKED_UNTIL = NULL')) {
      const user = state.users.get(Number(params[0]));
      if (user) {
        user.failed_login_attempts = 0;
        user.locked_until = null;
      }
      return { rows: [], rowCount: 1 };
    }

    return { rows: [], rowCount: 0 };
  }

  return { state, seedUser, query };
}

async function requestJson(server, method, urlPath, { body, headers = {} } = {}) {
  const addr = server.address();
  const payload = body !== undefined ? JSON.stringify(body) : null;
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path: urlPath,
        method,
        headers: {
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...headers,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch {
            json = raw;
          }
          resolve({ status: res.statusCode, body: json });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// ============================================================================
// 1. WMSU EMAIL SERVICE CONFIGURATION & FAILURE HANDLING
// ============================================================================
test('EmailService resolves SMTP_* vars and legacy EMAIL_USER/EMAIL_PASS without leaking secrets', () => {
  const saved = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_SECURE: process.env.SMTP_SECURE,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    EMAIL_FROM: process.env.EMAIL_FROM,
    EMAIL_USER: process.env.EMAIL_USER,
    EMAIL_PASS: process.env.EMAIL_PASS,
  };

  try {
    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_PORT = '465';
    process.env.SMTP_SECURE = 'true';
    process.env.SMTP_USER = 'crimson.noreply@wmsu.edu.ph';
    process.env.SMTP_PASS = 'super-secret-app-password';
    process.env.EMAIL_FROM = '"CRIMSON WMSU" <crimson.noreply@wmsu.edu.ph>';
    emailService.resetTransporterCache();

    const status = emailService.getEmailConfigStatus();
    assert.equal(status.configured, true);
    assert.equal(status.host, 'smtp.gmail.com');
    assert.equal(status.port, 465);
    assert.equal(status.secure, true);
    assert.equal(status.hasUser, true);
    assert.equal(status.hasFrom, true);
    assert.equal(JSON.stringify(status).includes('super-secret-app-password'), false);
  } finally {
    Object.assign(process.env, saved);
    emailService.resetTransporterCache();
  }
});

test('EmailService throws EmailDeliveryError when SMTP is unconfigured and dev fallback is disabled', async () => {
  const saved = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    EMAIL_USER: process.env.EMAIL_USER,
    EMAIL_PASS: process.env.EMAIL_PASS,
    ENABLE_DEV_EMAIL_FALLBACK: process.env.ENABLE_DEV_EMAIL_FALLBACK,
  };

  try {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.EMAIL_USER;
    delete process.env.EMAIL_PASS;
    process.env.ENABLE_DEV_EMAIL_FALLBACK = 'false';
    emailService.resetTransporterCache();

    await assert.rejects(
      () => emailService.sendVerificationEmail('student@wmsu.edu.ph', 'Maria', '123456'),
      (err) => err instanceof emailService.EmailDeliveryError && err.code === 'SMTP_NOT_CONFIGURED'
    );

    await assert.rejects(
      () => emailService.sendPasswordResetEmail('student@wmsu.edu.ph', 'Maria', '654321'),
      (err) => err instanceof emailService.EmailDeliveryError && err.code === 'SMTP_NOT_CONFIGURED'
    );
  } finally {
    Object.assign(process.env, saved);
    emailService.resetTransporterCache();
  }
});

// ============================================================================
// 2. END-TO-END HTTP AUTH, WMSU DOMAIN, FORGOT/RESET PASSWORD, TOKEN REVOCATION
// ============================================================================
test('Auth HTTP Security Suite: login, WMSU domain enforcement, 3-step password recovery, and session revocation', async (t) => {
  const savedEnv = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    EMAIL_USER: process.env.EMAIL_USER,
    EMAIL_PASS: process.env.EMAIL_PASS,
    ENABLE_DEV_EMAIL_FALLBACK: process.env.ENABLE_DEV_EMAIL_FALLBACK,
  };
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  delete process.env.EMAIL_USER;
  delete process.env.EMAIL_PASS;
  process.env.ENABLE_DEV_EMAIL_FALLBACK = 'true';
  emailService.resetTransporterCache();

  const db = createMockDbState();
  const origQuery = pool.query.bind(pool);
  const origConnect = pool.connect.bind(pool);

  pool.query = db.query;
  pool.connect = async () => ({
    query: db.query,
    release: () => {},
  });

  const studentPassHash = await bcrypt.hash('OldPassword123!', 10);
  const student = db.seedUser({
    user_id: 201,
    first_name: 'Aisha',
    last_name: 'Santos',
    email: 'aisha.santos@wmsu.edu.ph',
    passwordHash: studentPassHash,
    role_id: 3,
    role_name: 'student',
  });

  const userRoutes = require('../Routes/userRoutes');
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.use('/api/users', userRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    pool.query = origQuery;
    pool.connect = origConnect;
    Object.assign(process.env, savedEnv);
    emailService.resetTransporterCache();
  });

  // 2.1 Login validation: empty fields return 400; malformed email returns generic 401 (anti-enumeration)
  const emptyRes = await requestJson(server, 'POST', '/api/users/login', { body: { email: '', password: '' } });
  assert.equal(emptyRes.status, 400);

  const malformedRes = await requestJson(server, 'POST', '/api/users/login', {
    body: { email: 'not-an-email', password: 'Password123!' },
  });
  assert.equal(malformedRes.status, 401);

  // 2.2 Case-insensitive login succeeds and returns JWT
  const loginRes = await requestJson(server, 'POST', '/api/users/login', {
    body: { email: 'AISHA.SANTOS@WMSU.EDU.PH', password: 'OldPassword123!' },
  });
  assert.equal(loginRes.status, 200);
  assert.ok(loginRes.body.token);
  const oldSessionToken = loginRes.body.token;

  // 2.3 Registration rejects personal Gmail, Yahoo, and invalid domains
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  for (const badEmail of ['student@gmail.com', 'student@yahoo.com', 'student@outlook.com', 'invalid-email']) {
    const regBad = await requestJson(server, 'POST', '/api/users/', {
      body: {
        student_id: '2026-99999',
        first_name: 'Test',
        last_name: 'Student',
        department_id: 1,
        program_id: 1,
        year_level: '1st Year',
        email: badEmail,
        password: 'StrongPassword123!',
        confirm_password: 'StrongPassword123!',
        terms_accepted: true,
        cor_photo: tinyPng,
        student_id_photo: tinyPng,
        role: 'admin',
        role_id: 1,
      },
    });
    assert.equal(regBad.status, 400, `Expected 400 for unauthorized email ${badEmail}`);
  }

  // 2.4 Forgot password rejects personal Gmail and malformed email
  const fpGmail = await requestJson(server, 'POST', '/api/users/forgot-password', {
    body: { email: 'personal@gmail.com' },
  });
  assert.equal(fpGmail.status, 400);
  assert.equal(fpGmail.body.code, 'INVALID_EMAIL_DOMAIN');

  const fpBad = await requestJson(server, 'POST', '/api/users/forgot-password', {
    body: { email: 'invalid-email' },
  });
  assert.equal(fpBad.status, 400);

  // 2.5 Forgot password returns generic 200 for unregistered @wmsu.edu.ph email (anti-enumeration)
  const fpUnknown = await requestJson(server, 'POST', '/api/users/forgot-password', {
    body: { email: 'nobody.here@wmsu.edu.ph' },
  });
  assert.equal(fpUnknown.status, 200);
  assert.equal(db.state.authTokens.length, 0);

  // 2.6 Forgot password issues hashed OTP for registered WMSU user & enforces cooldown
  const fpOk = await requestJson(server, 'POST', '/api/users/forgot-password', {
    body: { email: student.email },
  });
  assert.equal(fpOk.status, 200);
  assert.equal(db.state.authTokens.length, 1);

  const fpCooldown = await requestJson(server, 'POST', '/api/users/forgot-password', {
    body: { email: student.email },
  });
  assert.equal(fpCooldown.status, 429);
  assert.equal(fpCooldown.body.code, 'OTP_COOLDOWN');

  // Seed a known OTP hash for testing verify-reset-otp & reset-password
  const knownOtp = '482910';
  db.state.authTokens[0].token_hash = crypto
    .createHash('sha256')
    .update(`reset:${student.email}:${knownOtp}`)
    .digest('hex');

  // 2.7 Step 2 (/verify-reset-otp): rejects wrong OTP & accepts valid OTP without consuming it
  const wrongStep2 = await requestJson(server, 'POST', '/api/users/verify-reset-otp', {
    body: { email: student.email, otp: '000000' },
  });
  assert.equal(wrongStep2.status, 400);
  assert.equal(db.state.authTokens[0].otp_attempts, 1);

  const okStep2 = await requestJson(server, 'POST', '/api/users/verify-reset-otp', {
    body: { email: student.email, otp: knownOtp },
  });
  assert.equal(okStep2.status, 200);
  assert.equal(okStep2.body.valid, true);
  assert.equal(db.state.authTokens[0].used_at, null);

  // 2.8 Step 3 (/reset-password): rejects mismatched password confirmation & weak password
  const mismatchReset = await requestJson(server, 'POST', '/api/users/reset-password', {
    body: {
      email: student.email,
      otp: knownOtp,
      newPassword: 'NewSecurePassword99!',
      confirmPassword: 'DifferentPassword99!',
    },
  });
  assert.equal(mismatchReset.status, 400);

  const weakReset = await requestJson(server, 'POST', '/api/users/reset-password', {
    body: {
      email: student.email,
      otp: knownOtp,
      newPassword: 'short',
      confirmPassword: 'short',
    },
  });
  assert.equal(weakReset.status, 400);

  // 2.9 Step 3 (/reset-password): succeeds, hashes password, bumps token_version, invalidates old JWT & marks OTP used
  const okReset = await requestJson(server, 'POST', '/api/users/reset-password', {
    body: {
      email: student.email,
      otp: knownOtp,
      newPassword: 'NewSecurePassword99!',
      confirmPassword: 'NewSecurePassword99!',
    },
  });
  assert.equal(okReset.status, 200);
  assert.ok(db.state.authTokens[0].used_at, 'Reset OTP must be marked used');

  // Reusing the same OTP must fail with 400 (single-use enforcement)
  const reuseReset = await requestJson(server, 'POST', '/api/users/reset-password', {
    headers: { 'x-forwarded-for': '10.0.0.22' },
    body: {
      email: student.email,
      otp: knownOtp,
      newPassword: 'AnotherPassword99!',
      confirmPassword: 'AnotherPassword99!',
    },
  });
  assert.equal(reuseReset.status, 400);

  // Old JWT must be rejected by /api/users/me due to token_version bump
  const oldSessionMe = await requestJson(server, 'GET', '/api/users/me', {
    headers: { Authorization: `Bearer ${oldSessionToken}` },
  });
  assert.equal(oldSessionMe.status, 401);

  // Login with old password must fail; login with new password must succeed
  const oldPassLogin = await requestJson(server, 'POST', '/api/users/login', {
    body: { email: student.email, password: 'OldPassword123!' },
  });
  assert.equal(oldPassLogin.status, 401);

  const newPassLogin = await requestJson(server, 'POST', '/api/users/login', {
    body: { email: student.email, password: 'NewSecurePassword99!' },
  });
  assert.equal(newPassLogin.status, 200);
  assert.ok(newPassLogin.body.token);

  // Verify the newly issued JWT decodes to the incremented tokenVersion
  const decodedNew = jwt.verify(newPassLogin.body.token, JWT_SECRET);
  assert.equal(decodedNew.tokenVersion, 2);
});

// ============================================================================
// 3. ADMIN DASHBOARD REDIRECT BUG REGRESSION (authRole.js)
// ============================================================================
test('Frontend authRole helper always routes Administrator (MISTO) to /admin/dashboard and never /staff/dashboard', async () => {
  const authRoleUrl = pathToFileURL(
    path.resolve(__dirname, '../../client/src/utils/authRole.js')
  ).href;
  const { normalizeRole, getDashboardPathForRole, resolveAuthenticatedHomeHref } = await import(authRoleUrl);

  for (const adminVariant of ['admin', 'Admin', 'Administrator', 'MISTO', 'system_admin', 'System Administrator']) {
    assert.equal(normalizeRole(adminVariant), 'admin');
    assert.equal(getDashboardPathForRole(adminVariant), '/admin/dashboard');
  }
  assert.equal(getDashboardPathForRole('', 1), '/admin/dashboard');
  assert.equal(getDashboardPathForRole('staff'), '/staff/dashboard');
  assert.equal(getDashboardPathForRole('student'), '/student/dashboard');

  assert.equal(
    resolveAuthenticatedHomeHref({ role_name: 'Administrator', role_id: 1 }, true),
    '/admin/dashboard'
  );
  assert.equal(
    resolveAuthenticatedHomeHref({ role_name: 'admin' }, true),
    '/admin/dashboard'
  );
  assert.equal(
    resolveAuthenticatedHomeHref({ role_name: 'staff' }, true),
    '/staff/dashboard'
  );
  assert.equal(
    resolveAuthenticatedHomeHref({ role_name: 'student' }, true),
    '/student/dashboard'
  );
  assert.equal(resolveAuthenticatedHomeHref(null, false), '/');
});
