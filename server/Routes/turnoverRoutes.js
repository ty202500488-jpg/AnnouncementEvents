const express = require('express');
const router = express.Router();
const pool = require('../db');
const {
    authenticateUser,
    requireAdmin,
    assertMyPageAccess,
    logAudit
} = require('../middleware/auth');
const {
    ensureSchoolYearSchema,
    getActiveAcademicYear,
    formatSchoolYearLabel
} = require('../utils/schoolYearHelper');
const {
    ensureTurnoverSchema,
    createTransferRequest,
    respondToTransferRequest,
    reviewTransferRequestByAdmin,
    applyPageTransferInTransaction,
    markPageVacantInTransaction,
    retainPageStaffInTransaction,
    assignVacantPageManager,
    evaluateTransitionValidation,
    sendTurnoverNotification
} = require('../utils/turnoverHelper');

// Ensure schemas on load (non-blocking)
ensureSchoolYearSchema(pool).catch(() => {});
ensureTurnoverSchema(pool).catch(() => {});

async function fetchTransitionWithDetails(db, transitionId) {
    const trRes = await db.query(
        `SELECT t.*,
                fy.start_year AS from_start_year, fy.end_year AS from_end_year, fy.semester AS from_semester,
                ty.start_year AS to_start_year, ty.end_year AS to_end_year, ty.semester AS to_semester,
                ty.status AS to_status, ty.is_active AS to_is_active,
                COALESCE(iu.first_name || ' ' || iu.last_name, 'MISTO Admin') AS initiated_by_name
         FROM school_year_transitions t
         LEFT JOIN academic_years fy ON t.from_academic_year_id = fy.academic_year_id
         JOIN academic_years ty ON t.to_academic_year_id = ty.academic_year_id
         LEFT JOIN users iu ON t.initiated_by = iu.user_id
         WHERE t.transition_id = $1`,
        [Number(transitionId)]
    );
    if (trRes.rowCount === 0) return null;
    const transition = trRes.rows[0];

    const decRes = await db.query(
        `SELECT d.*,
                p.page_name, p.page_code, p.page_type, p.status AS page_status, p.management_status,
                COALESCE(dept.department_name, org.organization_name, INITCAP(p.page_type)) AS page_category,
                pu.first_name || ' ' || pu.last_name AS previous_staff_name,
                pu.email AS previous_staff_email,
                inu.first_name || ' ' || inu.last_name AS incoming_staff_name,
                inu.email AS incoming_staff_email,
                ptr.status AS transfer_status,
                ptr.incoming_decision_at,
                ptr.review_remarks AS transfer_review_remarks
         FROM school_year_transition_decisions d
         JOIN pages p ON d.page_id = p.page_id
         LEFT JOIN departments dept ON p.department_id = dept.department_id
         LEFT JOIN organizations org ON p.organization_id = org.organization_id
         LEFT JOIN users pu ON d.previous_staff_id = pu.user_id
         LEFT JOIN users inu ON d.incoming_staff_id = inu.user_id
         LEFT JOIN page_transfer_requests ptr ON d.transfer_request_id = ptr.transfer_id
         WHERE d.transition_id = $1
         ORDER BY p.page_name ASC`,
        [Number(transitionId)]
    );

    const fromAyId = transition.from_academic_year_id;
    let pendingItems = {
        totalAnnouncements: 0,
        totalEvents: 0,
        totalRegistrations: 0,
        totalAttendance: 0,
        pendingAnnouncements: 0,
        pendingEvents: 0,
        unfinishedEvents: 0
    };

    if (fromAyId) {
        const statsRes = await db.query(
            `SELECT
                (SELECT COUNT(*)::int FROM posts WHERE academic_year_id = $1 AND post_type = 'announcement') AS total_announcements,
                (SELECT COUNT(*)::int FROM posts WHERE academic_year_id = $1 AND post_type = 'event') AS total_events,
                (SELECT COUNT(*)::int FROM event_registrations er JOIN posts p ON er.event_post_id = p.post_id WHERE p.academic_year_id = $1) AS total_registrations,
                (SELECT COUNT(*)::int FROM event_attendance_records ar JOIN event_registrations er ON ar.registration_id = er.registration_id JOIN posts p ON er.event_post_id = p.post_id WHERE p.academic_year_id = $1) AS total_attendance,
                (SELECT COUNT(*)::int FROM posts WHERE academic_year_id = $1 AND post_type = 'announcement' AND is_archived = FALSE AND LOWER(moderation_status) = 'pending') AS pending_announcements,
                (SELECT COUNT(*)::int FROM posts WHERE academic_year_id = $1 AND post_type = 'event' AND is_archived = FALSE AND LOWER(moderation_status) = 'pending') AS pending_events,
                (SELECT COUNT(*)::int FROM posts p LEFT JOIN event_details ed ON p.post_id = ed.post_id
                 WHERE p.academic_year_id = $1 AND p.post_type = 'event' AND p.is_archived = FALSE
                   AND (LOWER(p.status) = 'ongoing' OR COALESCE(ed.end_date, ed.event_date) >= NOW()
                        OR EXISTS (SELECT 1 FROM event_attendance_sessions eas WHERE eas.event_post_id = p.post_id AND UPPER(eas.status) = 'OPEN'))) AS unfinished_events`,
            [fromAyId]
        );
        const s = statsRes.rows[0] || {};
        pendingItems = {
            totalAnnouncements: s.total_announcements || 0,
            totalEvents: s.total_events || 0,
            totalRegistrations: s.total_registrations || 0,
            totalAttendance: s.total_attendance || 0,
            pendingAnnouncements: s.pending_announcements || 0,
            pendingEvents: s.pending_events || 0,
            unfinishedEvents: s.unfinished_events || 0
        };
    }

    const validation = evaluateTransitionValidation({
        transition,
        targetYear: { is_active: transition.to_is_active },
        decisions: decRes.rows,
        pendingItems
    });

    return {
        transition,
        decisions: decRes.rows,
        pendingItems,
        validation
    };
}

// =============================================================================
// ADMIN (MISTO) SCHOOL YEAR TRANSITION & ANNUAL TURNOVER ROUTES
// =============================================================================

// GET /api/admin/school-year-transitions/overview
router.get('/admin/school-year-transitions/overview', requireAdmin, async (req, res) => {
    try {
        await ensureSchoolYearSchema(pool);
        await ensureTurnoverSchema(pool);

        const [yearsRes, activeTrRes, historyTrRes, statsRes, vacantPagesRes] = await Promise.all([
            pool.query(
                `SELECT academic_year_id AS id, academic_year_id, start_year, end_year, semester,
                        start_date, end_date, status, is_active, activated_at, completed_at, archived_at, created_at
                 FROM academic_years
                 ORDER BY is_active DESC, start_year DESC, academic_year_id DESC`
            ),
            pool.query(
                `SELECT transition_id FROM school_year_transitions
                 WHERE status IN ('In Progress', 'Ready')
                 ORDER BY transition_id DESC LIMIT 1`
            ),
            pool.query(
                `SELECT t.*,
                        fy.start_year AS from_start_year, fy.end_year AS from_end_year, fy.semester AS from_semester,
                        ty.start_year AS to_start_year, ty.end_year AS to_end_year, ty.semester AS to_semester,
                        COALESCE(iu.first_name || ' ' || iu.last_name, 'MISTO Admin') AS initiated_by_name,
                        COALESCE(cu.first_name || ' ' || cu.last_name, NULL) AS completed_by_name
                 FROM school_year_transitions t
                 LEFT JOIN academic_years fy ON t.from_academic_year_id = fy.academic_year_id
                 JOIN academic_years ty ON t.to_academic_year_id = ty.academic_year_id
                 LEFT JOIN users iu ON t.initiated_by = iu.user_id
                 LEFT JOIN users cu ON t.completed_by = cu.user_id
                 ORDER BY t.initiated_at DESC
                 LIMIT 25`
            ),
            pool.query(
                `SELECT
                    (SELECT COUNT(*)::int FROM posts WHERE is_archived = TRUE) AS total_archived_records,
                    (SELECT COUNT(*)::int FROM pages WHERE LOWER(COALESCE(status, 'pending')) IN ('approved', 'active')) AS total_org_pages,
                    (SELECT COUNT(*)::int FROM pages WHERE LOWER(COALESCE(management_status, 'active')) = 'vacant') AS vacant_pages,
                    (SELECT COUNT(*)::int FROM page_transfer_requests WHERE status IN ('Pending Incoming Acceptance', 'Pending Admin Approval')) AS pending_transfers`
            ),
            pool.query(
                `SELECT p.page_id, p.page_name, p.page_code, p.page_type, p.management_status,
                        COALESCE(d.department_name, o.organization_name, INITCAP(p.page_type)) AS page_category,
                        COALESCE((SELECT COUNT(*)::int FROM page_follows pf WHERE pf.page_id = p.page_id), 0) AS followers_count
                 FROM pages p
                 LEFT JOIN departments d ON p.department_id = d.department_id
                 LEFT JOIN organizations o ON p.organization_id = o.organization_id
                 WHERE LOWER(COALESCE(p.management_status, 'active')) = 'vacant'
                 ORDER BY p.page_name ASC`
            )
        ]);

        const allYears = yearsRes.rows || [];
        const currentYear = allYears.find((y) => y.is_active) || null;
        const previousYear = allYears.find((y) => !y.is_active && ['Completed', 'Archived'].includes(y.status)) || null;
        const upcomingYears = allYears.filter((y) => !y.is_active && y.status === 'Upcoming');

        let activeTransitionBundle = null;
        if (activeTrRes.rowCount > 0) {
            activeTransitionBundle = await fetchTransitionWithDetails(pool, activeTrRes.rows[0].transition_id);
        }

        const s = statsRes.rows[0] || {};
        return res.json({
            currentYear,
            previousYear,
            upcomingYears,
            overviewStats: {
                totalArchivedRecords: s.total_archived_records || 0,
                totalOrgPages: s.total_org_pages || 0,
                vacantPages: s.vacant_pages || 0,
                pendingTransfers: s.pending_transfers || 0,
                reviewedAssignments: activeTransitionBundle?.validation?.counts?.reviewedPages || 0
            },
            activeTransition: activeTransitionBundle,
            vacantPages: vacantPagesRes.rows || [],
            transitionHistory: historyTrRes.rows || []
        });
    } catch (err) {
        console.error('Error loading school year transition overview:', err);
        return res.status(500).json({ message: 'Failed to load school year transition overview.' });
    }
});

// POST /api/admin/school-year-transitions/initiate
router.post('/admin/school-year-transitions/initiate', requireAdmin, async (req, res) => {
    const client = await pool.connect();
    try {
        await ensureSchoolYearSchema(pool);
        await ensureTurnoverSchema(pool);

        const toAcademicYearId = Number(req.body?.toAcademicYearId || req.body?.to_academic_year_id);
        if (!Number.isSafeInteger(toAcademicYearId) || toAcademicYearId <= 0) {
            return res.status(400).json({ message: 'A valid target Upcoming school year ID is required.' });
        }

        await client.query('BEGIN');

        const existingRes = await client.query(
            `SELECT transition_id, to_academic_year_id FROM school_year_transitions
             WHERE status IN ('In Progress', 'Ready') LIMIT 1 FOR UPDATE`
        );
        if (existingRes.rowCount > 0) {
            await client.query('ROLLBACK');
            const bundle = await fetchTransitionWithDetails(pool, existingRes.rows[0].transition_id);
            return res.status(200).json({
                message: 'Resumed existing in-progress school year transition.',
                ...bundle
            });
        }

        const targetRes = await client.query(
            `SELECT * FROM academic_years WHERE academic_year_id = $1 FOR UPDATE`,
            [toAcademicYearId]
        );
        if (targetRes.rowCount === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Target school year not found.' });
        }
        const targetYear = targetRes.rows[0];
        if (targetYear.is_active) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'Target school year is already active.' });
        }

        const activeYear = await getActiveAcademicYear(client);
        const fromAcademicYearId = activeYear ? activeYear.academic_year_id : null;

        const trIns = await client.query(
            `INSERT INTO school_year_transitions (from_academic_year_id, to_academic_year_id, initiated_by, status)
             VALUES ($1, $2, $3, 'In Progress')
             RETURNING *`,
            [fromAcademicYearId, toAcademicYearId, req.user.user_id]
        );
        const transition = trIns.rows[0];

        // Automatically retrieve all existing approved/active organizational pages and current primary Staff
        const pagesRes = await client.query(
            `SELECT p.page_id, p.page_name, p.management_status,
                    pm.user_id AS staff_user_id,
                    COALESCE(pm.designation, CASE WHEN LOWER(pm.role_on_page) IN ('admin', 'page_admin') THEN 'Page Administrator' ELSE 'Page Editor' END) AS staff_designation,
                    ptr.transfer_id AS open_transfer_id,
                    ptr.incoming_staff_id AS open_incoming_id,
                    ptr.designation AS open_incoming_designation,
                    ptr.status AS open_transfer_status
             FROM pages p
             LEFT JOIN LATERAL (
                 SELECT user_id, role_on_page, designation
                 FROM page_members
                 WHERE page_id = p.page_id AND LOWER(status) = 'active'
                 ORDER BY is_primary DESC, (CASE WHEN LOWER(role_on_page) IN ('admin', 'page_admin') THEN 0 ELSE 1 END), assigned_at ASC
                 LIMIT 1
             ) pm ON TRUE
             LEFT JOIN LATERAL (
                 SELECT transfer_id, incoming_staff_id, designation, status
                 FROM page_transfer_requests
                 WHERE page_id = p.page_id AND status IN ('Pending Incoming Acceptance', 'Pending Admin Approval')
                 ORDER BY requested_at DESC
                 LIMIT 1
             ) ptr ON TRUE
             WHERE LOWER(COALESCE(p.status, 'pending')) IN ('approved', 'active')
               AND LOWER(COALESCE(p.management_status, 'active')) != 'archived'
             ORDER BY p.page_name ASC`
        );

        for (const pg of pagesRes.rows) {
            const hasOpenTransfer = Boolean(pg.open_transfer_id);
            await client.query(
                `INSERT INTO school_year_transition_decisions (
                    transition_id, page_id, previous_staff_id, previous_designation,
                    decision, incoming_staff_id, incoming_designation,
                    transfer_request_id, review_status
                 ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                [
                    transition.transition_id,
                    pg.page_id,
                    pg.staff_user_id || null,
                    pg.staff_designation || null,
                    hasOpenTransfer ? 'Transfer' : 'Pending',
                    hasOpenTransfer ? pg.open_incoming_id : null,
                    hasOpenTransfer ? pg.open_incoming_designation : null,
                    hasOpenTransfer ? pg.open_transfer_id : null,
                    hasOpenTransfer ? pg.open_transfer_status : 'Pending Review'
                ]
            );
        }

        await client.query('COMMIT');

        await logAudit(req, {
            action: `Initiated School Year Transition to ${formatSchoolYearLabel(targetYear)}`,
            module: 'settings',
            targetType: 'school_year_transition',
            targetId: transition.transition_id,
            details: {
                fromAcademicYearId,
                toAcademicYearId,
                pagesQueuedForReview: pagesRes.rowCount
            }
        });

        const bundle = await fetchTransitionWithDetails(pool, transition.transition_id);
        return res.status(201).json({
            message: `Annual transition to ${formatSchoolYearLabel(targetYear)} initiated with ${pagesRes.rowCount} organizational page(s) queued for Staff review.`,
            ...bundle
        });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Initiate school year transition error:', err);
        return res.status(500).json({ message: 'Failed to initiate school year transition.' });
    } finally {
        client.release();
    }
});

// PATCH /api/admin/school-year-transitions/:transitionId/pending-reviewed
router.patch('/admin/school-year-transitions/:transitionId/pending-reviewed', requireAdmin, async (req, res) => {
    try {
        const transitionId = Number(req.params.transitionId);
        const reviewed = req.body?.reviewed !== false;
        const upd = await pool.query(
            `UPDATE school_year_transitions
             SET pending_reviewed = $1, updated_at = NOW()
             WHERE transition_id = $2 AND status IN ('In Progress', 'Ready')
             RETURNING *`,
            [reviewed, transitionId]
        );
        if (upd.rowCount === 0) {
            return res.status(404).json({ message: 'Active transition not found.' });
        }
        const bundle = await fetchTransitionWithDetails(pool, transitionId);
        return res.json({ message: 'Pending activities review status updated.', ...bundle });
    } catch (err) {
        console.error('Pending review update error:', err);
        return res.status(500).json({ message: 'Failed to update pending activities review.' });
    }
});

// PUT /api/admin/school-year-transitions/:transitionId/decisions/:pageId
router.put('/admin/school-year-transitions/:transitionId/decisions/:pageId', requireAdmin, async (req, res) => {
    try {
        const transitionId = Number(req.params.transitionId);
        const pageId = Number(req.params.pageId);
        const { decision, incomingStaffId, incomingDesignation, remarks } = req.body || {};

        if (!['Retain', 'Transfer', 'Vacant'].includes(decision)) {
            return res.status(400).json({ message: 'Decision must be Retain, Transfer, or Vacant.' });
        }

        const trRes = await pool.query(
            `SELECT * FROM school_year_transitions WHERE transition_id = $1 AND status IN ('In Progress', 'Ready')`,
            [transitionId]
        );
        if (trRes.rowCount === 0) {
            return res.status(404).json({ message: 'Active school year transition not found.' });
        }
        const transition = trRes.rows[0];

        const decRes = await pool.query(
            `SELECT * FROM school_year_transition_decisions WHERE transition_id = $1 AND page_id = $2`,
            [transitionId, pageId]
        );
        if (decRes.rowCount === 0) {
            return res.status(404).json({ message: 'Page decision record not found in this transition.' });
        }
        const existingDec = decRes.rows[0];

        if (decision === 'Retain') {
            if (!existingDec.previous_staff_id) {
                return res.status(400).json({ message: 'Cannot retain Staff on a page with no active manager. Choose Transfer or Vacant.' });
            }
            await pool.query(
                `UPDATE school_year_transition_decisions
                 SET decision = 'Retain',
                     incoming_staff_id = previous_staff_id,
                     incoming_designation = COALESCE(NULLIF(TRIM($1), ''), previous_designation, 'Page Administrator'),
                     transfer_request_id = NULL,
                     review_status = 'Ready',
                     remarks = $2,
                     reviewed_by = $3,
                     reviewed_at = NOW()
                 WHERE transition_id = $4 AND page_id = $5`,
                [incomingDesignation || '', remarks || null, req.user.user_id, transitionId, pageId]
            );
        } else if (decision === 'Vacant') {
            await pool.query(
                `UPDATE school_year_transition_decisions
                 SET decision = 'Vacant',
                     incoming_staff_id = NULL,
                     incoming_designation = NULL,
                     transfer_request_id = NULL,
                     review_status = 'Ready',
                     remarks = $1,
                     reviewed_by = $2,
                     reviewed_at = NOW()
                 WHERE transition_id = $3 AND page_id = $4`,
                [remarks || null, req.user.user_id, transitionId, pageId]
            );
        } else if (decision === 'Transfer') {
            const targetIncomingId = Number(incomingStaffId);
            const cleanDesig = String(incomingDesignation || '').trim();
            if (!Number.isSafeInteger(targetIncomingId) || targetIncomingId <= 0) {
                return res.status(400).json({ message: 'Please select a verified incoming Staff member for Transfer.' });
            }
            if (!cleanDesig) {
                return res.status(400).json({ message: 'Please provide the incoming Staff designation/position.' });
            }

            // Check if an open/accepted transfer request for this exact page & incoming staff already exists
            let transferId = null;
            let reviewStatus = 'Pending Incoming Acceptance';
            const existingReq = await pool.query(
                `SELECT transfer_id, status, incoming_staff_id
                 FROM page_transfer_requests
                 WHERE page_id = $1 AND status IN ('Pending Incoming Acceptance', 'Pending Admin Approval')
                 LIMIT 1`,
                [pageId]
            );

            if (existingReq.rowCount > 0 && Number(existingReq.rows[0].incoming_staff_id) === targetIncomingId) {
                transferId = existingReq.rows[0].transfer_id;
                reviewStatus = existingReq.rows[0].status;
            } else {
                // Cancel any different open request on this page before creating the admin-nominated one
                if (existingReq.rowCount > 0) {
                    await pool.query(
                        `UPDATE page_transfer_requests SET status = 'Cancelled', review_remarks = 'Superseded by Annual Turnover Transfer', updated_at = NOW() WHERE transfer_id = $1`,
                        [existingReq.rows[0].transfer_id]
                    );
                }
                const created = await createTransferRequest(pool, {
                    pageId,
                    outgoingStaffId: existingDec.previous_staff_id,
                    incomingStaffId: targetIncomingId,
                    requestedBy: req.user.user_id,
                    designation: cleanDesig,
                    reason: remarks || 'Annual School Year Staff Turnover',
                    fromAcademicYearId: transition.from_academic_year_id,
                    toAcademicYearId: transition.to_academic_year_id
                });
                if (!created.ok) {
                    return res.status(created.status).json({ code: created.code, message: created.message });
                }
                transferId = created.request.transfer_id;
                reviewStatus = created.request.status;
            }

            await pool.query(
                `UPDATE school_year_transition_decisions
                 SET decision = 'Transfer',
                     incoming_staff_id = $1,
                     incoming_designation = $2,
                     transfer_request_id = $3,
                     review_status = $4,
                     remarks = $5,
                     reviewed_by = $6,
                     reviewed_at = NOW()
                 WHERE transition_id = $7 AND page_id = $8`,
                [targetIncomingId, cleanDesig, transferId, reviewStatus, remarks || null, req.user.user_id, transitionId, pageId]
            );
        }

        await logAudit(req, {
            action: `Annual Turnover Decision Recorded (${decision})`,
            module: 'pages',
            targetType: 'page',
            targetId: pageId,
            details: {
                transitionId,
                pageId,
                decision,
                previousStaffId: existingDec.previous_staff_id,
                incomingStaffId: decision === 'Transfer' ? Number(incomingStaffId) : (decision === 'Retain' ? existingDec.previous_staff_id : null),
                remarks: remarks || null
            }
        });

        const bundle = await fetchTransitionWithDetails(pool, transitionId);
        return res.json({ message: `Saved "${decision}" decision for page.`, ...bundle });
    } catch (err) {
        console.error('Save transition page decision error:', err);
        return res.status(500).json({ message: 'Failed to save turnover decision.' });
    }
});

// POST /api/admin/school-year-transitions/:transitionId/activate
router.post('/admin/school-year-transitions/:transitionId/activate', requireAdmin, async (req, res) => {
    const client = await pool.connect();
    try {
        const transitionId = Number(req.params.transitionId);
        const reason = String(req.body?.reason || '').trim();

        const preBundle = await fetchTransitionWithDetails(pool, transitionId);
        if (!preBundle) {
            return res.status(404).json({ message: 'School year transition not found.' });
        }
        if (preBundle.transition.status === 'Completed') {
            return res.status(400).json({ message: 'This school year transition has already been completed.' });
        }
        if (!preBundle.validation.ready) {
            return res.status(400).json({
                code: 'TRANSITION_VALIDATION_FAILED',
                message: 'Cannot activate new school year until all required validations pass.',
                blockers: preBundle.validation.blockers,
                validation: preBundle.validation
            });
        }

        await client.query('BEGIN');

        const trLock = await client.query(
            `SELECT * FROM school_year_transitions WHERE transition_id = $1 FOR UPDATE`,
            [transitionId]
        );
        const transition = trLock.rows[0];
        if (!transition || !['In Progress', 'Ready'].includes(transition.status)) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'Transition is no longer active.' });
        }

        // Lock academic_years rows atomically
        const yearsLock = await client.query(`SELECT * FROM academic_years ORDER BY academic_year_id ASC FOR UPDATE`);
        const targetYear = yearsLock.rows.find((y) => Number(y.academic_year_id) === Number(transition.to_academic_year_id));
        const prevActiveYears = yearsLock.rows.filter((y) => y.is_active && Number(y.academic_year_id) !== Number(transition.to_academic_year_id));

        if (!targetYear) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Target school year not found.' });
        }

        let archivedAnnouncementsCount = 0;
        let archivedEventsCount = 0;
        let preservedRegistrationsCount = 0;
        let preservedAttendanceCount = 0;
        const completedYears = [];

        for (const prevYear of prevActiveYears) {
            const prevLabel = formatSchoolYearLabel(prevYear);
            completedYears.push(prevLabel);
            const archiveReason = reason || `School Year Transition: ${prevLabel} completed upon activating ${formatSchoolYearLabel(targetYear)}`;

            const statRes = await client.query(
                `SELECT
                    (SELECT COUNT(*)::int FROM event_registrations er JOIN posts p ON er.event_post_id = p.post_id WHERE p.academic_year_id = $1) AS reg_cnt,
                    (SELECT COUNT(*)::int FROM event_attendance_records ar JOIN event_registrations er ON ar.registration_id = er.registration_id JOIN posts p ON er.event_post_id = p.post_id WHERE p.academic_year_id = $1) AS att_cnt`,
                [prevYear.academic_year_id]
            );
            preservedRegistrationsCount += statRes.rows[0]?.reg_cnt || 0;
            preservedAttendanceCount += statRes.rows[0]?.att_cnt || 0;

            const annArch = await client.query(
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
                 WHERE academic_year_id = $3 AND post_type = 'announcement' AND is_archived = FALSE`,
                [req.user.user_id, archiveReason, prevYear.academic_year_id]
            );
            archivedAnnouncementsCount += annArch.rowCount;

            const evtArch = await client.query(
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
                [req.user.user_id, archiveReason, prevYear.academic_year_id]
            );
            archivedEventsCount += evtArch.rowCount;

            await client.query(
                `UPDATE academic_years
                 SET is_active = FALSE,
                     status = 'Completed',
                     completed_at = NOW(),
                     archived_at = NOW(),
                     updated_by = $1,
                     updated_at = NOW()
                 WHERE academic_year_id = $2`,
                [req.user.user_id, prevYear.academic_year_id]
            );
        }

        // Activate target school year
        const activatedRes = await client.query(
            `UPDATE academic_years
             SET is_active = TRUE,
                 status = 'Active',
                 activated_at = NOW(),
                 archived_at = NULL,
                 updated_by = $1,
                 updated_at = NOW()
             WHERE academic_year_id = $2
             RETURNING *`,
            [req.user.user_id, targetYear.academic_year_id]
        );
        const activatedYear = activatedRes.rows[0];

        // Execute all reviewed Staff Turnover decisions atomically
        const decRows = (await client.query(
            `SELECT d.*, p.page_name
             FROM school_year_transition_decisions d
             JOIN pages p ON d.page_id = p.page_id
             WHERE d.transition_id = $1`,
            [transitionId]
        )).rows;

        let retainedCount = 0;
        let transferredCount = 0;
        let vacantCount = 0;
        const notificationsQueue = [];

        for (const dec of decRows) {
            if (dec.decision === 'Retain' && dec.previous_staff_id) {
                await retainPageStaffInTransaction(client, {
                    pageId: dec.page_id,
                    staffUserId: dec.previous_staff_id,
                    designation: dec.incoming_designation || dec.previous_designation,
                    newAcademicYearId: activatedYear.academic_year_id,
                    adminUserId: req.user.user_id,
                    reason: `Retained for ${formatSchoolYearLabel(activatedYear)}`
                });
                retainedCount++;
                notificationsQueue.push({
                    recipientUserId: dec.previous_staff_id,
                    pageId: dec.page_id,
                    scope: 'staff',
                    type: 'staff_retained',
                    title: `Assignment Retained for ${formatSchoolYearLabel(activatedYear)}`,
                    message: `Your management assignment for ${dec.page_name} has been retained for ${formatSchoolYearLabel(activatedYear)}.`
                });
            } else if (dec.decision === 'Transfer' && dec.incoming_staff_id) {
                await applyPageTransferInTransaction(client, {
                    pageId: dec.page_id,
                    outgoingStaffId: dec.previous_staff_id,
                    incomingStaffId: dec.incoming_staff_id,
                    designation: dec.incoming_designation || 'Page Administrator',
                    academicYearId: activatedYear.academic_year_id,
                    adminUserId: req.user.user_id,
                    reason: `Annual Turnover for ${formatSchoolYearLabel(activatedYear)}`
                });
                if (dec.transfer_request_id) {
                    await client.query(
                        `UPDATE page_transfer_requests
                         SET status = 'Approved', reviewed_by = $1, reviewed_at = NOW(), completed_at = NOW(), updated_at = NOW()
                         WHERE transfer_id = $2`,
                        [req.user.user_id, dec.transfer_request_id]
                    );
                }
                transferredCount++;
                if (dec.previous_staff_id) {
                    notificationsQueue.push({
                        recipientUserId: dec.previous_staff_id,
                        pageId: dec.page_id,
                        scope: 'staff',
                        type: 'assignment_ended',
                        title: `Page Management Transferred (${dec.page_name})`,
                        message: `Your management term for ${dec.page_name} has concluded with the transition to ${formatSchoolYearLabel(activatedYear)}.`
                    });
                }
                notificationsQueue.push({
                    recipientUserId: dec.incoming_staff_id,
                    pageId: dec.page_id,
                    scope: 'staff',
                    type: 'turnover_approved',
                    title: `Welcome as Page Manager: ${dec.page_name}`,
                    message: `You now have active My Page management access for ${dec.page_name} for ${formatSchoolYearLabel(activatedYear)}.`
                });
            } else if (dec.decision === 'Vacant') {
                await markPageVacantInTransaction(client, {
                    pageId: dec.page_id,
                    adminUserId: req.user.user_id,
                    reason: `Marked Vacant for ${formatSchoolYearLabel(activatedYear)}`
                });
                vacantCount++;
                if (dec.previous_staff_id) {
                    notificationsQueue.push({
                        recipientUserId: dec.previous_staff_id,
                        pageId: dec.page_id,
                        scope: 'staff',
                        type: 'assignment_ended',
                        title: `Management Term Concluded (${dec.page_name})`,
                        message: `Your assignment on ${dec.page_name} has ended for ${formatSchoolYearLabel(activatedYear)}. The page is now marked Vacant pending a new officer.`
                    });
                }
            }

            await client.query(
                `UPDATE school_year_transition_decisions
                 SET review_status = 'Applied', reviewed_by = COALESCE(reviewed_by, $1), reviewed_at = COALESCE(reviewed_at, NOW())
                 WHERE decision_id = $2`,
                [req.user.user_id, dec.decision_id]
            );
        }

        const summary = {
            completedYears,
            activatedYear: formatSchoolYearLabel(activatedYear),
            archivedAnnouncementsCount,
            archivedEventsCount,
            preservedRegistrationsCount,
            preservedAttendanceCount,
            retainedCount,
            transferredCount,
            vacantCount,
            reason: reason || null
        };

        await client.query(
            `UPDATE school_year_transitions
             SET status = 'Completed',
                 archive_completed = TRUE,
                 staff_review_completed = TRUE,
                 completed_at = NOW(),
                 completed_by = $1,
                 transition_summary = $2,
                 updated_at = NOW()
             WHERE transition_id = $3`,
            [req.user.user_id, JSON.stringify(summary), transitionId]
        );

        await client.query('COMMIT');

        // Send notifications non-blocking after commit
        for (const n of notificationsQueue) {
            await sendTurnoverNotification(pool, { ...n, actorUserId: req.user.user_id });
        }

        await logAudit(req, {
            action: `Activated New Academic Year ${formatSchoolYearLabel(activatedYear)} (Annual Turnover Complete)`,
            module: 'settings',
            targetType: 'academic_year',
            targetId: activatedYear.academic_year_id,
            details: summary
        });

        return res.json({
            message: `Successfully activated ${formatSchoolYearLabel(activatedYear)}. Archived ${archivedAnnouncementsCount} announcements & ${archivedEventsCount} past events; retained ${retainedCount}, transferred ${transferredCount}, and marked ${vacantCount} page(s) vacant.`,
            activatedYear,
            summary
        });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Controlled school year activation error:', err);
        return res.status(500).json({ message: 'Failed to activate school year. All changes were rolled back safely.' });
    } finally {
        client.release();
    }
});

// POST /api/admin/school-year-transitions/:transitionId/cancel
router.post('/admin/school-year-transitions/:transitionId/cancel', requireAdmin, async (req, res) => {
    try {
        const transitionId = Number(req.params.transitionId);
        const upd = await pool.query(
            `UPDATE school_year_transitions
             SET status = 'Cancelled', updated_at = NOW()
             WHERE transition_id = $1 AND status IN ('In Progress', 'Ready')
             RETURNING *`,
            [transitionId]
        );
        if (upd.rowCount === 0) {
            return res.status(404).json({ message: 'Active transition not found.' });
        }
        await logAudit(req, {
            action: 'Cancelled In-Progress School Year Transition',
            module: 'settings',
            targetType: 'school_year_transition',
            targetId: transitionId
        });
        return res.json({ message: 'In-progress school year transition cancelled.' });
    } catch (err) {
        return res.status(500).json({ message: 'Failed to cancel transition.' });
    }
});

// GET /api/admin/turnover/requests
router.get('/admin/turnover/requests', requireAdmin, async (req, res) => {
    try {
        await ensureTurnoverSchema(pool);
        const { status = 'all', search = '' } = req.query;
        const params = [];
        const clauses = [];

        if (status && status !== 'all') {
            params.push(status);
            clauses.push(`r.status = $${params.length}`);
        }
        if (search && String(search).trim()) {
            params.push(`%${String(search).trim().toLowerCase()}%`);
            clauses.push(`(LOWER(p.page_name) LIKE $${params.length} OR LOWER(COALESCE(ou.first_name || ' ' || ou.last_name, '')) LIKE $${params.length} OR LOWER(iu.first_name || ' ' || iu.last_name) LIKE $${params.length} OR LOWER(r.designation) LIKE $${params.length})`);
        }

        const whereClause = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
        const listRes = await pool.query(
            `SELECT r.*,
                    p.page_name, p.page_code, p.management_status,
                    CASE WHEN p.avatar_url LIKE 'blob:%' THEN NULL ELSE p.avatar_url END AS avatar_url,
                    ou.first_name || ' ' || ou.last_name AS outgoing_staff_name,
                    ou.email AS outgoing_staff_email,
                    iu.first_name || ' ' || iu.last_name AS incoming_staff_name,
                    iu.email AS incoming_staff_email,
                    ru.first_name || ' ' || ru.last_name AS reviewed_by_name,
                    fy.start_year AS from_start_year, fy.end_year AS from_end_year,
                    ty.start_year AS to_start_year, ty.end_year AS to_end_year
             FROM page_transfer_requests r
             JOIN pages p ON r.page_id = p.page_id
             LEFT JOIN users ou ON r.outgoing_staff_id = ou.user_id
             JOIN users iu ON r.incoming_staff_id = iu.user_id
             LEFT JOIN users ru ON r.reviewed_by = ru.user_id
             LEFT JOIN academic_years fy ON r.from_academic_year_id = fy.academic_year_id
             LEFT JOIN academic_years ty ON r.to_academic_year_id = ty.academic_year_id
             ${whereClause}
             ORDER BY
                CASE r.status
                    WHEN 'Pending Admin Approval' THEN 0
                    WHEN 'Pending Incoming Acceptance' THEN 1
                    ELSE 2
                END,
                r.requested_at DESC`,
            params
        );

        return res.json({ requests: listRes.rows || [] });
    } catch (err) {
        console.error('Fetch admin turnover requests error:', err);
        return res.status(500).json({ message: 'Failed to load turnover requests.' });
    }
});

// POST /api/admin/turnover/requests/:transferId/review
router.post('/admin/turnover/requests/:transferId/review', requireAdmin, async (req, res) => {
    try {
        await ensureTurnoverSchema(pool);
        const transferId = Number(req.params.transferId);
        const { decision, remarks } = req.body || {};
        const activeAy = await getActiveAcademicYear(pool);

        const result = await reviewTransferRequestByAdmin(pool, {
            transferId,
            adminUserId: req.user.user_id,
            decision,
            remarks,
            targetAcademicYearId: activeAy?.academic_year_id || null
        });

        if (!result.ok) {
            return res.status(result.status).json({ code: result.code, message: result.message });
        }

        await logAudit(req, {
            action: decision === 'approve' ? 'Approved Staff Turnover Transfer' : 'Rejected Staff Turnover Transfer',
            module: 'pages',
            targetType: 'page_transfer_request',
            targetId: transferId,
            details: {
                pageId: result.request?.page_id,
                outgoingStaffId: result.request?.outgoing_staff_id,
                incomingStaffId: result.request?.incoming_staff_id,
                decision,
                remarks: remarks || null
            }
        });

        return res.json({
            message: decision === 'approve'
                ? 'Staff turnover approved and page management transferred.'
                : 'Staff turnover request rejected.',
            request: result.request
        });
    } catch (err) {
        console.error('Review turnover request error:', err);
        return res.status(500).json({ message: 'Failed to review turnover request.' });
    }
});

// GET /api/admin/turnover/eligible-candidates
router.get('/admin/turnover/eligible-candidates', requireAdmin, async (req, res) => {
    try {
        const search = String(req.query?.search || '').trim().toLowerCase();
        const params = [];
        let searchSql = '';
        if (search) {
            params.push(`%${search}%`);
            searchSql = `AND (LOWER(u.first_name || ' ' || u.last_name) LIKE $1 OR LOWER(u.email) LIKE $1 OR LOWER(COALESCE(sp.student_number, '')) LIKE $1)`;
        }

        const candRes = await pool.query(
            `SELECT u.user_id AS id, u.user_id, u.first_name, u.last_name,
                    u.first_name || ' ' || u.last_name AS full_name,
                    u.email, r.role_name, sp.student_number, sp.verification_status
             FROM users u
             JOIN roles r ON u.role_id = r.role_id
             LEFT JOIN student_profiles sp ON u.user_id = sp.user_id
             WHERE LOWER(u.account_status) = 'active'
               AND u.is_email_verified = TRUE
               AND LOWER(r.role_name) IN ('student', 'staff')
               AND (LOWER(r.role_name) = 'staff' OR LOWER(COALESCE(sp.verification_status, '')) = 'verified')
               ${searchSql}
             ORDER BY u.first_name ASC, u.last_name ASC
             LIMIT 100`,
            params
        );

        return res.json({ candidates: candRes.rows || [] });
    } catch (err) {
        console.error('Fetch eligible turnover candidates error:', err);
        return res.status(500).json({ message: 'Failed to load eligible WMSU accounts.' });
    }
});

// POST /api/admin/pages/:pageId/assign-vacant
router.post('/admin/pages/:pageId/assign-vacant', requireAdmin, async (req, res) => {
    try {
        await ensureTurnoverSchema(pool);
        const pageId = Number(req.params.pageId);
        const { incomingStaffId, designation, reason } = req.body || {};
        const activeAy = await getActiveAcademicYear(pool);

        const result = await assignVacantPageManager(pool, {
            pageId,
            incomingStaffId,
            designation,
            adminUserId: req.user.user_id,
            academicYearId: activeAy?.academic_year_id || null,
            reason
        });

        if (!result.ok) {
            return res.status(result.status).json({ code: result.code, message: result.message });
        }

        await logAudit(req, {
            action: 'Assigned New Manager to Vacant Page',
            module: 'pages',
            targetType: 'page',
            targetId: pageId,
            details: { pageId, incomingStaffId, designation, academicYearId: activeAy?.academic_year_id || null }
        });

        return res.json({
            message: `Assigned new manager to ${result.page.page_name}. Page is now Active.`,
            assignment: result.assignment
        });
    } catch (err) {
        console.error('Assign vacant page manager error:', err);
        return res.status(500).json({ message: 'Failed to assign manager to vacant page.' });
    }
});

// GET /api/admin/pages/:pageId/assignment-history
router.get('/admin/pages/:pageId/assignment-history', requireAdmin, async (req, res) => {
    try {
        await ensureTurnoverSchema(pool);
        const pageId = Number(req.params.pageId);
        const histRes = await pool.query(
            `SELECT pm.page_member_id, pm.page_id, pm.user_id, pm.role_on_page, pm.designation,
                    pm.status, pm.is_primary, pm.assigned_at, pm.ended_at, pm.end_reason,
                    u.first_name || ' ' || u.last_name AS staff_name, u.email AS staff_email,
                    ay.start_year, ay.end_year, ay.semester
             FROM page_members pm
             JOIN users u ON pm.user_id = u.user_id
             LEFT JOIN academic_years ay ON pm.academic_year_id = ay.academic_year_id
             WHERE pm.page_id = $1
             ORDER BY pm.assigned_at DESC, pm.page_member_id DESC`,
            [pageId]
        );
        return res.json({ history: histRes.rows || [] });
    } catch (err) {
        return res.status(500).json({ message: 'Failed to load page assignment history.' });
    }
});

// =============================================================================
// STAFF & INCOMING CANDIDATE TURNOVER ROUTES
// =============================================================================

// GET /api/mypage/turnover — Outgoing page turnover context + incoming invitations for current user
router.get('/mypage/turnover', async (req, res) => {
    try {
        await ensureTurnoverSchema(pool);
        const user = await authenticateUser(req, res);
        if (!user) return;

        const [pageRes, incomingRes, candidatesRes, ayRes] = await Promise.all([
            pool.query(
                `SELECT p.page_id, p.page_name, p.page_code, p.management_status,
                        pm.designation, pm.assigned_at, pm.role_on_page
                 FROM pages p
                 JOIN page_members pm ON p.page_id = pm.page_id
                 WHERE pm.user_id = $1 AND LOWER(pm.status) = 'active'
                 ORDER BY pm.is_primary DESC, p.page_id DESC
                 LIMIT 1`,
                [user.user_id]
            ),
            pool.query(
                `SELECT r.*,
                        p.page_name, p.page_code,
                        ou.first_name || ' ' || ou.last_name AS outgoing_staff_name,
                        ou.email AS outgoing_staff_email,
                        fy.start_year AS from_start_year, fy.end_year AS from_end_year,
                        ty.start_year AS to_start_year, ty.end_year AS to_end_year
                 FROM page_transfer_requests r
                 JOIN pages p ON r.page_id = p.page_id
                 LEFT JOIN users ou ON r.outgoing_staff_id = ou.user_id
                 LEFT JOIN academic_years fy ON r.from_academic_year_id = fy.academic_year_id
                 LEFT JOIN academic_years ty ON r.to_academic_year_id = ty.academic_year_id
                 WHERE r.incoming_staff_id = $1
                 ORDER BY r.requested_at DESC`,
                [user.user_id]
            ),
            pool.query(
                `SELECT u.user_id AS id, u.user_id, u.first_name || ' ' || u.last_name AS full_name,
                        u.email, r.role_name, sp.student_number
                 FROM users u
                 JOIN roles r ON u.role_id = r.role_id
                 LEFT JOIN student_profiles sp ON u.user_id = sp.user_id
                 WHERE u.user_id != $1
                   AND LOWER(u.account_status) = 'active'
                   AND u.is_email_verified = TRUE
                   AND LOWER(r.role_name) IN ('student', 'staff')
                   AND (LOWER(r.role_name) = 'staff' OR LOWER(COALESCE(sp.verification_status, '')) = 'verified')
                 ORDER BY u.first_name ASC
                 LIMIT 100`,
                [user.user_id]
            ),
            pool.query(
                `SELECT academic_year_id, start_year, end_year, semester, status, is_active
                 FROM academic_years
                 WHERE is_active = TRUE OR status = 'Upcoming'
                 ORDER BY is_active DESC, start_year ASC`
            )
        ]);

        const managedPage = pageRes.rows[0] || null;
        let outgoingRequests = [];
        let assignmentHistory = [];

        if (managedPage) {
            const [outRes, histRes] = await Promise.all([
                pool.query(
                    `SELECT r.*,
                            iu.first_name || ' ' || iu.last_name AS incoming_staff_name,
                            iu.email AS incoming_staff_email,
                            ru.first_name || ' ' || ru.last_name AS reviewed_by_name
                     FROM page_transfer_requests r
                     JOIN users iu ON r.incoming_staff_id = iu.user_id
                     LEFT JOIN users ru ON r.reviewed_by = ru.user_id
                     WHERE r.page_id = $1
                     ORDER BY r.requested_at DESC`,
                    [managedPage.page_id]
                ),
                pool.query(
                    `SELECT pm.page_member_id, pm.designation, pm.status, pm.assigned_at, pm.ended_at,
                            u.first_name || ' ' || u.last_name AS staff_name,
                            ay.start_year, ay.end_year, ay.semester
                     FROM page_members pm
                     JOIN users u ON pm.user_id = u.user_id
                     LEFT JOIN academic_years ay ON pm.academic_year_id = ay.academic_year_id
                     WHERE pm.page_id = $1
                     ORDER BY pm.assigned_at DESC
                     LIMIT 20`,
                    [managedPage.page_id]
                )
            ]);
            outgoingRequests = outRes.rows || [];
            assignmentHistory = histRes.rows || [];
        }

        return res.json({
            managedPage,
            outgoingRequests,
            incomingInvitations: incomingRes.rows || [],
            assignmentHistory,
            eligibleCandidates: managedPage ? (candidatesRes.rows || []) : [],
            academicYears: ayRes.rows || []
        });
    } catch (err) {
        console.error('Fetch mypage turnover data error:', err);
        return res.status(500).json({ message: 'Failed to load turnover information.' });
    }
});

// POST /api/mypage/turnover/request — Outgoing Staff initiates a turnover request
router.post('/mypage/turnover/request', async (req, res) => {
    try {
        await ensureTurnoverSchema(pool);
        const { pageId, incomingStaffId, designation, reason, supportingDocumentUrl, remarks, toAcademicYearId } = req.body || {};

        const access = await assertMyPageAccess(req, res, { pageId });
        if (!access) return;

        const targetPageId = pageId ? Number(pageId) : access.managedPageIds?.[0];
        if (!targetPageId) {
            return res.status(400).json({ message: 'No active assigned page found.' });
        }

        const activeAy = await getActiveAcademicYear(pool);
        const result = await createTransferRequest(pool, {
            pageId: targetPageId,
            outgoingStaffId: access.user.user_id,
            incomingStaffId,
            requestedBy: access.user.user_id,
            designation,
            reason,
            supportingDocumentUrl,
            remarks,
            fromAcademicYearId: activeAy?.academic_year_id || null,
            toAcademicYearId: toAcademicYearId || null
        });

        if (!result.ok) {
            return res.status(result.status).json({ code: result.code, message: result.message });
        }

        await logAudit(req, {
            action: 'Submitted Staff Turnover Request',
            module: 'pages',
            actorUserId: access.user.user_id,
            actorRole: access.user.role_name,
            targetType: 'page_transfer_request',
            targetId: result.request.transfer_id,
            details: {
                pageId: targetPageId,
                incomingStaffId: Number(incomingStaffId),
                designation
            }
        });

        return res.status(201).json({
            message: 'Turnover request submitted. Waiting for incoming Staff acceptance.',
            request: result.request
        });
    } catch (err) {
        console.error('Create Staff turnover request error:', err);
        return res.status(500).json({ message: 'Failed to submit turnover request.' });
    }
});

// POST /api/mypage/turnover/requests/:transferId/respond — Incoming Staff accepts or declines
router.post('/mypage/turnover/requests/:transferId/respond', async (req, res) => {
    try {
        await ensureTurnoverSchema(pool);
        const user = await authenticateUser(req, res);
        if (!user) return;

        const transferId = Number(req.params.transferId);
        const { decision, remarks } = req.body || {};

        const result = await respondToTransferRequest(pool, {
            transferId,
            actorUserId: user.user_id,
            decision,
            remarks
        });

        if (!result.ok) {
            return res.status(result.status).json({ code: result.code, message: result.message });
        }

        await logAudit(req, {
            action: decision === 'accept' ? 'Incoming Staff Accepted Turnover' : 'Incoming Staff Declined Turnover',
            module: 'pages',
            actorUserId: user.user_id,
            actorRole: user.role_name,
            targetType: 'page_transfer_request',
            targetId: transferId,
            details: { transferId, decision, remarks: remarks || null }
        });

        return res.json({
            message: decision === 'accept'
                ? 'You accepted the page management invitation. Awaiting MISTO Admin approval.'
                : 'You declined the page management invitation.',
            request: result.request
        });
    } catch (err) {
        console.error('Incoming Staff respond error:', err);
        return res.status(500).json({ message: 'Failed to respond to turnover invitation.' });
    }
});

// POST /api/mypage/turnover/requests/:transferId/cancel — Outgoing Staff cancels pending request
router.post('/mypage/turnover/requests/:transferId/cancel', async (req, res) => {
    const client = await pool.connect();
    try {
        await ensureTurnoverSchema(pool);
        const user = await authenticateUser(req, res);
        if (!user) return;

        const transferId = Number(req.params.transferId);
        await client.query('BEGIN');

        const reqRes = await client.query(
            `SELECT * FROM page_transfer_requests WHERE transfer_id = $1 FOR UPDATE`,
            [transferId]
        );
        if (reqRes.rowCount === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Turnover request not found.' });
        }
        const request = reqRes.rows[0];
        const isAdmin = String(user.role_name || '').toLowerCase() === 'admin';
        if (!isAdmin && Number(request.outgoing_staff_id) !== Number(user.user_id) && Number(request.requested_by) !== Number(user.user_id)) {
            await client.query('ROLLBACK');
            return res.status(403).json({ message: 'Forbidden: You cannot cancel this turnover request.' });
        }
        if (!['Pending Incoming Acceptance', 'Pending Admin Approval'].includes(request.status)) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: `Cannot cancel a request with status "${request.status}".` });
        }

        const upd = await client.query(
            `UPDATE page_transfer_requests SET status = 'Cancelled', updated_at = NOW() WHERE transfer_id = $1 RETURNING *`,
            [transferId]
        );
        const activeMgr = await client.query(
            `SELECT 1 FROM page_members WHERE page_id = $1 AND LOWER(status) = 'active' LIMIT 1`,
            [request.page_id]
        );
        await client.query(
            `UPDATE pages SET management_status = $1 WHERE page_id = $2`,
            [activeMgr.rows.length > 0 ? 'Active' : 'Vacant', request.page_id]
        );
        await client.query('COMMIT');

        await logAudit(req, {
            action: 'Cancelled Staff Turnover Request',
            module: 'pages',
            actorUserId: user.user_id,
            actorRole: user.role_name,
            targetType: 'page_transfer_request',
            targetId: transferId
        });

        return res.json({ message: 'Turnover request cancelled.', request: upd.rows[0] });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        return res.status(500).json({ message: 'Failed to cancel turnover request.' });
    } finally {
        client.release();
    }
});

module.exports = router;
