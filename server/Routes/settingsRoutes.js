const express = require('express');
const fs = require('fs');
const router = express.Router();
const pool = require('../db');
const { requireAdmin, logAudit, revokeToken } = require('../middleware/auth');
const { getEmailConfigStatus } = require('../utils/emailService');
const {
    VALID_CATEGORIES,
    SETTINGS_SCHEMA,
    DEFAULT_SETTINGS,
    SENSITIVE_SETTING_KEYS,
    ensureSystemSettingsSchema,
    invalidateSettingsCache,
    getAllSettings,
    getKeysForCategory,
    validateSettingsPayload,
    formatValueForAudit
} = require('../utils/systemSettingsService');
const {
    createDatabaseBackup,
    verifyBackupIntegrity,
    restoreSettingsFromBackup
} = require('../utils/backupService');

ensureSystemSettingsSchema(pool).catch((err) => {
    console.warn('Warning: failed to ensure system settings schema:', err.message);
});

// Protect every route in this router with strict MISTO Administrator authorization
router.use(requireAdmin);

/**
 * Helper: build overview telemetry for the Settings Homepage.
 */
async function buildSettingsOverview(db = pool, currentSettings = null) {
    const settings = currentSettings || (await getAllSettings(db, { bypassCache: true }));

    let activeAcademicYear = null;
    try {
        const ayRes = await db.query(
            `SELECT academic_year_id AS id, start_year, end_year, semester, start_date, end_date, status, is_active
             FROM academic_years
             WHERE is_active = TRUE
             ORDER BY academic_year_id DESC
             LIMIT 1`
        );
        activeAcademicYear = ayRes.rows[0] || null;
    } catch (_) {
        // fallback null
    }

    let lastBackup = null;
    try {
        const bkRes = await db.query(
            `SELECT backup_id, filename, backup_type, format, status, file_size_bytes, created_at
             FROM system_backups
             WHERE status IN ('completed', 'restored')
             ORDER BY created_at DESC
             LIMIT 1`
        );
        lastBackup = bkRes.rows[0] || null;
    } catch (_) {
        // fallback null
    }

    let recentlyModified = [];
    let latestUpdatedAt = null;
    let latestUpdatedBy = null;
    try {
        const modRes = await db.query(
            `SELECT s.setting_key, s.category, s.updated_at,
                    COALESCE(u.first_name || ' ' || u.last_name, 'System Administrator') AS updated_by_name
             FROM system_settings s
             LEFT JOIN users u ON s.updated_by = u.user_id
             ORDER BY s.updated_at DESC
             LIMIT 8`
        );
        recentlyModified = (modRes.rows || []).map((r) => ({
            setting_key: r.setting_key,
            category: r.category || SETTINGS_SCHEMA[r.setting_key]?.category || 'general',
            description: SETTINGS_SCHEMA[r.setting_key]?.description || r.setting_key,
            updated_at: r.updated_at,
            updated_by: r.updated_by_name
        }));
        if (recentlyModified.length > 0) {
            latestUpdatedAt = recentlyModified[0].updated_at;
            latestUpdatedBy = recentlyModified[0].updated_by;
        }
    } catch (_) {
        // fallback empty
    }

    // Security posture evaluation
    const securityChecks = [
        Boolean(settings.require_wmsu_email),
        Number(settings.min_password_length) >= 8,
        Number(settings.max_login_attempts) <= 10,
        Boolean(settings.enable_rate_limiting),
        Boolean(settings.require_student_id_cor_verification)
    ];
    const passedChecks = securityChecks.filter(Boolean).length;
    const securityStatus =
        passedChecks === securityChecks.length
            ? 'Hardened'
            : passedChecks >= 3
                ? 'Standard'
                : 'Needs Review';

    return {
        operationalStatus: settings.maintenance_mode ? 'Maintenance Mode' : 'Operational',
        maintenanceMode: Boolean(settings.maintenance_mode),
        activeAcademicYear,
        securityStatus,
        securityChecksPassed: passedChecks,
        securityChecksTotal: securityChecks.length,
        lastSuccessfulBackup: lastBackup,
        categoryCount: VALID_CATEGORIES.length,
        recentlyModified,
        updatedAt: latestUpdatedAt,
        updatedBy: latestUpdatedBy
    };
}

// ============================================================================
// GET /api/admin/settings — Full Settings + Overview Summary
// ============================================================================
router.get('/', async (req, res) => {
    try {
        const settings = await getAllSettings(pool, { bypassCache: true });
        const overview = await buildSettingsOverview(pool, settings);
        const emailStatus = getEmailConfigStatus();

        return res.json({
            settings,
            overview,
            metadata: {
                updatedAt: overview.updatedAt,
                updatedBy: overview.updatedBy,
                emailConfigured: Boolean(emailStatus.configured),
                emailTransport: {
                    configured: Boolean(emailStatus.configured),
                    transportMode: emailStatus.transportMode,
                    host: emailStatus.host,
                    port: emailStatus.port,
                    secure: emailStatus.secure,
                    devFallbackEnabled: emailStatus.devFallbackEnabled
                },
                categories: VALID_CATEGORIES
            }
        });
    } catch (error) {
        console.error('Load system settings error:', error);
        return res.status(500).json({ message: 'Failed to load system settings.' });
    }
});

// ============================================================================
// SECURITY: ACTIVE ADMIN SESSIONS & RECENT LOGIN ACTIVITY
// ============================================================================
router.get('/security/sessions', async (req, res) => {
    try {
        await ensureSystemSettingsSchema(pool);
        const { rows } = await pool.query(
            `SELECT us.session_id, us.user_id, us.ip_address, us.user_agent,
                    us.created_at, us.last_active_at, us.expires_at, us.revoked_at,
                    u.first_name, u.last_name, u.email, r.role_name
             FROM user_sessions us
             JOIN users u ON us.user_id = u.user_id
             JOIN roles r ON u.role_id = r.role_id
             WHERE LOWER(r.role_name) = 'admin'
               AND us.revoked_at IS NULL
               AND us.expires_at > NOW()
             ORDER BY us.last_active_at DESC
             LIMIT 50`
        );

        const crypto = require('crypto');
        const currentTokenHash = req.authToken
            ? crypto.createHash('sha256').update(String(req.authToken)).digest('hex')
            : null;

        // Also check matching token_hash safely without returning raw token_hash to client
        let currentSessionId = null;
        if (currentTokenHash) {
            const curRes = await pool.query(
                `SELECT session_id FROM user_sessions WHERE token_hash = $1 LIMIT 1`,
                [currentTokenHash]
            );
            currentSessionId = curRes.rows[0]?.session_id || null;
        }

        const sessions = (rows || []).map((row) => ({
            session_id: row.session_id,
            user_id: row.user_id,
            admin_name: `${row.first_name} ${row.last_name}`.trim(),
            email: row.email,
            ip_address: row.ip_address || 'Unknown',
            user_agent: row.user_agent || 'Unknown device',
            created_at: row.created_at,
            last_active_at: row.last_active_at,
            expires_at: row.expires_at,
            is_current: currentSessionId !== null && Number(row.session_id) === Number(currentSessionId)
        }));

        return res.json({ sessions });
    } catch (error) {
        console.error('Load admin sessions error:', error);
        return res.status(500).json({ message: 'Failed to load active administrator sessions.' });
    }
});

router.post('/security/sessions/:sessionId/revoke', async (req, res) => {
    try {
        await ensureSystemSettingsSchema(pool);
        const sessionId = Number(req.params.sessionId);
        if (!Number.isSafeInteger(sessionId) || sessionId <= 0) {
            return res.status(400).json({ message: 'Invalid session ID.' });
        }

        const sessRes = await pool.query(
            `SELECT us.session_id, us.user_id, us.token_hash, us.expires_at, us.revoked_at,
                    u.email, u.first_name, u.last_name
             FROM user_sessions us
             JOIN users u ON us.user_id = u.user_id
             WHERE us.session_id = $1
             LIMIT 1`,
            [sessionId]
        );
        if (!sessRes.rows || sessRes.rows.length === 0) {
            return res.status(404).json({ message: 'Session not found.' });
        }

        const session = sessRes.rows[0];
        if (session.revoked_at) {
            return res.json({ message: 'Session is already revoked.' });
        }

        await pool.query(
            `UPDATE user_sessions
             SET revoked_at = NOW(), revoked_by = $1
             WHERE session_id = $2`,
            [req.user.user_id, sessionId]
        );

        // Insert into auth_tokens revoked_jwt so authenticateUser rejects it immediately
        await pool.query(
            `INSERT INTO auth_tokens (user_id, token_type, token_hash, expires_at, used_at)
             VALUES ($1, 'revoked_jwt', $2, $3, NOW())
             ON CONFLICT (token_hash) DO NOTHING`,
            [session.user_id, session.token_hash, session.expires_at]
        ).catch(() => {});

        await logAudit(req, {
            action: 'Revoked Administrator Session',
            module: 'security',
            targetType: 'user_session',
            targetId: sessionId,
            isSecurityEvent: true,
            details: {
                revoked_user_id: session.user_id,
                revoked_user_email: session.email,
                reason: String(req.body?.reason || 'Manual administrator session revocation').trim()
            }
        });

        return res.json({ message: 'Administrator session revoked successfully.' });
    } catch (error) {
        console.error('Revoke admin session error:', error);
        return res.status(500).json({ message: 'Failed to revoke session.' });
    }
});

router.get('/security/login-activity', async (req, res) => {
    try {
        const limit = Math.min(50, Math.max(5, parseInt(req.query.limit, 10) || 20));
        const { rows } = await pool.query(
            `SELECT a.log_id, a.actor_user_id, a.actor_role, a.action, a.outcome,
                    a.is_security_event, a.ip_address, a.details, a.created_at,
                    COALESCE(u.first_name || ' ' || u.last_name, a.details->>'email', 'Unknown') AS actor_name,
                    u.email AS actor_email
             FROM audit_logs a
             LEFT JOIN users u ON a.actor_user_id = u.user_id
             WHERE a.module IN ('auth', 'security')
             ORDER BY a.created_at DESC
             LIMIT $1`,
            [limit]
        );
        return res.json({ activity: rows || [] });
    } catch (error) {
        console.error('Load login activity error:', error);
        return res.status(500).json({ message: 'Failed to load recent login activity.' });
    }
});

// ============================================================================
// DATA MANAGEMENT: HEALTH, RETENTION, ARCHIVE OVERVIEW, BACKUPS
// ============================================================================
router.get('/data/health', async (req, res) => {
    try {
        await ensureSystemSettingsSchema(pool);
        const settings = await getAllSettings(pool);

        const [
            dbSizeRes,
            countsRes,
            archiveRes,
            retentionRes,
            lastBackupRes,
            maintHistoryRes
        ] = await Promise.all([
            pool.query(
                `SELECT current_database() AS db_name,
                        pg_database_size(current_database()) AS size_bytes,
                        pg_size_pretty(pg_database_size(current_database())) AS size_pretty,
                        version() AS pg_version`
            ).catch(() => ({ rows: [] })),
            pool.query(
                `SELECT
                    (SELECT COUNT(*)::int FROM users) AS total_users,
                    (SELECT COUNT(*)::int FROM pages) AS total_pages,
                    (SELECT COUNT(*)::int FROM posts) AS total_posts,
                    (SELECT COUNT(*)::int FROM event_registrations) AS total_registrations,
                    (SELECT COUNT(*)::int FROM audit_logs) AS total_audit_logs,
                    (SELECT COUNT(*)::int FROM academic_years) AS total_academic_years`
            ).catch(() => ({ rows: [{}] })),
            pool.query(
                `SELECT
                    (SELECT COUNT(*)::int FROM academic_years WHERE is_active = FALSE) AS archived_academic_years,
                    (SELECT COUNT(*)::int FROM posts WHERE post_type = 'announcement' AND is_archived = TRUE) AS archived_announcements,
                    (SELECT COUNT(*)::int FROM posts WHERE post_type = 'event' AND is_archived = TRUE) AS archived_events,
                    (SELECT COUNT(*)::int FROM pages WHERE LOWER(COALESCE(status, '')) = 'archived' OR LOWER(COALESCE(management_status, '')) = 'archived') AS archived_pages`
            ).catch(() => ({ rows: [{}] })),
            pool.query(
                `SELECT
                    (SELECT COUNT(*)::int FROM audit_logs WHERE created_at < NOW() - ($1::int * INTERVAL '1 day')) AS audit_logs_review,
                    (SELECT COUNT(*)::int FROM posts WHERE is_archived = TRUE AND COALESCE(archived_at, updated_at) < NOW() - ($2::int * INTERVAL '1 day')) AS archived_posts_review,
                    (SELECT COUNT(*)::int FROM notifications WHERE (is_read = TRUE OR is_archived = TRUE) AND created_at < NOW() - ($3::int * INTERVAL '1 day')) AS notifications_review`,
                [
                    Number(settings.retention_audit_logs_days) || 365,
                    Number(settings.retention_archived_posts_days) || 1095,
                    Number(settings.retention_notifications_days) || 180
                ]
            ).catch(() => ({ rows: [{}] })),
            pool.query(
                `SELECT backup_id, filename, backup_type, format, status, file_size_bytes, created_at
                 FROM system_backups
                 WHERE status IN ('completed', 'restored')
                 ORDER BY created_at DESC
                 LIMIT 1`
            ).catch(() => ({ rows: [] })),
            pool.query(
                `SELECT a.log_id, a.action, a.module, a.outcome, a.details, a.created_at,
                        COALESCE(u.first_name || ' ' || u.last_name, 'Administrator') AS actor_name
                 FROM audit_logs a
                 LEFT JOIN users u ON a.actor_user_id = u.user_id
                 WHERE a.module IN ('settings', 'backups', 'academic_year')
                   AND (
                       a.action ILIKE '%maintenance%'
                       OR a.action ILIKE '%backup%'
                       OR a.action ILIKE '%restore%'
                       OR a.action ILIKE '%school year%'
                   )
                 ORDER BY a.created_at DESC
                 LIMIT 12`
            ).catch(() => ({ rows: [] }))
        ]);

        const dbInfo = dbSizeRes.rows[0] || {};
        return res.json({
            database: {
                connected: true,
                name: dbInfo.db_name || process.env.DB_NAME || 'announcement_events',
                sizeBytes: Number(dbInfo.size_bytes) || 0,
                sizePretty: dbInfo.size_pretty || 'Unavailable',
                version: dbInfo.pg_version ? String(dbInfo.pg_version).split(',')[0] : 'PostgreSQL'
            },
            counts: countsRes.rows[0] || {},
            archives: archiveRes.rows[0] || {},
            retentionReview: retentionRes.rows[0] || {},
            lastSuccessfulBackup: lastBackupRes.rows[0] || null,
            automatedBackups: {
                supported: false,
                note: 'Automated scheduled backups are not configured in this Express server environment. Manual on-demand snapshots with SHA-256 integrity verification are fully supported; for scheduled daily backups, configure an external cron/pg_dump job on the database host.'
            },
            maintenanceHistory: maintHistoryRes.rows || []
        });
    } catch (error) {
        console.error('Load data health error:', error);
        return res.status(500).json({ message: 'Failed to load system health and data status.' });
    }
});

router.get('/data/backups', async (req, res) => {
    try {
        await ensureSystemSettingsSchema(pool);
        const { rows } = await pool.query(
            `SELECT b.backup_id, b.filename, b.backup_type, b.format, b.status,
                    b.file_size_bytes, b.sha256_hash, b.record_counts, b.notes,
                    b.created_at, b.restored_at,
                    COALESCE(u.first_name || ' ' || u.last_name, 'Administrator') AS created_by_name,
                    COALESCE(ru.first_name || ' ' || ru.last_name, NULL) AS restored_by_name
             FROM system_backups b
             LEFT JOIN users u ON b.created_by = u.user_id
             LEFT JOIN users ru ON b.restored_by = ru.user_id
             ORDER BY b.created_at DESC
             LIMIT 50`
        );
        return res.json({ backups: rows || [] });
    } catch (error) {
        console.error('List backups error:', error);
        return res.status(500).json({ message: 'Failed to load backup history.' });
    }
});

router.post('/data/backups', async (req, res) => {
    try {
        const settings = await getAllSettings(pool);
        const notes = String(req.body?.notes || '').trim().slice(0, 300);
        const includeAuditLogs =
            req.body?.includeAuditLogs !== undefined
                ? Boolean(req.body.includeAuditLogs)
                : Boolean(settings.backup_include_audit_logs);

        const backup = await createDatabaseBackup(pool, {
            actorUserId: req.user.user_id,
            backupType: 'manual',
            includeAuditLogs,
            notes
        });

        await logAudit(req, {
            action: 'Created Database Backup',
            module: 'backups',
            targetType: 'system_backup',
            targetId: backup.backup_id,
            details: {
                filename: backup.filename,
                file_size_bytes: backup.file_size_bytes,
                sha256_hash: backup.sha256_hash,
                include_audit_logs: includeAuditLogs,
                notes: notes || null
            }
        });

        return res.status(201).json({
            message: 'Database backup snapshot created and verified successfully.',
            backup
        });
    } catch (error) {
        console.error('Create backup error:', error);
        return res.status(500).json({ message: 'Failed to create database backup.' });
    }
});

router.get('/data/backups/:id/download', async (req, res) => {
    try {
        const backupId = Number(req.params.id);
        if (!Number.isSafeInteger(backupId) || backupId <= 0) {
            return res.status(400).json({ message: 'Invalid backup ID.' });
        }

        const check = await verifyBackupIntegrity(pool, backupId);
        if (!check.ok) {
            const status = check.code === 'NOT_FOUND' ? 404 : 409;
            return res.status(status).json({ message: check.message, code: check.code });
        }

        await logAudit(req, {
            action: 'Downloaded Database Backup',
            module: 'backups',
            targetType: 'system_backup',
            targetId: backupId,
            isSecurityEvent: true,
            details: { filename: check.backup.filename }
        });

        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${check.backup.filename}"`);
        return fs.createReadStream(check.filePath).pipe(res);
    } catch (error) {
        console.error('Download backup error:', error);
        return res.status(500).json({ message: 'Failed to download backup file.' });
    }
});

router.post('/data/backups/:id/verify', async (req, res) => {
    try {
        const backupId = Number(req.params.id);
        if (!Number.isSafeInteger(backupId) || backupId <= 0) {
            return res.status(400).json({ message: 'Invalid backup ID.' });
        }
        const check = await verifyBackupIntegrity(pool, backupId);
        if (!check.ok) {
            return res.status(check.code === 'NOT_FOUND' ? 404 : 422).json({
                valid: false,
                code: check.code,
                message: check.message
            });
        }
        return res.json({
            valid: true,
            message: 'Backup integrity verified (SHA-256 checksum matches).',
            sha256_hash: check.computedHash,
            tables: Object.keys(check.snapshot.tables || {})
        });
    } catch (error) {
        console.error('Verify backup error:', error);
        return res.status(500).json({ message: 'Failed to verify backup integrity.' });
    }
});

router.post('/data/backups/:id/restore', async (req, res) => {
    try {
        const backupId = Number(req.params.id);
        if (!Number.isSafeInteger(backupId) || backupId <= 0) {
            return res.status(400).json({ message: 'Invalid backup ID.' });
        }

        const confirmationPhrase = String(req.body?.confirmationPhrase || '').trim();
        const reason = String(req.body?.reason || '').trim();

        if (confirmationPhrase !== 'RESTORE BACKUP') {
            return res.status(400).json({
                message: 'Restoration requires typing the exact confirmation phrase: RESTORE BACKUP.'
            });
        }
        if (reason.length < 5) {
            return res.status(400).json({
                message: 'Please provide a brief justification reason for restoring this backup.'
            });
        }

        const result = await restoreSettingsFromBackup(pool, backupId, {
            actorUserId: req.user.user_id
        });
        if (!result.ok) {
            return res.status(result.code === 'NOT_FOUND' ? 404 : 422).json({
                message: result.message,
                code: result.code
            });
        }

        await logAudit(req, {
            action: 'Restored System Settings from Backup',
            module: 'backups',
            targetType: 'system_backup',
            targetId: backupId,
            isSecurityEvent: true,
            details: {
                backup_filename: result.backupFilename,
                restored_settings_count: result.restoredSettingsCount,
                pre_restore_backup_id: result.preRestoreBackupId,
                reason
            }
        });

        return res.json({
            message: `Restored ${result.restoredSettingsCount} configuration settings from ${result.backupFilename}. A pre-restore safety snapshot was created first and all historical academic records were preserved.`,
            ...result
        });
    } catch (error) {
        console.error('Restore backup error:', error);
        return res.status(500).json({ message: 'Failed to restore backup.' });
    }
});

// ============================================================================
// GET /api/admin/settings/:category — Category-Scoped Read
// ============================================================================
router.get('/:category', async (req, res) => {
    try {
        const category = String(req.params.category || '').trim().toLowerCase();
        if (!VALID_CATEGORIES.includes(category)) {
            return res.status(404).json({ message: `Unknown settings category "${category}".` });
        }

        const all = await getAllSettings(pool, { bypassCache: true });
        const keys = getKeysForCategory(category);
        const scoped = {};
        for (const key of keys) {
            scoped[key] = all[key];
        }

        const modRes = await pool.query(
            `SELECT MAX(updated_at) AS latest_updated_at
             FROM system_settings
             WHERE setting_key = ANY($1::varchar[])`,
            [keys]
        ).catch(() => ({ rows: [{}] }));

        return res.json({
            category,
            settings: scoped,
            updatedAt: modRes.rows[0]?.latest_updated_at || null
        });
    } catch (error) {
        console.error('Load category settings error:', error);
        return res.status(500).json({ message: 'Failed to load category settings.' });
    }
});

// ============================================================================
// PUT /api/admin/settings & PUT /api/admin/settings/:category
// Transactional, validated, optimistic-concurrency checked, audit-logged
// ============================================================================
async function handleSaveSettings(req, res, forcedCategory = null) {
    const category = forcedCategory ? String(forcedCategory).trim().toLowerCase() : null;
    if (category && !VALID_CATEGORIES.includes(category)) {
        return res.status(404).json({ message: `Unknown settings category "${category}".` });
    }

    const incoming = req.body?.settings && typeof req.body.settings === 'object'
        ? req.body.settings
        : req.body || {};
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
    const expectedUpdatedAt = req.body?.expectedUpdatedAt || null;

    const { valid, errors, sanitized } = validateSettingsPayload(incoming, category);
    if (!valid) {
        return res.status(400).json({
            message: 'One or more configuration values are invalid.',
            errors
        });
    }

    const keysToSave = Object.keys(sanitized);
    if (keysToSave.length === 0) {
        return res.status(400).json({ message: 'No valid settings were provided to update.' });
    }

    const client = await pool.connect();
    try {
        await ensureSystemSettingsSchema(client);
        await client.query('BEGIN');

        // Lock target rows & inspect current values + latest updated_at for optimistic concurrency
        const existingRes = await client.query(
            `SELECT setting_key, setting_value, updated_at
             FROM system_settings
             WHERE setting_key = ANY($1::varchar[])
             FOR UPDATE`,
            [keysToSave]
        );

        const existingMap = new Map();
        let currentMaxUpdatedAt = null;
        for (const row of existingRes.rows || []) {
            existingMap.set(row.setting_key, row.setting_value);
            if (!currentMaxUpdatedAt || new Date(row.updated_at) > new Date(currentMaxUpdatedAt)) {
                currentMaxUpdatedAt = row.updated_at;
            }
        }

        // Prevent silent conflicting overwrites when another admin updated these settings concurrently
        if (expectedUpdatedAt && currentMaxUpdatedAt) {
            const expectedMs = new Date(expectedUpdatedAt).getTime();
            const currentMs = new Date(currentMaxUpdatedAt).getTime();
            if (Number.isFinite(expectedMs) && Number.isFinite(currentMs) && currentMs > expectedMs + 1000) {
                await client.query('ROLLBACK');
                return res.status(409).json({
                    code: 'SETTINGS_CONFLICT',
                    message: 'These settings were modified by another administrator since you loaded this page. Please refresh and review the latest values before saving.',
                    latestUpdatedAt: currentMaxUpdatedAt
                });
            }
        }

        const changes = [];
        let hasSensitiveChange = false;
        let maintenanceToggled = null;

        for (const key of keysToSave) {
            const def = SETTINGS_SCHEMA[key];
            const prevVal = existingMap.has(key) ? existingMap.get(key) : def.default;
            const nextVal = sanitized[key];

            if (JSON.stringify(prevVal) === JSON.stringify(nextVal)) {
                continue;
            }

            await client.query(
                `INSERT INTO system_settings
                 (setting_key, setting_value, category, setting_type, description, updated_by, updated_at)
                 VALUES ($1, $2::jsonb, $3, $4, $5, $6, NOW())
                 ON CONFLICT (setting_key)
                 DO UPDATE SET setting_value = EXCLUDED.setting_value,
                               category = EXCLUDED.category,
                               setting_type = EXCLUDED.setting_type,
                               description = EXCLUDED.description,
                               updated_by = EXCLUDED.updated_by,
                               updated_at = NOW()`,
                [
                    key,
                    JSON.stringify(nextVal),
                    def.category,
                    def.type,
                    def.description,
                    req.user.user_id
                ]
            );

            if (SENSITIVE_SETTING_KEYS.has(key)) {
                hasSensitiveChange = true;
            }
            if (key === 'maintenance_mode') {
                maintenanceToggled = Boolean(nextVal);
            }

            changes.push({
                setting_key: key,
                category: def.category,
                previous_value: formatValueForAudit(key, prevVal),
                new_value: formatValueForAudit(key, nextVal)
            });
        }

        await client.query('COMMIT');
        invalidateSettingsCache();

        if (changes.length > 0) {
            const actionLabel =
                maintenanceToggled === true
                    ? 'Activated Maintenance Mode'
                    : maintenanceToggled === false
                        ? 'Deactivated Maintenance Mode'
                        : category
                            ? `Updated System Settings (${category})`
                            : 'Updated System Settings';

            await logAudit(req, {
                action: actionLabel,
                module: 'settings',
                targetType: 'system_settings',
                targetId: category || 'all',
                isSecurityEvent: hasSensitiveChange,
                details: {
                    category: category || 'multiple',
                    changed_count: changes.length,
                    changes,
                    reason: reason || null
                }
            });
        }

        const updatedSettings = await getAllSettings(pool, { bypassCache: true });
        return res.json({
            message:
                changes.length > 0
                    ? `Saved ${changes.length} configuration change(s) successfully.`
                    : 'No configuration values changed.',
            changedCount: changes.length,
            settings: updatedSettings,
            updatedAt: new Date().toISOString()
        });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Save system settings error:', error);
        return res.status(500).json({ message: 'Failed to save system settings.' });
    } finally {
        client.release();
    }
}

router.put('/', (req, res) => handleSaveSettings(req, res, null));
router.post('/', (req, res) => handleSaveSettings(req, res, null));
router.put('/:category', (req, res) => handleSaveSettings(req, res, req.params.category));

module.exports = router;
