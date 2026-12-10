const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const pool = require('../db');
const { requireAdmin, logAudit } = require('../middleware/auth');
const { isEmailConfigured, sendStudentVerificationDecisionEmail } = require('../utils/emailService');
const { parseRequireStudentVerification } = require('../utils/verificationPolicy');
const { ensureUniversityWideColumn, parseSpotlightOptions, evaluateSpotlightExpirationChange } = require('../utils/universityWideHelper');
const {
    ensureSchoolYearSchema,
    getActiveAcademicYearId: getStrictActiveAcademicYearId,
    normalizeSchoolYearStatus,
    formatSchoolYearLabel,
    validateSchoolYearInput,
    checkSchoolYearConflicts
} = require('../utils/schoolYearHelper');
const {
    ensureNotificationSchema,
    getGlobalNotificationSettings,
    formatNotificationRow,
    notifyPublishedPost,
    notifyModerationOrPageDecision,
    notifySpotlightExpirationChanged,
    notifyPostArchivedOrDeleted,
    notifyEventUpdated
} = require('../utils/notificationService');
const {
    ensureAttendanceSchema,
    validateEventGeofenceInput
} = require('../utils/attendanceHelper');
const { attachPostImages } = require('../utils/postImagesHelper');

ensureNotificationSchema(pool).catch((err) => {
    console.warn('Warning: failed to ensure notification schema:', err.message);
});

ensureSchoolYearSchema(pool).catch((err) => {
    console.warn('Warning: failed to ensure school year schema:', err.message);
});

ensureAttendanceSchema(pool).catch((err) => {
    console.warn('Warning: failed to ensure attendance geofence schema:', err.message);
});

const DEFAULT_SETTINGS = {
    system_name: 'WMSU Campus Announcements & Events System',
    system_description: 'Official announcements and event management portal for Western Mindanao State University.',
    default_timezone: 'Asia/Manila',
    date_format: 'YYYY-MM-DD',
    maintenance_mode: false,
    default_announcement_category: 'General',
    default_expiration_days: 14,
    require_approval_campus_wide: true,
    max_pinned_announcements: 5,
    allow_urgent_announcements: true,
    default_event_visibility: 'campus-only',
    enable_event_registration_default: true,
    default_registration_capacity: 100,
    registration_closing_lead_hours: 2,
    enable_in_app_notifications: true,
    enable_email_notifications: false,
    notify_pending_approval: true,
    notify_student_verification: true,
    permitted_email_domain: 'wmsu.edu.ph',
    registration_open: true,
    require_student_id_cor_verification: true,
    pending_verification_expire_days: 7,
    session_timeout_minutes: 30,
    max_login_attempts: 5,
    enable_rate_limiting: true
};

// Apply Admin Auth Middleware to all /api/admin routes
router.use(requireAdmin);

// Helper: CSV formula injection sanitizer & quote escaper
function toCsvCell(val) {
    if (val === null || val === undefined) return '""';
    let str = String(val).replace(/\r?\n|\r/g, ' ').trim();
    if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
}

// Helper: Fetch currently active academic_year_id
async function getActiveAcademicYearId(db = pool) {
    const res = await db.query(
        `SELECT academic_year_id FROM academic_years WHERE is_active = TRUE ORDER BY academic_year_id DESC LIMIT 1`
    );
    if (res.rows.length > 0) return res.rows[0].academic_year_id;
    const fallback = await db.query(`SELECT academic_year_id FROM academic_years ORDER BY academic_year_id DESC LIMIT 1`);
    return fallback.rows[0]?.academic_year_id || null;
}

// Helper: Ensure admin has a default Campus Administration page for direct admin posts
async function getOrCreateAdminPageId(adminUserId = null) {
    let ownerId = adminUserId;
    if (!ownerId) {
        const adminRes = await pool.query(
            `SELECT u.user_id
             FROM users u
             JOIN roles r ON u.role_id = r.role_id
             WHERE LOWER(r.role_name) = 'admin'
             ORDER BY u.user_id ASC
             LIMIT 1`
        );
        ownerId = adminRes.rows[0]?.user_id || null;
    }

    const existing = await pool.query(
        `SELECT page_id, created_by
         FROM pages
         WHERE page_code IN ('WMSU', 'ADMIN')
            OR LOWER(page_name) = 'western mindanao state university'
         ORDER BY CASE WHEN page_code = 'WMSU' THEN 0 ELSE 1 END, page_id ASC
         LIMIT 1`
    );

    let pageId;
    if (existing.rows.length > 0) {
        pageId = existing.rows[0].page_id;
        ownerId = ownerId || existing.rows[0].created_by || null;
    } else {
        const ins = await pool.query(
            `INSERT INTO pages (page_name, page_code, page_description, page_type, created_by, status)
             VALUES (
                 'Western Mindanao State University',
                 'WMSU',
                 'Official university page managing campus-wide announcements, events, and institutional updates.',
                 'office',
                 $1,
                 'Approved'
             )
             RETURNING page_id`,
            [ownerId]
        );
        pageId = ins.rows[0].page_id;
    }

    if (pageId && ownerId) {
        await pool.query(
            `INSERT INTO page_members (page_id, user_id, role_on_page, assigned_by, status)
             VALUES ($1, $2, 'Admin', $2, 'Active')
             ON CONFLICT (page_id, user_id) WHERE status = 'Active'
             DO UPDATE SET status = 'Active'`,
            [pageId, ownerId]
        );
    }

    return pageId;
}

// Ensure the Official University Page exists in `pages` on server startup
getOrCreateAdminPageId(null).catch((err) => {
    console.warn('Could not auto-seed official WMSU page on startup:', err.message);
});

router.get('/official-page', async (req, res) => {
    try {
        const pageId = await getOrCreateAdminPageId(req.user.user_id);
        const pageRes = await pool.query(
            `SELECT p.page_id, p.page_name, p.page_code, p.page_description, p.page_type, p.status,
                    p.avatar_url, p.cover_url, p.created_at,
                    COALESCE((SELECT COUNT(*)::int FROM page_follows pf WHERE pf.page_id = p.page_id), 0) AS followers_count
             FROM pages p
             WHERE p.page_id = $1`,
            [pageId]
        );
        return res.json({ page: pageRes.rows[0] || null, pageId });
    } catch (error) {
        console.error('Get official admin page error:', error);
        return res.status(500).json({ message: 'Failed to load official admin page.' });
    }
});

router.put('/official-page', async (req, res) => {
    try {
        const pageId = await getOrCreateAdminPageId(req.user.user_id);
        const { page_name, page_description, avatar_url, cover_url } = req.body;
        const hasAvatarField = Object.prototype.hasOwnProperty.call(req.body || {}, 'avatar_url');
        const hasCoverField = Object.prototype.hasOwnProperty.call(req.body || {}, 'cover_url');
        const upd = await pool.query(
            `UPDATE pages
             SET page_name = COALESCE(NULLIF(TRIM($1), ''), page_name),
                 page_description = COALESCE($2, page_description),
                 avatar_url = CASE WHEN $5::boolean THEN NULLIF(TRIM(COALESCE($3, '')), '') ELSE avatar_url END,
                 cover_url = CASE WHEN $7::boolean THEN NULLIF(TRIM(COALESCE($6, '')), '') ELSE cover_url END,
                 status = 'Approved',
                 updated_at = NOW()
             WHERE page_id = $4
             RETURNING page_id, page_name, page_code, page_description, page_type, status, avatar_url, cover_url`,
            [
                page_name || null,
                page_description ?? null,
                hasAvatarField ? String(avatar_url ?? '') : null,
                pageId,
                hasAvatarField,
                hasCoverField ? String(cover_url ?? '') : null,
                hasCoverField
            ]
        );
        return res.json({ message: 'Official page updated successfully.', page: upd.rows[0] });
    } catch (error) {
        console.error('Update official admin page error:', error);
        return res.status(500).json({ message: 'Failed to update official admin page.' });
    }
});

// ============================================================================
// 1. OVERVIEW DASHBOARD (GET /api/admin/overview & GET /api/admin/overview/search)
// ============================================================================
function computeKpiComparison(currentVal, previousVal, hasBaseline, comparisonLabel) {
    const current = Number(currentVal) || 0;
    const previous = Number(previousVal) || 0;
    const delta = current - previous;

    if (!hasBaseline) {
        return {
            current,
            previous,
            delta,
            percentageChange: null,
            trend: 'neutral',
            comparisonLabel: comparisonLabel || 'No prior period'
        };
    }

    if (previous === 0) {
        return {
            current,
            previous: 0,
            delta,
            percentageChange: current === 0 ? 0 : null,
            trend: current > 0 ? 'up' : 'neutral',
            comparisonLabel: comparisonLabel || 'vs prior period'
        };
    }

    const rawPct = ((current - previous) / previous) * 100;
    const roundedPct = Math.round(rawPct * 10) / 10;
    const trend = roundedPct > 0 ? 'up' : roundedPct < 0 ? 'down' : 'neutral';

    return {
        current,
        previous,
        delta,
        percentageChange: roundedPct,
        trend,
        comparisonLabel
    };
}

function parseIsoDateStrict(str) {
    if (!str || !/^\d{4}-\d{2}-\d{2}$/.test(String(str).trim())) return null;
    const d = new Date(`${String(str).trim()}T00:00:00.000Z`);
    return Number.isNaN(d.getTime()) ? null : String(str).trim();
}

function addDaysIso(isoStr, days) {
    const d = new Date(`${isoStr}T00:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

function formatShortIsoLabel(isoStr) {
    if (!isoStr) return '';
    const d = new Date(`${isoStr}T00:00:00.000Z`);
    if (Number.isNaN(d.getTime())) return isoStr;
    return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
    });
}

router.get('/overview', async (req, res) => {
    try {
        const {
            academicYearId = 'active',
            startDate = '',
            endDate = '',
            activityPage = 1,
            activityLimit = 10,
            activitySearch = '',
            activitySort = 'desc'
        } = req.query;
        const activitySortDir = String(activitySort || '').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

        const hasStart = Boolean(String(startDate).trim());
        const hasEnd = Boolean(String(endDate).trim());
        let validStart = null;
        let validEnd = null;

        if (hasStart || hasEnd) {
            if (!hasStart || !hasEnd) {
                return res.status(400).json({ message: 'Please provide both Start Date and End Date.' });
            }
            validStart = parseIsoDateStrict(startDate);
            validEnd = parseIsoDateStrict(endDate);
            if (!validStart || !validEnd) {
                return res.status(400).json({ message: 'Invalid date format. Please use YYYY-MM-DD.' });
            }
            if (validStart > validEnd) {
                return res.status(400).json({ message: 'Start Date cannot be later than End Date.' });
            }
        }

        // Load all academic years with timezone-safe YYYY-MM-DD strings
        const academicYearsRes = await pool.query(
            `SELECT academic_year_id AS id,
                    start_year,
                    end_year,
                    semester,
                    to_char(COALESCE(start_date, make_date(start_year::int, 8, 1)), 'YYYY-MM-DD') AS start_date,
                    to_char(COALESCE(end_date, make_date(end_year::int, 5, 31)), 'YYYY-MM-DD') AS end_date,
                    is_active,
                    COALESCE(status, CASE WHEN is_active THEN 'Active' ELSE 'Archived' END) AS status,
                    start_year || '–' || end_year || ' (' || semester || ')' AS label
             FROM academic_years
             ORDER BY start_year DESC, academic_year_id DESC`
        );
        const academicYears = academicYearsRes.rows;
        const activeAcademicYear = academicYears.find(y => y.is_active) || academicYears[0] || null;

        const isAllAcademicYears = String(academicYearId || '').toLowerCase() === 'all';
        let selectedAcademicYear = isAllAcademicYears ? null : activeAcademicYear;
        if (!isAllAcademicYears && academicYearId && academicYearId !== 'active') {
            const matched = academicYears.find(y => String(y.id) === String(academicYearId));
            if (matched) selectedAcademicYear = matched;
        }

        // Determine preceding academic year for school-year baseline comparisons
        let precedingAcademicYear = null;
        if (selectedAcademicYear) {
            const idx = academicYears.findIndex(y => y.id === selectedAcademicYear.id);
            if (idx >= 0 && idx + 1 < academicYears.length) {
                precedingAcademicYear = academicYears[idx + 1];
            }
        }

        const isCustomDateRange = Boolean(validStart && validEnd);
        const syId = selectedAcademicYear ? selectedAcademicYear.id : null;
        const prevSyId = precedingAcademicYear ? precedingAcademicYear.id : null;
        const isSyActive = Boolean(selectedAcademicYear?.is_active);
        const todayIso = new Date().toISOString().slice(0, 10);

        // Resolve unified applied date boundaries (seriesStart .. seriesEnd)
        let seriesStart;
        let seriesEnd;
        if (isCustomDateRange) {
            seriesStart = validStart;
            seriesEnd = validEnd;
        } else if (isAllAcademicYears) {
            const earliestYear = academicYears[academicYears.length - 1];
            seriesStart = earliestYear?.start_date || addDaysIso(todayIso, -180);
            seriesEnd = todayIso;
        } else {
            seriesStart = selectedAcademicYear?.start_date || (selectedAcademicYear ? `${selectedAcademicYear.start_year}-08-01` : addDaysIso(todayIso, -180));
            seriesEnd = selectedAcademicYear?.end_date || (selectedAcademicYear ? `${selectedAcademicYear.end_year}-05-31` : todayIso);

            // If the active school year's nominal start date is in the future relative to today,
            // anchor the reporting window to the recent 6-month window ending today so live data is shown.
            if (isSyActive && todayIso < seriesStart) {
                const nowDate = new Date(`${todayIso}T00:00:00.000Z`);
                const sixMonthsAgo = new Date(Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() - 5, 1));
                seriesStart = sixMonthsAgo.toISOString().slice(0, 10);
                seriesEnd = todayIso;
            }
        }

        if (seriesStart > seriesEnd) {
            const tmp = seriesStart;
            seriesStart = seriesEnd;
            seriesEnd = tmp;
        }

        const sMs = new Date(`${seriesStart}T00:00:00.000Z`).getTime();
        const eMs = new Date(`${seriesEnd}T00:00:00.000Z`).getTime();
        const durationDays = Math.max(1, Math.round((eMs - sMs) / 86400000) + 1);

        // Resolve equivalent preceding period boundaries (prevStart .. prevEnd)
        let prevStart = addDaysIso(seriesStart, -durationDays);
        let prevEnd = addDaysIso(seriesStart, -1);
        let comparisonLabel = '';

        if (isCustomDateRange) {
            comparisonLabel = prevStart === prevEnd
                ? `vs ${formatShortIsoLabel(prevStart)}`
                : `vs ${formatShortIsoLabel(prevStart)} – ${formatShortIsoLabel(prevEnd)}`;
        } else if (precedingAcademicYear) {
            prevStart = precedingAcademicYear.start_date || `${precedingAcademicYear.start_year}-08-01`;
            prevEnd = precedingAcademicYear.end_date || `${precedingAcademicYear.end_year}-05-31`;
            comparisonLabel = `vs SY ${precedingAcademicYear.start_year}–${precedingAcademicYear.end_year}`;
        } else {
            comparisonLabel = `vs prior ${durationDays}d`;
        }

        // Timezone-safe inclusive timestamp filter builder
        const buildTzRange = (col, startParamIdx, endParamIdx) =>
            `${col} >= ($${startParamIdx}::date::timestamp AT TIME ZONE 'Asia/Manila') AND ${col} < (($${endParamIdx}::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'Asia/Manila')`;

        // 1. KPI Queries (Current Period vs Equivalent Previous Period)
        const filterPostsByDateCur = isCustomDateRange || !syId;
        const kpiCurParams = filterPostsByDateCur
            ? (syId ? [seriesStart, seriesEnd, syId] : [seriesStart, seriesEnd])
            : [syId];
        const kpiCurSyIdx = filterPostsByDateCur ? 3 : 1;
        const syFilterCur = syId
            ? (isSyActive ? `AND (p.academic_year_id = $${kpiCurSyIdx} OR p.academic_year_id IS NULL)` : `AND p.academic_year_id = $${kpiCurSyIdx}`)
            : '';
        const postDateFilterCur = filterPostsByDateCur ? `AND ${buildTzRange('p.created_at', 1, 2)}` : '';

        const prvSyTarget = (!isCustomDateRange && prevSyId) ? prevSyId : syId;
        const syFilterPrv = prvSyTarget
            ? ((!isCustomDateRange && prevSyId)
                ? 'AND p.academic_year_id = $3'
                : (isSyActive ? 'AND (p.academic_year_id = $3 OR p.academic_year_id IS NULL)' : 'AND p.academic_year_id = $3'))
            : '';
        const prvParams = prvSyTarget ? [prevStart, prevEnd, prvSyTarget] : [prevStart, prevEnd];
        const postDateFilterPrv = (isCustomDateRange || !prvSyTarget) ? `AND ${buildTzRange('p.created_at', 1, 2)}` : '';

        const kpiCurrentPromise = pool.query(
            `SELECT
                (SELECT COUNT(*)::int FROM posts p WHERE p.post_type = 'announcement' ${syFilterCur} ${postDateFilterCur}) AS total_announcements,
                (SELECT COUNT(*)::int FROM posts p WHERE p.post_type = 'announcement' AND p.is_archived = FALSE AND LOWER(p.status) = 'published' AND LOWER(p.moderation_status) = 'approved' ${syFilterCur} ${postDateFilterCur}) AS published_announcements,
                (SELECT COUNT(*)::int FROM posts p WHERE p.post_type = 'event' ${syFilterCur} ${postDateFilterCur}) AS total_events,
                (SELECT COUNT(*)::int FROM posts p WHERE p.post_type = 'event' AND p.is_archived = FALSE AND LOWER(p.moderation_status) = 'approved' AND LOWER(p.status) IN ('upcoming', 'published', 'ongoing') ${syFilterCur} ${postDateFilterCur}) AS upcoming_events,
                (SELECT COUNT(*)::int FROM posts p WHERE p.is_archived = FALSE AND LOWER(p.moderation_status) = 'pending' ${syFilterCur} ${postDateFilterCur}) AS pending_posts,
                (SELECT COUNT(*)::int FROM pages pg WHERE LOWER(pg.status) = 'pending' ${isCustomDateRange ? `AND ${buildTzRange('pg.created_at', 1, 2)}` : ''}) AS pending_pages,
                (SELECT COUNT(*)::int FROM pages pg WHERE LOWER(pg.status) IN ('approved', 'active') ${isCustomDateRange ? `AND ${buildTzRange('pg.created_at', 1, 2)}` : ''}) AS approved_pages,
                (SELECT COUNT(*)::int FROM pages pg WHERE LOWER(pg.status) IN ('approved', 'active')) AS total_active_pages`,
            kpiCurParams
        );

        const kpiPrevPromise = pool.query(
            `SELECT
                (SELECT COUNT(*)::int FROM posts p WHERE p.post_type = 'announcement' ${syFilterPrv} ${postDateFilterPrv}) AS total_announcements,
                (SELECT COUNT(*)::int FROM posts p WHERE p.post_type = 'event' ${syFilterPrv} ${postDateFilterPrv}) AS total_events,
                (SELECT COUNT(*)::int FROM posts p WHERE p.is_archived = FALSE AND LOWER(p.moderation_status) = 'pending' ${syFilterPrv} ${postDateFilterPrv}) AS pending_posts,
                (SELECT COUNT(*)::int FROM pages pg WHERE LOWER(pg.status) = 'pending' AND ${buildTzRange('pg.created_at', 1, 2)}) AS pending_pages,
                (SELECT COUNT(*)::int FROM pages pg WHERE LOWER(pg.status) IN ('approved', 'active') AND ${buildTzRange('pg.created_at', 1, 2)}) AS approved_pages`,
            prvParams
        );

        const statusDistPromise = pool.query(
            `SELECT
                COUNT(*) FILTER (WHERE p.is_archived = FALSE AND LOWER(p.status) = 'published' AND LOWER(p.moderation_status) = 'approved')::int AS published,
                COUNT(*) FILTER (WHERE p.is_archived = FALSE AND LOWER(p.moderation_status) = 'pending')::int AS pending,
                COUNT(*) FILTER (WHERE p.is_archived = FALSE AND LOWER(p.moderation_status) = 'rejected')::int AS rejected,
                COUNT(*) FILTER (WHERE p.is_archived = TRUE OR LOWER(p.status) = 'archived')::int AS archived
             FROM posts p
             WHERE p.post_type = 'announcement' ${syFilterCur} ${postDateFilterCur}`,
            kpiCurParams
        );

        // 2. Analytics Charts (Auto-grouped: hourly == 1d, daily <= 31d, weekly <= 120d, monthly > 120d)
        let grouping = 'monthly';
        if (durationDays === 1) grouping = 'hourly';
        else if (durationDays <= 31) grouping = 'daily';
        else if (durationDays <= 120) grouping = 'weekly';

        const truncUnit = grouping === 'hourly' ? 'hour' : grouping === 'daily' ? 'day' : grouping === 'weekly' ? 'week' : 'month';
        const stepInterval = grouping === 'hourly' ? '1 hour' : grouping === 'daily' ? '1 day' : grouping === 'weekly' ? '1 week' : '1 month';
        const bucketEndExpr = grouping === 'hourly'
            ? `($2::date::timestamp + INTERVAL '23 hours')`
            : `date_trunc('${truncUnit}', $2::date::timestamp)`;
        const keyFormat = grouping === 'hourly' ? 'YYYY-MM-DD HH24:00' : 'YYYY-MM-DD';

        const pubParams = syId ? [seriesStart, seriesEnd, syId] : [seriesStart, seriesEnd];
        const pubSyClause = syId
            ? (isSyActive ? 'AND (p.academic_year_id = $3 OR p.academic_year_id IS NULL)' : 'AND p.academic_year_id = $3')
            : '';

        const publishingActivityPromise = pool.query(
            `WITH buckets AS (
                SELECT generate_series(
                    date_trunc('${truncUnit}', $1::date::timestamp),
                    ${bucketEndExpr},
                    '${stepInterval}'::interval
                ) AS bucket_start
            )
            SELECT
                to_char(b.bucket_start, '${keyFormat}') AS key,
                CASE
                    WHEN '${grouping}' = 'hourly' THEN to_char(b.bucket_start, 'FMHH12 AM')
                    WHEN '${grouping}' = 'daily' THEN to_char(b.bucket_start, 'Mon DD')
                    WHEN '${grouping}' = 'weekly' THEN 'Wk of ' || to_char(b.bucket_start, 'Mon DD')
                    ELSE to_char(b.bucket_start, 'Mon YYYY')
                END AS label,
                COUNT(p.post_id) FILTER (
                    WHERE p.post_type = 'announcement'
                      ${pubSyClause}
                )::int AS announcements,
                COUNT(p.post_id) FILTER (
                    WHERE p.post_type = 'event'
                      ${pubSyClause}
                )::int AS events
            FROM buckets b
            LEFT JOIN posts p
              ON date_trunc('${truncUnit}', p.created_at AT TIME ZONE 'Asia/Manila') = b.bucket_start
             AND p.created_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Manila')
             AND p.created_at < (($2::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'Asia/Manila')
            GROUP BY b.bucket_start
            ORDER BY b.bucket_start ASC`,
            pubParams
        );

        // 2B. User & Page Activity Chart (Students Registered, Staff Assigned, Pages Created over time)
        const userAndPageActivityPromise = pool.query(
            `WITH buckets AS (
                SELECT generate_series(
                    date_trunc('${truncUnit}', $1::date::timestamp),
                    ${bucketEndExpr},
                    '${stepInterval}'::interval
                ) AS bucket_start
            ),
            student_counts AS (
                SELECT date_trunc('${truncUnit}', u.created_at AT TIME ZONE 'Asia/Manila') AS bucket_start,
                       COUNT(*)::int AS cnt
                FROM users u
                JOIN roles r ON u.role_id = r.role_id
                WHERE LOWER(r.role_name) = 'student'
                  AND u.created_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Manila')
                  AND u.created_at < (($2::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'Asia/Manila')
                GROUP BY 1
            ),
            staff_counts AS (
                SELECT date_trunc('${truncUnit}', pm.assigned_at AT TIME ZONE 'Asia/Manila') AS bucket_start,
                       COUNT(*)::int AS cnt
                FROM page_members pm
                WHERE pm.assigned_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Manila')
                  AND pm.assigned_at < (($2::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'Asia/Manila')
                GROUP BY 1
            ),
            page_counts AS (
                SELECT date_trunc('${truncUnit}', pg.created_at AT TIME ZONE 'Asia/Manila') AS bucket_start,
                       COUNT(*)::int AS cnt
                FROM pages pg
                WHERE pg.created_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Manila')
                  AND pg.created_at < (($2::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'Asia/Manila')
                GROUP BY 1
            )
            SELECT
                to_char(b.bucket_start, '${keyFormat}') AS key,
                CASE
                    WHEN '${grouping}' = 'hourly' THEN to_char(b.bucket_start, 'FMHH12 AM')
                    WHEN '${grouping}' = 'daily' THEN to_char(b.bucket_start, 'Mon DD')
                    WHEN '${grouping}' = 'weekly' THEN 'Wk of ' || to_char(b.bucket_start, 'Mon DD')
                    ELSE to_char(b.bucket_start, 'Mon YYYY')
                END AS label,
                COALESCE(sc.cnt, 0)::int AS students,
                COALESCE(stc.cnt, 0)::int AS staff,
                COALESCE(pc.cnt, 0)::int AS pages
            FROM buckets b
            LEFT JOIN student_counts sc ON sc.bucket_start = b.bucket_start
            LEFT JOIN staff_counts stc ON stc.bucket_start = b.bucket_start
            LEFT JOIN page_counts pc ON pc.bucket_start = b.bucket_start
            ORDER BY b.bucket_start ASC`,
            [seriesStart, seriesEnd]
        );

        // 3. Combined Recent Administrative Activity Table (Strictly from audit_logs, filtered by the global date range)
        const actPageNum = Math.max(1, parseInt(activityPage, 10) || 1);
        const actLimitNum = Math.min(100, Math.max(5, parseInt(activityLimit, 10) || 10));
        const actOffset = (actPageNum - 1) * actLimitNum;

        const actParams = [seriesStart, seriesEnd];
        const actClauses = [buildTzRange('l.created_at', 1, 2)];

        if (activitySearch && String(activitySearch).trim()) {
            actParams.push(`%${String(activitySearch).trim()}%`);
            actClauses.push(
                `(l.action ILIKE $${actParams.length}
                  OR l.module ILIKE $${actParams.length}
                  OR COALESCE(l.target_type, '') ILIKE $${actParams.length}
                  OR COALESCE(u.first_name || ' ' || u.last_name, '') ILIKE $${actParams.length}
                  OR COALESCE(l.details->>'title', '') ILIKE $${actParams.length})`
            );
        }

        const actWhere = `WHERE ${actClauses.join(' AND ')}`;
        const actCountPromise = pool.query(
            `SELECT COUNT(*)::int AS total
             FROM audit_logs l
             LEFT JOIN users u ON l.actor_user_id = u.user_id
             ${actWhere}`,
            actParams
        );

        const actDataParams = [...actParams, actLimitNum, actOffset];
        const actDataPromise = pool.query(
            `SELECT l.log_id AS id,
                    l.action,
                    l.module,
                    l.target_type,
                    l.target_id,
                    l.outcome,
                    l.details,
                    l.created_at,
                    COALESCE(u.first_name || ' ' || u.last_name, 'System') AS performed_by,
                    COALESCE(l.actor_role, 'system') AS actor_role,
                    tp.title AS target_post_title,
                    tp.post_type AS target_post_type,
                    tpg.page_name AS target_page_name,
                    tu.first_name || ' ' || tu.last_name AS target_user_name,
                    tu.email AS target_user_email,
                    CASE WHEN tay.academic_year_id IS NOT NULL
                         THEN 'SY ' || tay.start_year || '–' || tay.end_year || ' (' || tay.semester || ')'
                         ELSE NULL
                    END AS target_sy_label
             FROM audit_logs l
             LEFT JOIN users u ON l.actor_user_id = u.user_id
             LEFT JOIN posts tp ON LOWER(COALESCE(l.target_type, '')) IN ('post', 'announcement', 'event')
                               AND l.target_id ~ '^[0-9]+$'
                               AND l.target_id::int = tp.post_id
             LEFT JOIN pages tpg ON LOWER(COALESCE(l.target_type, '')) = 'page'
                                AND l.target_id ~ '^[0-9]+$'
                                AND l.target_id::int = tpg.page_id
             LEFT JOIN users tu ON LOWER(COALESCE(l.target_type, '')) IN ('user', 'student', 'staff')
                               AND l.target_id ~ '^[0-9]+$'
                               AND l.target_id::int = tu.user_id
             LEFT JOIN academic_years tay ON LOWER(COALESCE(l.target_type, '')) = 'academic_year'
                                         AND l.target_id ~ '^[0-9]+$'
                                         AND l.target_id::int = tay.academic_year_id
             ${actWhere}
             ORDER BY l.created_at ${activitySortDir}, l.log_id ${activitySortDir}
             LIMIT $${actDataParams.length - 1} OFFSET $${actDataParams.length}`,
            actDataParams
        );

        const [
            kpiCurRes,
            kpiPrvRes,
            statusDistRes,
            pubActRes,
            userPageActRes,
            actCountRes,
            actDataRes
        ] = await Promise.all([
            kpiCurrentPromise,
            kpiPrevPromise,
            statusDistPromise,
            publishingActivityPromise,
            userAndPageActivityPromise,
            actCountPromise,
            actDataPromise
        ]);

        const cur = kpiCurRes.rows[0] || {};
        const prv = kpiPrvRes.rows[0] || null;
        const hasBaseline = true;

        const curPendingTotal = (cur.pending_posts || 0) + (cur.pending_pages || 0);
        const prvPendingTotal = prv ? ((prv.pending_posts || 0) + (prv.pending_pages || 0)) : 0;

        const kpis = {
            totalAnnouncements: {
                ...computeKpiComparison(cur.total_announcements, prv?.total_announcements, hasBaseline, comparisonLabel),
                publishedCount: cur.published_announcements || 0
            },
            totalEvents: {
                ...computeKpiComparison(cur.total_events, prv?.total_events, hasBaseline, comparisonLabel),
                upcomingCount: cur.upcoming_events || 0
            },
            pendingApprovals: {
                ...computeKpiComparison(curPendingTotal, prvPendingTotal, hasBaseline, comparisonLabel),
                pendingPosts: cur.pending_posts || 0,
                pendingPages: cur.pending_pages || 0
            },
            approvedPages: {
                ...computeKpiComparison(cur.approved_pages, prv?.approved_pages, hasBaseline, comparisonLabel),
                totalActivePages: cur.total_active_pages || 0
            }
        };

        const sd = statusDistRes.rows[0] || { published: 0, pending: 0, rejected: 0, archived: 0 };
        const sdTotal = (sd.published || 0) + (sd.pending || 0) + (sd.rejected || 0) + (sd.archived || 0);
        const announcementStatusDistribution = [
            { status: 'Published', count: sd.published || 0, percentage: sdTotal ? Math.round(((sd.published || 0) / sdTotal) * 1000) / 10 : 0 },
            { status: 'Pending', count: sd.pending || 0, percentage: sdTotal ? Math.round(((sd.pending || 0) / sdTotal) * 1000) / 10 : 0 },
            { status: 'Rejected', count: sd.rejected || 0, percentage: sdTotal ? Math.round(((sd.rejected || 0) / sdTotal) * 1000) / 10 : 0 },
            { status: 'Archived', count: sd.archived || 0, percentage: sdTotal ? Math.round(((sd.archived || 0) / sdTotal) * 1000) / 10 : 0 }
        ];

        const mapActivityCategory = (l) => {
            const tt = String(l.target_type || '').toLowerCase();
            const mod = String(l.module || '').toLowerCase();
            if (mod === 'auth' || l.action.toLowerCase().includes('login')) return 'Authentication';
            if (tt.includes('event') || mod.includes('event') || String(l.target_post_type || '').toLowerCase() === 'event') return 'Event';
            if (tt.includes('post') || tt.includes('announcement') || mod.includes('moderation') || mod.includes('content') || mod.includes('archive')) return 'Announcement';
            if (tt.includes('page') || mod.includes('page')) return 'Page';
            if (tt.includes('user') || tt.includes('student') || mod.includes('user')) return 'User';
            if (tt.includes('academic_year') || mod.includes('setting')) return 'School Year';
            return 'System';
        };

        const mapAffectedResource = (l) => {
            const d = l.details && typeof l.details === 'object' ? l.details : {};
            if (d.title) return d.title;
            if (l.target_post_title) return l.target_post_title;
            if (l.target_page_name) return l.target_page_name;
            if (l.target_sy_label) return l.target_sy_label;
            if (l.target_user_name) {
                return l.target_user_email ? `${l.target_user_name} (${l.target_user_email})` : l.target_user_name;
            }
            if (d.page_name) return d.page_name;
            if (d.email) return `Account (${d.email})`;
            if (l.target_type && l.target_id) {
                const cleanType = String(l.target_type).replace(/_/g, ' ');
                return `${cleanType.charAt(0).toUpperCase() + cleanType.slice(1)} #${l.target_id}`;
            }
            if (l.target_type) {
                const cleanType = String(l.target_type).replace(/_/g, ' ');
                return cleanType.charAt(0).toUpperCase() + cleanType.slice(1);
            }
            return 'System Portal';
        };

        const mapActivityRoute = (category) => {
            switch (category) {
                case 'Announcement':
                case 'Event':
                    return '/admin/content-feed';
                case 'Page':
                    return '/admin/pages';
                case 'User':
                case 'Authentication':
                    return '/admin/users';
                case 'School Year':
                    return '/admin/settings?tab=academic-year';
                default:
                    return '/admin/audit-logs';
            }
        };

        const recentActivityItems = actDataRes.rows.map(l => {
            const category = mapActivityCategory(l);
            const affectedResource = mapAffectedResource(l);
            return {
                id: l.id,
                activity: l.action,
                actor: l.performed_by,
                performedBy: l.performed_by,
                actorRole: l.actor_role,
                category,
                recordType: category,
                affectedResource,
                createdAt: l.created_at,
                status: l.outcome === 'SUCCESS' ? 'Completed' : 'Failed',
                outcome: l.outcome,
                route: mapActivityRoute(category)
            };
        });

        const actTotal = actCountRes.rows[0]?.total || 0;
        const actTotalPages = Math.max(1, Math.ceil(actTotal / actLimitNum));

        return res.json({
            reportingPeriod: {
                isCustomDateRange,
                startDate: seriesStart,
                endDate: seriesEnd,
                durationDays,
                prevStartDate: prevStart,
                prevEndDate: prevEnd,
                comparisonLabel
            },
            kpis,
            counts: {
                totalAnnouncements: kpis.totalAnnouncements.current,
                totalEvents: kpis.totalEvents.current,
                pendingApprovals: kpis.pendingApprovals.current,
                approvedPages: kpis.approvedPages.current
            },
            publishingActivity: {
                grouping,
                timestampSource: 'created_at',
                series: pubActRes.rows
            },
            userAndPageActivity: {
                grouping,
                series: userPageActRes.rows
            },
            announcementStatusDistribution,
            recentActivity: {
                items: recentActivityItems,
                pagination: {
                    page: Math.min(actPageNum, actTotalPages),
                    limit: actLimitNum,
                    total: actTotal,
                    totalPages: actTotalPages
                }
            },
            academicYears,
            activeAcademicYear,
            selectedAcademicYear
        });
    } catch (error) {
        console.error('Admin overview error:', error);
        return res.status(500).json({ message: 'Failed to load dashboard overview.' });
    }
});

// Global Administrative Search across Users, Staff, Announcements, Events, Pages, Organizations, and Approvals
router.get('/overview/search', async (req, res) => {
    try {
        const {
            q = '',
            academicYearId = 'active',
            startDate = '',
            endDate = '',
            page = 1,
            limit = 10
        } = req.query;

        const keyword = String(q || '').trim();
        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const limitNum = Math.min(50, Math.max(5, parseInt(limit, 10) || 10));
        const offset = (pageNum - 1) * limitNum;

        if (!keyword) {
            return res.json({
                items: [],
                pagination: { page: 1, limit: limitNum, total: 0, totalPages: 1 }
            });
        }

        const hasStart = Boolean(String(startDate).trim());
        const hasEnd = Boolean(String(endDate).trim());
        let validStart = null;
        let validEnd = null;
        if (hasStart || hasEnd) {
            validStart = parseIsoDateStrict(startDate);
            validEnd = parseIsoDateStrict(endDate);
            if (!validStart || !validEnd || validStart > validEnd) {
                return res.status(400).json({ message: 'Invalid date range for search.' });
            }
        }

        let resolvedSyId = null;
        if (academicYearId === 'active') {
            resolvedSyId = await getActiveAcademicYearId();
        } else if (Number.isInteger(Number(academicYearId)) && Number(academicYearId) > 0) {
            resolvedSyId = Number(academicYearId);
        }

        const params = [`%${keyword}%`]; // $1 = search pattern
        let syClause = '';
        if (resolvedSyId) {
            params.push(resolvedSyId);
            syClause = `AND p.academic_year_id = $${params.length}`;
        }

        let dateClausePosts = '';
        let dateClauseUsers = '';
        let dateClausePages = '';
        let dateClauseOrgs = '';
        if (validStart && validEnd) {
            params.push(validStart, validEnd);
            const sIdx = params.length - 1;
            const eIdx = params.length;
            dateClausePosts = `AND p.created_at >= ($${sIdx}::date::timestamp AT TIME ZONE 'Asia/Manila') AND p.created_at < (($${eIdx}::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'Asia/Manila')`;
            dateClauseUsers = `AND u.created_at >= ($${sIdx}::date::timestamp AT TIME ZONE 'Asia/Manila') AND u.created_at < (($${eIdx}::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'Asia/Manila')`;
            dateClausePages = `AND pg.created_at >= ($${sIdx}::date::timestamp AT TIME ZONE 'Asia/Manila') AND pg.created_at < (($${eIdx}::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'Asia/Manila')`;
            dateClauseOrgs = `AND o.created_at >= ($${sIdx}::date::timestamp AT TIME ZONE 'Asia/Manila') AND o.created_at < (($${eIdx}::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'Asia/Manila')`;
        }

        const unionSql = `
            SELECT * FROM (
                -- 1. Student accounts
                SELECT 'Student' AS category,
                       u.user_id::text AS id,
                       u.first_name || ' ' || u.last_name AS title,
                       COALESCE(sp.student_number, 'No ID') || ' • ' || u.email AS subtitle,
                       COALESCE(sp.verification_status, u.account_status) AS status,
                       u.created_at AS record_date,
                       '/admin/users?tab=all' AS route
                FROM users u
                JOIN roles r ON u.role_id = r.role_id
                LEFT JOIN student_profiles sp ON u.user_id = sp.user_id
                WHERE LOWER(r.role_name) = 'student'
                  AND ((u.first_name || ' ' || u.last_name) ILIKE $1 OR u.email ILIKE $1 OR COALESCE(sp.student_number, '') ILIKE $1)
                  ${dateClauseUsers}

                UNION ALL

                -- 2. Staff accounts
                SELECT 'Staff' AS category,
                       u.user_id::text AS id,
                       u.first_name || ' ' || u.last_name AS title,
                       u.email || ' • Staff Account' AS subtitle,
                       u.account_status AS status,
                       u.created_at AS record_date,
                       '/admin/users?tab=staff' AS route
                FROM users u
                JOIN roles r ON u.role_id = r.role_id
                WHERE (LOWER(r.role_name) = 'staff' OR EXISTS (SELECT 1 FROM page_members pm WHERE pm.user_id = u.user_id AND LOWER(pm.status) = 'active'))
                  AND ((u.first_name || ' ' || u.last_name) ILIKE $1 OR u.email ILIKE $1)
                  ${dateClauseUsers}

                UNION ALL

                -- 3. Announcements
                SELECT 'Announcement' AS category,
                       p.post_id::text AS id,
                       p.title,
                       COALESCE(pg.page_name, 'Campus Page') || ' • ' || p.audience AS subtitle,
                       CASE WHEN p.is_archived THEN 'Archived' ELSE p.status END AS status,
                       COALESCE(p.published_at, p.created_at) AS record_date,
                       '/admin/content-feed?tab=announcements' AS route
                FROM posts p
                LEFT JOIN pages pg ON p.page_id = pg.page_id
                WHERE p.post_type = 'announcement'
                  AND (p.title ILIKE $1 OR p.content ILIKE $1 OR COALESCE(pg.page_name, '') ILIKE $1)
                  ${syClause} ${dateClausePosts}

                UNION ALL

                -- 4. Events
                SELECT 'Event' AS category,
                       p.post_id::text AS id,
                       p.title,
                       COALESCE(pg.page_name, 'Campus Page') || COALESCE(' • ' || ed.location, '') AS subtitle,
                       CASE WHEN p.is_archived THEN 'Archived' ELSE p.status END AS status,
                       COALESCE(ed.event_date, p.created_at) AS record_date,
                       '/admin/content-feed?tab=events' AS route
                FROM posts p
                LEFT JOIN event_details ed ON p.post_id = ed.post_id
                LEFT JOIN pages pg ON p.page_id = pg.page_id
                WHERE p.post_type = 'event'
                  AND (p.title ILIKE $1 OR p.content ILIKE $1 OR COALESCE(ed.location, '') ILIKE $1 OR COALESCE(pg.page_name, '') ILIKE $1)
                  ${syClause} ${dateClausePosts}

                UNION ALL

                -- 5. Pages
                SELECT 'Page' AS category,
                       pg.page_id::text AS id,
                       pg.page_name AS title,
                       COALESCE(pg.page_code, '') || ' • ' || INITCAP(pg.page_type) AS subtitle,
                       pg.status,
                       pg.created_at AS record_date,
                       '/admin/pages' AS route
                FROM pages pg
                WHERE (pg.page_name ILIKE $1 OR COALESCE(pg.page_code, '') ILIKE $1 OR COALESCE(pg.page_description, '') ILIKE $1)
                  ${dateClausePages}

                UNION ALL

                -- 6. Organizations
                SELECT 'Organization' AS category,
                       o.organization_id::text AS id,
                       o.organization_name AS title,
                       o.org_code || ' • ' || o.org_type AS subtitle,
                       o.status,
                       o.created_at AS record_date,
                       '/admin/pages' AS route
                FROM organizations o
                WHERE (o.organization_name ILIKE $1 OR o.org_code ILIKE $1 OR COALESCE(o.description, '') ILIKE $1)
                  ${dateClauseOrgs}

                UNION ALL

                -- 7. Pending Approvals (Posts awaiting review)
                SELECT 'Approval' AS category,
                       'post-' || p.post_id::text AS id,
                       p.title,
                       'Pending ' || INITCAP(p.post_type) || ' • ' || COALESCE(pg.page_name, 'Campus Page') AS subtitle,
                       p.moderation_status AS status,
                       p.created_at AS record_date,
                       '/admin/post-approval?tab=pending' AS route
                FROM posts p
                LEFT JOIN pages pg ON p.page_id = pg.page_id
                WHERE LOWER(p.moderation_status) IN ('pending', 'correction')
                  AND p.is_archived = FALSE
                  AND (p.title ILIKE $1 OR p.content ILIKE $1 OR COALESCE(pg.page_name, '') ILIKE $1)
                  ${syClause} ${dateClausePosts}
            ) combined_search
        `;

        const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM (${unionSql}) cnt_tbl`, params);
        const total = countRes.rows[0]?.total || 0;

        const pagedParams = [...params, limitNum, offset];
        const itemsRes = await pool.query(
            `${unionSql} ORDER BY record_date DESC NULLS LAST LIMIT $${pagedParams.length - 1} OFFSET $${pagedParams.length}`,
            pagedParams
        );

        return res.json({
            items: itemsRes.rows,
            pagination: {
                page: pageNum,
                limit: limitNum,
                total,
                totalPages: Math.max(1, Math.ceil(total / limitNum))
            }
        });
    } catch (error) {
        console.error('Admin overview search error:', error);
        return res.status(500).json({ message: 'Failed to execute administrative search.' });
    }
});

// ============================================================================
// 2. CONTENT FEED (GET / POST / PUT / PATCH / DELETE /api/admin/content-feed)
// ============================================================================
router.get('/content-feed', async (req, res) => {
    try {
        const {
            tab = 'all',
            search = '',
            category = 'all',
            college = 'all',
            status = 'all',
            academicYearId = 'all',
            eventDate = '',
            organizer = '',
            pageId = 'all',
            sort = 'newest',
            page = 1,
            limit = 10
        } = req.query;

        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const limitNum = Math.max(1, parseInt(limit, 10) || 10);
        const offset = (pageNum - 1) * limitNum;

        const params = [];
        const clauses = [];

        const normTab = String(tab).toLowerCase();
        if (normTab === 'archived') {
            clauses.push(`(p.is_archived = TRUE OR LOWER(p.status) = 'archived')`);
        } else if (normTab === 'takedown') {
            clauses.push(`(LOWER(p.status) = 'rejected' OR LOWER(p.moderation_status) = 'rejected')`);
        } else if (normTab === 'scheduled') {
            clauses.push(`p.is_archived = FALSE AND (LOWER(p.status) = 'scheduled' OR (p.published_at IS NOT NULL AND p.published_at > NOW()))`);
        } else {
            clauses.push(`p.is_archived = FALSE`);
            if (normTab === 'announcements' || normTab === 'announcement') {
                clauses.push(`p.post_type = 'announcement'`);
            } else if (normTab === 'events' || normTab === 'event') {
                clauses.push(`p.post_type = 'event'`);
            }
        }

        if (category && category !== 'all') {
            params.push(category);
            clauses.push(`LOWER(pc.category_name) = LOWER($${params.length})`);
        }

        if (college && college !== 'all') {
            params.push(college);
            clauses.push(`(LOWER(d.department_name) = LOWER($${params.length}) OR LOWER(d.department_code) = LOWER($${params.length}) OR LOWER(pg.page_name) = LOWER($${params.length}) OR d.department_id::text = $${params.length})`);
        }

        if (pageId && pageId !== 'all') {
            params.push(Number(pageId));
            clauses.push(`p.page_id = $${params.length}`);
        }

        if (status && status !== 'all') {
            params.push(status);
            clauses.push(`(LOWER(p.status) = LOWER($${params.length}) OR LOWER(p.moderation_status) = LOWER($${params.length}))`);
        }

        if (Number.isInteger(Number(academicYearId)) && Number(academicYearId) > 0) {
            params.push(Number(academicYearId));
            clauses.push(`p.academic_year_id = $${params.length}`);
        }

        if (eventDate && String(eventDate).trim()) {
            params.push(String(eventDate).trim());
            clauses.push(`(DATE(ed.event_date) = DATE($${params.length}) OR DATE(p.created_at) = DATE($${params.length}))`);
        }

        if (organizer && String(organizer).trim()) {
            params.push(`%${String(organizer).trim()}%`);
            clauses.push(`(ed.organizer_info ILIKE $${params.length} OR pg.page_name ILIKE $${params.length} OR (u.first_name || ' ' || u.last_name) ILIKE $${params.length})`);
        }

        if (search && search.trim()) {
            params.push(`%${search.trim()}%`);
            clauses.push(`(p.title ILIKE $${params.length} OR p.content ILIKE $${params.length} OR pg.page_name ILIKE $${params.length} OR COALESCE(ed.organizer_info, '') ILIKE $${params.length})`);
        }

        const whereSql = clauses.length ? clauses.join(' AND ') : '1=1';
        const orderSql = normTab === 'archived'
            ? (sort === 'oldest' ? 'COALESCE(p.archived_at, p.updated_at, p.created_at) ASC NULLS LAST, p.post_id ASC' : 'COALESCE(p.archived_at, p.updated_at, p.created_at) DESC NULLS LAST, p.post_id DESC')
            : (sort === 'oldest' ? 'p.created_at ASC' : 'p.created_at DESC');

        const countRes = await pool.query(
            `SELECT COUNT(*)::int AS total
             FROM posts p
             LEFT JOIN event_details ed ON p.post_id = ed.post_id
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             LEFT JOIN departments d ON pg.department_id = d.department_id
             LEFT JOIN post_categories pc ON p.category_id = pc.category_id
             LEFT JOIN users u ON p.creator_user_id = u.user_id
             WHERE ${whereSql}`,
            params
        );
        const total = countRes.rows[0].total;

        params.push(limitNum, offset);
        const dataRes = await pool.query(
            `SELECT p.post_id AS id,
                    p.post_type AS type,
                    p.title,
                    p.content AS description,
                    p.content AS body,
                    COALESCE(pc.category_name, 'General') AS category,
                    p.audience,
                    p.status,
                    p.moderation_status,
                    p.is_pinned,
                    p.is_archived,
                    p.is_university_wide,
                    p.archive_reason,
                    CASE WHEN pg.avatar_url LIKE 'blob:%' THEN NULL ELSE pg.avatar_url END AS page_avatar_url,
                    CASE
                        WHEN p.post_image IS NOT NULL AND p.post_image_mime IS NOT NULL
                            THEN 'data:' || p.post_image_mime || ';base64,' || REPLACE(ENCODE(p.post_image, 'base64'), E'\n', '')
                        WHEN p.image_url LIKE 'blob:%' THEN NULL
                        ELSE p.image_url
                    END AS image_url,
                    p.published_at AS scheduled_at,
                    p.expires_at,
                    p.created_at,
                    p.academic_year_id,
                    CASE WHEN ay.academic_year_id IS NOT NULL
                         THEN ay.start_year || '–' || ay.end_year || ' (' || ay.semester || ')'
                         ELSE NULL END AS academic_year_label,
                    pg.page_id,
                    COALESCE(pg.page_name, 'University Administration') AS page_name,
                    COALESCE(pg.page_name, 'University Administration') AS source_page,
                    COALESCE(d.department_name, pg.page_name, 'University-Wide') AS department_name,
                    COALESCE(d.department_code, pg.page_code, 'WMSU') AS department_code,
                    COALESCE(u.first_name || ' ' || u.last_name, 'Admin') AS author_name,
                    ed.event_date AS event_start,
                    ed.end_date AS event_end,
                    ed.location AS venue,
                    ed.location,
                    ed.geofence_mode,
                    ed.geofence_lat,
                    ed.geofence_lng,
                    ed.geofence_radius_meters,
                    ed.geofence_label,
                    COALESCE(ed.organizer_info, pg.page_name, 'University Administration') AS organizer,
                    ed.registration_deadline AS reg_deadline,
                    ed.capacity,
                    (SELECT COUNT(*)::int FROM event_registrations er WHERE er.event_post_id = p.post_id) AS registered_count,
                    (SELECT COUNT(*)::int FROM event_attendance_records ar JOIN event_registrations er2 ON ar.registration_id = er2.registration_id WHERE er2.event_post_id = p.post_id AND UPPER(ar.status) IN ('PRESENT', 'LATE')) AS attended_count
             FROM posts p
             LEFT JOIN event_details ed ON p.post_id = ed.post_id
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             LEFT JOIN departments d ON pg.department_id = d.department_id
             LEFT JOIN post_categories pc ON p.category_id = pc.category_id
             LEFT JOIN users u ON p.creator_user_id = u.user_id
             LEFT JOIN academic_years ay ON p.academic_year_id = ay.academic_year_id
             WHERE ${whereSql}
             ORDER BY ${orderSql}
             LIMIT $${params.length - 1} OFFSET $${params.length}`,
            params
        );

        const [collegesRes, yearsRes] = await Promise.all([
            pool.query(`SELECT department_name FROM departments ORDER BY department_name ASC`),
            pool.query(
                `SELECT academic_year_id AS id,
                        start_year || '–' || end_year || ' (' || semester || ')' AS label,
                        is_active,
                        status
                 FROM academic_years
                 ORDER BY is_active DESC, start_year DESC, academic_year_id DESC`
            )
        ]);

        const itemsWithImages = await attachPostImages(pool, dataRes.rows);

        return res.json({
            items: itemsWithImages,
            colleges: collegesRes.rows.map(r => r.department_name),
            academicYears: yearsRes.rows,
            pagination: {
                page: pageNum,
                currentPage: pageNum,
                limit: limitNum,
                total,
                totalRecords: total,
                totalPages: Math.max(1, Math.ceil(total / limitNum))
            }
        });
    } catch (error) {
        console.error('Content feed error:', error);
        return res.status(500).json({ message: 'Failed to load content feed.' });
    }
});

router.get('/content-feed/:id/engagement', async (req, res) => {
    try {
        const postId = Number(req.params.id);
        const [regRes, sessRes] = await Promise.all([
            pool.query(
                `SELECT er.registration_id AS id,
                        er.status AS registration_status,
                        er.registered_at,
                        u.first_name || ' ' || u.last_name AS student_name,
                        u.email,
                        COALESCE(sp.student_number, 'N/A') AS student_number,
                        COALESCE(d.department_code, 'WMSU') AS college,
                        ar.status AS attendance_status,
                        ar.checkin_time,
                        ar.check_in_method
                 FROM event_registrations er
                 JOIN users u ON er.registrant_user_id = u.user_id
                 LEFT JOIN student_profiles sp ON u.user_id = sp.user_id
                 LEFT JOIN departments d ON sp.department_id = d.department_id
                 LEFT JOIN event_attendance_records ar ON er.registration_id = ar.registration_id
                 WHERE er.event_post_id = $1
                 ORDER BY er.registered_at DESC`,
                [postId]
            ),
            pool.query(
                `SELECT session_id, status, open_time AS opened_at, close_time AS closed_at
                 FROM event_attendance_sessions
                 WHERE event_post_id = $1
                 ORDER BY open_time DESC NULLS LAST, session_id DESC LIMIT 1`,
                [postId]
            )
        ]);

        return res.json({
            registrations: regRes.rows,
            session: sessRes.rows[0] || null,
            summary: {
                totalRegistered: regRes.rowCount,
                totalAttended: regRes.rows.filter(r => ['PRESENT', 'LATE'].includes(String(r.attendance_status || '').toUpperCase())).length
            }
        });
    } catch (error) {
        console.error('Event engagement fetch error:', error);
        return res.status(500).json({ message: 'Failed to load event registration and attendance details.' });
    }
});

router.post('/content-feed', async (req, res) => {
    const client = await pool.connect();
    try {
        const {
            type = 'announcement',
            title,
            description,
            body,
            category = 'General',
            audience = 'All Campus',
            expires_at,
            event_start,
            event_end,
            venue,
            organizer,
            reg_deadline,
            capacity,
            academic_year_id
        } = req.body;

        const postType = String(type).toLowerCase() === 'event' ? 'event' : 'announcement';
        const contentText = description || body || '';
        const effectiveAudience = 'All Campus';

        if (!title || !contentText) {
            return res.status(400).json({ message: 'Title and description are required.' });
        }

        await ensureUniversityWideColumn(pool);
        const spotlight = parseSpotlightOptions(req.body);
        if (!spotlight.valid) {
            return res.status(400).json({ message: spotlight.error });
        }

        await client.query('BEGIN');

        const pageId = await getOrCreateAdminPageId(req.user.user_id);
        const activeAyId = academic_year_id ? Number(academic_year_id) : await getActiveAcademicYearId(client);
        const catRes = await client.query(
            `SELECT category_id FROM post_categories WHERE LOWER(category_name) = LOWER($1) LIMIT 1`,
            [category]
        );
        const categoryId = catRes.rows[0]?.category_id || 1;

        const postIns = await client.query(
            `INSERT INTO posts (
                page_id, creator_user_id, category_id, academic_year_id, post_type,
                title, content, audience, is_university_wide, expires_at,
                moderation_status, status, published_at
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Approved', $11, NOW())
             RETURNING *`,
            [
                pageId,
                req.user.user_id,
                categoryId,
                activeAyId,
                postType,
                title.trim(),
                contentText.trim(),
                effectiveAudience,
                spotlight.isUniversityWide,
                spotlight.expiresAt,
                postType === 'event' ? 'Upcoming' : 'Published'
            ]
        );
        const postRow = postIns.rows[0];

        if (postType === 'event') {
            let capNum = null;
            if (capacity !== undefined && capacity !== null && String(capacity).trim() !== '') {
                const parsedCap = Number(capacity);
                if (!Number.isInteger(parsedCap) || parsedCap < 1) {
                    await client.query('ROLLBACK');
                    return res.status(400).json({ message: 'Event capacity must be a positive whole number (at least 1).' });
                }
                capNum = parsedCap;
            }
            await ensureAttendanceSchema(pool);
            const geoValidation = validateEventGeofenceInput(req.body);
            if (!geoValidation.valid) {
                await client.query('ROLLBACK');
                return res.status(400).json({ message: geoValidation.message });
            }
            const geoVal = geoValidation.value;
            await client.query(
                `INSERT INTO event_details (
                    post_id, event_date, end_date, location, organizer_info, capacity, registration_deadline,
                    geofence_mode, geofence_lat, geofence_lng, geofence_radius_meters, geofence_label
                 ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
                [
                    postRow.post_id,
                    event_start || new Date().toISOString(),
                    event_end || null,
                    venue || 'University Campus',
                    organizer || null,
                    capNum,
                    reg_deadline || null,
                    geoVal.geofence_mode,
                    geoVal.geofence_lat,
                    geoVal.geofence_lng,
                    geoVal.geofence_radius_meters,
                    geoVal.geofence_label
                ]
            );
        }

        await client.query('COMMIT');

        try {
            await notifyPublishedPost(pool, {
                post: postRow,
                actorUserId: req.user.user_id
            });
        } catch (notifyErr) {
            console.warn('Admin create content notify warning:', notifyErr.message);
        }

        try {
            await logAudit(req, {
                action: `Admin Created ${postType}`,
                module: 'posts',
                targetType: postType,
                targetId: postRow.post_id,
                details: { title, academic_year_id: activeAyId, is_university_wide: spotlight.isUniversityWide }
            });
        } catch (auditErr) {
            console.warn('Admin create content audit warning:', auditErr.message);
        }

        return res.status(201).json({
            message: spotlight.isUniversityWide ? 'Published to University-Wide Spotlight.' : 'Post created successfully.',
            item: postRow
        });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Admin create content error:', error);
        return res.status(500).json({ message: 'Failed to create content.' });
    } finally {
        client.release();
    }
});

router.put('/content-feed/:id', async (req, res) => {
    const client = await pool.connect();
    try {
        const postId = Number(req.params.id);
        const {
            title,
            description,
            body,
            category,
            audience,
            expires_at,
            expires_at_reason,
            reason,
            event_start,
            event_end,
            venue,
            organizer,
            reg_deadline,
            capacity
        } = req.body;

        await client.query('BEGIN');

        const existingPostRes = await client.query(
            `SELECT post_id, post_type, title, page_id, creator_user_id, is_university_wide, expires_at, moderation_status
             FROM posts
             WHERE post_id = $1
             LIMIT 1`,
            [postId]
        );
        if (existingPostRes.rowCount === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Post not found.' });
        }
        const existingPost = existingPostRes.rows[0];

        let categoryId = null;
        if (category) {
            const catRes = await client.query(
                `SELECT category_id FROM post_categories WHERE LOWER(category_name) = LOWER($1) LIMIT 1`,
                [category]
            );
            categoryId = catRes.rows[0]?.category_id || null;
        }

        const hasExpiresAt = Object.prototype.hasOwnProperty.call(req.body, 'expires_at');
        let shouldUpdateExpiresAt = hasExpiresAt;
        let normalizedExpiresAt = hasExpiresAt ? (expires_at || null) : null;
        let spotlightExpiryEval = { valid: true, changed: false, previousExpiresAt: null, nextExpiresAt: null, reason: '' };

        if (existingPost.is_university_wide && hasExpiresAt) {
            spotlightExpiryEval = evaluateSpotlightExpirationChange({
                isUniversityWide: true,
                currentExpiresAt: existingPost.expires_at,
                incomingExpiresAt: expires_at,
                reason: expires_at_reason !== undefined ? expires_at_reason : reason
            });
            if (!spotlightExpiryEval.valid) {
                await client.query('ROLLBACK');
                return res.status(400).json({ message: spotlightExpiryEval.error });
            }
            shouldUpdateExpiresAt = spotlightExpiryEval.changed;
            normalizedExpiresAt = spotlightExpiryEval.changed ? spotlightExpiryEval.nextExpiresAt : null;
        }

        const postUpd = await client.query(
            `UPDATE posts
             SET title = COALESCE($1, title),
                 content = COALESCE($2, content),
                 category_id = COALESCE($3, category_id),
                 audience = COALESCE($4, audience),
                 expires_at = CASE WHEN $5::boolean THEN $6::timestamptz ELSE expires_at END,
                 updated_at = NOW()
             WHERE post_id = $7
             RETURNING *`,
            [title || null, description || body || null, categoryId, audience || null, shouldUpdateExpiresAt, normalizedExpiresAt, postId]
        );

        if (postUpd.rows[0]?.post_type === 'event') {
            let capNum = null;
            if (capacity !== undefined && capacity !== null && String(capacity).trim() !== '') {
                const parsedCap = Number(capacity);
                if (!Number.isInteger(parsedCap) || parsedCap < 1) {
                    await client.query('ROLLBACK');
                    return res.status(400).json({ message: 'Event capacity must be a positive whole number (at least 1).' });
                }
                capNum = parsedCap;
            }
            const hasGeofenceField = [
                'geofence_mode', 'geofenceMode',
                'geofence_lat', 'geofenceLat',
                'geofence_lng', 'geofenceLng',
                'geofence_radius_meters', 'geofenceRadiusMeters',
                'geofence_label', 'geofenceLabel'
            ].some((k) => Object.prototype.hasOwnProperty.call(req.body || {}, k));
            let geoVal = null;
            if (hasGeofenceField) {
                await ensureAttendanceSchema(pool);
                const geoValidation = validateEventGeofenceInput(req.body);
                if (!geoValidation.valid) {
                    await client.query('ROLLBACK');
                    return res.status(400).json({ message: geoValidation.message });
                }
                geoVal = geoValidation.value;
            }
            await client.query(
                `UPDATE event_details
                 SET event_date = COALESCE($1, event_date),
                     end_date = COALESCE($2, end_date),
                     location = COALESCE($3, location),
                     organizer_info = COALESCE($4, organizer_info),
                     capacity = COALESCE($5, capacity),
                     registration_deadline = COALESCE($6, registration_deadline),
                     geofence_mode = CASE WHEN $8::boolean THEN $9 ELSE geofence_mode END,
                     geofence_lat = CASE WHEN $8::boolean THEN $10 ELSE geofence_lat END,
                     geofence_lng = CASE WHEN $8::boolean THEN $11 ELSE geofence_lng END,
                     geofence_radius_meters = CASE WHEN $8::boolean THEN $12 ELSE geofence_radius_meters END,
                     geofence_label = CASE WHEN $8::boolean THEN $13 ELSE geofence_label END
                 WHERE post_id = $7`,
                [
                    event_start || null,
                    event_end || null,
                    venue || null,
                    organizer || null,
                    capNum,
                    reg_deadline || null,
                    postId,
                    hasGeofenceField,
                    geoVal ? geoVal.geofence_mode : null,
                    geoVal ? geoVal.geofence_lat : null,
                    geoVal ? geoVal.geofence_lng : null,
                    geoVal ? geoVal.geofence_radius_meters : null,
                    geoVal ? geoVal.geofence_label : null
                ]
            );
        }

        await client.query('COMMIT');

        const updatedPost = postUpd.rows[0];
        if (updatedPost?.post_type === 'event' && String(updatedPost?.moderation_status || '').toLowerCase() === 'approved') {
            await notifyEventUpdated(pool, {
                postId,
                title: updatedPost.title,
                pageId: updatedPost.page_id,
                actorUserId: req.user.user_id
            });
        }

        if (spotlightExpiryEval.changed && updatedPost) {
            await notifySpotlightExpirationChanged(pool, {
                creatorUserId: updatedPost.creator_user_id,
                actorUserId: req.user.user_id,
                pageId: updatedPost.page_id,
                postId,
                postType: updatedPost.post_type,
                title: updatedPost.title,
                previousExpiresAt: spotlightExpiryEval.previousExpiresAt,
                newExpiresAt: spotlightExpiryEval.nextExpiresAt,
                reason: spotlightExpiryEval.reason,
                duringApproval: false
            });
        }

        await logAudit(req, {
            action: spotlightExpiryEval.changed ? 'Admin Adjusted Spotlight Expiration' : 'Admin Edited Post',
            module: 'posts',
            targetType: 'post',
            targetId: postId,
            details: {
                title: updatedPost?.title,
                ...(spotlightExpiryEval.changed ? {
                    previous_expires_at: spotlightExpiryEval.previousExpiresAt,
                    new_expires_at: spotlightExpiryEval.nextExpiresAt,
                    reason: spotlightExpiryEval.reason
                } : {})
            }
        });

        return res.json({
            message: spotlightExpiryEval.changed
                ? 'Content updated and staff notified of the new spotlight expiration.'
                : 'Content updated successfully.',
            item: updatedPost
        });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Admin update content error:', error);
        return res.status(500).json({ message: 'Failed to update content.' });
    } finally {
        client.release();
    }
});

const handleContentStatus = async (req, res) => {
    try {
        const postId = Number(req.params.id);
        const { status, action, reason } = req.body;
        const targetAction = String(action || status || '').toLowerCase();
        const trimmedReason = reason ? String(reason).trim() : '';

        if ((targetAction === 'archive' || targetAction === 'archived' || targetAction === 'takedown' || targetAction === 'rejected') && !trimmedReason) {
            return res.status(400).json({ message: 'A reason is required when archiving or taking down a post.' });
        }

        let affectedPost = null;

        if (targetAction === 'archive' || targetAction === 'archived') {
            const upd = await pool.query(
                `UPDATE posts
                 SET previous_status = CASE WHEN status != 'Archived' THEN status ELSE previous_status END,
                     is_archived = TRUE,
                     is_pinned = FALSE,
                     pinned_at = NULL,
                     pinned_by = NULL,
                     status = 'Archived',
                     archived_at = NOW(),
                     archived_by = $1,
                     archive_reason = $2,
                     updated_at = NOW()
                 WHERE post_id = $3
                 RETURNING *`,
                [req.user.user_id, trimmedReason || 'Administrative Archive', postId]
            );
            affectedPost = upd.rows[0];
            if (affectedPost) {
                await pool.query(`UPDATE pages SET pinned_post_id = NULL WHERE pinned_post_id = $1`, [postId]).catch(() => {});
            }
        } else if (targetAction === 'takedown' || targetAction === 'rejected') {
            const upd = await pool.query(
                `UPDATE posts
                 SET previous_status = CASE WHEN status != 'Archived' THEN status ELSE previous_status END,
                     is_archived = TRUE,
                     is_pinned = FALSE,
                     pinned_at = NULL,
                     pinned_by = NULL,
                     status = 'Archived',
                     moderation_status = 'Rejected',
                     archived_at = NOW(),
                     archived_by = $1,
                     archive_reason = COALESCE($2, archive_reason, 'Rule violation takedown'),
                     updated_at = NOW()
                 WHERE post_id = $3
                 RETURNING *`,
                [req.user.user_id, trimmedReason || 'Administrative Takedown', postId]
            );
            affectedPost = upd.rows[0];
            if (affectedPost) {
                await pool.query(`UPDATE pages SET pinned_post_id = NULL WHERE pinned_post_id = $1`, [postId]).catch(() => {});
                await pool.query(
                    `INSERT INTO post_moderation_logs (post_id, reviewer_user_id, decision, reason)
                     VALUES ($1, $2, 'reject', $3)`,
                    [postId, req.user.user_id, trimmedReason || 'Administrative Takedown']
                );
            }
        } else if (targetAction === 'restore' || targetAction === 'published') {
            const upd = await pool.query(
                `UPDATE posts
                 SET is_archived = FALSE,
                     status = COALESCE(NULLIF(previous_status, 'Archived'), CASE WHEN post_type = 'event' THEN 'Upcoming' ELSE 'Published' END),
                     moderation_status = 'Approved',
                     archived_at = NULL,
                     archived_by = NULL,
                     updated_at = NOW()
                 WHERE post_id = $1
                 RETURNING *`,
                [postId]
            );
            affectedPost = upd.rows[0];
        } else {
            const newStatus = status || 'Published';
            const upd = await pool.query(
                `UPDATE posts SET status = $1, is_archived = FALSE, updated_at = NOW() WHERE post_id = $2 RETURNING *`,
                [newStatus, postId]
            );
            affectedPost = upd.rows[0];
        }

        if (!affectedPost) {
            return res.status(404).json({ message: 'Post not found.' });
        }

        let pageName = 'University Administration';
        if (affectedPost.page_id) {
            const pgRes = await pool.query(`SELECT page_name FROM pages WHERE page_id = $1 LIMIT 1`, [affectedPost.page_id]);
            if (pgRes.rows[0]?.page_name) {
                pageName = pgRes.rows[0].page_name;
            }
        }

        const isArchiveOrTakedown = ['archive', 'archived', 'takedown', 'rejected'].includes(targetAction);
        if (isArchiveOrTakedown) {
            if (affectedPost.post_type === 'event') {
                await notifyEventUpdated(pool, {
                    postId,
                    title: affectedPost.title,
                    pageId: affectedPost.page_id,
                    actorUserId: req.user.user_id,
                    isCancelled: true,
                    changeReason: trimmedReason || undefined
                });
            }

            await notifyPostArchivedOrDeleted(pool, {
                creatorUserId: affectedPost.creator_user_id,
                actorUserId: req.user.user_id,
                pageId: affectedPost.page_id,
                postId,
                postType: affectedPost.post_type,
                title: affectedPost.title,
                action: 'archived',
                reason: trimmedReason || 'Archived by administrator'
            });
        } else if (affectedPost.post_type === 'event' && targetAction === 'cancelled') {
            await notifyEventUpdated(pool, {
                postId,
                title: affectedPost.title,
                pageId: affectedPost.page_id,
                actorUserId: req.user.user_id,
                isCancelled: true,
                changeReason: trimmedReason || undefined
            });
        } else if (targetAction === 'restore' || targetAction === 'published') {
            await notifyPublishedPost(pool, {
                post: affectedPost,
                actorUserId: req.user.user_id
            });
        }

        const auditActionLabel = isArchiveOrTakedown
            ? 'Archived Post'
            : (targetAction === 'restore' || targetAction === 'published')
                ? 'Restored Archived Post'
                : `Updated Post Status (${targetAction || status})`;

        await logAudit(req, {
            action: auditActionLabel,
            module: 'posts',
            targetType: affectedPost.post_type || 'post',
            targetId: postId,
            details: {
                title: affectedPost.title,
                post_type: affectedPost.post_type,
                page_name: pageName,
                action: targetAction || status,
                reason: trimmedReason || null
            }
        });

        return res.json({
            message: isArchiveOrTakedown
                ? 'Post archived, logged in Audit Logs, and creator notified.'
                : 'Content status updated successfully.'
        });
    } catch (error) {
        console.error('Content status error:', error);
        return res.status(500).json({ message: 'Failed to update content status.' });
    }
};
router.patch('/content-feed/:id/status', handleContentStatus);
router.put('/content-feed/:id/status', handleContentStatus);
router.post('/content-feed/:id/status', handleContentStatus);

router.delete('/content-feed/:id', async (req, res) => {
    const client = await pool.connect();
    try {
        const postId = Number(req.params.id);
        const rawReason = req.body?.reason || req.query?.reason || '';
        const trimmedReason = String(rawReason).trim();

        await client.query('BEGIN');
        const check = await client.query(
            `SELECT p.post_id,
                    p.title,
                    p.post_type,
                    p.page_id,
                    p.creator_user_id,
                    p.is_archived,
                    p.archive_reason,
                    COALESCE(pg.page_name, 'University Administration') AS page_name
             FROM posts p
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             WHERE p.post_id = $1
             LIMIT 1`,
            [postId]
        );
        if (check.rowCount === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Post not found.' });
        }

        const deletedPost = check.rows[0];
        if (!deletedPost.is_archived) {
            await client.query('ROLLBACK');
            return res.status(400).json({
                message: 'Posts must be archived first before they can be permanently deleted from Audit Logs or Archives.'
            });
        }

        const finalReason = trimmedReason || deletedPost.archive_reason || 'Permanently deleted from system archives by administrator';

        // Preserve earlier archive notifications instead of losing them to ON DELETE CASCADE
        await client.query(`UPDATE notifications SET post_id = NULL WHERE post_id = $1`, [postId]);
        await client.query(`DELETE FROM posts WHERE post_id = $1`, [postId]);
        await client.query('COMMIT');

        await notifyPostArchivedOrDeleted(pool, {
            creatorUserId: deletedPost.creator_user_id,
            actorUserId: req.user.user_id,
            pageId: deletedPost.page_id,
            postId: null,
            postType: deletedPost.post_type,
            title: deletedPost.title,
            action: 'deleted',
            reason: finalReason
        });

        await logAudit(req, {
            action: 'Permanently Deleted Archived Post',
            module: 'posts',
            targetType: deletedPost.post_type || 'post',
            targetId: postId,
            details: {
                title: deletedPost.title,
                post_type: deletedPost.post_type,
                page_name: deletedPost.page_name,
                archive_reason: deletedPost.archive_reason || null,
                reason: finalReason
            }
        });

        return res.json({ message: 'Archived post permanently deleted and creator notified.' });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Delete content error:', error);
        return res.status(500).json({ message: 'Failed to delete content.' });
    } finally {
        client.release();
    }
});

// ============================================================================
// 3. USER MANAGEMENT, STUDENT VERIFICATION & STAFF ACCESS
// ============================================================================
router.get('/users', async (req, res) => {
    try {
        const {
            tab = 'all',
            search = '',
            role = 'all',
            status = 'all',
            college = 'all',
            sort = 'newest',
            page = 1,
            limit = 10
        } = req.query;

        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const limitNum = Math.max(1, parseInt(limit, 10) || 10);
        const offset = (pageNum - 1) * limitNum;

        const [collegesRes, programsRes] = await Promise.all([
            pool.query(
                `SELECT department_id AS id, department_name AS name, department_code AS code
                 FROM departments
                 WHERE LOWER(status) = 'active'
                 ORDER BY department_name ASC`
            ),
            pool.query(
                `SELECT program_id AS id, program_name AS name, department_id
                 FROM programs
                 WHERE LOWER(status) = 'active'
                 ORDER BY program_name ASC`
            )
        ]);

        const [summaryRes, pendingVerifRes, staffCountRes] = await Promise.all([
            pool.query(
                `SELECT
                    COUNT(*)::int AS total_users,
                    COUNT(*) FILTER (WHERE LOWER(u.account_status) = 'active')::int AS active_users,
                    COUNT(*) FILTER (WHERE LOWER(r.role_name) = 'student')::int AS total_students,
                    COUNT(*) FILTER (WHERE LOWER(u.account_status) = 'suspended')::int AS suspended_users
                 FROM users u
                 JOIN roles r ON u.role_id = r.role_id`
            ),
            pool.query(
                `SELECT COUNT(*)::int AS pending_verifications
                 FROM student_profiles sp
                 WHERE LOWER(sp.verification_status) = 'pending'`
            ),
            pool.query(
                `SELECT (
                    (SELECT COUNT(*)::int FROM page_members pm WHERE LOWER(pm.status) = 'active') +
                    (SELECT COUNT(*)::int FROM users u JOIN roles r ON u.role_id = r.role_id
                     WHERE LOWER(r.role_name) = 'staff'
                       AND NOT EXISTS (SELECT 1 FROM page_members pm WHERE pm.user_id = u.user_id AND LOWER(pm.status) = 'active'))
                 )::int AS staff_count`
            )
        ]);

        const summary = {
            totalUsers: summaryRes.rows[0]?.total_users || 0,
            activeUsers: summaryRes.rows[0]?.active_users || 0,
            totalStudents: summaryRes.rows[0]?.total_students || 0,
            suspendedUsers: summaryRes.rows[0]?.suspended_users || 0,
            pendingVerifications: pendingVerifRes.rows[0]?.pending_verifications || 0,
            staffCount: staffCountRes.rows[0]?.staff_count || 0
        };

        if (tab === 'verification') {
            const params = [];
            const clauses = [];

            const normStatus = String(status || 'all').trim().toLowerCase();
            if (normStatus === 'correction') {
                clauses.push(`LOWER(sp.verification_status) = 'pending' AND COALESCE(TRIM(sp.verification_remarks), '') != ''`);
            } else if (normStatus && normStatus !== 'all') {
                params.push(normStatus);
                clauses.push(`LOWER(sp.verification_status) = LOWER($${params.length})`);
            } else {
                // Default Verification Queue excludes already-verified students
                clauses.push(`LOWER(COALESCE(sp.verification_status, 'pending')) != 'verified'`);
            }
            if (college && college !== 'all') {
                params.push(college);
                clauses.push(`(LOWER(d.department_name) = LOWER($${params.length}) OR LOWER(d.department_code) = LOWER($${params.length}) OR d.department_id::text = $${params.length})`);
            }
            if (search && search.trim()) {
                params.push(`%${search.trim()}%`);
                clauses.push(`(u.first_name ILIKE $${params.length} OR u.last_name ILIKE $${params.length} OR sp.student_number ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
            }

            const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
            const countRes = await pool.query(
                `SELECT COUNT(*)::int AS total
                 FROM student_profiles sp
                 JOIN users u ON sp.user_id = u.user_id
                 LEFT JOIN departments d ON sp.department_id = d.department_id
                 ${whereSql}`,
                params
            );
            const total = countRes.rows[0].total;

            params.push(limitNum, offset);
            const rowsRes = await pool.query(
                `SELECT u.user_id AS id,
                        u.first_name,
                        u.last_name,
                        u.first_name || ' ' || u.last_name AS full_name,
                        u.email,
                        sp.student_number AS student_id,
                        d.department_name AS college,
                        d.department_code AS college_code,
                        pr.program_name AS program,
                        sp.year_level,
                        (sp.cor_image IS NOT NULL) AS has_cor_image,
                        (sp.student_id_image IS NOT NULL) AS has_student_id_image,
                        (sp.student_id_back_image IS NOT NULL) AS has_student_id_back_image,
                        CASE WHEN sp.cor_image IS NOT NULL
                             THEN 'data:' || COALESCE(sp.cor_mime_type, 'image/jpeg') || ';base64,' || REPLACE(encode(sp.cor_image, 'base64'), E'\n', '')
                             ELSE NULL END AS cor_image_data,
                        CASE WHEN sp.student_id_image IS NOT NULL
                             THEN 'data:' || COALESCE(sp.student_id_mime_type, 'image/jpeg') || ';base64,' || REPLACE(encode(sp.student_id_image, 'base64'), E'\n', '')
                             ELSE NULL END AS student_id_image_data,
                        CASE WHEN sp.student_id_back_image IS NOT NULL
                             THEN 'data:' || COALESCE(sp.student_id_back_mime_type, 'image/jpeg') || ';base64,' || REPLACE(encode(sp.student_id_back_image, 'base64'), E'\n', '')
                             ELSE NULL END AS student_id_back_image_data,
                        sp.verification_status,
                        sp.verification_status AS status,
                        u.account_status,
                        sp.verification_remarks,
                        sp.verified_at,
                        u.created_at
                 FROM student_profiles sp
                 JOIN users u ON sp.user_id = u.user_id
                 LEFT JOIN departments d ON sp.department_id = d.department_id
                 LEFT JOIN programs pr ON sp.program_id = pr.program_id
                 ${whereSql}
                 ORDER BY ${sort === 'oldest' ? 'u.created_at ASC' : 'u.created_at DESC'}
                 LIMIT $${params.length - 1} OFFSET $${params.length}`,
                params
            );

            return res.json({
                verifications: rowsRes.rows,
                colleges: collegesRes.rows,
                summary,
                pagination: {
                    page: pageNum,
                    currentPage: pageNum,
                    limit: limitNum,
                    total,
                    totalRecords: total,
                    totalPages: Math.max(1, Math.ceil(total / limitNum))
                }
            });
        }

        if (tab === 'staff') {
            const staffParams = [];
            let searchClausePm = '';
            let searchClauseUnassigned = '';

            if (search && search.trim()) {
                staffParams.push(`%${search.trim()}%`);
                searchClausePm = `AND (u.first_name ILIKE $1 OR u.last_name ILIKE $1 OR u.email ILIKE $1 OR pg.page_name ILIKE $1)`;
                searchClauseUnassigned = `AND (u.first_name ILIKE $1 OR u.last_name ILIKE $1 OR u.email ILIKE $1)`;
            }

            const unionSql = `
                SELECT pm.page_member_id::text AS id,
                       pm.user_id,
                       pm.page_id,
                       pm.role_on_page AS role_scope,
                       pm.status,
                       pm.assigned_at,
                       u.first_name,
                       u.last_name,
                       u.first_name || ' ' || u.last_name AS full_name,
                       u.email,
                       pg.page_name
                FROM page_members pm
                JOIN users u ON pm.user_id = u.user_id
                JOIN pages pg ON pm.page_id = pg.page_id
                WHERE LOWER(pm.status) = 'active'
                ${searchClausePm}
                UNION ALL
                SELECT 'user-' || u.user_id::text AS id,
                       u.user_id,
                       NULL::int AS page_id,
                       'Staff (Unassigned)' AS role_scope,
                       u.account_status AS status,
                       COALESCE(u.updated_at, u.created_at) AS assigned_at,
                       u.first_name,
                       u.last_name,
                       u.first_name || ' ' || u.last_name AS full_name,
                       u.email,
                       NULL::text AS page_name
                FROM users u
                JOIN roles r ON u.role_id = r.role_id
                WHERE LOWER(r.role_name) = 'staff'
                  AND LOWER(u.account_status) = 'active'
                  AND NOT EXISTS (
                      SELECT 1 FROM page_members pm2
                      WHERE pm2.user_id = u.user_id AND LOWER(pm2.status) = 'active'
                  )
                ${searchClauseUnassigned}
            `;

            const countStaffRes = await pool.query(
                `SELECT COUNT(*)::int AS total FROM (${unionSql}) AS combined_staff`,
                staffParams
            );
            const totalStaff = countStaffRes.rows[0].total;

            staffParams.push(limitNum, offset);
            const [staffRes, eligibleRes, pagesRes] = await Promise.all([
                pool.query(
                    `SELECT * FROM (${unionSql}) AS combined_staff
                     ORDER BY assigned_at DESC NULLS LAST
                     LIMIT $${staffParams.length - 1} OFFSET $${staffParams.length}`,
                    staffParams
                ),
                pool.query(
                    `SELECT u.user_id AS id,
                            u.first_name,
                            u.last_name,
                            u.first_name || ' ' || u.last_name AS full_name,
                            u.email,
                            r.role_name,
                            sp.student_number AS student_id
                     FROM users u
                     JOIN roles r ON u.role_id = r.role_id
                     LEFT JOIN student_profiles sp ON u.user_id = sp.user_id
                     WHERE LOWER(u.account_status) = 'active'
                     ORDER BY u.first_name ASC`
                ),
                pool.query(
                    `SELECT page_id AS id, page_name AS name FROM pages ORDER BY page_name ASC`
                )
            ]);

            return res.json({
                staff: staffRes.rows,
                eligibleUsers: eligibleRes.rows,
                availablePages: pagesRes.rows,
                colleges: collegesRes.rows,
                summary,
                pagination: {
                    page: pageNum,
                    currentPage: pageNum,
                    limit: limitNum,
                    total: totalStaff,
                    totalRecords: totalStaff,
                    totalPages: Math.max(1, Math.ceil(totalStaff / limitNum))
                }
            });
        }

        // Default: tab === 'all'
        const params = [];
        const clauses = [];

        if (role && role !== 'all') {
            params.push(role);
            clauses.push(`LOWER(r.role_name) = LOWER($${params.length})`);
        }
        if (status && status !== 'all') {
            params.push(status);
            clauses.push(`(LOWER(u.account_status) = LOWER($${params.length}) OR LOWER(sp.verification_status) = LOWER($${params.length}))`);
        }
        if (college && college !== 'all') {
            params.push(college);
            clauses.push(`(LOWER(d.department_name) = LOWER($${params.length}) OR LOWER(d.department_code) = LOWER($${params.length}) OR d.department_id::text = $${params.length})`);
        }
        if (search && search.trim()) {
            params.push(`%${search.trim()}%`);
            clauses.push(`(u.first_name ILIKE $${params.length} OR u.last_name ILIKE $${params.length} OR u.email ILIKE $${params.length} OR sp.student_number ILIKE $${params.length})`);
        }

        const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
        const orderSql = sort === 'oldest' ? 'u.created_at ASC' : 'u.created_at DESC';

        const countRes = await pool.query(
            `SELECT COUNT(*)::int AS total
             FROM users u
             JOIN roles r ON u.role_id = r.role_id
             LEFT JOIN student_profiles sp ON u.user_id = sp.user_id
             LEFT JOIN departments d ON sp.department_id = d.department_id
             ${whereSql}`,
            params
        );
        const total = countRes.rows[0].total;

        params.push(limitNum, offset);
        const usersRes = await pool.query(
            `SELECT u.user_id AS id,
                    u.user_id,
                    u.first_name,
                    u.last_name,
                    u.first_name || ' ' || u.last_name AS full_name,
                    u.email,
                    u.account_status AS status,
                    u.account_status,
                    u.is_email_verified,
                    u.created_at,
                    r.role_id,
                    r.role_name AS role,
                    sp.student_number AS student_id,
                    sp.year_level,
                    sp.verification_status,
                    (sp.cor_image IS NOT NULL) AS has_cor_image,
                    (sp.student_id_image IS NOT NULL) AS has_student_id_image,
                    (sp.student_id_back_image IS NOT NULL) AS has_student_id_back_image,
                    CASE WHEN sp.cor_image IS NOT NULL
                         THEN 'data:' || COALESCE(sp.cor_mime_type, 'image/jpeg') || ';base64,' || encode(sp.cor_image, 'base64')
                         ELSE NULL END AS cor_image_data,
                    CASE WHEN sp.student_id_image IS NOT NULL
                         THEN 'data:' || COALESCE(sp.student_id_mime_type, 'image/jpeg') || ';base64,' || encode(sp.student_id_image, 'base64')
                         ELSE NULL END AS student_id_image_data,
                    CASE WHEN sp.student_id_back_image IS NOT NULL
                         THEN 'data:' || COALESCE(sp.student_id_back_mime_type, 'image/jpeg') || ';base64,' || encode(sp.student_id_back_image, 'base64')
                         ELSE NULL END AS student_id_back_image_data,
                    d.department_name AS college,
                    d.department_code AS college_code,
                    pr.program_name AS program
             FROM users u
             JOIN roles r ON u.role_id = r.role_id
             LEFT JOIN student_profiles sp ON u.user_id = sp.user_id
             LEFT JOIN departments d ON sp.department_id = d.department_id
             LEFT JOIN programs pr ON sp.program_id = pr.program_id
             ${whereSql}
             ORDER BY ${orderSql}
             LIMIT $${params.length - 1} OFFSET $${params.length}`,
            params
        );

        return res.json({
            users: usersRes.rows,
            colleges: collegesRes.rows,
            programs: programsRes.rows,
            summary,
            pagination: {
                page: pageNum,
                currentPage: pageNum,
                limit: limitNum,
                total,
                totalRecords: total,
                totalPages: Math.max(1, Math.ceil(total / limitNum))
            }
        });
    } catch (error) {
        console.error('Admin users error:', error);
        return res.status(500).json({ message: 'Failed to fetch user management records.' });
    }
});

const handleVerifyStudent = async (req, res) => {
    try {
        const targetUserId = Number(req.params.id);
        const { decision, status, reason, remarks } = req.body;
        const normalizedDecision = String(decision || status || 'Verified').toLowerCase();

        let finalVerifStatus = 'Verified';
        if (normalizedDecision.startsWith('reject')) {
            finalVerifStatus = 'Rejected';
        } else if (normalizedDecision.includes('correction') || normalizedDecision === 'pending') {
            finalVerifStatus = 'Pending';
        }

        // Prevent rejecting or returning an already-verified student; admins should suspend the account instead
        const existingSpRes = await pool.query(
            `SELECT verification_status FROM student_profiles WHERE user_id = $1 LIMIT 1`,
            [targetUserId]
        );
        const currentVerifStatus = String(existingSpRes.rows[0]?.verification_status || '').trim().toLowerCase();
        if (currentVerifStatus === 'verified' && finalVerifStatus !== 'Verified') {
            return res.status(400).json({
                message: 'This student is already verified and cannot be rejected or returned for correction. Suspend the account instead if needed.'
            });
        }

        const activeAcademicYearId =
            finalVerifStatus === 'Verified' ? await getActiveAcademicYearId(pool) : null;

        await pool.query(
            `UPDATE student_profiles
             SET verification_status = $1,
                 verified_by = $2,
                 verified_at = NOW(),
                 verification_remarks = $3,
                 verified_academic_year_id = COALESCE($5::int, verified_academic_year_id),
                 updated_at = NOW()
             WHERE user_id = $4`,
            [finalVerifStatus, req.user.user_id, reason || remarks || null, targetUserId, activeAcademicYearId]
        );

        if (finalVerifStatus === 'Verified') {
            await pool.query(
                `UPDATE users SET account_status = 'Active', is_email_verified = TRUE, updated_at = NOW() WHERE user_id = $1`,
                [targetUserId]
            );
        } else {
            await pool.query(
                `UPDATE users
                 SET account_status = 'Pending', updated_at = NOW()
                 WHERE user_id = $1 AND account_status NOT IN ('Suspended', 'Archived')`,
                [targetUserId]
            );
        }

        const notifTitle =
            finalVerifStatus === 'Verified'
                ? 'Student Verification Approved'
                : finalVerifStatus === 'Rejected'
                ? 'Student Verification Rejected'
                : 'Student Verification Requires Correction';
        const notifMsg =
            finalVerifStatus === 'Verified'
                ? 'Your student profile has been verified by the administration.'
                : `Your student verification status was updated: ${reason || remarks || 'Please re-check your uploaded COR and Student ID documents.'}`;

        const globalNotifSettings = await getGlobalNotificationSettings(pool);
        if (globalNotifSettings.enable_in_app_notifications) {
            await pool.query(
                `INSERT INTO notifications (recipient_user_id, actor_user_id, notification_scope, type, title, message)
                 VALUES ($1, $2, 'student', 'verification', $3, $4)`,
                [targetUserId, req.user.user_id, notifTitle, notifMsg]
            );
        }

        // Best-effort Gmail notification (non-blocking so verification responds immediately)
        Promise.all([
            pool.query(`SELECT email, first_name FROM users WHERE user_id = $1 LIMIT 1`, [targetUserId]),
            pool.query(`SELECT setting_value FROM system_settings WHERE setting_key = 'notify_student_verification' LIMIT 1`)
        ])
            .then(([studentInfoRes, notifySettingRes]) => {
                const notifyEnabled =
                    notifySettingRes.rows.length === 0
                        ? true
                        : parseRequireStudentVerification(notifySettingRes.rows[0].setting_value);
                if (notifyEnabled && studentInfoRes.rows.length > 0) {
                    const targetStudent = studentInfoRes.rows[0];
                    const emailDecision =
                        finalVerifStatus === 'Pending' && normalizedDecision.includes('correction')
                            ? 'Correction'
                            : finalVerifStatus;
                    return sendStudentVerificationDecisionEmail({
                        toEmail: targetStudent.email,
                        firstName: targetStudent.first_name,
                        decisionStatus: emailDecision,
                        remarks: reason || remarks || null,
                        portalUrl: process.env.CLIENT_URL || 'http://localhost:5173'
                    });
                }
                return null;
            })
            .catch((emailNotifyErr) => {
                console.warn('Non-fatal error sending verification decision email:', emailNotifyErr.message);
            });

        await logAudit(req, {
            action: `Student Verification ${finalVerifStatus}`,
            module: 'users',
            targetType: 'user',
            targetId: targetUserId,
            details: { status: finalVerifStatus, reason: reason || remarks }
        });

        return res.json({ message: `Student verification marked as ${finalVerifStatus}.`, status: finalVerifStatus });
    } catch (error) {
        console.error('Verify student error:', error);
        return res.status(500).json({ message: 'Failed to verify student.' });
    }
};
router.post('/users/:id/verify', handleVerifyStudent);
router.put('/users/:id/verify', handleVerifyStudent);
router.patch('/users/:id/verify', handleVerifyStudent);

const handleUserAccountStatus = async (req, res) => {
    try {
        const targetUserId = Number(req.params.id);
        const { status, action, role, reason } = req.body;

        if (targetUserId === req.user.user_id && String(status || action || '').toLowerCase() === 'suspended') {
            return res.status(400).json({ message: 'You cannot suspend your own administrator account.' });
        }

        const norm = String(status || action || 'Active').toLowerCase();
        let nextAccountStatus = 'Active';
        if (norm.includes('suspend') || norm.includes('deactivate')) nextAccountStatus = 'Suspended';
        else if (norm.includes('archive')) nextAccountStatus = 'Archived';
        else if (norm.includes('pend')) nextAccountStatus = 'Pending';

        const prevUserRes = await pool.query(
            `SELECT u.email, u.first_name, u.account_status, r.role_name
             FROM users u
             LEFT JOIN roles r ON u.role_id = r.role_id
             WHERE u.user_id = $1 LIMIT 1`,
            [targetUserId]
        );
        const prevUser = prevUserRes.rows[0] || null;

        await pool.query(
            `UPDATE users
             SET account_status = $1,
                 token_version = COALESCE(token_version, 1) + 1,
                 updated_at = NOW()
             WHERE user_id = $2`,
            [nextAccountStatus, targetUserId]
        );

        if (role && ['student', 'staff', 'admin'].includes(String(role).toLowerCase())) {
            const nextRoleLower = String(role).toLowerCase();
            await pool.query(
                `UPDATE users
                 SET role_id = (SELECT role_id FROM roles WHERE LOWER(role_name) = LOWER($1) LIMIT 1),
                     token_version = COALESCE(token_version, 1) + 1
                 WHERE user_id = $2`,
                [nextRoleLower, targetUserId]
            );
            // If revoking Staff access back to Student, deactivate page_members non-destructively
            if (nextRoleLower === 'student' && String(prevUser?.role_name || '').toLowerCase() === 'staff') {
                await pool.query(
                    `UPDATE page_members SET status = 'Inactive' WHERE user_id = $1 AND LOWER(status) = 'active'`,
                    [targetUserId]
                );
            }
        }

        if (
            nextAccountStatus === 'Active' &&
            prevUser &&
            String(prevUser.account_status || '').toLowerCase() === 'pending' &&
            String(prevUser.role_name || '').toLowerCase() === 'student'
        ) {
            try {
                const notifySettingRes = await pool.query(
                    `SELECT setting_value FROM system_settings WHERE setting_key = 'notify_student_verification' LIMIT 1`
                );
                const notifyEnabled =
                    notifySettingRes.rows.length === 0
                        ? true
                        : parseRequireStudentVerification(notifySettingRes.rows[0].setting_value);
                if (notifyEnabled && prevUser.email) {
                    await sendStudentVerificationDecisionEmail({
                        toEmail: prevUser.email,
                        firstName: prevUser.first_name,
                        decisionStatus: 'Verified',
                        remarks: reason || null,
                        portalUrl: process.env.CLIENT_URL || 'http://localhost:5173'
                    });
                }
            } catch (emailNotifyErr) {
                console.warn('Non-fatal error sending student activation email:', emailNotifyErr.message);
            }
        }

        await logAudit(req, {
            action: `Updated User Account Status (${nextAccountStatus})`,
            module: 'users',
            targetType: 'user',
            targetId: targetUserId,
            isSecurityEvent: true,
            details: { status: nextAccountStatus, role, reason }
        });

        return res.json({ message: `User account marked as ${nextAccountStatus}.`, status: nextAccountStatus });
    } catch (error) {
        console.error('Update user account status error:', error);
        return res.status(500).json({ message: 'Failed to update user account status.' });
    }
};
router.patch('/users/:id/status', handleUserAccountStatus);
router.put('/users/:id/status', handleUserAccountStatus);
router.post('/users/:id/status', handleUserAccountStatus);

router.post('/users', async (req, res) => {
    const client = await pool.connect();
    try {
        const {
            firstName,
            middleInitial = '',
            lastName,
            email,
            password,
            role = 'Student',
            accountStatus = 'Active',
            studentNumber = '',
            departmentId = null,
            programId = null,
            yearLevel = '1st Year'
        } = req.body || {};

        const cleanFirst = String(firstName || '').trim();
        const cleanMiddle = String(middleInitial || '').trim();
        const cleanLast = String(lastName || '').trim();
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanPassword = String(password || '');
        const cleanRole = String(role || 'Student').trim();
        const cleanStudentNumber = String(studentNumber || '').trim();

        if (!cleanFirst || !cleanLast || !cleanEmail || !cleanPassword) {
            return res.status(400).json({ message: 'First name, last name, email, and password are required.' });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({ message: 'Please enter a valid email address.' });
        }

        if (cleanPassword.length < 8) {
            return res.status(400).json({ message: 'Password must be at least 8 characters long.' });
        }

        const roleRes = await client.query(
            `SELECT role_id, role_name FROM roles WHERE LOWER(role_name) = LOWER($1) LIMIT 1`,
            [cleanRole]
        );
        if (roleRes.rowCount === 0) {
            return res.status(400).json({ message: 'Invalid role selected.' });
        }
        const roleRow = roleRes.rows[0];
        const isStudent = roleRow.role_name.toLowerCase() === 'student';

        const allowedStatuses = ['Active', 'Pending', 'Suspended'];
        const normalizedStatus = allowedStatuses.find(
            (s) => s.toLowerCase() === String(accountStatus || 'Active').trim().toLowerCase()
        ) || 'Active';

        if (isStudent) {
            if (!cleanStudentNumber) {
                return res.status(400).json({ message: 'Student number is required for Student accounts.' });
            }
            if (!departmentId || Number(departmentId) <= 0) {
                return res.status(400).json({ message: 'College / Department is required for Student accounts.' });
            }
        }

        await client.query('BEGIN');

        const existingEmail = await client.query(
            `SELECT user_id FROM users WHERE LOWER(email) = $1 LIMIT 1`,
            [cleanEmail]
        );
        if (existingEmail.rowCount > 0) {
            await client.query('ROLLBACK');
            return res.status(409).json({ message: 'An account with this email already exists.' });
        }

        if (isStudent && cleanStudentNumber) {
            const existingStud = await client.query(
                `SELECT user_id FROM student_profiles WHERE LOWER(student_number) = LOWER($1) LIMIT 1`,
                [cleanStudentNumber]
            );
            if (existingStud.rowCount > 0) {
                await client.query('ROLLBACK');
                return res.status(409).json({ message: 'A student with this Student ID already exists.' });
            }
        }

        const passwordHash = await bcrypt.hash(cleanPassword, 12);

        const userIns = await client.query(
            `INSERT INTO users (role_id, first_name, middle_initial, last_name, email, password_hash, is_email_verified, account_status)
             VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7)
             RETURNING user_id, first_name, middle_initial, last_name, email, account_status, created_at`,
            [
                roleRow.role_id,
                cleanFirst,
                cleanMiddle || null,
                cleanLast,
                cleanEmail,
                passwordHash,
                normalizedStatus
            ]
        );
        const newUser = userIns.rows[0];

        if (isStudent) {
            const allowedYears = ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'];
            const validYear = allowedYears.includes(yearLevel) ? yearLevel : '1st Year';
            const activeAcademicYearId = await getActiveAcademicYearId(client);
            await client.query(
                `INSERT INTO student_profiles (user_id, student_number, department_id, program_id, year_level, verification_status, verified_by, verified_at, verified_academic_year_id)
                 VALUES ($1, $2, $3, $4, $5, 'Verified', $6, NOW(), $7)`,
                [
                    newUser.user_id,
                    cleanStudentNumber,
                    Number(departmentId),
                    programId && Number(programId) > 0 ? Number(programId) : null,
                    validYear,
                    req.user.user_id,
                    activeAcademicYearId
                ]
            );
        }

        await client.query('COMMIT');

        await logAudit(req, {
            action: 'Created User Account',
            module: 'users',
            targetType: 'user',
            targetId: newUser.user_id,
            isSecurityEvent: true,
            details: { email: cleanEmail, role: roleRow.role_name, accountStatus: normalizedStatus }
        });

        return res.status(201).json({
            message: `${roleRow.role_name} account created successfully.`,
            user: {
                ...newUser,
                id: newUser.user_id,
                role: roleRow.role_name
            }
        });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Admin create user error:', error);
        return res.status(500).json({ message: 'Failed to create user account.' });
    } finally {
        client.release();
    }
});

router.post('/staff-access', async (req, res) => {
    const client = await pool.connect();
    try {
        const { userId, pageId, roleScope = 'Editor' } = req.body;
        if (!userId) {
            return res.status(400).json({ message: 'userId is required.' });
        }

        await client.query('BEGIN');

        await client.query(
            `UPDATE users
             SET role_id = (SELECT role_id FROM roles WHERE LOWER(role_name) = 'staff' LIMIT 1),
                 token_version = COALESCE(token_version, 1) + 1
             WHERE user_id = $1 AND role_id = (SELECT role_id FROM roles WHERE LOWER(role_name) = 'student' LIMIT 1)`,
            [Number(userId)]
        );

        let assignment = null;
        if (pageId && Number(pageId) > 0) {
            const ins = await client.query(
                `INSERT INTO page_members (page_id, user_id, role_on_page, assigned_by, status)
                 VALUES ($1, $2, $3, $4, 'Active')
                 ON CONFLICT (page_id, user_id) WHERE status = 'Active'
                 DO UPDATE SET role_on_page = EXCLUDED.role_on_page, status = 'Active', assigned_at = NOW()
                 RETURNING *`,
                [Number(pageId), Number(userId), roleScope, req.user.user_id]
            );
            assignment = ins.rows[0];
        }

        await client.query('COMMIT');

        await logAudit(req, {
            action: assignment ? 'Granted Page Staff Access' : 'Granted Staff Role Access',
            module: 'users',
            targetType: assignment ? 'page_member' : 'user',
            targetId: assignment ? assignment.page_member_id : Number(userId),
            isSecurityEvent: true,
            details: { userId, pageId: pageId || null, roleScope }
        });

        return res.status(201).json({
            message: assignment
                ? 'Staff access granted successfully.'
                : 'User promoted to Staff. They can now create a page for admin approval.',
            assignment
        });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Grant staff access error:', error);
        return res.status(500).json({ message: 'Failed to grant staff access.' });
    } finally {
        client.release();
    }
});

router.delete('/staff-access/:id', async (req, res) => {
    try {
        const rawId = String(req.params.id || '');
        if (rawId.startsWith('user-')) {
            const targetUserId = Number(rawId.replace('user-', ''));
            await pool.query(
                `UPDATE users
                 SET role_id = (SELECT role_id FROM roles WHERE LOWER(role_name) = 'student' LIMIT 1),
                     token_version = COALESCE(token_version, 1) + 1
                 WHERE user_id = $1 AND role_id = (SELECT role_id FROM roles WHERE LOWER(role_name) = 'staff' LIMIT 1)`,
                [targetUserId]
            );
            await pool.query(
                `UPDATE page_members SET status = 'Inactive' WHERE user_id = $1 AND LOWER(status) = 'active'`,
                [targetUserId]
            );
            await logAudit(req, {
                action: 'Revoked Staff Role Access',
                module: 'users',
                targetType: 'user',
                targetId: targetUserId,
                isSecurityEvent: true
            });
            return res.json({ message: 'Staff role access revoked successfully.' });
        }

        const memberId = Number(rawId);
        const memberLookup = await pool.query(
            `SELECT pm.page_member_id, pm.role_on_page, u.email, r.role_name
             FROM page_members pm
             JOIN users u ON pm.user_id = u.user_id
             LEFT JOIN roles r ON u.role_id = r.role_id
             WHERE pm.page_member_id = $1
             LIMIT 1`,
            [memberId]
        );
        if (memberLookup.rowCount > 0) {
            const target = memberLookup.rows[0];
            const email = String(target.email || '').trim().toLowerCase();
            const roleName = String(target.role_name || '').trim().toLowerCase();
            const roleOnPage = String(target.role_on_page || '').trim().toLowerCase();
            if (email === 'admin.io' || roleName === 'admin' || roleOnPage === 'admin') {
                return res.status(403).json({ message: 'System Administrator access cannot be revoked.' });
            }
        }
        await pool.query(`DELETE FROM page_members WHERE page_member_id = $1`, [memberId]);

        await logAudit(req, {
            action: 'Revoked Page Staff Access',
            module: 'users',
            targetType: 'page_member',
            targetId: memberId,
            isSecurityEvent: true
        });

        return res.json({ message: 'Staff access revoked successfully.' });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to revoke staff access.' });
    }
});

router.get('/documents/view', async (req, res) => {
    try {
        const userId = Number(req.query.userId);
        const docType = String(req.query.type || '').toLowerCase();
        if (!userId || !['cor', 'id', 'id_back'].includes(docType)) {
            return res.status(400).send('Valid userId and type (cor, id, or id_back) are required.');
        }

        const colImage = docType === 'cor'
            ? 'cor_image'
            : docType === 'id_back'
                ? 'student_id_back_image'
                : 'student_id_image';
        const colMime = docType === 'cor'
            ? 'cor_mime_type'
            : docType === 'id_back'
                ? 'student_id_back_mime_type'
                : 'student_id_mime_type';
        const result = await pool.query(
            `SELECT ${colImage} AS img, ${colMime} AS mime FROM student_profiles WHERE user_id = $1 LIMIT 1`,
            [userId]
        );

        if (result.rowCount === 0 || !result.rows[0].img) {
            return res.status(404).send('Document image not found in database.');
        }

        res.setHeader('Content-Type', result.rows[0].mime || 'image/jpeg');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(result.rows[0].img);
    } catch (error) {
        console.error('Admin document view error:', error);
        return res.status(500).send('Failed to load document from database.');
    }
});

// ============================================================================
// 4. PAGE MANAGEMENT (/api/admin/pages)
// ============================================================================
router.get('/pages', async (req, res) => {
    try {
        const {
            tab = 'all',
            search = '',
            category = 'all',
            department = 'all',
            sort = 'newest',
            page = 1,
            limit = 10
        } = req.query;

        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const limitNum = Math.max(1, parseInt(limit, 10) || 10);
        const offset = (pageNum - 1) * limitNum;

        const params = [];
        const clauses = [];

        if (tab && tab !== 'all') {
            const normTab = String(tab).toLowerCase();
            if (normTab === 'active' || normTab === 'approved') {
                clauses.push(`LOWER(p.status) IN ('approved', 'active')`);
            } else {
                params.push(normTab);
                clauses.push(`LOWER(p.status) = LOWER($${params.length})`);
            }
        }
        if (category && category !== 'all') {
            params.push(category);
            clauses.push(`LOWER(p.page_type) = LOWER($${params.length})`);
        }
        if (department && department !== 'all') {
            params.push(department);
            clauses.push(`(LOWER(d.department_name) = LOWER($${params.length}) OR LOWER(d.department_code) = LOWER($${params.length}) OR d.department_id::text = $${params.length})`);
        }
        if (search && search.trim()) {
            params.push(`%${search.trim()}%`);
            clauses.push(`(p.page_name ILIKE $${params.length} OR p.page_code ILIKE $${params.length} OR COALESCE(d.department_name, '') ILIKE $${params.length})`);
        }

        const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
        const orderSql = sort === 'oldest' ? 'p.created_at ASC' : 'p.created_at DESC';

        const [countRes, summaryRes, deptsRes, turnoverCountRes] = await Promise.all([
            pool.query(
                `SELECT COUNT(*)::int AS total
                 FROM pages p
                 LEFT JOIN departments d ON p.department_id = d.department_id
                 ${whereSql}`,
                params
            ),
            pool.query(
                `SELECT COUNT(*)::int AS total,
                        COUNT(*) FILTER (WHERE LOWER(status) = 'pending')::int AS pending,
                        COUNT(*) FILTER (WHERE LOWER(status) IN ('approved', 'active'))::int AS approved,
                        COUNT(*) FILTER (WHERE LOWER(status) IN ('approved', 'active'))::int AS active,
                        COUNT(*) FILTER (WHERE LOWER(status) = 'suspended')::int AS suspended,
                        COUNT(*) FILTER (WHERE LOWER(status) = 'archived')::int AS archived,
                        COUNT(*) FILTER (WHERE LOWER(status) = 'rejected')::int AS rejected
                 FROM pages`
            ),
            pool.query(
                `SELECT department_id AS id, department_name AS name, department_code AS code
                 FROM departments
                 WHERE LOWER(status) = 'active'
                 ORDER BY department_name ASC`
            ),
            pool.query(
                `SELECT COUNT(*)::int AS pending_turnover
                 FROM page_transfer_requests
                 WHERE status = 'Pending Admin Approval'`
            ).catch(() => ({ rows: [{ pending_turnover: 0 }] }))
        ]);

        const total = countRes.rows[0].total;
        params.push(limitNum, offset);

        const pagesRes = await pool.query(
            `SELECT p.page_id AS id,
                    p.page_id,
                    p.page_name AS name,
                    p.page_name,
                    p.page_code AS code,
                    p.page_description AS description,
                    p.page_type AS category,
                    p.status,
                    p.created_at,
                    p.department_id,
                    CASE WHEN p.avatar_url LIKE 'blob:%' THEN NULL ELSE p.avatar_url END AS avatar_url,
                    CASE WHEN p.avatar_url LIKE 'blob:%' THEN NULL ELSE p.avatar_url END AS logo_url,
                    CASE WHEN p.cover_url LIKE 'blob:%' THEN NULL ELSE p.cover_url END AS cover_url,
                    d.department_name AS college,
                    d.department_name AS department,
                    COALESCE(d.department_name, o.organization_name, 'University Unit') AS unit_name,
                    COALESCE(u.first_name || ' ' || u.last_name, 'Admin') AS creator_name,
                    COALESCE(u.email, 'admin@wmsu.edu.ph') AS creator_email,
                    COUNT(DISTINCT pm.page_member_id) FILTER (WHERE LOWER(pm.status) = 'active')::int AS staff_count,
                    COUNT(DISTINCT pf.follow_id)::int AS followers_count
             FROM pages p
             LEFT JOIN departments d ON p.department_id = d.department_id
             LEFT JOIN organizations o ON p.organization_id = o.organization_id
             LEFT JOIN users u ON p.created_by = u.user_id
             LEFT JOIN page_members pm ON p.page_id = pm.page_id
             LEFT JOIN page_follows pf ON p.page_id = pf.page_id
             ${whereSql}
             GROUP BY p.page_id, d.department_id, o.organization_id, u.user_id
             ORDER BY ${orderSql}
             LIMIT $${params.length - 1} OFFSET $${params.length}`,
            params
        );

        return res.json({
            pages: pagesRes.rows,
            counts: {
                ...(summaryRes.rows[0] || {}),
                pendingTurnover: turnoverCountRes.rows[0]?.pending_turnover || 0
            },
            departments: deptsRes.rows,
            pagination: {
                page: pageNum,
                currentPage: pageNum,
                limit: limitNum,
                total,
                totalRecords: total,
                totalPages: Math.max(1, Math.ceil(total / limitNum))
            }
        });
    } catch (error) {
        console.error('Admin pages error:', error);
        return res.status(500).json({ message: 'Failed to fetch campus pages.' });
    }
});

router.post('/pages', async (req, res) => {
    const client = await pool.connect();
    try {
        const { name, page_name, code, page_code, description, category, college, department_id, organization_id } = req.body;
        const pName = (name || page_name || '').trim();
        if (!pName) return res.status(400).json({ message: 'Page name is required.' });

        const pCode = (code || page_code || pName.split(' ').map(w => w[0]).join('')).slice(0, 12).toUpperCase();
        const normCategory = String(category || '').trim().toLowerCase();
        let resolvedDepartmentId = department_id ? Number(department_id) : null;
        if (!resolvedDepartmentId && college && String(college).trim()) {
            const deptMatch = await client.query(
                `SELECT department_id FROM departments WHERE LOWER(department_name) = LOWER($1) OR LOWER(department_code) = LOWER($1) LIMIT 1`,
                [String(college).trim()]
            );
            if (deptMatch.rows[0]) resolvedDepartmentId = deptMatch.rows[0].department_id;
        }
        const pType = resolvedDepartmentId || normCategory === 'department' || normCategory === 'college'
            ? 'department'
            : (normCategory === 'office' ? 'office' : 'organization');

        await client.query('BEGIN');

        const ins = await client.query(
            `INSERT INTO pages (page_name, page_code, page_description, page_type, department_id, organization_id, created_by, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'Approved')
             RETURNING *, page_id AS id`,
            [
                pName,
                pCode,
                description || '',
                pType,
                resolvedDepartmentId,
                organization_id ? Number(organization_id) : null,
                req.user.user_id
            ]
        );

        await client.query(
            `INSERT INTO page_members (page_id, user_id, role_on_page, assigned_by, status)
             VALUES ($1, $2, 'Admin', $2, 'Active')
             ON CONFLICT DO NOTHING`,
            [ins.rows[0].page_id, req.user.user_id]
        );

        await client.query('COMMIT');

        await logAudit(req, {
            action: `Created Campus Page (${pName})`,
            module: 'pages',
            targetType: 'page',
            targetId: ins.rows[0].page_id,
            details: { page_name: pName, page_code: pCode }
        });

        return res.status(201).json({ message: 'Page created successfully.', page: ins.rows[0] });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Admin create page error:', error);
        return res.status(500).json({ message: 'Failed to create page: ' + error.message });
    } finally {
        client.release();
    }
});

const handlePageStatus = async (req, res) => {
    const client = await pool.connect();
    try {
        const pageId = Number(req.params.id);
        const { status, decision, action, remarks, reason } = req.body;
        const rawInput = String(action || status || decision || 'Approved').toLowerCase();

        let newStatus = 'Approved';
        if (rawInput.startsWith('reject')) newStatus = 'Rejected';
        else if (rawInput.startsWith('suspend')) newStatus = 'Suspended';
        else if (rawInput.startsWith('archiv')) newStatus = 'Archived';
        else if (rawInput.startsWith('pend')) newStatus = 'Pending';
        else if (rawInput.startsWith('approv') || rawInput.startsWith('reactivat') || rawInput === 'active') newStatus = 'Approved';

        await client.query('BEGIN');

        const upd = await client.query(
            `UPDATE pages SET status = $1, updated_at = NOW() WHERE page_id = $2 RETURNING *`,
            [newStatus, pageId]
        );

        if (['Approved', 'Rejected', 'Suspended'].includes(newStatus)) {
            await client.query(
                `INSERT INTO page_reviews (page_id, reviewed_by, decision, remarks)
                 VALUES ($1, $2, $3, $4)`,
                [pageId, req.user.user_id, newStatus, remarks || reason || null]
            );
        }

        await client.query('COMMIT');

        if (upd.rows[0]?.created_by) {
            await notifyModerationOrPageDecision(pool, {
                recipientUserId: upd.rows[0].created_by,
                actorUserId: req.user.user_id,
                pageId,
                targetKind: 'page',
                title: upd.rows[0].page_name,
                decisionLabel: newStatus,
                reason: remarks || reason || null
            });
        }

        await logAudit(req, {
            action: `Page Status Updated to ${newStatus}`,
            module: 'pages',
            targetType: 'page',
            targetId: pageId,
            details: { status: newStatus, remarks: remarks || reason }
        });

        return res.json({ message: `Page status updated to ${newStatus}.`, page: upd.rows[0] });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Update page status error:', error);
        return res.status(500).json({ message: 'Failed to update page status.' });
    } finally {
        client.release();
    }
};
router.patch('/pages/:id/status', handlePageStatus);
router.put('/pages/:id/status', handlePageStatus);
router.post('/pages/:id/status', handlePageStatus);

router.get('/pages/:pageId/staff', async (req, res) => {
    try {
        const pageId = Number(req.params.pageId);
        const [staffRes, eligibleRes] = await Promise.all([
            pool.query(
                `SELECT pm.page_member_id AS id,
                        pm.user_id,
                        pm.role_on_page AS role,
                        pm.role_on_page AS role_scope,
                        pm.status,
                        pm.assigned_at,
                        pm.assigned_at AS created_at,
                        u.first_name,
                        u.last_name,
                        u.first_name || ' ' || u.last_name AS full_name,
                        u.email,
                        r.role_name
                 FROM page_members pm
                 JOIN users u ON pm.user_id = u.user_id
                 LEFT JOIN roles r ON u.role_id = r.role_id
                 WHERE pm.page_id = $1 AND LOWER(pm.status) = 'active'
                 ORDER BY pm.assigned_at DESC`,
                [pageId]
            ),
            pool.query(
                `SELECT u.user_id AS id,
                        u.first_name,
                        u.last_name,
                        u.first_name || ' ' || u.last_name AS full_name,
                        u.email,
                        r.role_name,
                        sp.student_number AS student_id
                 FROM users u
                 JOIN roles r ON u.role_id = r.role_id
                 LEFT JOIN student_profiles sp ON u.user_id = sp.user_id
                 WHERE LOWER(u.account_status) = 'active'
                 ORDER BY u.first_name ASC`
            )
        ]);

        return res.json({ staff: staffRes.rows, eligibleUsers: eligibleRes.rows });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to fetch page staff.' });
    }
});

router.post('/pages/:pageId/staff', async (req, res) => {
    try {
        const pageId = Number(req.params.pageId);
        const { userId, user_id, role = 'Editor' } = req.body;
        const targetUserId = Number(userId || user_id);

        await pool.query(
            `UPDATE users
             SET role_id = (SELECT role_id FROM roles WHERE LOWER(role_name) = 'staff' LIMIT 1)
             WHERE user_id = $1 AND role_id = (SELECT role_id FROM roles WHERE LOWER(role_name) = 'student' LIMIT 1)`,
            [targetUserId]
        );

        const ins = await pool.query(
            `INSERT INTO page_members (page_id, user_id, role_on_page, assigned_by, status)
             VALUES ($1, $2, $3, $4, 'Active')
             ON CONFLICT (page_id, user_id) WHERE status = 'Active'
             DO UPDATE SET role_on_page = EXCLUDED.role_on_page, status = 'Active'
             RETURNING *`,
            [pageId, targetUserId, role, req.user.user_id]
        );

        await logAudit(req, {
            action: 'Assigned Staff to Page',
            module: 'pages',
            targetType: 'page_member',
            targetId: ins.rows[0].page_member_id,
            details: { pageId, userId: targetUserId, role }
        });

        return res.status(201).json({ message: 'Staff assigned to page.', staff: ins.rows[0] });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to assign staff to page.' });
    }
});

router.delete('/pages/staff/:staffId', async (req, res) => {
    try {
        const staffId = Number(req.params.staffId);
        const memberLookup = await pool.query(
            `SELECT pm.page_member_id, pm.role_on_page, u.email, r.role_name
             FROM page_members pm
             JOIN users u ON pm.user_id = u.user_id
             LEFT JOIN roles r ON u.role_id = r.role_id
             WHERE pm.page_member_id = $1
             LIMIT 1`,
            [staffId]
        );
        if (memberLookup.rowCount > 0) {
            const target = memberLookup.rows[0];
            const email = String(target.email || '').trim().toLowerCase();
            const roleName = String(target.role_name || '').trim().toLowerCase();
            const roleOnPage = String(target.role_on_page || '').trim().toLowerCase();
            if (email === 'admin.io' || roleName === 'admin' || roleOnPage === 'admin') {
                return res.status(403).json({ message: 'System Administrator access cannot be revoked.' });
            }
        }

        await pool.query(`DELETE FROM page_members WHERE page_member_id = $1`, [staffId]);

        await logAudit(req, {
            action: 'Removed Staff from Page',
            module: 'pages',
            targetType: 'page_member',
            targetId: staffId
        });

        return res.json({ message: 'Staff member removed from page.' });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to remove staff member.' });
    }
});

// ============================================================================
// 5. POST APPROVAL (/api/admin/post-approval)
// ============================================================================
router.get('/post-approval', async (req, res) => {
    try {
        const {
            tab = 'pending',
            type = 'all',
            status = 'all',
            submissionDate = '',
            startDate = '',
            endDate = '',
            dateFrom = '',
            dateTo = '',
            search = '',
            sort = 'oldest',
            page = 1,
            limit = 10
        } = req.query;

        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const limitNum = Math.max(1, parseInt(limit, 10) || 10);
        const offset = (pageNum - 1) * limitNum;

        const params = [];
        await ensureUniversityWideColumn(pool);
        const clauses = ['p.is_archived = FALSE'];

        const normTab = String(tab).toLowerCase();
        if (status && status !== 'all') {
            params.push(status);
            clauses.push(`LOWER(p.moderation_status) = LOWER($${params.length})`);
        } else if (normTab === 'reviewed') {
            clauses.push(`LOWER(p.moderation_status) IN ('approved', 'rejected')`);
        } else if (normTab && normTab !== 'all') {
            params.push(normTab);
            clauses.push(`LOWER(p.moderation_status) = LOWER($${params.length})`);
        }

        if (type && type !== 'all') {
            params.push(type);
            clauses.push(`LOWER(p.post_type) = LOWER($${params.length})`);
        }

        const effStartDate = String(startDate || dateFrom || '').trim();
        const effEndDate = String(endDate || dateTo || '').trim();
        if (effStartDate || effEndDate) {
            if (effStartDate) {
                params.push(effStartDate);
                clauses.push(`DATE(p.created_at) >= DATE($${params.length})`);
            }
            if (effEndDate) {
                params.push(effEndDate);
                clauses.push(`DATE(p.created_at) <= DATE($${params.length})`);
            }
        } else if (submissionDate && String(submissionDate).trim()) {
            params.push(String(submissionDate).trim());
            clauses.push(`DATE(p.created_at) = DATE($${params.length})`);
        }

        if (search && search.trim()) {
            params.push(`%${search.trim()}%`);
            clauses.push(`(p.title ILIKE $${params.length} OR pg.page_name ILIKE $${params.length} OR (u.first_name || ' ' || u.last_name) ILIKE $${params.length})`);
        }

        const whereSql = clauses.join(' AND ');
        const orderSql = sort === 'newest' ? 'p.created_at DESC' : 'p.created_at ASC';

        const [countRes, summaryRes] = await Promise.all([
            pool.query(
                `SELECT COUNT(*)::int AS total
                 FROM posts p
                 LEFT JOIN pages pg ON p.page_id = pg.page_id
                 LEFT JOIN users u ON p.creator_user_id = u.user_id
                 WHERE ${whereSql}`,
                params
            ),
            pool.query(
                `SELECT COUNT(*) FILTER (WHERE LOWER(moderation_status) = 'pending' AND post_type = 'announcement' AND is_archived = FALSE)::int AS "pendingAnnouncements",
                        COUNT(*) FILTER (WHERE LOWER(moderation_status) = 'pending' AND post_type = 'event' AND is_archived = FALSE)::int AS "pendingEvents",
                        COUNT(*) FILTER (WHERE LOWER(moderation_status) = 'pending' AND is_archived = FALSE)::int AS "totalPending",
                        COUNT(*) FILTER (WHERE LOWER(moderation_status) IN ('approved', 'rejected') AND is_archived = FALSE)::int AS "totalReviewed",
                        COUNT(*) FILTER (WHERE LOWER(moderation_status) IN ('correction', 'needs_correction') AND is_archived = FALSE)::int AS "totalCorrection",
                        COUNT(*) FILTER (WHERE is_archived = FALSE)::int AS "totalAll"
                 FROM posts`
            )
        ]);

        const total = countRes.rows[0].total;
        params.push(limitNum, offset);

        const itemsRes = await pool.query(
            `SELECT p.post_id AS id,
                    p.post_type AS type,
                    p.title,
                    p.content AS description,
                    p.content AS body,
                    CASE
                        WHEN p.post_image IS NOT NULL AND p.post_image_mime IS NOT NULL
                            THEN 'data:' || p.post_image_mime || ';base64,' || REPLACE(ENCODE(p.post_image, 'base64'), E'\n', '')
                        WHEN p.image_url LIKE 'blob:%' THEN NULL
                        ELSE p.image_url
                    END AS image_url,
                    p.audience,
                    p.is_university_wide,
                    p.expires_at,
                    p.moderation_status AS status,
                    p.moderation_status,
                    p.created_at,
                    COALESCE(pc.category_name, 'General') AS category,
                    COALESCE(pg.page_name, 'Campus Page') AS page_name,
                    COALESCE(pg.page_code, d.department_code, 'WMSU') AS page_code,
                    CASE WHEN pg.avatar_url LIKE 'blob:%' THEN NULL ELSE pg.avatar_url END AS page_avatar_url,
                    COALESCE(d.department_name, pg.page_name, 'University-Wide') AS department_name,
                    COALESCE(u.first_name || ' ' || u.last_name, 'Staff') AS author_name,
                    ed.event_date,
                    ed.event_date AS event_start,
                    ed.end_date AS event_end,
                    ed.location,
                    ed.location AS venue,
                    COALESCE(ed.organizer_info, pg.page_name, 'Campus Page') AS organizer,
                    ed.capacity,
                    ed.registration_deadline AS reg_deadline
             FROM posts p
             LEFT JOIN event_details ed ON p.post_id = ed.post_id
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             LEFT JOIN departments d ON pg.department_id = d.department_id
             LEFT JOIN post_categories pc ON p.category_id = pc.category_id
             LEFT JOIN users u ON p.creator_user_id = u.user_id
             WHERE ${whereSql}
             ORDER BY ${orderSql}
             LIMIT $${params.length - 1} OFFSET $${params.length}`,
            params
        );

        const itemsWithImages = await attachPostImages(pool, itemsRes.rows);

        return res.json({
            items: itemsWithImages,
            counts: summaryRes.rows[0],
            pagination: {
                page: pageNum,
                currentPage: pageNum,
                limit: limitNum,
                total,
                totalRecords: total,
                totalPages: Math.max(1, Math.ceil(total / limitNum))
            }
        });
    } catch (error) {
        console.error('Post approval fetch error:', error);
        return res.status(500).json({ message: 'Failed to fetch post approval queue.' });
    }
});

const handlePostDecision = async (req, res) => {
    const client = await pool.connect();
    try {
        const postId = Number(req.params.id);
        const { decision, reason, expires_at, expires_at_reason } = req.body;
        const norm = String(decision || 'approve').toLowerCase();

        let modStatus = 'Approved';
        let postStatus = 'Published';
        let logDecision = 'approve';

        if (norm.startsWith('reject')) {
            modStatus = 'Rejected';
            postStatus = 'Rejected';
            logDecision = 'reject';
        } else if (norm.includes('correction')) {
            modStatus = 'Correction';
            postStatus = 'Pending';
            logDecision = 'correction';
        }

        await client.query('BEGIN');

        const existingRes = await client.query(
            `SELECT post_id, moderation_status, is_university_wide, expires_at, creator_user_id, page_id, post_type, title
             FROM posts
             WHERE post_id = $1
             LIMIT 1`,
            [postId]
        );
        if (existingRes.rowCount === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Post not found.' });
        }

        const existingPost = existingRes.rows[0];
        const prevModStatus = String(existingPost.moderation_status || '').toLowerCase();

        let spotlightExpiryEval = { valid: true, changed: false, previousExpiresAt: null, nextExpiresAt: null, reason: '' };
        if (logDecision === 'approve' && existingPost.is_university_wide) {
            const hasIncomingExpiresAt = Object.prototype.hasOwnProperty.call(req.body, 'expires_at');
            spotlightExpiryEval = evaluateSpotlightExpirationChange({
                isUniversityWide: true,
                currentExpiresAt: existingPost.expires_at,
                incomingExpiresAt: hasIncomingExpiresAt ? expires_at : undefined,
                reason: expires_at_reason !== undefined ? expires_at_reason : reason
            });
            if (!spotlightExpiryEval.valid) {
                await client.query('ROLLBACK');
                return res.status(400).json({ message: spotlightExpiryEval.error });
            }

            const effectiveExpiresAt = spotlightExpiryEval.changed
                ? spotlightExpiryEval.nextExpiresAt
                : existingPost.expires_at;
            if (effectiveExpiresAt) {
                const effMs = new Date(effectiveExpiresAt).getTime();
                if (!Number.isNaN(effMs) && effMs <= Date.now()) {
                    await client.query('ROLLBACK');
                    return res.status(400).json({
                        message: 'This spotlight submission has already expired. Please adjust "Active Until" to a future date and time before approving.'
                    });
                }
            }
        }

        const upd = await client.query(
            `UPDATE posts
             SET moderation_status = $1::text,
                 status = CASE WHEN post_type = 'event' AND $2::text = 'Published' THEN 'Upcoming' ELSE $2::text END,
                 is_pinned = CASE WHEN $1::text != 'Approved' THEN FALSE ELSE is_pinned END,
                 pinned_at = CASE WHEN $1::text != 'Approved' THEN NULL ELSE pinned_at END,
                 pinned_by = CASE WHEN $1::text != 'Approved' THEN NULL ELSE pinned_by END,
                 published_at = CASE WHEN $1::text = 'Approved' THEN COALESCE(published_at, NOW()) ELSE published_at END,
                 expires_at = CASE WHEN $4::boolean THEN $5::timestamptz ELSE expires_at END,
                 updated_at = NOW()
             WHERE post_id = $3
             RETURNING *`,
            [modStatus, postStatus, postId, spotlightExpiryEval.changed, spotlightExpiryEval.nextExpiresAt]
        );

        const post = upd.rows[0];
        const moderationLogReason = spotlightExpiryEval.changed
            ? `[Spotlight expiration adjusted: ${spotlightExpiryEval.previousExpiresAt || 'None'} -> ${spotlightExpiryEval.nextExpiresAt}] ${spotlightExpiryEval.reason}`
            : (reason || null);

        await client.query(
            `INSERT INTO post_moderation_logs (post_id, reviewer_user_id, decision, reason)
             VALUES ($1, $2, $3, $4)`,
            [postId, req.user.user_id, logDecision, moderationLogReason]
        );

        const notifLabel = logDecision === 'correction' ? 'Correction Requested' : modStatus;

        await client.query('COMMIT');

        if (spotlightExpiryEval.changed) {
            await notifySpotlightExpirationChanged(pool, {
                creatorUserId: post.creator_user_id,
                actorUserId: req.user.user_id,
                pageId: post.page_id,
                postId,
                postType: post.post_type,
                title: post.title,
                previousExpiresAt: spotlightExpiryEval.previousExpiresAt,
                newExpiresAt: spotlightExpiryEval.nextExpiresAt,
                reason: spotlightExpiryEval.reason,
                duringApproval: true
            });
        } else {
            await notifyModerationOrPageDecision(pool, {
                recipientUserId: post.creator_user_id,
                actorUserId: req.user.user_id,
                pageId: post.page_id,
                postId,
                postType: post.post_type,
                targetKind: 'post',
                title: post.title,
                decisionLabel: notifLabel,
                reason: reason || null
            });
        }

        if (logDecision === 'approve' && prevModStatus !== 'approved') {
            await notifyPublishedPost(pool, {
                post,
                actorUserId: req.user.user_id
            });
        }

        await logAudit(req, {
            action: spotlightExpiryEval.changed
                ? `Post Moderation Decision (${notifLabel} + Expiration Adjusted)`
                : `Post Moderation Decision (${notifLabel})`,
            module: 'posts',
            targetType: 'post',
            targetId: postId,
            details: {
                decision: notifLabel,
                reason: spotlightExpiryEval.changed ? spotlightExpiryEval.reason : reason,
                ...(spotlightExpiryEval.changed ? {
                    previous_expires_at: spotlightExpiryEval.previousExpiresAt,
                    new_expires_at: spotlightExpiryEval.nextExpiresAt
                } : {})
            }
        });

        return res.json({
            message: spotlightExpiryEval.changed
                ? `Post approved with updated spotlight expiration. Staff notified.`
                : `Post marked as ${notifLabel}.`,
            item: post
        });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Post decision error:', error);
        return res.status(500).json({ message: 'Failed to record post moderation decision.' });
    } finally {
        client.release();
    }
};
router.post('/post-approval/:id/decision', handlePostDecision);
router.put('/post-approval/:id/decision', handlePostDecision);
router.patch('/post-approval/:id/decision', handlePostDecision);

// ============================================================================
// 6. ARCHIVES (/api/admin/archives)
// ============================================================================
router.get('/archives/summary', async (req, res) => {
    try {
        const { academicYearId = 'all' } = req.query;
        const params = [];
        let yearClause = '';
        let regAttWhere = `(p.is_archived = TRUE OR ay.is_active = FALSE)`;
        if (Number.isInteger(Number(academicYearId)) && Number(academicYearId) > 0) {
            params.push(Number(academicYearId));
            yearClause = `AND academic_year_id = $1`;
            regAttWhere = `p.academic_year_id = $1`;
        }

        const [postsRes, regRes, attRes, pagesRes, modRes, aysRes, filterPagesRes, filterCatsRes] = await Promise.all([
            pool.query(
                `SELECT
                    COUNT(*) FILTER (WHERE is_archived = TRUE ${yearClause})::int AS "totalPostsArchived",
                    COUNT(*) FILTER (WHERE is_archived = TRUE AND post_type = 'announcement' ${yearClause})::int AS announcements,
                    COUNT(*) FILTER (WHERE is_archived = TRUE AND post_type = 'event' ${yearClause})::int AS events,
                    COUNT(*) FILTER (WHERE is_archived = TRUE AND archived_at >= date_trunc('month', NOW()) ${yearClause})::int AS "thisMonth"
                 FROM posts`,
                params
            ),
            pool.query(
                `SELECT COUNT(*)::int AS cnt
                 FROM event_registrations er
                 JOIN posts p ON er.event_post_id = p.post_id
                 LEFT JOIN academic_years ay ON p.academic_year_id = ay.academic_year_id
                 WHERE ${regAttWhere}`,
                params
            ),
            pool.query(
                `SELECT COUNT(*)::int AS cnt
                 FROM event_attendance_records ar
                 JOIN event_registrations er ON ar.registration_id = er.registration_id
                 JOIN posts p ON er.event_post_id = p.post_id
                 LEFT JOIN academic_years ay ON p.academic_year_id = ay.academic_year_id
                 WHERE ${regAttWhere}`,
                params
            ),
            pool.query(`SELECT COUNT(*)::int AS cnt FROM pages WHERE LOWER(status) IN ('archived', 'suspended', 'rejected')`),
            pool.query(
                `SELECT COUNT(DISTINCT m.post_id)::int AS cnt
                 FROM post_moderation_logs m
                 JOIN posts p ON m.post_id = p.post_id
                 WHERE LOWER(m.decision) IN ('reject', 'takedown')
                   AND p.is_archived = FALSE
                   AND LOWER(COALESCE(p.moderation_status, '')) = 'rejected'
                   ${yearClause ? 'AND p.academic_year_id = $1' : ''}`,
                params
            ),
            pool.query(
                `SELECT academic_year_id AS id,
                        start_year, end_year, semester, is_active,
                        CASE WHEN is_active THEN 'Active' ELSE COALESCE(NULLIF(status, 'Archived'), 'Completed') END AS status,
                        start_date, end_date, archived_at,
                        start_year || '–' || end_year || ' (' || semester || ') — ' ||
                          CASE WHEN is_active THEN 'Active' ELSE COALESCE(NULLIF(status, 'Archived'), 'Completed') END AS label
                 FROM academic_years
                 ORDER BY is_active DESC, start_year DESC, academic_year_id DESC`
            ),
            pool.query(
                `SELECT page_id AS id, page_name AS name
                 FROM pages
                 ORDER BY page_name ASC`
            ),
            pool.query(
                `SELECT category_id AS id, category_name AS name
                 FROM post_categories
                 ORDER BY category_name ASC`
            )
        ]);

        const p = postsRes.rows[0] || {};
        const otherCount = (pagesRes.rows[0]?.cnt || 0) + (modRes.rows[0]?.cnt || 0);

        return res.json({
            totalArchived: (p.totalPostsArchived || 0) + otherCount,
            announcements: p.announcements || 0,
            events: p.events || 0,
            registrations: regRes.rows[0]?.cnt || 0,
            attendance: attRes.rows[0]?.cnt || 0,
            other: otherCount,
            thisMonth: p.thisMonth || 0,
            academicYears: aysRes.rows,
            pages: filterPagesRes.rows,
            categories: filterCatsRes.rows
        });
    } catch (error) {
        console.error('Archive summary error:', error);
        return res.status(500).json({ message: 'Failed to fetch archive summary.' });
    }
});

router.get('/archives', async (req, res) => {
    try {
        const {
            category = 'ALL',
            recordType = 'ALL',
            type = 'ALL',
            search = '',
            startDate = '',
            endDate = '',
            dateFrom = '',
            dateTo = '',
            reason = 'ALL',
            sort = 'newest',
            academicYearId = 'all',
            pageId = 'all',
            postCategoryId = 'all',
            includeAllYearRecords = 'false',
            page = 1,
            limit = 10
        } = req.query;

        const effStartDate = (startDate || dateFrom || '').trim();
        const effEndDate = (endDate || dateTo || '').trim();
        const effReason = String(reason || 'ALL').toUpperCase();
        const effSort = String(sort || 'newest').toLowerCase();
        const effPageId = Number.isInteger(Number(pageId)) && Number(pageId) > 0 ? Number(pageId) : null;
        const effPostCatId = Number.isInteger(Number(postCategoryId)) && Number(postCategoryId) > 0 ? Number(postCategoryId) : null;

        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const limitNum = Math.max(1, parseInt(limit, 10) || 10);
        const offset = (pageNum - 1) * limitNum;

        const rawType = recordType !== 'ALL' ? recordType : (type !== 'ALL' ? type : category);
        const typeFilter = String(rawType || 'ALL').toUpperCase();

        // Branch A: Historical Event Registrations
        if (typeFilter === 'REGISTRATION' || typeFilter === 'REGISTRATIONS') {
            const params = [];
            const clauses = [];

            if (Number.isInteger(Number(academicYearId)) && Number(academicYearId) > 0) {
                params.push(Number(academicYearId));
                clauses.push(`p.academic_year_id = $${params.length}`);
            } else {
                clauses.push(`(p.is_archived = TRUE OR ay.is_active = FALSE)`);
            }
            if (search && search.trim()) {
                params.push(`%${search.trim()}%`);
                clauses.push(`(p.title ILIKE $${params.length} OR (u.first_name || ' ' || u.last_name) ILIKE $${params.length} OR COALESCE(sp.student_number, '') ILIKE $${params.length})`);
            }
            if (effStartDate) {
                params.push(effStartDate);
                clauses.push(`DATE(er.registered_at) >= DATE($${params.length})`);
            }
            if (effEndDate) {
                params.push(effEndDate);
                clauses.push(`DATE(er.registered_at) <= DATE($${params.length})`);
            }
            if (effPageId) {
                params.push(effPageId);
                clauses.push(`p.page_id = $${params.length}`);
            }
            if (effPostCatId) {
                params.push(effPostCatId);
                clauses.push(`p.category_id = $${params.length}`);
            }

            const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
            const countRes = await pool.query(
                `SELECT COUNT(*)::int AS total
                 FROM event_registrations er
                 JOIN posts p ON er.event_post_id = p.post_id
                 LEFT JOIN academic_years ay ON p.academic_year_id = ay.academic_year_id
                 JOIN users u ON er.registrant_user_id = u.user_id
                 LEFT JOIN student_profiles sp ON u.user_id = sp.user_id
                 ${whereSql}`,
                params
            );
            const totalRecords = countRes.rows[0].total;
            params.push(limitNum, offset);

            const regOrderBy = effSort === 'oldest'
                ? 'er.registered_at ASC, er.registration_id ASC'
                : effSort === 'alphabetical'
                    ? 'p.title ASC, er.registration_id DESC'
                    : 'er.registered_at DESC, er.registration_id DESC';

            const rowsRes = await pool.query(
                `SELECT er.registration_id AS id,
                        'REGISTRATION-' || er.registration_id AS uid,
                        p.post_id AS post_id,
                        p.title,
                        'REGISTRATION' AS type,
                        'REGISTRATION' AS record_type,
                        u.first_name || ' ' || u.last_name AS author,
                        COALESCE(sp.student_number, u.email) AS office,
                        COALESCE(pg.page_name, 'University Event') AS source_department,
                        'System Archive' AS "archivedBy",
                        'System Archive' AS archived_by_name,
                        'Event Registration (' || er.status || ')' AS "archiveReason",
                        'Event Registration (' || er.status || ')' AS reason,
                        er.registered_at AS "archivedAt",
                        er.registered_at AS archived_at,
                        er.registered_at AS "publishedAt",
                        er.status AS "previousStatus",
                        'Student: ' || (u.first_name || ' ' || u.last_name) || ' (' || COALESCE(sp.student_number, 'N/A') || ') — Event: ' || p.title AS content,
                        CASE WHEN ay.academic_year_id IS NOT NULL
                             THEN ay.start_year || '–' || ay.end_year || ' (' || ay.semester || ')'
                             ELSE 'N/A' END AS academic_year_label
                 FROM event_registrations er
                 JOIN posts p ON er.event_post_id = p.post_id
                 LEFT JOIN pages pg ON p.page_id = pg.page_id
                 LEFT JOIN academic_years ay ON p.academic_year_id = ay.academic_year_id
                 JOIN users u ON er.registrant_user_id = u.user_id
                 LEFT JOIN student_profiles sp ON u.user_id = sp.user_id
                 ${whereSql}
                 ORDER BY ${regOrderBy}
                 LIMIT $${params.length - 1} OFFSET $${params.length}`,
                params
            );

            const totalPages = Math.max(1, Math.ceil(totalRecords / limitNum));
            return res.json({
                records: rowsRes.rows,
                currentPage: pageNum,
                totalPages,
                totalRecords,
                limit: limitNum,
                pagination: { currentPage: pageNum, totalPages, totalRecords, limit: limitNum }
            });
        }

        // Branch B: Historical Event Attendance Records
        if (typeFilter === 'ATTENDANCE') {
            const params = [];
            const clauses = [];

            if (Number.isInteger(Number(academicYearId)) && Number(academicYearId) > 0) {
                params.push(Number(academicYearId));
                clauses.push(`p.academic_year_id = $${params.length}`);
            } else {
                clauses.push(`(p.is_archived = TRUE OR ay.is_active = FALSE)`);
            }
            if (search && search.trim()) {
                params.push(`%${search.trim()}%`);
                clauses.push(`(p.title ILIKE $${params.length} OR (u.first_name || ' ' || u.last_name) ILIKE $${params.length} OR COALESCE(sp.student_number, '') ILIKE $${params.length})`);
            }
            if (effStartDate) {
                params.push(effStartDate);
                clauses.push(`DATE(ar.updated_at) >= DATE($${params.length})`);
            }
            if (effEndDate) {
                params.push(effEndDate);
                clauses.push(`DATE(ar.updated_at) <= DATE($${params.length})`);
            }
            if (effPageId) {
                params.push(effPageId);
                clauses.push(`p.page_id = $${params.length}`);
            }
            if (effPostCatId) {
                params.push(effPostCatId);
                clauses.push(`p.category_id = $${params.length}`);
            }

            const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
            const countRes = await pool.query(
                `SELECT COUNT(*)::int AS total
                 FROM event_attendance_records ar
                 JOIN event_registrations er ON ar.registration_id = er.registration_id
                 JOIN posts p ON er.event_post_id = p.post_id
                 LEFT JOIN academic_years ay ON p.academic_year_id = ay.academic_year_id
                 JOIN users u ON er.registrant_user_id = u.user_id
                 LEFT JOIN student_profiles sp ON u.user_id = sp.user_id
                 ${whereSql}`,
                params
            );
            const totalRecords = countRes.rows[0].total;
            params.push(limitNum, offset);

            const attOrderBy = effSort === 'oldest'
                ? 'COALESCE(ar.checkin_time, ar.updated_at) ASC, ar.attendance_id ASC'
                : effSort === 'alphabetical'
                    ? 'p.title ASC, ar.attendance_id DESC'
                    : 'COALESCE(ar.checkin_time, ar.updated_at) DESC, ar.attendance_id DESC';

            const rowsRes = await pool.query(
                `SELECT ar.attendance_id AS id,
                        'ATTENDANCE-' || ar.attendance_id AS uid,
                        p.post_id AS post_id,
                        p.title,
                        'ATTENDANCE' AS type,
                        'ATTENDANCE' AS record_type,
                        u.first_name || ' ' || u.last_name AS author,
                        COALESCE(sp.student_number, u.email) AS office,
                        COALESCE(pg.page_name, 'University Event') AS source_department,
                        'QR / Attendance System' AS "archivedBy",
                        'QR / Attendance System' AS archived_by_name,
                        'Attendance: ' || ar.status || ' (' || COALESCE(ar.check_in_method, 'QR') || ')' AS "archiveReason",
                        'Attendance: ' || ar.status || ' (' || COALESCE(ar.check_in_method, 'QR') || ')' AS reason,
                        COALESCE(ar.checkin_time, ar.updated_at) AS "archivedAt",
                        COALESCE(ar.checkin_time, ar.updated_at) AS archived_at,
                        ar.checkin_time AS "publishedAt",
                        ar.status AS "previousStatus",
                        'Student: ' || (u.first_name || ' ' || u.last_name) || ' — Status: ' || ar.status || ' — Method: ' || COALESCE(ar.check_in_method, 'QR') AS content,
                        CASE WHEN ay.academic_year_id IS NOT NULL
                             THEN ay.start_year || '–' || ay.end_year || ' (' || ay.semester || ')'
                             ELSE 'N/A' END AS academic_year_label
                 FROM event_attendance_records ar
                 JOIN event_registrations er ON ar.registration_id = er.registration_id
                 JOIN posts p ON er.event_post_id = p.post_id
                 LEFT JOIN pages pg ON p.page_id = pg.page_id
                 LEFT JOIN academic_years ay ON p.academic_year_id = ay.academic_year_id
                 JOIN users u ON er.registrant_user_id = u.user_id
                 LEFT JOIN student_profiles sp ON u.user_id = sp.user_id
                 ${whereSql}
                 ORDER BY ${attOrderBy}
                 LIMIT $${params.length - 1} OFFSET $${params.length}`,
                params
            );

            const totalPages = Math.max(1, Math.ceil(totalRecords / limitNum));
            return res.json({
                records: rowsRes.rows,
                currentPage: pageNum,
                totalPages,
                totalRecords,
                limit: limitNum,
                pagination: { currentPage: pageNum, totalPages, totalRecords, limit: limitNum }
            });
        }

        // Branch C: Archived / Suspended Pages
        if (typeFilter === 'PAGE') {
            const params = [];
            const clauses = [`LOWER(pg.status) IN ('archived', 'suspended', 'rejected')`];

            if (search && search.trim()) {
                params.push(`%${search.trim()}%`);
                clauses.push(`(pg.page_name ILIKE $${params.length} OR pg.page_code ILIKE $${params.length})`);
            }
            if (effStartDate) {
                params.push(effStartDate);
                clauses.push(`DATE(pg.updated_at) >= DATE($${params.length})`);
            }
            if (effEndDate) {
                params.push(effEndDate);
                clauses.push(`DATE(pg.updated_at) <= DATE($${params.length})`);
            }
            const whereSql = `WHERE ${clauses.join(' AND ')}`;
            const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM pages pg ${whereSql}`, params);
            const totalRecords = countRes.rows[0].total;
            params.push(limitNum, offset);

            const pageOrderBy = effSort === 'oldest'
                ? 'pg.updated_at ASC, pg.page_id ASC'
                : effSort === 'alphabetical'
                    ? 'pg.page_name ASC, pg.page_id DESC'
                    : 'pg.updated_at DESC NULLS LAST, pg.page_id DESC';

            const rowsRes = await pool.query(
                `SELECT pg.page_id AS id,
                        'PAGE-' || pg.page_id AS uid,
                        pg.page_name AS title,
                        'PAGE' AS type,
                        'PAGE' AS record_type,
                        COALESCE(u.first_name || ' ' || u.last_name, 'Admin') AS author,
                        COALESCE(d.department_name, pg.page_code, 'Campus Unit') AS office,
                        COALESCE(d.department_name, pg.page_code, 'Campus Unit') AS source_department,
                        'Admin' AS "archivedBy",
                        'Admin' AS archived_by_name,
                        'Page Status: ' || pg.status AS "archiveReason",
                        'Page Status: ' || pg.status AS reason,
                        pg.updated_at AS "archivedAt",
                        pg.updated_at AS archived_at,
                        pg.created_at AS "publishedAt",
                        pg.status AS "previousStatus",
                        COALESCE(pg.page_description, 'No description provided.') AS content
                 FROM pages pg
                 LEFT JOIN departments d ON pg.department_id = d.department_id
                 LEFT JOIN users u ON pg.created_by = u.user_id
                 ${whereSql}
                 ORDER BY ${pageOrderBy}
                 LIMIT $${params.length - 1} OFFSET $${params.length}`,
                params
            );

            const totalPages = Math.max(1, Math.ceil(totalRecords / limitNum));
            return res.json({
                records: rowsRes.rows,
                currentPage: pageNum,
                totalPages,
                totalRecords,
                limit: limitNum,
                pagination: { currentPage: pageNum, totalPages, totalRecords, limit: limitNum }
            });
        }

        // Branch D: Moderation Logs
        if (typeFilter === 'MODERATION') {
            const params = [];
            const clauses = [`LOWER(m.decision) IN ('reject', 'takedown', 'correction')`];

            if (search && search.trim()) {
                params.push(`%${search.trim()}%`);
                clauses.push(`(p.title ILIKE $${params.length} OR COALESCE(m.reason, '') ILIKE $${params.length})`);
            }
            const whereSql = `WHERE ${clauses.join(' AND ')}`;
            const countRes = await pool.query(
                `SELECT COUNT(*)::int AS total FROM post_moderation_logs m JOIN posts p ON m.post_id = p.post_id ${whereSql}`,
                params
            );
            const totalRecords = countRes.rows[0].total;
            params.push(limitNum, offset);

            const rowsRes = await pool.query(
                `SELECT m.moderation_id AS id,
                        p.post_id,
                        p.title,
                        'MODERATION' AS type,
                        'MODERATION' AS record_type,
                        COALESCE(u.first_name || ' ' || u.last_name, 'Reviewer') AS author,
                        COALESCE(pg.page_name, 'Campus Page') AS office,
                        COALESCE(pg.page_name, 'Campus Page') AS source_department,
                        COALESCE(u.first_name || ' ' || u.last_name, 'Admin') AS "archivedBy",
                        COALESCE(u.first_name || ' ' || u.last_name, 'Admin') AS archived_by_name,
                        COALESCE(m.reason, 'Moderation Action: ' || m.decision) AS "archiveReason",
                        COALESCE(m.reason, 'Moderation Action: ' || m.decision) AS reason,
                        m.created_at AS "archivedAt",
                        m.created_at AS archived_at,
                        p.created_at AS "publishedAt",
                        m.decision AS "previousStatus",
                        p.content
                 FROM post_moderation_logs m
                 JOIN posts p ON m.post_id = p.post_id
                 LEFT JOIN pages pg ON p.page_id = pg.page_id
                 LEFT JOIN users u ON m.reviewer_user_id = u.user_id
                 ${whereSql}
                 ORDER BY ${effSort === 'oldest' ? 'm.created_at ASC NULLS LAST, m.moderation_id ASC' : effSort === 'alphabetical' ? 'p.title ASC, m.moderation_id DESC' : 'm.created_at DESC NULLS LAST, m.moderation_id DESC'}
                 LIMIT $${params.length - 1} OFFSET $${params.length}`,
                params
            );

            const totalPages = Math.max(1, Math.ceil(totalRecords / limitNum));
            return res.json({
                records: rowsRes.rows,
                currentPage: pageNum,
                totalPages,
                totalRecords,
                limit: limitNum,
                pagination: { currentPage: pageNum, totalPages, totalRecords, limit: limitNum }
            });
        }

        // Default Branch: Posts (Announcements & Events)
        const params = [];
        const clauses = [];

        if (Number.isInteger(Number(academicYearId)) && Number(academicYearId) > 0) {
            params.push(Number(academicYearId));
            clauses.push(`p.academic_year_id = $${params.length}`);
            if (String(includeAllYearRecords) !== 'true') {
                clauses.push(`(p.is_archived = TRUE OR ay.is_active = FALSE)`);
            }
        } else {
            clauses.push(`p.is_archived = TRUE`);
        }

        if (typeFilter && typeFilter !== 'ALL') {
            if (typeFilter.includes('ANNOUNCEMENT')) {
                clauses.push(`p.post_type = 'announcement'`);
            } else if (typeFilter.includes('EVENT')) {
                clauses.push(`p.post_type = 'event'`);
            }
        }

        if (search && search.trim()) {
            params.push(`%${search.trim()}%`);
            clauses.push(`(p.title ILIKE $${params.length} OR pg.page_name ILIKE $${params.length} OR COALESCE(p.archive_reason, '') ILIKE $${params.length} OR COALESCE(d.department_name, '') ILIKE $${params.length})`);
        }

        if (effStartDate) {
            params.push(effStartDate);
            clauses.push(`DATE(COALESCE(p.archived_at, p.created_at)) >= DATE($${params.length})`);
        }

        if (effEndDate) {
            params.push(effEndDate);
            clauses.push(`DATE(COALESCE(p.archived_at, p.created_at)) <= DATE($${params.length})`);
        }

        if (effPageId) {
            params.push(effPageId);
            clauses.push(`p.page_id = $${params.length}`);
        }

        if (effPostCatId) {
            params.push(effPostCatId);
            clauses.push(`p.category_id = $${params.length}`);
        }

        if (effReason && effReason !== 'ALL') {
            if (effReason === 'EXPIRED') {
                clauses.push(`(COALESCE(p.archive_reason, '') ILIKE '%expir%' OR COALESCE(p.archive_reason, '') ILIKE '%transition%' OR ay.is_active = FALSE)`);
            } else if (effReason === 'MANUAL') {
                clauses.push(`(COALESCE(p.archive_reason, '') ILIKE '%manual%' OR COALESCE(p.archive_reason, '') ILIKE '%admin%')`);
            } else if (effReason === 'TAKEN_DOWN') {
                clauses.push(`(COALESCE(p.archive_reason, '') ILIKE '%takedown%' OR COALESCE(p.archive_reason, '') ILIKE '%taken%' OR COALESCE(p.archive_reason, '') ILIKE '%moderation%' OR COALESCE(p.archive_reason, '') ILIKE '%reject%')`);
            } else if (effReason === 'COMPLETED') {
                clauses.push(`(COALESCE(p.archive_reason, '') ILIKE '%complet%' OR p.post_type = 'event')`);
            }
        }

        const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

        const postOrderBy = effSort === 'oldest'
            ? 'COALESCE(p.archived_at, p.updated_at, p.created_at) ASC, p.post_id ASC'
            : effSort === 'alphabetical'
                ? 'p.title ASC, p.post_id DESC'
                : 'COALESCE(p.archived_at, p.updated_at, p.created_at) DESC NULLS LAST, p.post_id DESC';

        if (typeFilter === 'ALL') {
            const postRowsRes = await pool.query(
                `SELECT p.post_id AS id,
                        UPPER(p.post_type) || '-' || p.post_id AS uid,
                        p.post_id,
                        p.title,
                        UPPER(p.post_type) AS type,
                        p.post_type AS record_type,
                        COALESCE(pc.category_name, 'General') AS category,
                        COALESCE(creator.first_name || ' ' || creator.last_name, 'Campus Staff') AS author,
                        COALESCE(d.department_name, pg.page_name, 'University Page') AS office,
                        COALESCE(pg.page_name, 'University Page') AS source_department,
                        COALESCE(archiver.first_name || ' ' || archiver.last_name, 'System / Admin') AS "archivedBy",
                        COALESCE(archiver.first_name || ' ' || archiver.last_name, 'System / Admin') AS archived_by_name,
                        COALESCE(p.archive_reason, CASE WHEN ay.is_active = FALSE THEN 'School Year Transition' ELSE 'Administrative Archive' END) AS "archiveReason",
                        COALESCE(p.archive_reason, CASE WHEN ay.is_active = FALSE THEN 'School Year Transition' ELSE 'Administrative Archive' END) AS reason,
                        COALESCE(p.archived_at, p.updated_at, p.created_at) AS "archivedAt",
                        COALESCE(p.archived_at, p.updated_at, p.created_at) AS archived_at,
                        COALESCE(p.published_at, p.created_at) AS "publishedAt",
                        COALESCE(p.previous_status, p.status, 'Published') AS "previousStatus",
                        p.content,
                        p.audience,
                        p.is_archived,
                        p.academic_year_id,
                        CASE WHEN ay.academic_year_id IS NOT NULL
                             THEN ay.start_year || '–' || ay.end_year || ' (' || ay.semester || ')'
                             ELSE 'N/A' END AS academic_year_label,
                        ed.event_date,
                        ed.end_date,
                        ed.location,
                        (SELECT COUNT(*)::int FROM event_registrations er WHERE er.event_post_id = p.post_id) AS registered_count,
                        (SELECT COUNT(*)::int FROM event_attendance_records ar JOIN event_registrations er2 ON ar.registration_id = er2.registration_id WHERE er2.event_post_id = p.post_id AND UPPER(ar.status) IN ('PRESENT', 'LATE')) AS attended_count
                 FROM posts p
                 LEFT JOIN event_details ed ON p.post_id = ed.post_id
                 LEFT JOIN pages pg ON p.page_id = pg.page_id
                 LEFT JOIN departments d ON pg.department_id = d.department_id
                 LEFT JOIN post_categories pc ON p.category_id = pc.category_id
                 LEFT JOIN users creator ON p.creator_user_id = creator.user_id
                 LEFT JOIN users archiver ON p.archived_by = archiver.user_id
                 LEFT JOIN academic_years ay ON p.academic_year_id = ay.academic_year_id
                 ${whereSql}
                 ORDER BY ${postOrderBy}`,
                params
            );

            let combined = [...postRowsRes.rows];

            if (effReason === 'ALL') {
                const pgParams = [];
                const pgClauses = [`LOWER(pg.status) IN ('archived', 'suspended', 'rejected')`];
                if (search && search.trim()) {
                    pgParams.push(`%${search.trim()}%`);
                    pgClauses.push(`(pg.page_name ILIKE $${pgParams.length} OR pg.page_code ILIKE $${pgParams.length})`);
                }
                if (effStartDate) {
                    pgParams.push(effStartDate);
                    pgClauses.push(`DATE(pg.updated_at) >= DATE($${pgParams.length})`);
                }
                if (effEndDate) {
                    pgParams.push(effEndDate);
                    pgClauses.push(`DATE(pg.updated_at) <= DATE($${pgParams.length})`);
                }
                const pgRes = await pool.query(
                    `SELECT pg.page_id AS id,
                            'PAGE-' || pg.page_id AS uid,
                            pg.page_name AS title,
                            'PAGE' AS type,
                            'PAGE' AS record_type,
                            COALESCE(u.first_name || ' ' || u.last_name, 'Admin') AS author,
                            COALESCE(d.department_name, pg.page_code, 'Campus Unit') AS office,
                            COALESCE(d.department_name, pg.page_code, 'Campus Unit') AS source_department,
                            'Admin' AS "archivedBy",
                            'Admin' AS archived_by_name,
                            'Page Status: ' || pg.status AS "archiveReason",
                            'Page Status: ' || pg.status AS reason,
                            pg.updated_at AS "archivedAt",
                            pg.updated_at AS archived_at,
                            pg.created_at AS "publishedAt",
                            pg.status AS "previousStatus",
                            COALESCE(pg.page_description, 'No description provided.') AS content
                     FROM pages pg
                     LEFT JOIN departments d ON pg.department_id = d.department_id
                     LEFT JOIN users u ON pg.created_by = u.user_id
                     WHERE ${pgClauses.join(' AND ')}`,
                    pgParams
                );
                combined = combined.concat(pgRes.rows);
            }

            if (effReason === 'ALL' || effReason === 'TAKEN_DOWN') {
                const modParams = [];
                const modClauses = [
                    `LOWER(m.decision) IN ('reject', 'takedown')`,
                    `p.is_archived = FALSE`,
                    `LOWER(COALESCE(p.moderation_status, '')) = 'rejected'`
                ];
                if (Number.isInteger(Number(academicYearId)) && Number(academicYearId) > 0) {
                    modParams.push(Number(academicYearId));
                    modClauses.push(`p.academic_year_id = $${modParams.length}`);
                }
                if (search && search.trim()) {
                    modParams.push(`%${search.trim()}%`);
                    modClauses.push(`(p.title ILIKE $${modParams.length} OR COALESCE(m.reason, '') ILIKE $${modParams.length})`);
                }
                if (effStartDate) {
                    modParams.push(effStartDate);
                    modClauses.push(`DATE(m.created_at) >= DATE($${modParams.length})`);
                }
                if (effEndDate) {
                    modParams.push(effEndDate);
                    modClauses.push(`DATE(m.created_at) <= DATE($${modParams.length})`);
                }
                const modRowsRes = await pool.query(
                    `SELECT DISTINCT ON (m.post_id)
                            m.moderation_id AS id,
                            'MODERATION-' || m.moderation_id AS uid,
                            p.post_id,
                            p.title,
                            'MODERATION' AS type,
                            'MODERATION' AS record_type,
                            COALESCE(u.first_name || ' ' || u.last_name, 'Reviewer') AS author,
                            COALESCE(pg.page_name, 'Campus Page') AS office,
                            COALESCE(pg.page_name, 'Campus Page') AS source_department,
                            COALESCE(u.first_name || ' ' || u.last_name, 'Admin') AS "archivedBy",
                            COALESCE(u.first_name || ' ' || u.last_name, 'Admin') AS archived_by_name,
                            COALESCE(m.reason, 'Moderation Action: ' || m.decision) AS "archiveReason",
                            COALESCE(m.reason, 'Moderation Action: ' || m.decision) AS reason,
                            m.created_at AS "archivedAt",
                            m.created_at AS archived_at,
                            p.created_at AS "publishedAt",
                            m.decision AS "previousStatus",
                            p.content
                     FROM post_moderation_logs m
                     JOIN posts p ON m.post_id = p.post_id
                     LEFT JOIN pages pg ON p.page_id = pg.page_id
                     LEFT JOIN users u ON m.reviewer_user_id = u.user_id
                     WHERE ${modClauses.join(' AND ')}
                     ORDER BY m.post_id, m.created_at DESC, m.moderation_id DESC`,
                    modParams
                );
                combined = combined.concat(modRowsRes.rows);
            }

            combined.sort((a, b) => {
                if (effSort === 'alphabetical') {
                    return String(a.title || '').localeCompare(String(b.title || ''));
                }
                const rawA = new Date(a.archivedAt || a.archived_at || 0).getTime();
                const rawB = new Date(b.archivedAt || b.archived_at || 0).getTime();
                const ta = Number.isFinite(rawA) ? rawA : 0;
                const tb = Number.isFinite(rawB) ? rawB : 0;
                if (tb !== ta) {
                    return effSort === 'oldest' ? ta - tb : tb - ta;
                }
                return effSort === 'oldest'
                    ? (Number(a.id) || 0) - (Number(b.id) || 0)
                    : (Number(b.id) || 0) - (Number(a.id) || 0);
            });

            const totalRecords = combined.length;
            const totalPages = Math.max(1, Math.ceil(totalRecords / limitNum));
            const pagedRecords = combined.slice(offset, offset + limitNum);

            return res.json({
                records: pagedRecords,
                currentPage: pageNum,
                totalPages,
                totalRecords,
                limit: limitNum,
                pagination: {
                    currentPage: pageNum,
                    totalPages,
                    totalRecords,
                    limit: limitNum
                }
            });
        }

        const countRes = await pool.query(
            `SELECT COUNT(*)::int AS total
             FROM posts p
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             LEFT JOIN departments d ON pg.department_id = d.department_id
             LEFT JOIN academic_years ay ON p.academic_year_id = ay.academic_year_id
             ${whereSql}`,
            params
        );
        const totalRecords = countRes.rows[0].total;
        const totalPages = Math.max(1, Math.ceil(totalRecords / limitNum));

        params.push(limitNum, offset);
        const rowsRes = await pool.query(
            `SELECT p.post_id AS id,
                    UPPER(p.post_type) || '-' || p.post_id AS uid,
                    p.post_id,
                    p.title,
                    UPPER(p.post_type) AS type,
                    p.post_type AS record_type,
                    COALESCE(pc.category_name, 'General') AS category,
                    COALESCE(creator.first_name || ' ' || creator.last_name, 'Campus Staff') AS author,
                    COALESCE(d.department_name, pg.page_name, 'University Page') AS office,
                    COALESCE(pg.page_name, 'University Page') AS source_department,
                    COALESCE(archiver.first_name || ' ' || archiver.last_name, 'System / Admin') AS "archivedBy",
                    COALESCE(archiver.first_name || ' ' || archiver.last_name, 'System / Admin') AS archived_by_name,
                    COALESCE(p.archive_reason, CASE WHEN ay.is_active = FALSE THEN 'School Year Transition' ELSE 'Administrative Archive' END) AS "archiveReason",
                    COALESCE(p.archive_reason, CASE WHEN ay.is_active = FALSE THEN 'School Year Transition' ELSE 'Administrative Archive' END) AS reason,
                    COALESCE(p.archived_at, p.updated_at, p.created_at) AS "archivedAt",
                    COALESCE(p.archived_at, p.updated_at, p.created_at) AS archived_at,
                    COALESCE(p.published_at, p.created_at) AS "publishedAt",
                    COALESCE(p.previous_status, p.status, 'Published') AS "previousStatus",
                    p.content,
                    p.audience,
                    p.is_archived,
                    p.academic_year_id,
                    CASE WHEN ay.academic_year_id IS NOT NULL
                         THEN ay.start_year || '–' || ay.end_year || ' (' || ay.semester || ')'
                         ELSE 'N/A' END AS academic_year_label,
                    ed.event_date,
                    ed.end_date,
                    ed.location,
                    (SELECT COUNT(*)::int FROM event_registrations er WHERE er.event_post_id = p.post_id) AS registered_count,
                    (SELECT COUNT(*)::int FROM event_attendance_records ar JOIN event_registrations er2 ON ar.registration_id = er2.registration_id WHERE er2.event_post_id = p.post_id AND UPPER(ar.status) IN ('PRESENT', 'LATE')) AS attended_count
             FROM posts p
             LEFT JOIN event_details ed ON p.post_id = ed.post_id
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             LEFT JOIN departments d ON pg.department_id = d.department_id
             LEFT JOIN post_categories pc ON p.category_id = pc.category_id
             LEFT JOIN users creator ON p.creator_user_id = creator.user_id
             LEFT JOIN users archiver ON p.archived_by = archiver.user_id
             LEFT JOIN academic_years ay ON p.academic_year_id = ay.academic_year_id
             ${whereSql}
             ORDER BY ${postOrderBy}
             LIMIT $${params.length - 1} OFFSET $${params.length}`,
            params
        );

        return res.json({
            records: rowsRes.rows,
            currentPage: pageNum,
            totalPages,
            totalRecords,
            limit: limitNum,
            pagination: {
                currentPage: pageNum,
                totalPages,
                totalRecords,
                limit: limitNum
            }
        });
    } catch (error) {
        console.error('Archives fetch error:', error);
        return res.status(500).json({ message: 'Failed to fetch archived records.' });
    }
});

const handleRestoreArchive = async (req, res) => {
    const client = await pool.connect();
    try {
        const recordId = Number(req.params.id);
        if (!Number.isInteger(recordId) || recordId <= 0) {
            return res.status(400).json({ message: 'Invalid archive record ID.' });
        }

        const recordType = String(req.body?.type || req.body?.recordType || req.query?.type || 'POST').toUpperCase();
        const reason = String(req.body?.reason || '').trim();

        if (['REGISTRATION', 'REGISTRATIONS', 'ATTENDANCE', 'MODERATION'].includes(recordType)) {
            return res.status(400).json({
                message: 'Historical registration, attendance, and moderation records are read-only and cannot be restored.'
            });
        }

        if (recordType === 'PAGE') {
            const pageRes = await client.query(
                `SELECT page_id, page_name, status FROM pages WHERE page_id = $1`,
                [recordId]
            );
            if (pageRes.rowCount === 0) {
                return res.status(404).json({ message: 'Archived page not found.' });
            }
            const pageRow = pageRes.rows[0];
            await client.query(`UPDATE pages SET status = 'Approved', updated_at = NOW() WHERE page_id = $1`, [recordId]);
            await logAudit(req, {
                action: `Restored Archived Page (${pageRow.page_name})`,
                module: 'archives',
                targetType: 'page',
                targetId: recordId,
                details: {
                    page_name: pageRow.page_name,
                    previous_status: pageRow.status,
                    restored_status: 'Approved',
                    reason: reason || 'Administrative page restoration'
                }
            });
            return res.json({ message: `Page "${pageRow.page_name}" restored to Approved status.` });
        }

        await client.query('BEGIN');

        // 1. Validate record exists, is archived, and inspect its original school year
        const postRes = await client.query(
            `SELECT p.post_id, p.title, p.post_type, p.is_archived, p.status, p.moderation_status,
                    p.previous_status, p.academic_year_id,
                    ay.start_year, ay.end_year, ay.semester, ay.is_active AS ay_is_active, ay.status AS ay_status
             FROM posts p
             LEFT JOIN academic_years ay ON p.academic_year_id = ay.academic_year_id
             WHERE p.post_id = $1
             FOR UPDATE OF p`,
            [recordId]
        );

        if (postRes.rowCount === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Archived record not found.' });
        }

        const post = postRes.rows[0];
        if (!post.is_archived) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'This record is already active or has already been restored.' });
        }

        const originalYearLabel = post.academic_year_id
            ? `${post.start_year}–${post.end_year} (${post.semester})`
            : 'Unassigned Legacy Period';

        // 2. Restore WITHOUT changing academic_year_id and WITHOUT auto-publishing.
        //    Return to Pending moderation/workflow so admin approval is required before public visibility.
        await client.query(
            `UPDATE posts
             SET is_archived = FALSE,
                 archive_status = 'restored',
                 status = 'Pending',
                 moderation_status = 'Pending',
                 archived_at = NULL,
                 archived_by = NULL,
                 updated_at = NOW()
             WHERE post_id = $1`,
            [recordId]
        );

        await client.query('COMMIT');

        await logAudit(req, {
            action: `Restored Archived ${post.post_type === 'event' ? 'Event' : 'Announcement'}: ${post.title}`,
            module: 'archives',
            targetType: 'post',
            targetId: recordId,
            details: {
                post_id: recordId,
                title: post.title,
                post_type: post.post_type,
                original_academic_year_id: post.academic_year_id,
                original_school_year: originalYearLabel,
                previous_status: post.previous_status || post.status,
                restored_status: 'Pending',
                restored_moderation_status: 'Pending',
                auto_published: false,
                reason: reason || 'Restored to administrative approval workflow without changing school year'
            }
        });

        return res.json({
            message: `"${post.title}" has been restored to Pending Approval while preserving its original school year (${originalYearLabel}). It has not been auto-published.`,
            restored: {
                id: recordId,
                title: post.title,
                type: post.post_type,
                academic_year_id: post.academic_year_id,
                academic_year_label: originalYearLabel,
                status: 'Pending',
                moderation_status: 'Pending'
            }
        });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Restore archive error:', error);
        return res.status(500).json({ message: 'Failed to restore record.' });
    } finally {
        client.release();
    }
};
router.post('/archives/:id/restore', handleRestoreArchive);
router.put('/archives/:id/restore', handleRestoreArchive);
router.patch('/archives/:id/restore', handleRestoreArchive);

router.get('/archives/export', async (req, res) => {
    try {
        const {
            category = 'ALL',
            search = '',
            startDate = '',
            endDate = '',
            dateFrom = '',
            dateTo = '',
            academicYearId = 'all',
            pageId = 'all',
            postCategoryId = 'all'
        } = req.query;
        const effStartDate = (startDate || dateFrom || '').trim();
        const effEndDate = (endDate || dateTo || '').trim();
        const effPageId = Number.isInteger(Number(pageId)) && Number(pageId) > 0 ? Number(pageId) : null;
        const effPostCatId = Number.isInteger(Number(postCategoryId)) && Number(postCategoryId) > 0 ? Number(postCategoryId) : null;
        const params = [];
        const clauses = [];

        if (Number.isInteger(Number(academicYearId)) && Number(academicYearId) > 0) {
            params.push(Number(academicYearId));
            clauses.push(`p.academic_year_id = $${params.length}`);
        } else {
            clauses.push(`p.is_archived = TRUE`);
        }

        if (category && category !== 'ALL') {
            if (String(category).toLowerCase().includes('announcement')) {
                clauses.push(`p.post_type = 'announcement'`);
            } else if (String(category).toLowerCase().includes('event')) {
                clauses.push(`p.post_type = 'event'`);
            }
        }

        if (search && search.trim()) {
            params.push(`%${search.trim()}%`);
            clauses.push(`(p.title ILIKE $${params.length} OR pg.page_name ILIKE $${params.length})`);
        }
        if (effStartDate) {
            params.push(effStartDate);
            clauses.push(`DATE(COALESCE(p.archived_at, p.created_at)) >= DATE($${params.length})`);
        }
        if (effEndDate) {
            params.push(effEndDate);
            clauses.push(`DATE(COALESCE(p.archived_at, p.created_at)) <= DATE($${params.length})`);
        }

        if (effPageId) {
            params.push(effPageId);
            clauses.push(`p.page_id = $${params.length}`);
        }

        if (effPostCatId) {
            params.push(effPostCatId);
            clauses.push(`p.category_id = $${params.length}`);
        }

        const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
        const { rows } = await pool.query(
            `SELECT p.post_id AS id,
                    p.title,
                    p.post_type,
                    COALESCE(pg.page_name, 'University Page') AS page_name,
                    COALESCE(ay.start_year || '-' || ay.end_year || ' ' || ay.semester, 'N/A') AS school_year,
                    COALESCE(p.archive_reason, 'Archived') AS archive_reason,
                    COALESCE(p.archived_at, p.updated_at) AS archived_at
             FROM posts p
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             LEFT JOIN academic_years ay ON p.academic_year_id = ay.academic_year_id
             ${whereSql}
             ORDER BY COALESCE(p.archived_at, p.updated_at) DESC`,
            params
        );

        let csv = 'ID,Title,Type,Source Page,School Year,Reason,Archived Date\n';
        for (const r of rows) {
            csv += [
                toCsvCell(r.id),
                toCsvCell(r.title),
                toCsvCell(r.post_type),
                toCsvCell(r.page_name),
                toCsvCell(r.school_year),
                toCsvCell(r.archive_reason),
                toCsvCell(r.archived_at ? new Date(r.archived_at).toISOString() : '')
            ].join(',') + '\n';
        }
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="archives_export.csv"');
        return res.send(csv);
    } catch (error) {
        console.error('Archive export error:', error);
        return res.status(500).send('Export failed');
    }
});

// ============================================================================
// 7. REPORTS & STATISTICS (/api/admin/reports)
// ============================================================================
router.get('/reports/summary', async (req, res) => {
    try {
        const { academicYearId = 'all' } = req.query;
        const postParams = [];
        let postYearClause = '';
        if (Number.isInteger(Number(academicYearId)) && Number(academicYearId) > 0) {
            postParams.push(Number(academicYearId));
            postYearClause = `AND academic_year_id = $1`;
        }

        const [students, posts, attendance, pages] = await Promise.all([
            pool.query(
                `SELECT COUNT(*)::int AS total,
                        COUNT(*) FILTER (WHERE LOWER(verification_status) = 'verified')::int AS verified
                 FROM student_profiles`
            ),
            pool.query(
                `SELECT
                    COUNT(*) FILTER (WHERE post_type = 'announcement' AND is_archived = FALSE AND LOWER(status) = 'published' AND LOWER(moderation_status) = 'approved' ${postYearClause})::int AS announcements,
                    COUNT(*) FILTER (WHERE post_type = 'event' AND is_archived = FALSE AND LOWER(moderation_status) = 'approved' ${postYearClause})::int AS events,
                    COUNT(*) FILTER (WHERE LOWER(moderation_status) = 'pending' AND is_archived = FALSE ${postYearClause})::int AS pending_moderation
                 FROM posts`,
                postParams
            ),
            pool.query(
                `SELECT COUNT(*)::int AS total_registrations,
                        COUNT(*) FILTER (WHERE LOWER(status) IN ('attended', 'present'))::int AS attended
                 FROM event_registrations`
            ),
            pool.query(`SELECT COUNT(*)::int AS total_pages FROM pages WHERE LOWER(status) IN ('approved', 'active')`)
        ]);

        const sRow = students.rows[0] || {};
        const pRow = posts.rows[0] || {};
        const aRow = attendance.rows[0] || {};

        return res.json({
            totalStudents: sRow.total || 0,
            totalRegisteredStudents: sRow.total || 0,
            verifiedStudents: sRow.verified || 0,
            totalAnnouncements: pRow.announcements || 0,
            totalAnnouncementsPublished: pRow.announcements || 0,
            totalEvents: pRow.events || 0,
            totalEventsCreated: pRow.events || 0,
            pendingModeration: pRow.pending_moderation || 0,
            totalRegistrations: aRow.total_registrations || 0,
            totalEventRegistrations: aRow.total_registrations || 0,
            totalAttended: aRow.attended || 0,
            activePages: pages.rows[0]?.total_pages || 0
        });
    } catch (error) {
        console.error('Reports summary error:', error);
        return res.status(500).json({ message: 'Failed to fetch reports summary.' });
    }
});

router.get('/reports/metadata', async (req, res) => {
    try {
        const [depts, progs, pages, cats, ays] = await Promise.all([
            pool.query(`SELECT department_id AS id, department_name AS name, department_code AS code FROM departments ORDER BY department_name ASC`),
            pool.query(`SELECT program_id AS id, program_name AS name, department_id FROM programs ORDER BY program_name ASC`),
            pool.query(`SELECT page_id AS id, page_name AS name FROM pages ORDER BY page_name ASC`),
            pool.query(`SELECT category_id AS id, category_name AS name FROM post_categories ORDER BY category_name ASC`),
            pool.query(
                `SELECT academic_year_id AS id,
                        start_year || '–' || end_year || ' (' || semester || ')' AS label,
                        is_active,
                        status
                 FROM academic_years
                 ORDER BY is_active DESC, start_year DESC`
            )
        ]);

        return res.json({
            colleges: depts.rows,
            departments: depts.rows,
            programs: progs.rows,
            pages: pages.rows,
            categories: cats.rows,
            academicYears: ays.rows
        });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load report metadata.' });
    }
});

router.get('/reports/:category', async (req, res) => {
    try {
        const { category } = req.params;
        const {
            page = 1,
            limit = 10,
            startDate = '',
            endDate = '',
            collegeId = '',
            departmentId = '',
            programId = '',
            category: catFilter = '',
            status = '',
            academicYearId = '',
            exportAll = 'false'
        } = req.query;

        const isExport = String(exportAll) === 'true';
        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const limitNum = isExport ? 10000 : Math.max(1, parseInt(limit, 10) || 10);
        const offset = isExport ? 0 : (pageNum - 1) * limitNum;

        let rows = [];
        let total = 0;
        let analytics = { summaryPills: {}, distribution: [] };

        const unitId = collegeId || departmentId;

        if (category === 'students') {
            const params = [];
            const clauses = [];

            if (unitId) {
                params.push(unitId);
                clauses.push(`(sp.department_id::text = $${params.length} OR LOWER(d.department_name) = LOWER($${params.length}))`);
            }
            if (programId) {
                params.push(programId);
                clauses.push(`(sp.program_id::text = $${params.length} OR LOWER(pr.program_name) = LOWER($${params.length}))`);
            }
            if (status) {
                params.push(status);
                clauses.push(`(LOWER(sp.verification_status) = LOWER($${params.length}) OR LOWER(u.account_status) = LOWER($${params.length}))`);
            }
            if (startDate) {
                params.push(startDate);
                clauses.push(`DATE(u.created_at) >= DATE($${params.length})`);
            }
            if (endDate) {
                params.push(endDate);
                clauses.push(`DATE(u.created_at) <= DATE($${params.length})`);
            }

            const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

            const [cRes, distRes, pillsRes] = await Promise.all([
                pool.query(
                    `SELECT COUNT(*)::int AS cnt
                     FROM student_profiles sp
                     JOIN users u ON sp.user_id = u.user_id
                     LEFT JOIN departments d ON sp.department_id = d.department_id
                     LEFT JOIN programs pr ON sp.program_id = pr.program_id
                     ${whereSql}`,
                    params
                ),
                pool.query(
                    `SELECT COALESCE(d.department_code, 'Unassigned') AS label, COUNT(*)::int AS count
                     FROM student_profiles sp
                     JOIN users u ON sp.user_id = u.user_id
                     LEFT JOIN departments d ON sp.department_id = d.department_id
                     LEFT JOIN programs pr ON sp.program_id = pr.program_id
                     ${whereSql}
                     GROUP BY COALESCE(d.department_code, 'Unassigned')
                     ORDER BY count DESC LIMIT 8`,
                    params
                ),
                pool.query(
                    `SELECT
                        COUNT(*)::int AS total_students,
                        COUNT(*) FILTER (WHERE LOWER(sp.verification_status) = 'verified')::int AS verified_students,
                        COUNT(*) FILTER (WHERE LOWER(sp.verification_status) = 'pending')::int AS pending_verification
                     FROM student_profiles sp
                     JOIN users u ON sp.user_id = u.user_id
                     LEFT JOIN departments d ON sp.department_id = d.department_id
                     LEFT JOIN programs pr ON sp.program_id = pr.program_id
                     ${whereSql}`,
                    params
                )
            ]);

            total = cRes.rows[0].cnt;
            analytics = {
                summaryPills: pillsRes.rows[0] || {},
                distribution: distRes.rows
            };

            params.push(limitNum, offset);
            const r = await pool.query(
                `SELECT u.user_id AS id,
                        sp.student_number,
                        sp.student_number AS student_id,
                        u.first_name,
                        '' AS middle_name,
                        u.last_name,
                        u.first_name || ' ' || u.last_name AS full_name,
                        u.first_name || ' ' || u.last_name AS student_name,
                        u.email,
                        COALESCE(d.department_name, 'Unassigned') AS college,
                        COALESCE(d.department_name, 'Unassigned') AS college_name,
                        COALESCE(d.department_code, 'N/A') AS department,
                        COALESCE(d.department_code, 'N/A') AS department_name,
                        COALESCE(pr.program_name, 'Unassigned') AS program,
                        COALESCE(pr.program_name, 'Unassigned') AS program_name,
                        sp.year_level,
                        sp.verification_status,
                        sp.verification_status AS status,
                        u.account_status,
                        u.created_at
                 FROM student_profiles sp
                 JOIN users u ON sp.user_id = u.user_id
                 LEFT JOIN departments d ON sp.department_id = d.department_id
                 LEFT JOIN programs pr ON sp.program_id = pr.program_id
                 ${whereSql}
                 ORDER BY u.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
                params
            );
            rows = r.rows;
        } else if (category === 'announcements') {
            const params = [];
            const clauses = [`p.post_type = 'announcement'`];

            if (Number.isInteger(Number(academicYearId)) && Number(academicYearId) > 0) {
                params.push(Number(academicYearId));
                clauses.push(`p.academic_year_id = $${params.length}`);
            }
            if (unitId) {
                params.push(unitId);
                clauses.push(`(pg.department_id::text = $${params.length} OR LOWER(d.department_name) = LOWER($${params.length}))`);
            }
            if (catFilter) {
                params.push(catFilter);
                clauses.push(`(pc.category_id::text = $${params.length} OR LOWER(pc.category_name) = LOWER($${params.length}))`);
            }
            if (status) {
                params.push(status);
                clauses.push(`(LOWER(p.status) = LOWER($${params.length}) OR LOWER(p.moderation_status) = LOWER($${params.length}))`);
            }
            if (startDate) {
                params.push(startDate);
                clauses.push(`DATE(p.created_at) >= DATE($${params.length})`);
            }
            if (endDate) {
                params.push(endDate);
                clauses.push(`DATE(p.created_at) <= DATE($${params.length})`);
            }

            const whereSql = `WHERE ${clauses.join(' AND ')}`;
            const [cRes, distRes, pillsRes] = await Promise.all([
                pool.query(
                    `SELECT COUNT(*)::int AS cnt
                     FROM posts p
                     LEFT JOIN pages pg ON p.page_id = pg.page_id
                     LEFT JOIN departments d ON pg.department_id = d.department_id
                     LEFT JOIN post_categories pc ON p.category_id = pc.category_id
                     ${whereSql}`,
                    params
                ),
                pool.query(
                    `SELECT COALESCE(pc.category_name, 'General') AS label, COUNT(*)::int AS count
                     FROM posts p
                     LEFT JOIN pages pg ON p.page_id = pg.page_id
                     LEFT JOIN departments d ON pg.department_id = d.department_id
                     LEFT JOIN post_categories pc ON p.category_id = pc.category_id
                     ${whereSql}
                     GROUP BY COALESCE(pc.category_name, 'General')
                     ORDER BY count DESC`,
                    params
                ),
                pool.query(
                    `SELECT
                        COUNT(*)::int AS total_announcements,
                        COUNT(*) FILTER (WHERE LOWER(p.status) = 'published' AND p.is_archived = FALSE)::int AS published,
                        COUNT(*) FILTER (WHERE p.is_archived = TRUE)::int AS archived
                     FROM posts p
                     LEFT JOIN pages pg ON p.page_id = pg.page_id
                     LEFT JOIN departments d ON pg.department_id = d.department_id
                     LEFT JOIN post_categories pc ON p.category_id = pc.category_id
                     ${whereSql}`,
                    params
                )
            ]);

            total = cRes.rows[0].cnt;
            analytics = {
                summaryPills: pillsRes.rows[0] || {},
                distribution: distRes.rows
            };

            params.push(limitNum, offset);
            const r = await pool.query(
                `SELECT p.post_id,
                        p.post_id AS id,
                        p.title,
                        COALESCE(pc.category_name, 'General') AS category,
                        COALESCE(pg.page_name, 'Campus Page') AS source_page,
                        COALESCE(pg.page_name, 'Campus Page') AS page_name,
                        COALESCE(u.first_name || ' ' || u.last_name, 'Admin') AS author_name,
                        p.audience AS target_scope,
                        p.audience AS target_audience,
                        p.audience,
                        COALESCE(d.department_name, 'University-Wide') AS unit_name,
                        p.status,
                        p.moderation_status AS approval_status,
                        p.created_at AS submitted_at,
                        COALESCE(p.published_at, p.created_at) AS published_at,
                        p.expires_at,
                        p.created_at
                 FROM posts p
                 LEFT JOIN pages pg ON p.page_id = pg.page_id
                 LEFT JOIN departments d ON pg.department_id = d.department_id
                 LEFT JOIN post_categories pc ON p.category_id = pc.category_id
                 LEFT JOIN users u ON p.creator_user_id = u.user_id
                 ${whereSql}
                 ORDER BY p.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
                params
            );
            rows = r.rows;
        } else if (category === 'events') {
            const params = [];
            const clauses = [`p.post_type = 'event'`];

            if (Number.isInteger(Number(academicYearId)) && Number(academicYearId) > 0) {
                params.push(Number(academicYearId));
                clauses.push(`p.academic_year_id = $${params.length}`);
            }
            if (unitId) {
                params.push(unitId);
                clauses.push(`(pg.department_id::text = $${params.length} OR LOWER(d.department_name) = LOWER($${params.length}))`);
            }
            if (catFilter) {
                params.push(catFilter);
                clauses.push(`(pc.category_id::text = $${params.length} OR LOWER(pc.category_name) = LOWER($${params.length}))`);
            }
            if (status) {
                params.push(status);
                clauses.push(`LOWER(p.status) = LOWER($${params.length})`);
            }
            if (startDate) {
                params.push(startDate);
                clauses.push(`DATE(COALESCE(ed.event_date, p.created_at)) >= DATE($${params.length})`);
            }
            if (endDate) {
                params.push(endDate);
                clauses.push(`DATE(COALESCE(ed.event_date, p.created_at)) <= DATE($${params.length})`);
            }

            const whereSql = `WHERE ${clauses.join(' AND ')}`;
            const [cRes, distRes, pillsRes] = await Promise.all([
                pool.query(
                    `SELECT COUNT(*)::int AS cnt
                     FROM posts p
                     JOIN event_details ed ON p.post_id = ed.post_id
                     LEFT JOIN pages pg ON p.page_id = pg.page_id
                     LEFT JOIN departments d ON pg.department_id = d.department_id
                     LEFT JOIN post_categories pc ON p.category_id = pc.category_id
                     ${whereSql}`,
                    params
                ),
                pool.query(
                    `SELECT COALESCE(p.status, 'Upcoming') AS label, COUNT(*)::int AS count
                     FROM posts p
                     JOIN event_details ed ON p.post_id = ed.post_id
                     LEFT JOIN pages pg ON p.page_id = pg.page_id
                     LEFT JOIN departments d ON pg.department_id = d.department_id
                     LEFT JOIN post_categories pc ON p.category_id = pc.category_id
                     ${whereSql}
                     GROUP BY COALESCE(p.status, 'Upcoming')
                     ORDER BY count DESC`,
                    params
                ),
                pool.query(
                    `SELECT
                        COUNT(*)::int AS total_events,
                        COUNT(*) FILTER (WHERE LOWER(p.status) = 'upcoming' AND p.is_archived = FALSE)::int AS upcoming,
                        COUNT(*) FILTER (WHERE p.is_archived = TRUE)::int AS archived
                     FROM posts p
                     JOIN event_details ed ON p.post_id = ed.post_id
                     LEFT JOIN pages pg ON p.page_id = pg.page_id
                     LEFT JOIN departments d ON pg.department_id = d.department_id
                     LEFT JOIN post_categories pc ON p.category_id = pc.category_id
                     ${whereSql}`,
                    params
                )
            ]);

            total = cRes.rows[0].cnt;
            analytics = {
                summaryPills: pillsRes.rows[0] || {},
                distribution: distRes.rows
            };

            params.push(limitNum, offset);
            const r = await pool.query(
                `SELECT p.post_id AS event_id,
                        p.post_id AS id,
                        p.title,
                        COALESCE(pc.category_name, 'Campus Event') AS category,
                        COALESCE(ed.organizer_info, pg.page_name, 'Campus Page') AS organizer,
                        COALESCE(ed.organizer_info, pg.page_name, 'Campus Page') AS organizer_name,
                        COALESCE(pg.page_name, 'Campus Page') AS page_name,
                        ed.location AS venue,
                        ed.location,
                        ed.event_date AS start_date,
                        ed.event_date,
                        ed.end_date,
                        ed.capacity,
                        COUNT(DISTINCT er.registration_id)::int AS registered_count,
                        COUNT(DISTINCT er.registration_id)::int AS registration_count,
                        COUNT(DISTINCT ar.attendance_id) FILTER (WHERE UPPER(ar.status) IN ('PRESENT', 'LATE'))::int AS attended_count,
                        p.status,
                        p.created_at
                 FROM posts p
                 JOIN event_details ed ON p.post_id = ed.post_id
                 LEFT JOIN pages pg ON p.page_id = pg.page_id
                 LEFT JOIN departments d ON pg.department_id = d.department_id
                 LEFT JOIN post_categories pc ON p.category_id = pc.category_id
                 LEFT JOIN event_registrations er ON ed.post_id = er.event_post_id
                 LEFT JOIN event_attendance_records ar ON er.registration_id = ar.registration_id
                 ${whereSql}
                 GROUP BY p.post_id, ed.post_id, pg.page_id, pc.category_id
                 ORDER BY ed.event_date DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
                params
            );
            rows = r.rows;
        } else if (category === 'attendance') {
            const params = [];
            const clauses = [`p.post_type = 'event'`];

            if (Number.isInteger(Number(academicYearId)) && Number(academicYearId) > 0) {
                params.push(Number(academicYearId));
                clauses.push(`p.academic_year_id = $${params.length}`);
            }
            if (unitId) {
                params.push(unitId);
                clauses.push(`(pg.department_id::text = $${params.length} OR LOWER(d.department_name) = LOWER($${params.length}))`);
            }
            if (status) {
                params.push(status);
                clauses.push(`LOWER(COALESCE(ar.status, 'NOT_MARKED')) = LOWER(REPLACE($${params.length}, ' ', '_'))`);
            }
            if (startDate) {
                params.push(startDate);
                clauses.push(`DATE(COALESCE(ar.checkin_time, er.registered_at, ed.event_date)) >= DATE($${params.length})`);
            }
            if (endDate) {
                params.push(endDate);
                clauses.push(`DATE(COALESCE(ar.checkin_time, er.registered_at, ed.event_date)) <= DATE($${params.length})`);
            }

            const whereSql = `WHERE ${clauses.join(' AND ')}`;
            const cRes = await pool.query(
                `SELECT COUNT(*)::int AS cnt,
                        COUNT(*) FILTER (WHERE UPPER(COALESCE(ar.status, '')) IN ('PRESENT', 'LATE'))::int AS total_present
                 FROM event_registrations er
                 JOIN posts p ON er.event_post_id = p.post_id
                 JOIN event_details ed ON p.post_id = ed.post_id
                 LEFT JOIN pages pg ON p.page_id = pg.page_id
                 LEFT JOIN departments d ON pg.department_id = d.department_id
                 LEFT JOIN event_attendance_records ar ON er.registration_id = ar.registration_id
                 ${whereSql}`,
                params
            );
            total = cRes.rows[0].cnt;
            const totalPresent = cRes.rows[0].total_present || 0;

            params.push(limitNum, offset);
            const r = await pool.query(
                `SELECT COALESCE(ar.attendance_id, er.registration_id) AS id,
                        COALESCE(ar.attendance_id, er.registration_id) AS attendance_id,
                        p.post_id AS event_id,
                        p.title AS event_title,
                        COALESCE(sp.student_number, 'N/A') AS student_id,
                        u.first_name || ' ' || u.last_name AS student_name,
                        u.email,
                        er.status AS reg_status,
                        COALESCE(ar.status, 'NOT_MARKED') AS attendance_status,
                        COALESCE(ar.checkin_time, er.registered_at) AS marked_at,
                        COALESCE(ar.check_in_method, 'QR / Staff') AS marked_by_name,
                        COALESCE((SELECT eas.status FROM event_attendance_sessions eas WHERE eas.event_post_id = p.post_id ORDER BY eas.open_time DESC NULLS LAST, eas.session_id DESC LIMIT 1), 'CLOSED') AS session_status
                 FROM event_registrations er
                 JOIN posts p ON er.event_post_id = p.post_id
                 JOIN event_details ed ON p.post_id = ed.post_id
                 JOIN users u ON er.registrant_user_id = u.user_id
                 LEFT JOIN student_profiles sp ON u.user_id = sp.user_id
                 LEFT JOIN pages pg ON p.page_id = pg.page_id
                 LEFT JOIN departments d ON pg.department_id = d.department_id
                 LEFT JOIN event_attendance_records ar ON er.registration_id = ar.registration_id
                 ${whereSql}
                 ORDER BY COALESCE(ar.checkin_time, er.registered_at) DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
                params
            );
            rows = r.rows;

            analytics = {
                summaryPills: {
                    total_registrations: total,
                    verified_attendance: totalPresent,
                    absent_or_unmarked: Math.max(0, total - totalPresent)
                },
                distribution: [
                    { label: 'Present', count: totalPresent },
                    { label: 'Absent / Not Marked', count: Math.max(0, total - totalPresent) }
                ]
            };
        } else if (category === 'pages') {
            const params = [];
            const clauses = [];

            if (unitId) {
                params.push(unitId);
                clauses.push(`(p.department_id::text = $${params.length} OR LOWER(d.department_name) = LOWER($${params.length}))`);
            }
            if (catFilter) {
                params.push(catFilter);
                clauses.push(`LOWER(p.page_type) = LOWER($${params.length})`);
            }
            if (status) {
                params.push(status);
                clauses.push(`LOWER(p.status) = LOWER($${params.length})`);
            }

            const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
            const c = await pool.query(
                `SELECT COUNT(*)::int AS cnt,
                        COUNT(*) FILTER (WHERE LOWER(COALESCE(p.status, '')) IN ('approved', 'active'))::int AS active_pages
                 FROM pages p
                 LEFT JOIN departments d ON p.department_id = d.department_id
                 ${whereSql}`,
                params
            );
            total = c.rows[0].cnt;
            const activePagesTotal = c.rows[0].active_pages || 0;

            const distRes = await pool.query(
                `SELECT p.page_name AS label, COUNT(DISTINCT po.post_id)::int AS count
                 FROM pages p
                 LEFT JOIN departments d ON p.department_id = d.department_id
                 LEFT JOIN posts po ON p.page_id = po.page_id
                 ${whereSql}
                 GROUP BY p.page_id, p.page_name
                 ORDER BY count DESC, p.page_name ASC
                 LIMIT 6`,
                params
            );

            params.push(limitNum, offset);
            const r = await pool.query(
                `SELECT p.page_id,
                        p.page_id AS id,
                        p.page_name,
                        p.page_name AS name,
                        p.page_code,
                        p.page_type AS category,
                        p.page_type,
                        COALESCE(d.department_name, 'University-Wide') AS college,
                        COALESCE(d.department_name, 'University-Wide') AS unit_name,
                        COALESCE(d.department_code, 'WMSU') AS department,
                        p.status,
                        COALESCE((SELECT u2.first_name || ' ' || u2.last_name FROM page_members pm2 JOIN users u2 ON pm2.user_id = u2.user_id WHERE pm2.page_id = p.page_id AND LOWER(pm2.status) = 'active' LIMIT 1), 'Assigned Staff') AS staff_name,
                        COUNT(DISTINCT pm.page_member_id) FILTER (WHERE LOWER(pm.status) = 'active')::int AS assigned_staff_count,
                        COUNT(DISTINCT po.post_id) FILTER (WHERE po.post_type = 'announcement')::int AS total_announcements,
                        COUNT(DISTINCT po.post_id) FILTER (WHERE po.post_type = 'event')::int AS total_events,
                        COUNT(DISTINCT po.post_id)::int AS total_posts,
                        COUNT(DISTINCT pf.follow_id)::int AS followers_count,
                        p.created_at,
                        COALESCE(MAX(po.created_at), p.updated_at, p.created_at) AS last_activity
                 FROM pages p
                 LEFT JOIN departments d ON p.department_id = d.department_id
                 LEFT JOIN page_members pm ON p.page_id = pm.page_id
                 LEFT JOIN posts po ON p.page_id = po.page_id
                 LEFT JOIN page_follows pf ON p.page_id = pf.page_id
                 ${whereSql}
                 GROUP BY p.page_id, d.department_id
                 ORDER BY p.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
                params
            );
            rows = r.rows;
            analytics = {
                summaryPills: {
                    total_pages: total,
                    active_pages: activePagesTotal
                },
                distribution: distRes.rows
            };
        } else if (category === 'moderation') {
            const params = [];
            const clauses = [];

            if (status) {
                params.push(status);
                clauses.push(`LOWER(m.decision) = LOWER($${params.length})`);
            }
            if (startDate) {
                params.push(startDate);
                clauses.push(`DATE(m.created_at) >= DATE($${params.length})`);
            }
            if (endDate) {
                params.push(endDate);
                clauses.push(`DATE(m.created_at) <= DATE($${params.length})`);
            }

            const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
            const c = await pool.query(
                `SELECT COUNT(*)::int AS cnt,
                        COUNT(*) FILTER (WHERE LOWER(COALESCE(m.decision, '')) LIKE '%approv%')::int AS approved_cnt,
                        COUNT(*) FILTER (WHERE LOWER(COALESCE(m.decision, '')) LIKE '%reject%')::int AS rejected_cnt,
                        COUNT(*) FILTER (WHERE LOWER(COALESCE(m.decision, '')) LIKE '%correction%')::int AS correction_cnt
                 FROM post_moderation_logs m
                 ${whereSql}`,
                params
            );
            total = c.rows[0].cnt;
            const approvedTotal = c.rows[0].approved_cnt || 0;
            const rejectedTotal = c.rows[0].rejected_cnt || 0;
            const correctionTotal = c.rows[0].correction_cnt || 0;

            params.push(limitNum, offset);
            const r = await pool.query(
                `SELECT m.moderation_id AS item_id,
                        m.moderation_id AS id,
                        p.post_type AS item_type,
                        p.post_type,
                        p.title,
                        COALESCE(creator.first_name || ' ' || creator.last_name, 'Staff') AS submitted_by,
                        COALESCE(creator.first_name || ' ' || creator.last_name, 'Staff') AS submitted_by_name,
                        COALESCE(pg.page_name, 'Campus Page') AS source_page,
                        COALESCE(pg.page_name, 'Campus Page') AS page_name,
                        p.created_at AS submitted_at,
                        m.decision AS current_status,
                        m.decision AS review_status,
                        m.decision,
                        COALESCE(u.first_name || ' ' || u.last_name, 'Admin') AS reviewed_by,
                        COALESCE(u.first_name || ' ' || u.last_name, 'Admin') AS reviewed_by_name,
                        COALESCE(u.first_name || ' ' || u.last_name, 'Admin') AS reviewer_name,
                        m.created_at AS reviewed_at,
                        m.created_at,
                        COALESCE(m.reason, 'Standard review') AS remarks,
                        COALESCE(m.reason, 'Standard review') AS decision_reason,
                        m.reason
                 FROM post_moderation_logs m
                 JOIN posts p ON m.post_id = p.post_id
                 LEFT JOIN pages pg ON p.page_id = pg.page_id
                 LEFT JOIN users creator ON p.creator_user_id = creator.user_id
                 LEFT JOIN users u ON m.reviewer_user_id = u.user_id
                 ${whereSql}
                 ORDER BY m.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
                params
            );
            rows = r.rows;
            analytics = {
                summaryPills: {
                    total_reviews: total,
                    approved: approvedTotal,
                    rejected: rejectedTotal
                },
                distribution: [
                    { label: 'Approved', count: approvedTotal },
                    { label: 'Rejected', count: rejectedTotal },
                    { label: 'Correction', count: correctionTotal }
                ]
            };
        }

        if (analytics && analytics.summaryPills && !Array.isArray(analytics.summaryPills)) {
            analytics.summaryPills = Object.entries(analytics.summaryPills).map(([k, v]) => ({
                label: k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
                value: v
            }));
        }

        return res.json({
            rows,
            records: rows,
            data: rows,
            analytics,
            pagination: {
                page: pageNum,
                currentPage: pageNum,
                limit: limitNum,
                total,
                totalRecords: total,
                totalPages: Math.max(1, Math.ceil(total / limitNum))
            }
        });
    } catch (error) {
        console.error('Report category error:', error);
        return res.status(500).json({ message: 'Failed to load report data.' });
    }
});

// ============================================================================
// 8. AUDIT LOGS (/api/admin/audit-logs)
// ============================================================================
router.get('/audit-logs/summary', async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT COUNT(*)::int AS "totalActions",
                    COUNT(*) FILTER (WHERE UPPER(outcome) = 'SUCCESS')::int AS "successfulActions",
                    COUNT(*) FILTER (WHERE UPPER(outcome) = 'FAILURE')::int AS "failedActions",
                    COUNT(*) FILTER (WHERE is_security_event = TRUE)::int AS "securityEvents"
             FROM audit_logs`
        );
        return res.json(result.rows[0]);
    } catch (error) {
        return res.status(500).json({ message: 'Failed to fetch audit log summary.' });
    }
});

function buildAuditFilterClauses(query) {
    const {
        search = '',
        role = '',
        module = '',
        outcome = '',
        securityOnly = 'false',
        startDate = '',
        endDate = '',
        actor = ''
    } = query;

    const params = [];
    const clauses = [];

    if (role && role !== 'ALL') {
        const normRole = String(role).toLowerCase();
        if (normRole.includes('admin')) {
            clauses.push(`LOWER(l.actor_role) IN ('admin', 'administrator')`);
        } else if (normRole.includes('staff')) {
            clauses.push(`LOWER(l.actor_role) IN ('staff', 'page staff')`);
        } else {
            params.push(normRole);
            clauses.push(`LOWER(l.actor_role) = LOWER($${params.length})`);
        }
    }

    if (module && module !== 'ALL') {
        const normMod = String(module).toLowerCase();
        if (normMod.includes('post') || normMod.includes('content') || normMod.includes('approval') || normMod.includes('announcement')) {
            clauses.push(`LOWER(l.module) IN ('posts', 'post approval', 'content feed', 'announcements', 'events')`);
        } else if (normMod.includes('verif')) {
            clauses.push(`(LOWER(l.module) = 'student verification' OR (LOWER(l.module) IN ('users', 'user management') AND LOWER(l.action) LIKE '%verif%'))`);
        } else if (normMod.includes('page')) {
            clauses.push(`LOWER(l.module) IN ('pages', 'page management')`);
        } else if (normMod.includes('user')) {
            clauses.push(`LOWER(l.module) IN ('users', 'user management')`);
        } else if (normMod.includes('setting') || normMod.includes('academic') || normMod.includes('school')) {
            clauses.push(`LOWER(l.module) IN ('settings', 'system settings')`);
        } else if (normMod.includes('archiv')) {
            clauses.push(`LOWER(l.module) IN ('archives', 'archive')`);
        } else if (normMod.includes('auth') || normMod.includes('security')) {
            clauses.push(`(LOWER(l.module) IN ('auth', 'authentication & security') OR l.is_security_event = TRUE)`);
        } else {
            params.push(normMod);
            clauses.push(`LOWER(l.module) = LOWER($${params.length})`);
        }
    }

    if (outcome && outcome !== 'ALL') {
        params.push(outcome);
        clauses.push(`LOWER(l.outcome) = LOWER($${params.length})`);
    }

    if (String(securityOnly) === 'true') {
        clauses.push(`l.is_security_event = TRUE`);
    }

    if (actor && String(actor).trim()) {
        params.push(`%${String(actor).trim()}%`);
        clauses.push(`((u.first_name || ' ' || u.last_name) ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
    }

    if (startDate && String(startDate).trim()) {
        params.push(String(startDate).trim());
        clauses.push(`DATE(l.created_at) >= DATE($${params.length})`);
    }

    if (endDate && String(endDate).trim()) {
        params.push(String(endDate).trim());
        clauses.push(`DATE(l.created_at) <= DATE($${params.length})`);
    }

    if (search && search.trim()) {
        params.push(`%${search.trim()}%`);
        clauses.push(`(l.action ILIKE $${params.length} OR l.module ILIKE $${params.length} OR COALESCE(u.email, '') ILIKE $${params.length} OR COALESCE(u.first_name || ' ' || u.last_name, '') ILIKE $${params.length} OR COALESCE(l.target_type, '') ILIKE $${params.length})`);
    }

    const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    return { params, whereSql };
}

router.get('/audit-logs', async (req, res) => {
    try {
        const { page = 1, limit = 10 } = req.query;
        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const limitNum = Math.max(1, parseInt(limit, 10) || 10);
        const offset = (pageNum - 1) * limitNum;

        const { params, whereSql } = buildAuditFilterClauses(req.query);

        const countRes = await pool.query(
            `SELECT COUNT(*)::int AS total FROM audit_logs l LEFT JOIN users u ON l.actor_user_id = u.user_id ${whereSql}`,
            params
        );
        const totalRecords = countRes.rows[0].total;
        const totalPages = Math.max(1, Math.ceil(totalRecords / limitNum));

        params.push(limitNum, offset);
        const logsRes = await pool.query(
            `SELECT l.log_id AS id,
                    l.actor_user_id,
                    l.action,
                    l.module,
                    l.target_type,
                    l.target_type AS resource_type,
                    l.target_id,
                    l.target_id AS resource_id,
                    l.outcome,
                    l.is_security_event,
                    l.ip_address,
                    l.details,
                    l.details AS metadata,
                    COALESCE(
                        l.details->>'title',
                        p.title,
                        pg.page_name,
                        l.details->>'page_name',
                        l.details->>'name',
                        NULLIF(TRIM(COALESCE(tu.first_name, '') || ' ' || COALESCE(tu.last_name, '')), ''),
                        tu.email,
                        l.details->>'email'
                    ) AS resource_title,
                    COALESCE(l.details->>'reason', l.details->>'remarks', p.archive_reason, NULL) AS reason,
                    p.post_id AS target_post_id,
                    COALESCE(p.is_archived, FALSE) AS target_post_is_archived,
                    p.title AS target_post_title,
                    p.post_type AS target_post_type,
                    p.archive_reason AS target_post_archive_reason,
                    l.created_at,
                    COALESCE(u.first_name || ' ' || u.last_name, 'System') AS actor_name,
                    COALESCE(u.first_name || ' ' || u.last_name, 'System') AS actor_label,
                    COALESCE(u.email, 'system@wmsu.edu.ph') AS actor_email,
                    COALESCE(l.actor_role, 'admin') AS actor_role
             FROM audit_logs l
             LEFT JOIN users u ON l.actor_user_id = u.user_id
             LEFT JOIN users tu
               ON LOWER(COALESCE(l.target_type, '')) = 'user'
              AND l.target_id::text ~ '^[0-9]+$'
              AND tu.user_id = l.target_id::int
             LEFT JOIN pages pg
               ON LOWER(COALESCE(l.target_type, '')) = 'page'
              AND l.target_id::text ~ '^[0-9]+$'
              AND pg.page_id = l.target_id::int
             LEFT JOIN posts p
               ON LOWER(COALESCE(l.target_type, '')) IN ('post', 'announcement', 'event')
              AND l.target_id::text ~ '^[0-9]+$'
              AND p.post_id = l.target_id::int
             ${whereSql}
             ORDER BY l.created_at DESC
             LIMIT $${params.length - 1} OFFSET $${params.length}`,
            params
        );

        return res.json({
            logs: logsRes.rows,
            totalRecords,
            totalPages,
            currentPage: pageNum,
            pagination: {
                currentPage: pageNum,
                totalPages,
                totalRecords,
                limit: limitNum
            }
        });
    } catch (error) {
        console.error('Audit logs error:', error);
        return res.status(500).json({ message: 'Failed to load audit logs.' });
    }
});

router.get('/audit-logs/export', async (req, res) => {
    try {
        const { params, whereSql } = buildAuditFilterClauses(req.query);
        const { rows } = await pool.query(
            `SELECT l.log_id,
                    l.created_at,
                    COALESCE(u.first_name || ' ' || u.last_name, 'System') AS actor_name,
                    COALESCE(u.email, 'system@wmsu.edu.ph') AS actor_email,
                    l.actor_role,
                    l.action,
                    l.module,
                    l.target_type,
                    l.target_id,
                    l.outcome,
                    l.ip_address
             FROM audit_logs l
             LEFT JOIN users u ON l.actor_user_id = u.user_id
             ${whereSql}
             ORDER BY l.created_at DESC LIMIT 2500`,
            params
        );

        let csv = 'Log ID,Timestamp,Actor Name,Actor Email,Role,Action,Module,Target Type,Target ID,Outcome,IP Address\n';
        for (const r of rows) {
            csv += [
                toCsvCell(r.log_id),
                toCsvCell(r.created_at ? new Date(r.created_at).toISOString() : ''),
                toCsvCell(r.actor_name),
                toCsvCell(r.actor_email),
                toCsvCell(r.actor_role),
                toCsvCell(r.action),
                toCsvCell(r.module),
                toCsvCell(r.target_type),
                toCsvCell(r.target_id),
                toCsvCell(r.outcome),
                toCsvCell(r.ip_address)
            ].join(',') + '\n';
        }
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="audit_logs.csv"');
        return res.send(csv);
    } catch (error) {
        console.error('Audit log export error:', error);
        return res.status(500).send('Export failed');
    }
});

// ============================================================================
// 9. SCHOOL YEAR MANAGEMENT (/api/admin/academic-years)
// Note: /api/admin/settings/* is handled by dedicated server/Routes/settingsRoutes.js
// ============================================================================

/**
 * Helper: Execute a PostgreSQL transactional School Year Switch & Automatic Data Archiving.
 * - Locks academic_years rows with FOR UPDATE
 * - Archives previous active school year (status = 'Archived', is_active = FALSE, archived_at = NOW())
 * - Activates target school year (status = 'Active', is_active = TRUE)
 * - Archives previous school year's announcements and completed/past events
 * - Preserves ongoing/upcoming events crossing school-year boundaries (and open attendance sessions)
 */
async function executeSchoolYearActivationTransaction(client, targetId, adminUserId, reasonText) {
    // 1. Lock academic_years rows to prevent race conditions
    const allYearsRes = await client.query(
        `SELECT * FROM academic_years ORDER BY academic_year_id ASC FOR UPDATE`
    );
    const targetYear = allYearsRes.rows.find(y => Number(y.academic_year_id) === Number(targetId));
    if (!targetYear) {
        const err = new Error('Selected school year does not exist.');
        err.statusCode = 404;
        throw err;
    }

    const previousActiveYears = allYearsRes.rows.filter(
        y => y.is_active && Number(y.academic_year_id) !== Number(targetId)
    );

    let archivedAnnouncementsCount = 0;
    let archivedEventsCount = 0;
    let preservedCrossYearEventsCount = 0;
    const archivedYearLabels = [];
    const completedYearIds = [];
    let preservedRegistrationsCount = 0;
    let preservedAttendanceCount = 0;

    for (const prevYear of previousActiveYears) {
        const prevLabel = `${prevYear.start_year}–${prevYear.end_year} (${prevYear.semester})`;
        archivedYearLabels.push(prevLabel);
        completedYearIds.push(prevYear.academic_year_id);
        const trimmedReason = String(reasonText || '').trim();
        const autoArchiveReason = trimmedReason
            ? (/^school year transition/i.test(trimmedReason) ? trimmedReason : `School Year Transition: ${trimmedReason}`)
            : `School Year Transition: ${prevLabel} completed & archived upon activating ${targetYear.start_year}–${targetYear.end_year} (${targetYear.semester})`;

        // Count historical registrations & attendance preserved under this school year (never deleted or detached)
        const preservedStatsRes = await client.query(
            `SELECT
                (SELECT COUNT(*)::int FROM event_registrations er JOIN posts p ON er.event_post_id = p.post_id WHERE p.academic_year_id = $1) AS reg_cnt,
                (SELECT COUNT(*)::int FROM event_attendance_records ar JOIN event_registrations er ON ar.registration_id = er.registration_id JOIN posts p ON er.event_post_id = p.post_id WHERE p.academic_year_id = $1) AS att_cnt`,
            [prevYear.academic_year_id]
        );
        preservedRegistrationsCount += (preservedStatsRes.rows[0]?.reg_cnt || 0);
        preservedAttendanceCount += (preservedStatsRes.rows[0]?.att_cnt || 0);

        // Archive previous school year's non-archived announcements (preserving original academic_year_id)
        const archAnnRes = await client.query(
            `UPDATE posts
             SET previous_status = CASE WHEN status != 'Archived' THEN status ELSE previous_status END,
                 is_archived = TRUE,
                 is_pinned = FALSE,
                 pinned_at = NULL,
                 pinned_by = NULL,
                 archive_status = 'archived',
                 status = 'Archived',
                 archived_at = NOW(),
                 archived_by = $1,
                 archive_reason = $2,
                 updated_at = NOW()
             WHERE academic_year_id = $3
               AND post_type = 'announcement'
               AND is_archived = FALSE`,
            [adminUserId, autoArchiveReason, prevYear.academic_year_id]
        );
        archivedAnnouncementsCount += archAnnRes.rowCount;

        // Count cross-year ongoing/upcoming events (or events with open attendance sessions) that must remain operational
        const crossEventsRes = await client.query(
            `SELECT COUNT(*)::int AS cnt
             FROM posts p
             LEFT JOIN event_details ed ON p.post_id = ed.post_id
             WHERE p.academic_year_id = $1
               AND p.post_type = 'event'
               AND p.is_archived = FALSE
               AND (
                   LOWER(p.status) = 'ongoing'
                   OR COALESCE(ed.end_date, ed.event_date) >= NOW()
                   OR EXISTS (
                       SELECT 1 FROM event_attendance_sessions eas
                       WHERE eas.event_post_id = p.post_id AND UPPER(eas.status) = 'OPEN'
                   )
               )`,
            [prevYear.academic_year_id]
        );
        preservedCrossYearEventsCount += (crossEventsRes.rows[0]?.cnt || 0);

        // Archive previous school year's completed/past events (without interrupting ongoing/upcoming events or open attendance sessions)
        const archEvtRes = await client.query(
            `UPDATE posts p
             SET previous_status = CASE WHEN p.status != 'Archived' THEN p.status ELSE p.previous_status END,
                 is_archived = TRUE,
                 is_pinned = FALSE,
                 pinned_at = NULL,
                 pinned_by = NULL,
                 archive_status = 'archived',
                 status = 'Archived',
                 archived_at = NOW(),
                 archived_by = $1,
                 archive_reason = $2,
                 updated_at = NOW()
             FROM event_details ed
             WHERE p.post_id = ed.post_id
               AND p.academic_year_id = $3
               AND p.post_type = 'event'
               AND p.is_archived = FALSE
               AND LOWER(p.status) != 'ongoing'
               AND COALESCE(ed.end_date, ed.event_date) < NOW()
               AND NOT EXISTS (
                   SELECT 1 FROM event_attendance_sessions eas
                   WHERE eas.event_post_id = p.post_id AND UPPER(eas.status) = 'OPEN'
               )`,
            [adminUserId, autoArchiveReason, prevYear.academic_year_id]
        );
        archivedEventsCount += archEvtRes.rowCount;

        // Mark previous active school year as Completed
        await client.query(
            `UPDATE academic_years
             SET is_active = FALSE,
                 status = 'Completed',
                 archived_at = NOW(),
                 updated_by = $1,
                 updated_at = NOW()
             WHERE academic_year_id = $2`,
            [adminUserId, prevYear.academic_year_id]
        );
    }

    // Activate the selected school year
    const activeUpdRes = await client.query(
        `UPDATE academic_years
         SET is_active = TRUE,
             status = 'Active',
             archived_at = NULL,
             updated_by = $1,
             updated_at = NOW()
         WHERE academic_year_id = $2
         RETURNING academic_year_id AS id, academic_year_id, start_year, end_year, semester, start_date, end_date, status, is_active, archived_at, created_at, updated_at`,
        [adminUserId, targetId]
    );

    // Restore posts belonging to this school year that were auto-archived during a prior school year transition
    // (leaves manually archived or moderation-taken-down posts untouched)
    const restoredPostsRes = await client.query(
        `UPDATE posts
         SET is_archived = FALSE,
             archive_status = 'active',
             status = COALESCE(
                 NULLIF(previous_status, 'Archived'),
                 CASE WHEN post_type = 'event' THEN 'Upcoming' ELSE 'Published' END
             ),
             archived_at = NULL,
             archived_by = NULL,
             archive_reason = NULL,
             updated_at = NOW()
         WHERE academic_year_id = $1
           AND is_archived = TRUE
           AND COALESCE(archive_status, 'archived') = 'archived'
           AND (
               COALESCE(archive_reason, '') ILIKE 'School Year Transition%'
               OR COALESCE(archive_reason, '') ILIKE 'Activated SY % via System Settings%'
           )
         RETURNING post_type`,
        [targetId]
    );

    const restoredAnnouncementsCount = restoredPostsRes.rows.filter(r => r.post_type === 'announcement').length;
    const restoredEventsCount = restoredPostsRes.rows.filter(r => r.post_type === 'event').length;

    return {
        activatedYear: activeUpdRes.rows[0],
        previousArchivedYears: archivedYearLabels,
        completedYearIds,
        archivedAnnouncementsCount,
        archivedEventsCount,
        restoredAnnouncementsCount,
        restoredEventsCount,
        preservedCrossYearEventsCount,
        preservedRegistrationsCount,
        preservedAttendanceCount
    };
}

router.get('/academic-years', async (req, res) => {
    try {
        const { page = 1, limit = 10, search = '', status = 'all' } = req.query;
        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const limitNum = Math.max(1, parseInt(limit, 10) || 10);
        const offset = (pageNum - 1) * limitNum;

        const params = [];
        const clauses = [];

        if (status && status !== 'all') {
            const normFilter = normalizeSchoolYearStatus(status, String(status).toLowerCase() === 'active');
            params.push(normFilter);
            clauses.push(`CASE WHEN ay.is_active THEN 'Active' ELSE COALESCE(NULLIF(ay.status, 'Archived'), 'Completed') END = $${params.length}`);
        }
        if (search && search.trim()) {
            params.push(`%${search.trim()}%`);
            clauses.push(`((ay.start_year || '-' || ay.end_year) ILIKE $${params.length} OR (ay.start_year || '–' || ay.end_year) ILIKE $${params.length} OR ay.semester ILIKE $${params.length} OR ay.status ILIKE $${params.length})`);
        }

        const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

        const [allRes, countRes] = await Promise.all([
            pool.query(
                `SELECT ay.academic_year_id AS id,
                        ay.academic_year_id,
                        ay.start_year,
                        ay.end_year,
                        (ay.start_year || '–' || ay.end_year) AS name,
                        ay.semester,
                        ay.start_date,
                        ay.end_date,
                        CASE WHEN ay.is_active THEN 'Active' ELSE COALESCE(NULLIF(ay.status, 'Archived'), 'Completed') END AS status,
                        ay.is_active,
                        ay.archived_at,
                        ay.created_at,
                        ay.updated_at,
                        COALESCE(u.first_name || ' ' || u.last_name, 'System Admin') AS updated_by_name,
                        COUNT(DISTINCT p.post_id) FILTER (WHERE p.post_type = 'announcement')::int AS announcements_count,
                        COUNT(DISTINCT p.post_id) FILTER (WHERE p.post_type = 'event')::int AS events_count,
                        COUNT(DISTINCT p.post_id) FILTER (WHERE p.is_archived = TRUE)::int AS archived_posts_count,
                        (SELECT COUNT(*)::int FROM event_registrations er JOIN posts ep ON er.event_post_id = ep.post_id WHERE ep.academic_year_id = ay.academic_year_id) AS registrations_count,
                        (SELECT COUNT(*)::int FROM event_attendance_records ar JOIN event_registrations er ON ar.registration_id = er.registration_id JOIN posts ep ON er.event_post_id = ep.post_id WHERE ep.academic_year_id = ay.academic_year_id) AS attendance_count
                 FROM academic_years ay
                 LEFT JOIN users u ON ay.updated_by = u.user_id
                 LEFT JOIN posts p ON ay.academic_year_id = p.academic_year_id
                 ${whereSql}
                 GROUP BY ay.academic_year_id, u.user_id
                 ORDER BY ay.is_active DESC, ay.start_year DESC, ay.academic_year_id DESC`,
                params
            ),
            pool.query(`SELECT COUNT(*)::int AS total FROM academic_years ay ${whereSql}`, params)
        ]);

        const total = countRes.rows[0]?.total || 0;
        const pagedRows = allRes.rows.slice(offset, offset + limitNum);

        // Always fetch the active school year even if filtered out in table
        const activeRes = await pool.query(
            `SELECT academic_year_id AS id, academic_year_id, start_year, end_year,
                    (start_year || '–' || end_year) AS name,
                    semester, start_date, end_date,
                    'Active' AS status,
                    is_active, archived_at, created_at, updated_at
             FROM academic_years
             WHERE is_active = TRUE
             ORDER BY academic_year_id DESC LIMIT 1`
        );

        const active = activeRes.rows[0] || allRes.rows[0] || {
            start_year: 2026,
            end_year: 2027,
            name: '2026–2027',
            semester: '1st Semester',
            status: 'Active',
            is_active: true
        };

        return res.json({
            current: active,
            activePeriod: active,
            history: allRes.rows,
            items: pagedRows,
            pagination: {
                page: pageNum,
                currentPage: pageNum,
                limit: limitNum,
                total,
                totalRecords: total,
                totalPages: Math.max(1, Math.ceil(total / limitNum))
            }
        });
    } catch (error) {
        console.error('Fetch academic years error:', error);
        return res.status(500).json({ message: 'Failed to load academic years.' });
    }
});

// GET /api/admin/academic-years/:id/details — Read-only School Year History inspector
router.get('/academic-years/:id/details', async (req, res) => {
    try {
        const ayId = Number(req.params.id);
        if (!Number.isInteger(ayId) || ayId <= 0) {
            return res.status(400).json({ message: 'Invalid school year ID.' });
        }

        const resDetails = await pool.query(
            `SELECT ay.academic_year_id AS id,
                    ay.academic_year_id,
                    ay.start_year,
                    ay.end_year,
                    (ay.start_year || '–' || ay.end_year) AS name,
                    ay.semester,
                    ay.start_date,
                    ay.end_date,
                    CASE WHEN ay.is_active THEN 'Active' ELSE COALESCE(NULLIF(ay.status, 'Archived'), 'Completed') END AS status,
                    ay.is_active,
                    ay.archived_at,
                    ay.created_at,
                    ay.updated_at,
                    COALESCE(u.first_name || ' ' || u.last_name, 'System Admin') AS updated_by_name,
                    (SELECT COUNT(*)::int FROM posts p WHERE p.academic_year_id = ay.academic_year_id AND p.post_type = 'announcement') AS announcements_count,
                    (SELECT COUNT(*)::int FROM posts p WHERE p.academic_year_id = ay.academic_year_id AND p.post_type = 'event') AS events_count,
                    (SELECT COUNT(*)::int FROM posts p WHERE p.academic_year_id = ay.academic_year_id AND p.is_archived = TRUE) AS archived_posts_count,
                    (SELECT COUNT(*)::int FROM posts p WHERE p.academic_year_id = ay.academic_year_id AND p.is_archived = TRUE AND p.post_type = 'announcement') AS archived_announcements_count,
                    (SELECT COUNT(*)::int FROM posts p WHERE p.academic_year_id = ay.academic_year_id AND p.is_archived = TRUE AND p.post_type = 'event') AS archived_events_count,
                    (SELECT COUNT(*)::int FROM event_registrations er JOIN posts p ON er.event_post_id = p.post_id WHERE p.academic_year_id = ay.academic_year_id) AS registrations_count,
                    (SELECT COUNT(*)::int FROM event_attendance_records ar JOIN event_registrations er ON ar.registration_id = er.registration_id JOIN posts p ON er.event_post_id = p.post_id WHERE p.academic_year_id = ay.academic_year_id) AS attendance_count
             FROM academic_years ay
             LEFT JOIN users u ON ay.updated_by = u.user_id
             WHERE ay.academic_year_id = $1`,
            [ayId]
        );

        if (resDetails.rowCount === 0) {
            return res.status(404).json({ message: 'School year not found.' });
        }

        return res.json({ schoolYear: resDetails.rows[0] });
    } catch (error) {
        console.error('Fetch school year details error:', error);
        return res.status(500).json({ message: 'Failed to load school year details.' });
    }
});

// GET /api/admin/academic-years/:id/activation-preview — Pre-activation impact check
router.get('/academic-years/:id/activation-preview', async (req, res) => {
    try {
        const targetId = Number(req.params.id);
        if (!Number.isInteger(targetId) || targetId <= 0) {
            return res.status(400).json({ message: 'Invalid school year ID.' });
        }

        const [targetRes, activeRes] = await Promise.all([
            pool.query(
                `SELECT academic_year_id AS id, academic_year_id, start_year, end_year, semester, start_date, end_date,
                        CASE WHEN is_active THEN 'Active' ELSE COALESCE(NULLIF(status, 'Archived'), 'Completed') END AS status,
                        is_active
                 FROM academic_years WHERE academic_year_id = $1`,
                [targetId]
            ),
            pool.query(
                `SELECT academic_year_id AS id, academic_year_id, start_year, end_year, semester, start_date, end_date,
                        'Active' AS status, is_active
                 FROM academic_years WHERE is_active = TRUE ORDER BY academic_year_id DESC LIMIT 1`
            )
        ]);

        if (targetRes.rowCount === 0) {
            return res.status(404).json({ message: 'Target school year not found.' });
        }

        const targetYear = targetRes.rows[0];
        if (targetYear.is_active) {
            return res.status(400).json({ message: 'This school year is already active.' });
        }

        const currentActive = activeRes.rows[0] || null;
        let impact = {
            announcementsToArchive: 0,
            eventsToArchive: 0,
            preservedCrossYearEvents: 0,
            preservedRegistrations: 0,
            preservedAttendanceRecords: 0
        };

        if (currentActive) {
            const impactRes = await pool.query(
                `SELECT
                    (SELECT COUNT(*)::int FROM posts WHERE academic_year_id = $1 AND post_type = 'announcement' AND is_archived = FALSE) AS announcements_to_archive,
                    (SELECT COUNT(*)::int FROM posts p JOIN event_details ed ON p.post_id = ed.post_id
                     WHERE p.academic_year_id = $1 AND p.post_type = 'event' AND p.is_archived = FALSE
                       AND LOWER(p.status) != 'ongoing' AND COALESCE(ed.end_date, ed.event_date) < NOW()
                       AND NOT EXISTS (SELECT 1 FROM event_attendance_sessions eas WHERE eas.event_post_id = p.post_id AND UPPER(eas.status) = 'OPEN')) AS events_to_archive,
                    (SELECT COUNT(*)::int FROM posts p LEFT JOIN event_details ed ON p.post_id = ed.post_id
                     WHERE p.academic_year_id = $1 AND p.post_type = 'event' AND p.is_archived = FALSE
                       AND (LOWER(p.status) = 'ongoing' OR COALESCE(ed.end_date, ed.event_date) >= NOW()
                            OR EXISTS (SELECT 1 FROM event_attendance_sessions eas WHERE eas.event_post_id = p.post_id AND UPPER(eas.status) = 'OPEN'))) AS cross_year_events,
                    (SELECT COUNT(*)::int FROM event_registrations er JOIN posts p ON er.event_post_id = p.post_id WHERE p.academic_year_id = $1) AS preserved_registrations,
                    (SELECT COUNT(*)::int FROM event_attendance_records ar JOIN event_registrations er ON ar.registration_id = er.registration_id JOIN posts p ON er.event_post_id = p.post_id WHERE p.academic_year_id = $1) AS preserved_attendance`,
                [currentActive.academic_year_id]
            );
            const row = impactRes.rows[0] || {};
            impact = {
                announcementsToArchive: row.announcements_to_archive || 0,
                eventsToArchive: row.events_to_archive || 0,
                preservedCrossYearEvents: row.cross_year_events || 0,
                preservedRegistrations: row.preserved_registrations || 0,
                preservedAttendanceRecords: row.preserved_attendance || 0
            };
        }

        return res.json({
            eligible: true,
            currentActiveYear: currentActive,
            targetYear,
            impact
        });
    } catch (error) {
        console.error('Activation preview error:', error);
        return res.status(500).json({ message: 'Failed to compute school year activation preview.' });
    }
});

const saveAcademicYear = async (req, res) => {
    const client = await pool.connect();
    try {
        const {
            start_year,
            end_year,
            semester = '1st Semester',
            start_date,
            end_date,
            status,
            is_active = false,
            set_active = false,
            reason
        } = req.body;

        const validation = validateSchoolYearInput({ start_year, end_year, semester, start_date, end_date, status });
        if (!validation.valid) {
            return res.status(400).json({ message: validation.errors[0], errors: validation.errors });
        }

        const {
            start_year: sYear,
            end_year: eYear,
            semester: cleanSem,
            start_date: effectiveStartDate,
            end_date: effectiveEndDate,
            status: normalizedStatus
        } = validation.normalized;

        const shouldActivate = Boolean(is_active || set_active || String(status).toLowerCase() === 'active');
        const initialStatus = shouldActivate ? 'Upcoming' : (normalizedStatus === 'Active' ? 'Upcoming' : normalizedStatus);

        await client.query('BEGIN');

        const conflict = await checkSchoolYearConflicts(client, {
            start_year: sYear,
            end_year: eYear,
            semester: cleanSem,
            start_date: effectiveStartDate,
            end_date: effectiveEndDate
        });

        let targetAcademicYearId = null;
        let createdNew = false;

        if (conflict) {
            if (conflict.conflictType === 'overlap') {
                await client.query('ROLLBACK');
                return res.status(409).json({ message: conflict.message });
            }
            if (!shouldActivate) {
                await client.query('ROLLBACK');
                return res.status(409).json({ message: conflict.message });
            }
            targetAcademicYearId = conflict.existing.academic_year_id;
            await client.query(
                `UPDATE academic_years
                 SET start_date = COALESCE($1, start_date),
                     end_date = COALESCE($2, end_date),
                     updated_by = $3,
                     updated_at = NOW()
                 WHERE academic_year_id = $4`,
                [effectiveStartDate, effectiveEndDate, req.user.user_id, targetAcademicYearId]
            );
        } else {
            const ins = await client.query(
                `INSERT INTO academic_years (start_year, end_year, semester, start_date, end_date, status, is_active, updated_by)
                 VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7)
                 RETURNING academic_year_id AS id, academic_year_id, start_year, end_year, semester, start_date, end_date, status, is_active, created_at, updated_at`,
                [sYear, eYear, cleanSem, effectiveStartDate, effectiveEndDate, initialStatus, req.user.user_id]
            );
            targetAcademicYearId = ins.rows[0].academic_year_id;
            createdNew = true;
        }

        let transitionSummary = null;
        let resultRow = null;

        if (shouldActivate) {
            transitionSummary = await executeSchoolYearActivationTransaction(
                client,
                targetAcademicYearId,
                req.user.user_id,
                reason
            );
            resultRow = transitionSummary.activatedYear;
        } else {
            const fetched = await client.query(
                `SELECT academic_year_id AS id, academic_year_id, start_year, end_year, semester, start_date, end_date, status, is_active, created_at, updated_at
                 FROM academic_years WHERE academic_year_id = $1`,
                [targetAcademicYearId]
            );
            resultRow = fetched.rows[0];
        }

        await client.query('COMMIT');

        if (createdNew) {
            await logAudit(req, {
                action: `Created School Year ${sYear}–${eYear} (${cleanSem})`,
                module: 'settings',
                targetType: 'academic_year',
                targetId: targetAcademicYearId,
                details: { start_year: sYear, end_year: eYear, semester: cleanSem, start_date: effectiveStartDate, end_date: effectiveEndDate, status: resultRow.status }
            });
        }
        if (shouldActivate && transitionSummary) {
            if (transitionSummary.previousArchivedYears?.length > 0) {
                await logAudit(req, {
                    action: `Completed & Auto-Archived Previous School Year (${transitionSummary.previousArchivedYears.join(', ')})`,
                    module: 'archives',
                    targetType: 'academic_year',
                    targetId: transitionSummary.completedYearIds?.[0] || targetAcademicYearId,
                    details: {
                        completed_years: transitionSummary.previousArchivedYears,
                        archived_announcements: transitionSummary.archivedAnnouncementsCount,
                        archived_events: transitionSummary.archivedEventsCount,
                        preserved_cross_year_events: transitionSummary.preservedCrossYearEventsCount,
                        preserved_registrations: transitionSummary.preservedRegistrationsCount,
                        preserved_attendance: transitionSummary.preservedAttendanceCount,
                        reason: reason || 'School year transition'
                    }
                });
            }
            await logAudit(req, {
                action: `Activated School Year ${sYear}–${eYear} (${cleanSem})`,
                module: 'settings',
                targetType: 'academic_year',
                targetId: targetAcademicYearId,
                details: transitionSummary
            });
        }

        return res.status(createdNew ? 201 : 200).json({
            message: shouldActivate
                ? `School Year ${sYear}–${eYear} (${cleanSem}) is now Active. Previous school year data has been marked Completed & archived.`
                : `School Year ${sYear}–${eYear} (${cleanSem}) created successfully.`,
            current: resultRow,
            activePeriod: resultRow,
            transitionSummary
        });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Save academic year error:', error);
        return res.status(error.statusCode || 500).json({ message: error.message || 'Failed to save school year.' });
    } finally {
        client.release();
    }
};
router.post('/academic-years', saveAcademicYear);
router.put('/academic-years', saveAcademicYear);

router.put('/academic-years/:id', async (req, res) => {
    const client = await pool.connect();
    try {
        const ayId = Number(req.params.id);
        if (!Number.isInteger(ayId) || ayId <= 0) {
            return res.status(400).json({ message: 'Invalid school year ID.' });
        }

        const { start_year, end_year, semester, start_date, end_date, status } = req.body;

        const existingRes = await client.query(`SELECT * FROM academic_years WHERE academic_year_id = $1`, [ayId]);
        if (existingRes.rowCount === 0) {
            return res.status(404).json({ message: 'School year not found.' });
        }
        const existing = existingRes.rows[0];

        const validation = validateSchoolYearInput({
            start_year: start_year ?? existing.start_year,
            end_year: end_year ?? existing.end_year,
            semester: semester ?? existing.semester,
            start_date: start_date || (existing.start_date ? String(existing.start_date).slice(0, 10) : undefined),
            end_date: end_date || (existing.end_date ? String(existing.end_date).slice(0, 10) : undefined),
            status: status ?? existing.status
        });
        if (!validation.valid) {
            return res.status(400).json({ message: validation.errors[0], errors: validation.errors });
        }

        const {
            start_year: sYear,
            end_year: eYear,
            semester: sem,
            start_date: sDate,
            end_date: eDate,
            status: normalizedStatus
        } = validation.normalized;

        const conflict = await checkSchoolYearConflicts(client, {
            start_year: sYear,
            end_year: eYear,
            semester: sem,
            start_date: sDate,
            end_date: eDate,
            excludeId: ayId
        });
        if (conflict) {
            return res.status(409).json({ message: conflict.message });
        }

        const wantsActive = String(status || '').trim().toLowerCase() === 'active';
        const nextStatus = wantsActive
            ? 'Active'
            : (['Archived', 'Upcoming', 'Inactive'].includes(normalizedStatus) ? normalizedStatus : existing.status);
        const nextIsActive = nextStatus === 'Active';

        await client.query('BEGIN');
        if (nextIsActive && !existing.is_active) {
            await client.query(
                `UPDATE academic_years
                 SET is_active = FALSE,
                     status = CASE WHEN LOWER(status) = 'active' THEN 'Archived' ELSE status END,
                     updated_at = NOW()
                 WHERE academic_year_id != $1 AND is_active = TRUE`,
                [ayId]
            );
        }

        const upd = await client.query(
            `UPDATE academic_years
             SET start_year = $1,
                 end_year = $2,
                 semester = $3,
                 start_date = $4,
                 end_date = $5,
                 status = $6,
                 is_active = $7,
                 updated_by = $8,
                 updated_at = NOW()
             WHERE academic_year_id = $9
             RETURNING academic_year_id AS id, academic_year_id, start_year, end_year, semester, start_date, end_date, status, is_active, archived_at, created_at, updated_at`,
            [sYear, eYear, sem, sDate, eDate, nextStatus, nextIsActive, req.user.user_id, ayId]
        );
        await client.query('COMMIT');

        await logAudit(req, {
            action: `Updated School Year ${sYear}–${eYear} (${sem})`,
            module: 'settings',
            targetType: 'academic_year',
            targetId: ayId,
            details: { start_year: sYear, end_year: eYear, semester: sem, start_date: sDate, end_date: eDate, status: nextStatus }
        });

        return res.json({ message: 'School year updated successfully.', item: upd.rows[0] });
    } catch (error) {
        console.error('Update academic year error:', error);
        return res.status(500).json({ message: 'Failed to update school year.' });
    } finally {
        client.release();
    }
});

const handleActivateAcademicYear = async (req, res) => {
    const client = await pool.connect();
    try {
        const targetId = Number(req.params.id);
        if (!Number.isInteger(targetId) || targetId <= 0) {
            return res.status(400).json({ message: 'Invalid school year ID.' });
        }

        const { reason } = req.body || {};

        await client.query('BEGIN');

        const checkRes = await client.query(
            `SELECT * FROM academic_years WHERE academic_year_id = $1 FOR UPDATE`,
            [targetId]
        );
        if (checkRes.rowCount === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'School year not found.' });
        }
        const target = checkRes.rows[0];
        if (target.is_active) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'This school year is already active.' });
        }
        if (target.start_date && target.end_date && new Date(target.start_date) >= new Date(target.end_date)) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'Cannot activate a school year with an invalid date range.' });
        }

        const transitionSummary = await executeSchoolYearActivationTransaction(
            client,
            targetId,
            req.user.user_id,
            reason
        );

        await client.query('COMMIT');

        const active = transitionSummary.activatedYear;
        if (transitionSummary.previousArchivedYears?.length > 0) {
            await logAudit(req, {
                action: `Completed & Auto-Archived Previous School Year (${transitionSummary.previousArchivedYears.join(', ')})`,
                module: 'archives',
                targetType: 'academic_year',
                targetId: transitionSummary.completedYearIds?.[0] || targetId,
                details: {
                    completed_years: transitionSummary.previousArchivedYears,
                    archived_announcements: transitionSummary.archivedAnnouncementsCount,
                    archived_events: transitionSummary.archivedEventsCount,
                    preserved_cross_year_events: transitionSummary.preservedCrossYearEventsCount,
                    preserved_registrations: transitionSummary.preservedRegistrationsCount,
                    preserved_attendance: transitionSummary.preservedAttendanceCount,
                    reason: reason || `Activated ${formatSchoolYearLabel(active)}`
                }
            });
        }

        await logAudit(req, {
            action: `Activated School Year ${active.start_year}–${active.end_year} (${active.semester})`,
            module: 'settings',
            targetType: 'academic_year',
            targetId: targetId,
            details: transitionSummary
        });

        const restoredTotal = (transitionSummary.restoredAnnouncementsCount || 0) + (transitionSummary.restoredEventsCount || 0);
        const restoredNote = restoredTotal > 0
            ? ` Restored ${transitionSummary.restoredAnnouncementsCount} announcements and ${transitionSummary.restoredEventsCount} events from this school year.`
            : '';

        return res.json({
            message: `Activated School Year ${active.start_year}–${active.end_year} (${active.semester}). Previous school year marked Completed (${transitionSummary.archivedAnnouncementsCount} announcements, ${transitionSummary.archivedEventsCount} events archived; ${transitionSummary.preservedRegistrationsCount} registrations & ${transitionSummary.preservedAttendanceCount} attendance records preserved).${restoredNote}`,
            current: active,
            activePeriod: active,
            transitionSummary
        });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Activate academic year error:', error);
        return res.status(error.statusCode || 500).json({ message: error.message || 'Failed to activate school year.' });
    } finally {
        client.release();
    }
};
router.post('/academic-years/:id/activate', handleActivateAcademicYear);
router.put('/academic-years/:id/activate', handleActivateAcademicYear);
router.patch('/academic-years/:id/activate', handleActivateAcademicYear);

// Categories & Colleges/Departments Management in System Settings
router.get('/categories', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT pc.category_id AS id,
                    pc.category_name AS name,
                    pc.description,
                    COUNT(p.post_id)::int AS posts_count
             FROM post_categories pc
             LEFT JOIN posts p ON pc.category_id = p.category_id
             GROUP BY pc.category_id
             ORDER BY pc.category_id ASC`
        );
        return res.json({ categories: rows });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load categories.' });
    }
});

router.post('/categories', async (req, res) => {
    try {
        const { name, description } = req.body;
        if (!name || !String(name).trim()) {
            return res.status(400).json({ message: 'Category name is required.' });
        }
        const ins = await pool.query(
            `INSERT INTO post_categories (category_name, description)
             VALUES ($1, $2)
             RETURNING category_id AS id, category_name AS name, description`,
            [String(name).trim(), description || '']
        );
        await logAudit(req, {
            action: `Created Category (${name})`,
            module: 'settings',
            targetType: 'category',
            targetId: ins.rows[0].id
        });
        return res.status(201).json({ message: 'Category created.', category: ins.rows[0] });
    } catch (error) {
        return res.status(400).json({ message: 'Category already exists or invalid input.' });
    }
});

router.put('/categories/:id', async (req, res) => {
    try {
        const catId = Number(req.params.id);
        const { name, description } = req.body;
        const upd = await pool.query(
            `UPDATE post_categories
             SET category_name = COALESCE($1, category_name),
                 description = COALESCE($2, description)
             WHERE category_id = $3
             RETURNING category_id AS id, category_name AS name, description`,
            [name ? String(name).trim() : null, description !== undefined ? description : null, catId]
        );
        await logAudit(req, {
            action: `Updated Category #${catId}`,
            module: 'settings',
            targetType: 'category',
            targetId: catId
        });
        return res.json({ message: 'Category updated.', category: upd.rows[0] });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to update category.' });
    }
});

router.get('/departments', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT d.department_id AS id,
                    d.department_code AS code,
                    d.department_name AS name,
                    d.status,
                    COUNT(DISTINCT sp.user_id)::int AS students_count,
                    COUNT(DISTINCT pr.program_id)::int AS programs_count
             FROM departments d
             LEFT JOIN student_profiles sp ON d.department_id = sp.department_id
             LEFT JOIN programs pr ON d.department_id = pr.department_id
             GROUP BY d.department_id
             ORDER BY d.department_name ASC`
        );
        return res.json({ departments: rows });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load colleges/departments.' });
    }
});

router.post('/departments', async (req, res) => {
    try {
        const { code, name, status = 'Active' } = req.body;
        if (!code || !name) {
            return res.status(400).json({ message: 'Department code and name are required.' });
        }
        const ins = await pool.query(
            `INSERT INTO departments (department_code, department_name, status)
             VALUES ($1, $2, $3)
             RETURNING department_id AS id, department_code AS code, department_name AS name, status`,
            [String(code).trim().toUpperCase(), String(name).trim(), status]
        );
        await logAudit(req, {
            action: `Created College/Department (${code})`,
            module: 'settings',
            targetType: 'department',
            targetId: ins.rows[0].id
        });
        return res.status(201).json({ message: 'College/Department created.', department: ins.rows[0] });
    } catch (error) {
        return res.status(400).json({ message: 'College/Department code or name already exists.' });
    }
});

router.put('/departments/:id', async (req, res) => {
    try {
        const deptId = Number(req.params.id);
        const { code, name, status } = req.body;
        const upd = await pool.query(
            `UPDATE departments
             SET department_code = COALESCE($1, department_code),
                 department_name = COALESCE($2, department_name),
                 status = COALESCE($3, status)
             WHERE department_id = $4
             RETURNING department_id AS id, department_code AS code, department_name AS name, status`,
            [code ? String(code).trim().toUpperCase() : null, name ? String(name).trim() : null, status || null, deptId]
        );
        await logAudit(req, {
            action: `Updated College/Department #${deptId}`,
            module: 'settings',
            targetType: 'department',
            targetId: deptId
        });
        return res.json({ message: 'College/Department updated.', department: upd.rows[0] });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to update college/department.' });
    }
});

// ============================================================================
// 10. ADMIN NOTIFICATIONS (/api/admin/notifications)
// ============================================================================
router.get('/notifications', async (req, res) => {
    try {
        await ensureNotificationSchema(pool);
        const includeArchived = req.query.includeArchived === 'true';
        const { rows } = await pool.query(
            `SELECT n.notification_id, n.recipient_user_id, n.actor_user_id,
                    n.page_id, n.post_id, n.notification_scope, n.type,
                    n.title, n.message, n.is_read, n.read_at, n.is_archived, n.created_at,
                    pg.page_name, pg.page_code, pg.avatar_url AS page_avatar_url, po.post_type
             FROM notifications n
             LEFT JOIN pages pg ON n.page_id = pg.page_id
             LEFT JOIN posts po ON n.post_id = po.post_id
             WHERE n.recipient_user_id = $1
               AND LOWER(n.notification_scope) = 'admin'
               AND ($2::boolean = TRUE OR n.is_archived = FALSE)
             ORDER BY n.created_at DESC
             LIMIT 100`,
            [req.user.user_id, includeArchived]
        );
        const notifications = rows.map(formatNotificationRow);
        const unreadCount = notifications.filter((n) => !n.is_read && !n.is_archived).length;
        return res.json({ notifications, unreadCount });
    } catch (error) {
        console.error('Admin notifications fetch error:', error);
        return res.status(500).json({ message: 'Failed to fetch admin notifications.' });
    }
});

const markAdminNotifRead = async (req, res) => {
    try {
        const notifId = Number(req.params.id);
        const isRead = req.body?.is_read !== undefined ? Boolean(req.body.is_read) : true;
        await pool.query(
            `UPDATE notifications
             SET is_read = $1,
                 read_at = CASE WHEN $1 THEN COALESCE(read_at, NOW()) ELSE NULL END
             WHERE notification_id = $2 AND recipient_user_id = $3`,
            [isRead, notifId, req.user.user_id]
        );
        return res.json({ message: isRead ? 'Notification marked as read.' : 'Notification marked as unread.', is_read: isRead });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to update notification read status.' });
    }
};
router.put('/notifications/:id/read', markAdminNotifRead);
router.patch('/notifications/:id/read', markAdminNotifRead);
router.post('/notifications/:id/read', markAdminNotifRead);

const markAllAdminNotifsRead = async (req, res) => {
    try {
        await pool.query(
            `UPDATE notifications
             SET is_read = TRUE, read_at = COALESCE(read_at, NOW())
             WHERE recipient_user_id = $1
               AND LOWER(notification_scope) = 'admin'
               AND is_read = FALSE`,
            [req.user.user_id]
        );
        return res.json({ message: 'All admin notifications marked as read.' });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to mark notifications as read.' });
    }
};
router.put('/notifications/read-all', markAllAdminNotifsRead);
router.patch('/notifications/read-all', markAllAdminNotifsRead);
router.post('/notifications/read-all', markAllAdminNotifsRead);

const archiveAdminNotif = async (req, res) => {
    try {
        const notifId = Number(req.params.id);
        const isArchived = req.body?.is_archived !== undefined ? Boolean(req.body.is_archived) : true;
        await pool.query(
            `UPDATE notifications
             SET is_archived = $1
             WHERE notification_id = $2 AND recipient_user_id = $3`,
            [isArchived, notifId, req.user.user_id]
        );
        return res.json({ message: 'Notification archive state updated.' });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to update archive status.' });
    }
};
router.put('/notifications/:id/archive', archiveAdminNotif);
router.patch('/notifications/:id/archive', archiveAdminNotif);
router.post('/notifications/:id/archive', archiveAdminNotif);

router.delete('/notifications/:id', async (req, res) => {
    try {
        const notifId = Number(req.params.id);
        await pool.query(
            `DELETE FROM notifications WHERE notification_id = $1 AND recipient_user_id = $2`,
            [notifId, req.user.user_id]
        );
        return res.json({ message: 'Notification deleted.' });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to delete notification.' });
    }
});

router.get('/sidebar-counts', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                (SELECT COUNT(*)::int FROM posts WHERE is_archived = FALSE AND LOWER(moderation_status) = 'pending') AS pending_posts,
                (SELECT COUNT(*)::int FROM pages WHERE LOWER(status) = 'pending') AS pending_pages
        `);
        const row = result.rows[0] || {};
        return res.status(200).json({
            pendingPosts: row.pending_posts || 0,
            pendingPages: row.pending_pages || 0
        });
    } catch (error) {
        console.error('Failed to fetch admin sidebar counts:', error);
        return res.status(500).json({ message: 'Failed to fetch sidebar counts.' });
    }
});

module.exports = router;
