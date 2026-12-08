const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const pool = require('../db');
const { ensureSystemSettingsSchema, invalidateSettingsCache } = require('./systemSettingsService');

const BACKUPS_DIR = path.resolve(__dirname, '..', 'backups');
const SAFE_FILENAME_REGEX = /^wmsu_backup_[A-Za-z0-9_-]+\.json$/;

// Core tables captured in logical JSON snapshots (strictly excludes auth_tokens & OTP secrets)
const BACKUP_TABLES = [
    { name: 'roles', orderBy: 'role_id ASC' },
    { name: 'departments', orderBy: 'department_id ASC' },
    { name: 'programs', orderBy: 'program_id ASC' },
    { name: 'organizations', orderBy: 'organization_id ASC' },
    { name: 'academic_years', orderBy: 'academic_year_id ASC' },
    { name: 'post_categories', orderBy: 'category_id ASC' },
    { name: 'pages', orderBy: 'page_id ASC' },
    { name: 'page_members', orderBy: 'page_id ASC, user_id ASC' },
    { name: 'posts', orderBy: 'post_id ASC' },
    { name: 'event_details', orderBy: 'post_id ASC' },
    { name: 'event_registrations', orderBy: 'registration_id ASC' },
    { name: 'event_attendance_sessions', orderBy: 'session_id ASC' },
    { name: 'event_attendance_records', orderBy: 'attendance_id ASC' },
    { name: 'system_settings', orderBy: 'setting_key ASC' }
];

function ensureBackupsDir(dir = BACKUPS_DIR) {
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
}

function sha256Buffer(buf) {
    return crypto.createHash('sha256').update(buf).digest('hex');
}

function resolveSafeBackupPath(filename, dir = BACKUPS_DIR) {
    const base = path.basename(String(filename || ''));
    if (!SAFE_FILENAME_REGEX.test(base)) {
        return null;
    }
    const resolved = path.resolve(dir, base);
    if (!resolved.startsWith(path.resolve(dir) + path.sep)) {
        return null;
    }
    return resolved;
}

/**
 * Create a logical PostgreSQL JSON snapshot backup with SHA-256 integrity hash.
 */
async function createDatabaseBackup(db = pool, {
    actorUserId = null,
    backupType = 'manual',
    includeAuditLogs = true,
    notes = '',
    backupsDir = BACKUPS_DIR
} = {}) {
    await ensureSystemSettingsSchema(db);
    ensureBackupsDir(backupsDir);

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const rand = crypto.randomBytes(3).toString('hex');
    const filename = `wmsu_backup_${timestamp}_${rand}.json`;
    const filePath = resolveSafeBackupPath(filename, backupsDir);

    const tablesToExport = includeAuditLogs
        ? [...BACKUP_TABLES, { name: 'audit_logs', orderBy: 'log_id ASC' }]
        : [...BACKUP_TABLES];

    const snapshot = {
        schema_version: '1.0',
        system: 'WMSU Campus Announcements & Events Management System',
        created_at: new Date().toISOString(),
        backup_type: backupType,
        tables: {}
    };

    const recordCounts = {};

    for (const tbl of tablesToExport) {
        try {
            const res = await db.query(`SELECT * FROM ${tbl.name} ORDER BY ${tbl.orderBy}`);
            snapshot.tables[tbl.name] = res.rows || [];
            recordCounts[tbl.name] = (res.rows || []).length;
        } catch (_) {
            // Skip tables that do not exist in minimal/mocked schemas
            snapshot.tables[tbl.name] = [];
            recordCounts[tbl.name] = 0;
        }
    }

    const serialized = JSON.stringify(snapshot, null, 2);
    const buffer = Buffer.from(serialized, 'utf8');
    const hash = sha256Buffer(buffer);
    fs.writeFileSync(filePath, buffer);

    const insertRes = await db.query(
        `INSERT INTO system_backups
         (filename, backup_type, format, status, file_size_bytes, sha256_hash, record_counts, storage_path, notes, created_by)
         VALUES ($1, $2, 'json', 'completed', $3, $4, $5::jsonb, $6, $7, $8)
         RETURNING backup_id, filename, backup_type, format, status, file_size_bytes, sha256_hash, record_counts, notes, created_by, created_at, restored_at`,
        [
            filename,
            backupType,
            buffer.length,
            hash,
            JSON.stringify(recordCounts),
            filePath,
            String(notes || '').trim() || null,
            actorUserId
        ]
    );

    return insertRes.rows[0];
}

/**
 * Verify a backup file's existence, SHA-256 integrity checksum, and JSON snapshot structure.
 */
async function verifyBackupIntegrity(db = pool, backupId, { backupsDir = BACKUPS_DIR } = {}) {
    await ensureSystemSettingsSchema(db);
    const res = await db.query(
        `SELECT backup_id, filename, status, file_size_bytes, sha256_hash, record_counts, storage_path, created_at
         FROM system_backups
         WHERE backup_id = $1
         LIMIT 1`,
        [Number(backupId)]
    );
    if (!res.rows || res.rows.length === 0) {
        return { ok: false, code: 'NOT_FOUND', message: 'Backup record not found.' };
    }

    const record = res.rows[0];
    const safePath = resolveSafeBackupPath(record.filename, backupsDir);
    if (!safePath || !fs.existsSync(safePath)) {
        return { ok: false, code: 'FILE_MISSING', message: 'Backup file is missing from server storage.' };
    }

    const buffer = fs.readFileSync(safePath);
    const computedHash = sha256Buffer(buffer);

    if (record.sha256_hash && computedHash !== record.sha256_hash) {
        return {
            ok: false,
            code: 'CHECKSUM_MISMATCH',
            message: 'Backup integrity check failed: SHA-256 checksum does not match recorded hash.'
        };
    }

    let parsed;
    try {
        parsed = JSON.parse(buffer.toString('utf8'));
    } catch (_) {
        return { ok: false, code: 'INVALID_JSON', message: 'Backup file is corrupted and cannot be parsed as JSON.' };
    }

    if (!parsed || typeof parsed !== 'object' || !parsed.tables || typeof parsed.tables !== 'object') {
        return { ok: false, code: 'INVALID_SCHEMA', message: 'Backup file is missing expected snapshot table structure.' };
    }

    return {
        ok: true,
        backup: record,
        filePath: safePath,
        computedHash,
        snapshot: parsed
    };
}

/**
 * Restricted restore workflow:
 * 1. Verifies backup file SHA-256 integrity.
 * 2. Creates an automatic pre-restore safety snapshot first.
 * 3. Restores system_settings configuration transactionally (preserving all historical academic records, posts, events, attendance, and audit logs).
 */
async function restoreSettingsFromBackup(db = pool, backupId, { actorUserId = null, backupsDir = BACKUPS_DIR } = {}) {
    const verification = await verifyBackupIntegrity(db, backupId, { backupsDir });
    if (!verification.ok) {
        return verification;
    }

    const settingsRows = Array.isArray(verification.snapshot.tables.system_settings)
        ? verification.snapshot.tables.system_settings
        : [];

    // Create safety snapshot prior to restore
    const preRestoreBackup = await createDatabaseBackup(db, {
        actorUserId,
        backupType: 'pre_restore',
        includeAuditLogs: false,
        notes: `Automatic pre-restore safety snapshot before restoring backup #${backupId}`,
        backupsDir
    });

    const client = await db.connect();
    let restoredCount = 0;
    try {
        await client.query('BEGIN');
        for (const row of settingsRows) {
            if (!row || !row.setting_key) continue;
            await client.query(
                `INSERT INTO system_settings (setting_key, setting_value, category, setting_type, description, updated_by, updated_at)
                 VALUES ($1, $2::jsonb, $3, $4, $5, $6, NOW())
                 ON CONFLICT (setting_key)
                 DO UPDATE SET setting_value = EXCLUDED.setting_value,
                               category = EXCLUDED.category,
                               setting_type = EXCLUDED.setting_type,
                               description = EXCLUDED.description,
                               updated_by = EXCLUDED.updated_by,
                               updated_at = NOW()`,
                [
                    row.setting_key,
                    JSON.stringify(row.setting_value),
                    row.category || 'general',
                    row.setting_type || 'string',
                    row.description || null,
                    actorUserId
                ]
            );
            restoredCount += 1;
        }

        await client.query(
            `UPDATE system_backups
             SET status = 'restored', restored_at = NOW(), restored_by = $1
             WHERE backup_id = $2`,
            [actorUserId, Number(backupId)]
        );

        await client.query('COMMIT');
        invalidateSettingsCache();
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }

    return {
        ok: true,
        restoredSettingsCount: restoredCount,
        preRestoreBackupId: preRestoreBackup?.backup_id || null,
        backupFilename: verification.backup.filename
    };
}

module.exports = {
    BACKUPS_DIR,
    SAFE_FILENAME_REGEX,
    resolveSafeBackupPath,
    createDatabaseBackup,
    verifyBackupIntegrity,
    restoreSettingsFromBackup
};
