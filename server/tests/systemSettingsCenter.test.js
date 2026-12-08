const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const jwt = require('jsonwebtoken');

const pool = require('../db');
const { JWT_SECRET } = require('../middleware/auth');
const {
    DEFAULT_SETTINGS,
    SETTINGS_SCHEMA,
    validateSettingsPayload,
    getPublicSystemConfig,
    invalidateSettingsCache
} = require('../utils/systemSettingsService');
const {
    createMaintenanceMiddleware,
    isMaintenanceExemptPath
} = require('../middleware/maintenance');
const {
    resolveSafeBackupPath,
    createDatabaseBackup,
    verifyBackupIntegrity
} = require('../utils/backupService');

function makeToken(userId, roleId, role) {
    return jwt.sign({ userId, roleId, role, tokenVersion: 1 }, JWT_SECRET, { expiresIn: '1h' });
}

test('1. Settings validator accepts valid values and rejects invalid types, ranges, URLs, and forbidden secret keys', () => {
    const ok = validateSettingsPayload({
        system_name: 'WMSU Official Portal',
        min_password_length: 12,
        max_login_attempts: 6,
        permitted_announcement_audiences: ['Public', 'Followers'],
        official_website: 'https://wmsu.edu.ph',
        official_contact_email: 'misto@wmsu.edu.ph'
    });
    assert.equal(ok.valid, true);
    assert.equal(ok.sanitized.min_password_length, 12);
    assert.deepEqual(ok.sanitized.permitted_announcement_audiences, ['Public', 'Followers']);

    const bad = validateSettingsPayload({
        min_password_length: 4, // below 8
        official_website: 'javascript:alert(1)',
        official_contact_email: 'not-an-email',
        smtp_password: 'leaked-secret',
        permitted_announcement_audiences: []
    });
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.min_password_length);
    assert.ok(bad.errors.official_website);
    assert.ok(bad.errors.official_contact_email);
    assert.ok(bad.errors.smtp_password);
    assert.ok(bad.errors.permitted_announcement_audiences);
});

test('2. Category-scoped validation rejects settings outside the requested category', () => {
    const res = validateSettingsPayload({ min_password_length: 10 }, 'general');
    assert.equal(res.valid, false);
    assert.ok(res.errors.min_password_length);

    const okGeneral = validateSettingsPayload({ maintenance_mode: true, registration_open: false }, 'general');
    assert.equal(okGeneral.valid, true);
    assert.equal(okGeneral.sanitized.maintenance_mode, true);
    assert.equal(okGeneral.sanitized.registration_open, false);
});

test('3. getPublicSystemConfig exposes only public-safe branding and maintenance fields', async () => {
    const mockDb = {
        query: async () => ({
            rows: [
                { setting_key: 'system_name', setting_value: 'WMSU Portal' },
                { setting_key: 'maintenance_mode', setting_value: true },
                { setting_key: 'max_login_attempts', setting_value: 3 }
            ]
        })
    };
    const pub = await getPublicSystemConfig(mockDb);
    assert.equal(pub.system_name, 'WMSU Portal');
    assert.equal(pub.maintenance_mode, true);
    assert.equal('max_login_attempts' in pub, false);
    assert.equal('min_password_length' in pub, false);
    assert.equal('session_timeout_minutes' in pub, false);
});

test('4. Maintenance Mode middleware blocks Student/Staff/Guest with 503 while allowing Admin and exempt routes', async () => {
    assert.equal(isMaintenanceExemptPath('/api/system/public-config'), true);
    assert.equal(isMaintenanceExemptPath('/api/admin/settings'), true);
    assert.equal(isMaintenanceExemptPath('/api/users/login'), true);
    assert.equal(isMaintenanceExemptPath('/api/student/dashboard'), false);

    const mockDb = {
        query: async (sql, params) => {
            if (sql.includes('FROM system_settings')) {
                return {
                    rows: [
                        { setting_key: 'maintenance_mode', setting_value: true },
                        { setting_key: 'maintenance_message', setting_value: 'Scheduled campus upgrade.' }
                    ]
                };
            }
            if (sql.includes('FROM auth_tokens')) {
                return { rows: [] };
            }
            if (sql.includes('FROM users u')) {
                const uid = Number(params[0]);
                if (uid === 1) {
                    return {
                        rows: [{
                            user_id: 1, first_name: 'MISTO', last_name: 'Admin',
                            email: 'admin@wmsu.edu.ph', role_id: 1, role_name: 'Admin',
                            account_status: 'Active', is_email_verified: true, token_version: 1
                        }]
                    };
                }
                return {
                    rows: [{
                        user_id: 2, first_name: 'Juan', last_name: 'Dela Cruz',
                        email: 'juan@wmsu.edu.ph', role_id: 3, role_name: 'Student',
                        account_status: 'Active', is_email_verified: true, token_version: 1
                    }]
                };
            }
            return { rows: [] };
        }
    };

    const guard = createMaintenanceMiddleware(mockDb);

    // Helper to invoke middleware
    const invoke = (originalUrl, token = null) =>
        new Promise((resolve) => {
            let statusCode = 200;
            let body = null;
            let nextCalled = false;
            const req = {
                method: 'GET',
                originalUrl,
                path: originalUrl,
                headers: token ? { authorization: `Bearer ${token}` } : {}
            };
            const res = {
                status(code) { statusCode = code; return this; },
                json(payload) { body = payload; resolve({ statusCode, body, nextCalled }); }
            };
            guard(req, res, () => {
                nextCalled = true;
                resolve({ statusCode, body, nextCalled });
            });
        });

    // Student blocked with 503
    const studentRes = await invoke('/api/student/feed', makeToken(2, 3, 'Student'));
    assert.equal(studentRes.nextCalled, false);
    assert.equal(studentRes.statusCode, 503);
    assert.equal(studentRes.body.code, 'MAINTENANCE_MODE');
    assert.equal(studentRes.body.message, 'Scheduled campus upgrade.');

    // Admin allowed through even on non-admin routes
    const adminRes = await invoke('/api/student/feed', makeToken(1, 1, 'Admin'));
    assert.equal(adminRes.nextCalled, true);

    // Public config & login always exempt
    const pubRes = await invoke('/api/system/public-config');
    assert.equal(pubRes.nextCalled, true);
});

test('5. Admin Settings HTTP API enforces RBAC, optimistic concurrency, and detailed before/after audit logging', async () => {
    const origQuery = pool.query.bind(pool);
    const origConnect = pool.connect.bind(pool);
    invalidateSettingsCache();

    const store = new Map([
        ['system_name', { setting_value: 'WMSU Portal', category: 'general', updated_at: '2026-12-08T10:00:00.000Z' }]
    ]);
    const auditInserts = [];

    const mockQuery = async (sql, params = []) => {
        const text = String(sql);
        if (text.includes('ALTER TABLE') || text.includes('CREATE TABLE') || text.includes('CREATE INDEX')) {
            return { rows: [], rowCount: 0 };
        }
        if (text.includes('FROM auth_tokens')) {
            return { rows: [] };
        }
        if (text.includes('FROM users u') && text.includes('WHERE u.user_id = $1')) {
            const uid = Number(params[0]);
            const map = {
                1: { user_id: 1, first_name: 'MISTO', last_name: 'Admin', email: 'admin@wmsu.edu.ph', role_id: 1, role_name: 'Admin', account_status: 'Active', is_email_verified: true, token_version: 1 },
                2: { user_id: 2, first_name: 'Staff', last_name: 'User', email: 'staff@wmsu.edu.ph', role_id: 2, role_name: 'Staff', account_status: 'Active', is_email_verified: true, token_version: 1 },
                3: { user_id: 3, first_name: 'Student', last_name: 'User', email: 'student@wmsu.edu.ph', role_id: 3, role_name: 'Student', account_status: 'Active', is_email_verified: true, token_version: 1 }
            };
            return { rows: map[uid] ? [map[uid]] : [] };
        }
        if (text.includes('INSERT INTO audit_logs')) {
            auditInserts.push({ action: params[2], module: params[3], details: params[9] ? JSON.parse(params[9]) : null });
            return { rows: [{ log_id: auditInserts.length }], rowCount: 1 };
        }
        if (text.includes('SELECT setting_key, setting_value, updated_at') && text.includes('FOR UPDATE')) {
            const keys = params[0] || [];
            const rows = [];
            for (const k of keys) {
                if (store.has(k)) {
                    rows.push({ setting_key: k, ...store.get(k) });
                }
            }
            return { rows };
        }
        if (text.includes('INSERT INTO system_settings')) {
            const key = params[0];
            const val = JSON.parse(params[1]);
            store.set(key, { setting_value: val, category: params[2], updated_at: new Date().toISOString() });
            return { rows: [], rowCount: 1 };
        }
        if (text.includes('FROM system_settings')) {
            return {
                rows: Array.from(store.entries()).map(([setting_key, meta]) => ({
                    setting_key,
                    setting_value: meta.setting_value,
                    category: meta.category,
                    updated_at: meta.updated_at,
                    updated_by_name: 'MISTO Admin'
                }))
            };
        }
        return { rows: [], rowCount: 0 };
    };

    pool.query = mockQuery;
    pool.connect = async () => ({
        query: mockQuery,
        release: () => {}
    });

    const app = require('../index');
    const server = await new Promise((resolve) => {
        const s = app.listen(0, () => resolve(s));
    });
    const port = server.address().port;

    const reqJson = (method, urlPath, token, bodyObj) =>
        new Promise((resolve, reject) => {
            const payload = bodyObj ? JSON.stringify(bodyObj) : null;
            const req = http.request(
                {
                    hostname: '127.0.0.1',
                    port,
                    path: urlPath,
                    method,
                    headers: {
                        ...(token ? { Authorization: `Bearer ${token}` } : {}),
                        ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {})
                    }
                },
                (res) => {
                    let data = '';
                    res.on('data', (c) => { data += c; });
                    res.on('end', () => {
                        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
                        catch { resolve({ status: res.statusCode, body: data }); }
                    });
                }
            );
            req.on('error', reject);
            if (payload) req.write(payload);
            req.end();
        });

    try {
        const adminTok = makeToken(1, 1, 'Admin');
        const staffTok = makeToken(2, 2, 'Staff');
        const studentTok = makeToken(3, 3, 'Student');

        // Unauthenticated -> 401
        const unauth = await reqJson('GET', '/api/admin/settings', null);
        assert.equal(unauth.status, 401);

        // Student -> 403
        const stuRes = await reqJson('GET', '/api/admin/settings', studentTok);
        assert.equal(stuRes.status, 403);

        // Staff -> 403 on PUT
        const stfRes = await reqJson('PUT', '/api/admin/settings/general', staffTok, { settings: { system_name: 'Hacked' } });
        assert.equal(stfRes.status, 403);

        // Admin GET /api/admin/settings -> 200 with overview
        const admGet = await reqJson('GET', '/api/admin/settings', adminTok);
        assert.equal(admGet.status, 200);
        assert.equal(admGet.body.settings.system_name, 'WMSU Portal');
        assert.equal(admGet.body.overview.categoryCount, 8);

        // Optimistic concurrency conflict (stale expectedUpdatedAt) -> 409
        const conflictRes = await reqJson('PUT', '/api/admin/settings/general', adminTok, {
            settings: { system_name: 'WMSU Updated' },
            expectedUpdatedAt: '2026-12-08T09:00:00.000Z'
        });
        assert.equal(conflictRes.status, 409);
        assert.equal(conflictRes.body.code, 'SETTINGS_CONFLICT');

        // Admin valid PUT /api/admin/settings/general -> 200 + audit log with before/after diff
        const saveRes = await reqJson('PUT', '/api/admin/settings/general', adminTok, {
            settings: { system_name: 'WMSU Campus Hub' },
            reason: 'Official branding update'
        });
        assert.equal(saveRes.status, 200);
        assert.equal(saveRes.body.changedCount, 1);

        const settingsAudit = auditInserts.find((a) => a.module === 'settings');
        assert.ok(settingsAudit);
        assert.equal(settingsAudit.details.reason, 'Official branding update');
        assert.equal(settingsAudit.details.changes[0].setting_key, 'system_name');
        assert.equal(settingsAudit.details.changes[0].previous_value, 'WMSU Portal');
        assert.equal(settingsAudit.details.changes[0].new_value, 'WMSU Campus Hub');
    } finally {
        server.close();
        pool.query = origQuery;
        pool.connect = origConnect;
        invalidateSettingsCache();
    }
});

test('6. Backup service blocks path traversal, verifies SHA-256 integrity, and detects tampered files', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wmsu-backup-test-'));
    try {
        assert.equal(resolveSafeBackupPath('../secret.json', tmpDir), null);
        assert.equal(resolveSafeBackupPath('evil.sh', tmpDir), null);

        let savedRow = null;
        const mockDb = {
            query: async (sql, params = []) => {
                const t = String(sql);
                if (t.includes('ALTER TABLE') || t.includes('CREATE TABLE')) return { rows: [] };
                if (t.includes('INSERT INTO system_backups')) {
                    savedRow = {
                        backup_id: 42,
                        filename: params[0],
                        backup_type: params[1],
                        format: 'json',
                        status: 'completed',
                        file_size_bytes: params[2],
                        sha256_hash: params[3],
                        record_counts: JSON.parse(params[4]),
                        storage_path: params[5],
                        created_at: new Date().toISOString()
                    };
                    return { rows: [savedRow] };
                }
                if (t.includes('FROM system_backups') && t.includes('WHERE backup_id = $1')) {
                    return { rows: savedRow ? [savedRow] : [] };
                }
                if (t.includes('FROM system_settings')) {
                    return { rows: [{ setting_key: 'system_name', setting_value: 'WMSU Portal' }] };
                }
                return { rows: [] };
            }
        };

        const backup = await createDatabaseBackup(mockDb, {
            actorUserId: 1,
            notes: 'Unit test snapshot',
            backupsDir: tmpDir
        });
        assert.equal(backup.backup_id, 42);
        assert.ok(backup.sha256_hash && backup.sha256_hash.length === 64);

        // Verify intact snapshot
        const okCheck = await verifyBackupIntegrity(mockDb, 42, { backupsDir: tmpDir });
        assert.equal(okCheck.ok, true);

        // Tamper with snapshot file and verify checksum rejection
        fs.appendFileSync(okCheck.filePath, '\n/* tampered */');
        const badCheck = await verifyBackupIntegrity(mockDb, 42, { backupsDir: tmpDir });
        assert.equal(badCheck.ok, false);
        assert.equal(badCheck.code, 'CHECKSUM_MISMATCH');
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});
