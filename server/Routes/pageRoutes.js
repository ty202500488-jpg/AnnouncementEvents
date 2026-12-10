const express = require('express');
const router = express.Router();
const pool = require('../db');
const jwt = require('jsonwebtoken');
const {
    authenticateUser,
    optionalAuthenticateUser,
    assertStaffOrAdmin,
    canManagePage,
    assertMyPageAccess,
    logAudit
} = require('../middleware/auth');
const {
    parseSpotlightOptions,
    ensureUniversityWideColumn,
    notifyAdminsOfSpotlightRequest
} = require('../utils/universityWideHelper');
const {
    ensureNotificationSchema,
    normalizePagePrefs,
    getUserNotificationPreferences,
    updateUserNotificationPreferences,
    notifyAdminsPendingContent,
    notifyPublishedPost,
    notifyEventUpdated
} = require('../utils/notificationService');
const { searchPortalContent } = require('../utils/searchHelper');
const {
    ensureSchoolYearSchema,
    getActiveAcademicYear,
    getActiveAcademicYearId: getStrictActiveAcademicYearId
} = require('../utils/schoolYearHelper');
const { getAllSettings } = require('../utils/systemSettingsService');
const {
    ensureEventRegistrationSchema,
    normalizeRegistrationMode,
    normalizeRegistrationRequirements
} = require('../utils/eventRegistrationHelper');
const {
    ensurePinnedPostSchema,
    pinPostForPage,
    unpinPostForPage,
    getPinnedPostForPage,
    clearPinnedStatusForPost
} = require('../utils/pinnedPostHelper');
const {
    isCollegeOnlyAudience,
    canonicalizeAudience,
    getPageEffectiveDepartment,
    buildPostVisibilitySql
} = require('../utils/audienceVisibility');
const {
    parsePostImagesPayload,
    savePostImages,
    attachPostImages
} = require('../utils/postImagesHelper');
const {
    ensureAttendanceSchema,
    validateEventGeofenceInput
} = require('../utils/attendanceHelper');

ensureUniversityWideColumn(pool).catch((err) => {
    console.error('Warning: failed to ensure posts.is_university_wide column:', err.message);
});
ensureNotificationSchema(pool).catch((err) => {
    console.warn('Warning: failed to ensure notification schema:', err.message);
});
ensureEventRegistrationSchema(pool).catch((err) => {
    console.warn('Warning: failed to ensure event registration schema:', err.message);
});
ensurePinnedPostSchema(pool).catch((err) => {
    console.warn('Warning: failed to ensure pinned post schema:', err.message);
});
ensureAttendanceSchema(pool).catch((err) => {
    console.warn('Warning: failed to ensure attendance geofence schema:', err.message);
});

function parseBase64Image(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return null;
    const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) return null;
    const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (!buffer.length || buffer.length > 10 * 1024 * 1024) return null;
    return { mimeType, buffer };
}

function formatPostImageRow(row) {
    if (!row) return row;
    if (row.post_image && row.post_image_mime) {
        const buf = Buffer.isBuffer(row.post_image) ? row.post_image : Buffer.from(row.post_image);
        row.image_url = `data:${row.post_image_mime};base64,${buf.toString('base64')}`;
    }
    if (row.post_type === 'event') {
        row.poster_url = row.image_url || null;
    }
    delete row.post_image;
    return row;
}

// -------- STREAM BINARY POST IMAGE FROM POSTGRESQL -------- //
router.get('/posts/:id/image', async (req, res) => {
    try {
        const postId = Number(req.params.id);
        if (!postId || isNaN(postId)) {
            return res.status(400).json({ message: 'Invalid post ID.' });
        }
        const result = await pool.query(
            `SELECT post_image, post_image_mime FROM posts WHERE post_id = $1 LIMIT 1`,
            [postId]
        );
        if (result.rowCount === 0 || !result.rows[0].post_image) {
            return res.status(404).json({ message: 'Post image not found.' });
        }
        res.setHeader('Content-Type', result.rows[0].post_image_mime || 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        return res.send(result.rows[0].post_image);
    } catch (err) {
        console.error('Error streaming post image:', err.message);
        return res.status(500).json({ message: 'Failed to load post image.' });
    }
});

// -------- POST AVAILABILITY (taken down / archived / unapproved / deleted => unavailable) -------- //
router.get('/posts/:id/availability', async (req, res) => {
    try {
        const postId = Number(req.params.id);
        if (!postId || isNaN(postId)) {
            return res.status(200).json({ available: false, message: 'Post unavailable' });
        }
        const result = await pool.query(
            `SELECT is_archived, moderation_status, status FROM posts WHERE post_id = $1 LIMIT 1`,
            [postId]
        );
        const row = result.rows[0];
        const available = Boolean(
            row &&
            !row.is_archived &&
            String(row.moderation_status || '').toLowerCase() === 'approved' &&
            !['rejected', 'archived'].includes(String(row.status || '').toLowerCase())
        );
        return res.status(200).json({ available, message: available ? undefined : 'Post unavailable' });
    } catch (err) {
        console.error('Error checking post availability:', err.message);
        // Fail open so a transient error never blocks navigation.
        return res.status(200).json({ available: true });
    }
});

async function resolveUserId(req) {
    const authUser = await optionalAuthenticateUser(req);
    return authUser ? Number(authUser.user_id) : null;
}

async function assertNoIdorOnPageUserScope(req, res, authUser) {
    const requestedIds = [
        req.query?.student_id,
        req.query?.staff_id,
        req.query?.user_id,
        req.body?.student_id,
        req.body?.staff_id,
        req.body?.user_id
    ].filter((val) => val !== undefined && val !== null && String(val).trim() !== '');

    for (const rawId of requestedIds) {
        const parsed = Number(rawId);
        if (!Number.isSafeInteger(parsed) || parsed !== Number(authUser.user_id)) {
            await logAudit(req, {
                action: 'IDOR Attempt Blocked on Page User Scope',
                module: 'security',
                actorUserId: authUser.user_id,
                actorRole: authUser.role_name,
                outcome: 'DENIED',
                isSecurityEvent: true,
                details: {
                    path: req.originalUrl || req.url,
                    attemptedUserId: rawId
                }
            });
            res.status(403).json({ message: 'Forbidden: You cannot access or modify another user\'s records.' });
            return false;
        }
    }
    return true;
}

// Helper: Fetch a staff user's primary managed page (by page_members or created_by)
// SECURITY: Never fall back to another user's page!
async function getUserPageDetails(userId) {
    try {
        if (!userId) {
            return { page_id: null, page_name: null, page_code: null };
        }
        const pageRes = await pool.query(
            `SELECT p.page_id, p.page_name, p.page_code, p.page_description, p.page_type, p.status,
                    p.department_id, p.organization_id, p.avatar_url, p.cover_url,
                    p.contact_email, p.allow_event_registration, p.notification_settings
             FROM pages p
             LEFT JOIN page_members pm ON p.page_id = pm.page_id AND pm.user_id = $1 AND LOWER(pm.status) = 'active'
             WHERE p.created_by = $1 OR pm.user_id = $1
             ORDER BY (CASE WHEN LOWER(p.status) IN ('approved', 'active') THEN 0 ELSE 1 END), p.page_id DESC
             LIMIT 1`,
            [userId]
        );
        if (pageRes.rows.length > 0) {
            return pageRes.rows[0];
        }

        return { page_id: null, page_name: null, page_code: null };
    } catch (err) {
        console.error('Error in getUserPageDetails:', err.message);
        return { page_id: null, page_name: null, page_code: null };
    }
}

async function getDefaultCategoryId() {
    try {
        const catRes = await pool.query(`SELECT category_id FROM post_categories ORDER BY category_id ASC LIMIT 1`);
        return catRes.rows[0]?.category_id || 1;
    } catch (_) {
        return 1;
    }
}

async function getActiveAcademicYearId(db = pool) {
    try {
        return await getStrictActiveAcademicYearId(db);
    } catch (_) {
        return null;
    }
}

// -------- CHECK USER'S PAGE STATUS -------- //
router.get('/my-page-status', async (req, res) => {
    try {
        const user = await assertStaffOrAdmin(req, res);
        if (!user) return;

        const pageQuery = await pool.query(
            `SELECT p.page_id, p.page_name, p.page_code, p.page_description, p.status,
                    p.department_id, p.organization_id, p.avatar_url, p.cover_url,
                    COALESCE(p.department_id, o.department_id) AS effective_department_id,
                    d.department_name AS college_name,
                    d.department_code AS college_code,
                    COALESCE((SELECT COUNT(*)::int FROM page_follows pf WHERE pf.page_id = p.page_id), 0) AS followers_count
             FROM pages p
             LEFT JOIN organizations o ON p.organization_id = o.organization_id
             LEFT JOIN departments d ON COALESCE(p.department_id, o.department_id) = d.department_id
             LEFT JOIN page_members pm ON p.page_id = pm.page_id AND pm.user_id = $1 AND LOWER(pm.status) = 'active'
             WHERE p.created_by = $1 OR pm.user_id = $1
             ORDER BY p.page_id DESC
             LIMIT 1`,
            [user.user_id]
        );

        if (pageQuery.rows.length === 0) {
            return res.status(200).json({ exists: false, status: 'none' });
        }

        const page = pageQuery.rows[0];
        const effectiveDeptId = page.effective_department_id ? Number(page.effective_department_id) : null;
        return res.status(200).json({
            exists: true,
            id: page.page_id,
            pageId: page.page_id,
            pageName: page.page_name,
            pageCode: page.page_code || 'SAO',
            description: page.page_description || '',
            profileImage: page.avatar_url || null,
            profile_image: page.avatar_url || null,
            coverUrl: page.cover_url || null,
            cover_url: page.cover_url || null,
            followers_count: page.followers_count || 0,
            followersCount: page.followers_count || 0,
            status: String(page.status || 'Pending').toLowerCase(),
            departmentId: effectiveDeptId,
            department_id: effectiveDeptId,
            collegeName: page.college_name || null,
            collegeCode: page.college_code || null,
            category: page.department_id ? 'Academic College' : 'Student Organization'
        });
    } catch (error) {
        console.error('Error fetching page status:', error);
        return res.status(500).json({ message: 'Failed to fetch page status.' });
    }
});

// -------- CREATE PAGE -------- //
router.post('/create-page', async (req, res) => {
    const client = await pool.connect();
    try {
        const user = await assertStaffOrAdmin(req, res);
        if (!user) return;

        const pageSettings = await getAllSettings(pool);
        const isAdminUser = String(user.role_name || '').toLowerCase() === 'admin';
        if (!isAdminUser && pageSettings.page_creation_permission === 'admin_only') {
            return res.status(403).json({
                code: 'PAGE_CREATION_RESTRICTED',
                message: 'Page creation is currently restricted to MISTO Administrators.'
            });
        }

        const {
            pageName,
            pageCode,
            pageCategory,
            pageDescription,
            profileImage,
            departmentId,
            organizationId
        } = req.body;

        if (!pageName) {
            return res.status(400).json({ message: 'Page name is required.' });
        }

        await client.query('BEGIN');

        let deptId = departmentId ? Number(departmentId) : null;
        let orgId = organizationId ? Number(organizationId) : null;
        if (deptId && orgId) orgId = null;

        const pageType = deptId ? 'department' : (pageCategory === 'Campus Office' ? 'office' : 'organization');
        const derivedCode = pageCode || pageName.split(' ').map(w => w[0]).join('').slice(0, 6).toUpperCase();

        const insRes = await client.query(
            `INSERT INTO pages (
                page_name, page_code, page_description, page_type,
                department_id, organization_id, avatar_url, created_by, status
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Pending')
             RETURNING *`,
            [
                pageName.trim(),
                derivedCode,
                pageDescription || '',
                pageType,
                deptId,
                orgId,
                profileImage || null,
                user.user_id
            ]
        );

        const newPage = insRes.rows[0];

        await client.query(
            `INSERT INTO page_members (page_id, user_id, role_on_page, assigned_by, status)
             VALUES ($1, $2, 'Admin', $2, 'Active')
             ON CONFLICT (page_id, user_id) WHERE status = 'Active' DO NOTHING`,
            [newPage.page_id, user.user_id]
        );

        await client.query('COMMIT');

        await notifyAdminsPendingContent(pool, {
            actorUserId: user.user_id,
            pageId: newPage.page_id,
            targetType: 'page',
            title: newPage.page_name
        });

        await logAudit(req, {
            action: 'Created Campus Page Request',
            module: 'pages',
            targetType: 'page',
            targetId: newPage.page_id,
            details: { page_name: newPage.page_name }
        });

        return res.status(201).json({
            message: 'Page request submitted for admin approval.',
            page: newPage
        });
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Error creating page:', error);
        return res.status(500).json({ message: 'Failed to create page.' });
    } finally {
        client.release();
    }
});

// -------- UPDATE MYPAGE PROFILE -------- //
const handleUpdateMyPage = async (req, res) => {
    try {
        const user = await assertStaffOrAdmin(req, res);
        if (!user) return;

        const { pageName, description, pageDescription, profileImage, coverUrl, cover_url, pageId } = req.body;
        const userPage = await getUserPageDetails(user.user_id);
        const targetPageId = pageId ? Number(pageId) : userPage.page_id;

        if (!targetPageId) {
            return res.status(404).json({ message: 'No managed page found for this account.' });
        }

        if (!(await canManagePage(pool, user, targetPageId))) {
            await logAudit(req, {
                action: 'Unauthorized MyPage Update Attempt',
                module: 'pages',
                actorUserId: user.user_id,
                actorRole: user.role_name,
                targetType: 'page',
                targetId: targetPageId,
                outcome: 'DENIED',
                isSecurityEvent: true
            });
            return res.status(403).json({ message: 'Forbidden: You are not authorized to manage this page.' });
        }

        const hasProfileImage = Object.prototype.hasOwnProperty.call(req.body || {}, 'profileImage');
        const hasCoverImage =
            Object.prototype.hasOwnProperty.call(req.body || {}, 'coverUrl') ||
            Object.prototype.hasOwnProperty.call(req.body || {}, 'cover_url');
        const rawCover = coverUrl !== undefined ? coverUrl : cover_url;
        const rawCat = req.body?.category ? String(req.body.category).trim().toLowerCase() : '';
        let categoryVal = null;
        if (rawCat) {
            if (rawCat === 'department' || rawCat.includes('college') || rawCat.includes('department')) {
                categoryVal = 'department';
            } else if (rawCat === 'office' || rawCat.includes('office')) {
                categoryVal = 'office';
            } else if (rawCat === 'organization' || rawCat.includes('org') || rawCat.includes('council')) {
                categoryVal = 'organization';
            }
        }
        const updRes = await pool.query(
            `UPDATE pages
             SET page_name = COALESCE($1, page_name),
                 page_description = COALESCE($2, page_description),
                 avatar_url = CASE WHEN $5::boolean THEN NULLIF(TRIM(COALESCE($3, '')), '') ELSE avatar_url END,
                 page_type = COALESCE($6, page_type),
                 cover_url = CASE WHEN $8::boolean THEN NULLIF(TRIM(COALESCE($7, '')), '') ELSE cover_url END,
                 updated_at = NOW()
             WHERE page_id = $4
             RETURNING *`,
            [
                pageName || null,
                description ?? pageDescription ?? null,
                hasProfileImage ? String(profileImage ?? '') : null,
                targetPageId,
                hasProfileImage,
                categoryVal,
                hasCoverImage ? String(rawCover ?? '') : null,
                hasCoverImage
            ]
        );

        return res.status(200).json({
            message: 'Page updated successfully.',
            page: updRes.rows[0]
        });
    } catch (error) {
        console.error('Error updating page:', error);
        return res.status(500).json({ message: 'Failed to update page.' });
    }
};
router.put('/mypage/update', handleUpdateMyPage);
router.post('/mypage/update', handleUpdateMyPage);

// -------- MYPAGE SETTINGS & STAFF SETTINGS -------- //
const PAGE_TYPE_TO_CATEGORY = {
    department: 'Academic Department',
    organization: 'Student Organization',
    office: 'Administrative Office'
};

router.get('/my-page/settings', async (req, res) => {
    try {
        await ensureNotificationSchema(pool);
        const user = await assertStaffOrAdmin(req, res);
        if (!user) return;

        const page = await getUserPageDetails(user.user_id);
        const notifPrefs = normalizePagePrefs(page.notification_settings);
        const category = PAGE_TYPE_TO_CATEGORY[String(page.page_type || '').toLowerCase()] || 'Academic College';

        return res.status(200).json({
            pageName: page.page_name || '',
            pageCode: page.page_code || '',
            description: page.page_description || '',
            contactEmail: page.contact_email || user.email,
            allowEventRegistration: page.allow_event_registration ?? true,
            settings: {
                name: page.page_name || '',
                category,
                description: page.page_description || '',
                ...notifPrefs
            }
        });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to fetch page settings.' });
    }
});

const saveMyPageSettings = async (req, res) => {
    try {
        await ensureNotificationSchema(pool);
        const user = await assertStaffOrAdmin(req, res);
        if (!user) return;

        const page = await getUserPageDetails(user.user_id);
        if (!page.page_id) {
            return res.status(404).json({ message: 'No managed page found for this account.' });
        }
        if (!(await canManagePage(pool, user, page.page_id))) {
            return res.status(403).json({ message: 'Forbidden: You are not authorized to manage this page.' });
        }
        if (page.page_id) {
            const payload = req.body?.settings && typeof req.body.settings === 'object'
                ? req.body.settings
                : (req.body || {});
            const pageName = payload.name ?? payload.pageName ?? null;
            const description = payload.description ?? null;
            const contactEmail = payload.contactEmail ?? null;
            const allowEventRegistration = payload.allowEventRegistration ?? null;

            const currentPrefs = normalizePagePrefs(page.notification_settings);
            const mergedPrefs = normalizePagePrefs({
                ...currentPrefs,
                eventRegistrationAlerts: payload.eventRegistrationAlerts ?? currentPrefs.eventRegistrationAlerts,
                publicationStatusUpdates: payload.publicationStatusUpdates ?? currentPrefs.publicationStatusUpdates,
                emailNotifications: payload.emailNotifications ?? currentPrefs.emailNotifications,
                publicFollowersVisible: payload.publicFollowersVisible ?? currentPrefs.publicFollowersVisible,
                allowStudentComments: payload.allowStudentComments ?? currentPrefs.allowStudentComments
            });

            const categoryVal = payload.category ? String(payload.category).trim() : null;
            await pool.query(
                `UPDATE pages
                 SET page_name = COALESCE($1, page_name),
                     page_description = COALESCE($2, page_description),
                     contact_email = COALESCE($3, contact_email),
                     allow_event_registration = COALESCE($4, allow_event_registration),
                     notification_settings = $5::jsonb,
                     page_type = COALESCE($7, page_type)
                 WHERE page_id = $6`,
                [
                    pageName ? String(pageName).trim() : null,
                    description,
                    contactEmail || null,
                    allowEventRegistration,
                    JSON.stringify(mergedPrefs),
                    page.page_id,
                    categoryVal
                ]
            );
            return res.status(200).json({
                message: 'Page settings saved successfully.',
                settings: mergedPrefs
            });
        }
        return res.status(200).json({ message: 'Page settings saved successfully.' });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to save page settings.' });
    }
};
router.put('/my-page/settings', saveMyPageSettings);
router.post('/my-page/settings', saveMyPageSettings);

router.get('/settings', async (req, res) => {
    try {
        const user = await authenticateUser(req, res);
        if (!user) return;
        const preferences = await getUserNotificationPreferences(pool, user.user_id, user.role_name);
        return res.status(200).json({ preferences, settings: preferences });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to load settings.' });
    }
});

const handleSaveUserSettings = async (req, res) => {
    try {
        const user = await authenticateUser(req, res);
        if (!user) return;
        const incoming = req.body?.preferences || req.body?.settings || req.body || {};
        const preferences = await updateUserNotificationPreferences(pool, user.user_id, user.role_name, incoming);
        return res.status(200).json({ message: 'Settings updated successfully.', preferences, settings: preferences });
    } catch (error) {
        return res.status(500).json({ message: 'Failed to save settings.' });
    }
};
router.put('/settings', handleSaveUserSettings);
router.post('/settings', handleSaveUserSettings);

// -------- ACTIVE SCHOOL YEAR (/api/active-academic-year) -------- //
router.get('/active-academic-year', async (req, res) => {
    try {
        await ensureSchoolYearSchema(pool);
        const activeAcademicYear = await getActiveAcademicYear(pool);
        return res.status(200).json({ activeAcademicYear });
    } catch (error) {
        console.error('Error fetching active academic year:', error.message);
        return res.status(500).json({ message: 'Failed to load active school year.' });
    }
});

// -------- UNIVERSITY-WIDE SPOTLIGHT CAROUSEL (/api/spotlight) -------- //
router.get('/spotlight', async (req, res) => {
    try {
        await ensureUniversityWideColumn(pool);
        const userId = await resolveUserId(req);
        const activeAyId = await getActiveAcademicYearId(pool);

        const spotlightRes = await pool.query(
            `SELECT p.post_id AS id,
                    p.post_type,
                    p.title,
                    p.content,
                    p.content AS description,
                    p.post_image,
                    p.post_image_mime,
                    CASE WHEN p.image_url LIKE 'blob:%' THEN NULL ELSE p.image_url END AS image_url,
                    p.page_id,
                    p.category_id,
                    p.audience,
                    p.is_university_wide,
                    p.published_at,
                    p.expires_at,
                    p.created_at,
                    COALESCE(pc.category_name, 'General') AS category_name,
                    COALESCE(pg.page_name, 'Student Affairs Office') AS page_name,
                    COALESCE(pg.page_code, d.department_code, o.org_code, 'WMSU') AS code,
                    CASE WHEN pg.avatar_url LIKE 'blob:%' THEN NULL ELSE pg.avatar_url END AS page_avatar_url,
                    ed.event_date,
                    ed.end_date,
                    ed.location,
                    ed.location AS venue,
                    ed.geofence_mode,
                    ed.geofence_lat,
                    ed.geofence_lng,
                    ed.geofence_radius_meters,
                    ed.geofence_label,
                    ed.organizer_info,
                    ed.capacity,
                    COALESCE(ed.requires_registration, TRUE) AS requires_registration,
                    COALESCE(ed.registration_mode, 'first_come') AS registration_mode,
                    COALESCE(ed.registration_requirements, '[]'::jsonb) AS registration_requirements,
                    (SELECT COUNT(*)::int FROM event_registrations er WHERE er.event_post_id = p.post_id AND LOWER(er.status) IN ('registered', 'attended')) AS registered_count,
                    (SELECT COUNT(*)::int FROM event_registrations er_p WHERE er_p.event_post_id = p.post_id AND LOWER(er_p.status) = 'pending') AS pending_registration_count,
                    CASE WHEN $1::int IS NOT NULL AND EXISTS(
                        SELECT 1 FROM event_registrations er2
                        WHERE er2.event_post_id = p.post_id AND er2.registrant_user_id = $1 AND LOWER(er2.status) IN ('registered', 'attended')
                    ) THEN TRUE ELSE FALSE END AS is_registered,
                    (SELECT er_me.status FROM event_registrations er_me
                     WHERE $1::int IS NOT NULL AND er_me.event_post_id = p.post_id AND er_me.registrant_user_id = $1 AND LOWER(er_me.status) != 'cancelled'
                     LIMIT 1) AS registration_status,
                    (SELECT er_me.rejection_reason FROM event_registrations er_me
                     WHERE $1::int IS NOT NULL AND er_me.event_post_id = p.post_id AND er_me.registrant_user_id = $1 AND LOWER(er_me.status) != 'cancelled'
                     LIMIT 1) AS rejection_reason
             FROM posts p
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             LEFT JOIN departments d ON pg.department_id = d.department_id
             LEFT JOIN organizations o ON pg.organization_id = o.organization_id
             LEFT JOIN post_categories pc ON p.category_id = pc.category_id
             LEFT JOIN event_details ed ON p.post_id = ed.post_id
             WHERE p.is_archived = FALSE
               AND p.is_university_wide = TRUE
               AND LOWER(p.moderation_status) = 'approved'
               AND ($2::int IS NULL OR p.academic_year_id = $2)
               AND (pg.page_id IS NULL OR LOWER(COALESCE(pg.status, 'approved')) IN ('approved', 'active'))
               AND (p.expires_at IS NULL OR p.expires_at > NOW())
               AND ${buildPostVisibilitySql({ userParam: '$1', postAlias: 'p', pageAlias: 'pg', orgAlias: 'o' })}
             ORDER BY p.is_university_wide DESC, COALESCE(p.published_at, p.created_at) DESC, p.post_id DESC
             LIMIT 20`,
            [userId || null, activeAyId]
        );

        const items = await attachPostImages(
            pool,
            spotlightRes.rows.map((row) => {
                const formatted = formatPostImageRow({ ...row });
                delete formatted.post_image_mime;
                return formatted;
            })
        );

        return res.status(200).json({ items });
    } catch (error) {
        console.error('Error fetching university-wide spotlight:', error);
        return res.status(500).json({ message: 'Failed to fetch university-wide spotlight items.' });
    }
});

// -------- DASHBOARD FEED (/api/dashboard-data) -------- //
const handleDashboardFetch = async (req, res) => {
    try {
        await ensureUniversityWideColumn(pool);
        const userId = await resolveUserId(req);
        const activeAyId = await getActiveAcademicYearId(pool);
        const annRes = await pool.query(
            `SELECT p.post_id AS id,
                    p.post_id AS announcement_id,
                    p.title,
                    p.content,
                    p.content AS description,
                    p.created_at,
                    CASE
                        WHEN p.post_image IS NOT NULL AND p.post_image_mime IS NOT NULL
                            THEN 'data:' || p.post_image_mime || ';base64,' || ENCODE(p.post_image, 'base64')
                        ELSE p.image_url
                    END AS image_url,
                    p.page_id,
                    p.category_id,
                    p.audience,
                    p.is_university_wide,
                    p.is_university_wide AS is_university,
                    p.expires_at,
                    p.is_pinned,
                    p.status,
                    COALESCE(pc.category_name, 'General') AS category_name,
                    COALESCE(pg.page_name, 'Student Affairs Office') AS page_name,
                    COALESCE(pg.page_name, 'Student Affairs Office') AS department_name,
                    pg.avatar_url AS page_avatar_url
             FROM posts p
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             LEFT JOIN organizations o ON pg.organization_id = o.organization_id
             LEFT JOIN post_categories pc ON p.category_id = pc.category_id
             WHERE p.post_type = 'announcement'
               AND p.is_archived = FALSE
               AND LOWER(p.moderation_status) = 'approved'
               AND ($2::int IS NULL OR p.academic_year_id = $2)
               AND (pg.page_id IS NULL OR LOWER(COALESCE(pg.status, 'approved')) IN ('approved', 'active'))
               AND ${buildPostVisibilitySql({ userParam: '$1', postAlias: 'p', pageAlias: 'pg', orgAlias: 'o' })}
             ORDER BY p.is_pinned DESC, p.created_at DESC`,
            [userId || null, activeAyId]
        );

        const evRes = await pool.query(
            `SELECT p.post_id AS id,
                    p.post_id AS event_id,
                    p.title,
                    p.title AS event_title,
                    p.content,
                    p.content AS description,
                    p.content AS event_description,
                    ed.event_date,
                    ed.end_date,
                    ed.location,
                    ed.location AS venue,
                    ed.geofence_mode,
                    ed.geofence_lat,
                    ed.geofence_lng,
                    ed.geofence_radius_meters,
                    ed.geofence_label,
                    ed.capacity,
                    ed.capacity AS max_capacity,
                    COALESCE(ed.requires_registration, TRUE) AS requires_registration,
                    COALESCE(ed.registration_mode, 'first_come') AS registration_mode,
                    COALESCE(ed.registration_requirements, '[]'::jsonb) AS registration_requirements,
                    p.created_at,
                    CASE
                        WHEN p.post_image IS NOT NULL AND p.post_image_mime IS NOT NULL
                            THEN 'data:' || p.post_image_mime || ';base64,' || ENCODE(p.post_image, 'base64')
                        ELSE p.image_url
                    END AS image_url,
                    CASE
                        WHEN p.post_image IS NOT NULL AND p.post_image_mime IS NOT NULL
                            THEN 'data:' || p.post_image_mime || ';base64,' || ENCODE(p.post_image, 'base64')
                        ELSE p.image_url
                    END AS poster_url,
                    p.page_id,
                    p.category_id,
                    p.audience,
                    p.is_university_wide,
                    p.is_university_wide AS is_university,
                    p.expires_at,
                    p.status,
                    COALESCE(pc.category_name, 'General') AS category_name,
                    COALESCE(pg.page_name, 'Student Affairs Office') AS page_name,
                    COALESCE(pg.page_name, 'Student Affairs Office') AS department_name,
                    pg.avatar_url AS page_avatar_url,
                    COUNT(er.registration_id) FILTER (WHERE LOWER(er.status) IN ('registered', 'attended'))::int AS registered_count,
                    COUNT(er.registration_id) FILTER (WHERE LOWER(er.status) = 'pending')::int AS pending_registration_count
             FROM posts p
             JOIN event_details ed ON p.post_id = ed.post_id
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             LEFT JOIN organizations o ON pg.organization_id = o.organization_id
             LEFT JOIN post_categories pc ON p.category_id = pc.category_id
             LEFT JOIN event_registrations er ON ed.post_id = er.event_post_id
             WHERE p.post_type = 'event'
               AND p.is_archived = FALSE
               AND LOWER(p.moderation_status) = 'approved'
               AND ($2::int IS NULL OR p.academic_year_id = $2)
               AND (pg.page_id IS NULL OR LOWER(COALESCE(pg.status, 'approved')) IN ('approved', 'active'))
               AND ${buildPostVisibilitySql({ userParam: '$1', postAlias: 'p', pageAlias: 'pg', orgAlias: 'o' })}
             GROUP BY p.post_id, ed.post_id, pg.page_id, pc.category_id
             ORDER BY p.created_at DESC`,
            [userId || null, activeAyId]
        );

        const [announcementsWithImages, eventsWithImages] = await Promise.all([
            attachPostImages(pool, annRes.rows),
            attachPostImages(pool, evRes.rows)
        ]);

        return res.status(200).json({
            announcements: announcementsWithImages,
            events: eventsWithImages
        });
    } catch (error) {
        console.error('Error fetching dashboard data:', error);
        return res.status(500).json({ message: 'Failed to fetch dashboard posts.' });
    }
};

router.get('/dashboard-data', handleDashboardFetch);
router.post('/dashboard-data', handleDashboardFetch);

// -------- GET /api/mypage/posts -------- //
router.get('/mypage/posts', async (req, res) => {
    try {
        const { pageId } = req.query;
        const access = await assertMyPageAccess(req, res, { pageId });
        if (!access) return;

        await ensureUniversityWideColumn(pool);
        let targetPageId = null;

        if (pageId) {
            targetPageId = Number(pageId);
        } else if (!access.isAdmin && access.managedPageIds.length > 0) {
            targetPageId = access.managedPageIds[0];
        } else {
            const userPage = await getUserPageDetails(access.user.user_id);
            targetPageId = userPage.page_id;
        }

        if (!targetPageId) {
            return res.status(200).json({ announcements: [], events: [], posts: [] });
        }

        const activeAyId = await getActiveAcademicYearId(pool);
        const params = [targetPageId, activeAyId];
        const pageFilter = `AND p.page_id = $1 AND ($2::int IS NULL OR p.academic_year_id = $2)`;

        const annRes = await pool.query(
            `SELECT p.post_id AS id,
                    p.post_id AS announcement_id,
                    p.page_id,
                    p.creator_user_id,
                    p.category_id,
                    COALESCE(pc.category_name, 'General') AS category_name,
                    p.title,
                    p.content,
                    p.content AS description,
                    CASE
                        WHEN p.post_image IS NOT NULL AND p.post_image_mime IS NOT NULL
                            THEN 'data:' || p.post_image_mime || ';base64,' || ENCODE(p.post_image, 'base64')
                        ELSE p.image_url
                    END AS image_url,
                    p.audience,
                    p.is_university_wide,
                    p.is_university_wide AS is_university,
                    p.expires_at,
                    p.is_pinned,
                    p.pinned_at,
                    p.moderation_status,
                    p.status,
                    p.created_at,
                    COALESCE(pg.page_name, 'Student Affairs Office') AS page_name
             FROM posts p
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             LEFT JOIN post_categories pc ON p.category_id = pc.category_id
             WHERE p.post_type = 'announcement' AND p.is_archived = FALSE ${pageFilter}
             ORDER BY p.is_pinned DESC, p.created_at DESC`,
            params
        );

        const evRes = await pool.query(
            `SELECT p.post_id AS id,
                    p.post_id AS event_id,
                    p.page_id,
                    p.creator_user_id,
                    p.category_id,
                    COALESCE(pc.category_name, 'General') AS category_name,
                    p.title,
                    p.title AS event_title,
                    p.content,
                    p.content AS description,
                    p.content AS event_description,
                    CASE
                        WHEN p.post_image IS NOT NULL AND p.post_image_mime IS NOT NULL
                            THEN 'data:' || p.post_image_mime || ';base64,' || ENCODE(p.post_image, 'base64')
                        ELSE p.image_url
                    END AS image_url,
                    CASE
                        WHEN p.post_image IS NOT NULL AND p.post_image_mime IS NOT NULL
                            THEN 'data:' || p.post_image_mime || ';base64,' || ENCODE(p.post_image, 'base64')
                        ELSE p.image_url
                    END AS poster_url,
                    p.audience,
                    p.is_university_wide,
                    p.is_university_wide AS is_university,
                    p.expires_at,
                    p.is_pinned,
                    p.pinned_at,
                    p.moderation_status,
                    p.status,
                    p.created_at,
                    ed.event_date,
                    ed.end_date,
                    ed.location,
                    ed.location AS venue,
                    ed.geofence_mode,
                    ed.geofence_lat,
                    ed.geofence_lng,
                    ed.geofence_radius_meters,
                    ed.geofence_label,
                    ed.capacity,
                    ed.capacity AS max_capacity,
                    COALESCE(ed.requires_registration, TRUE) AS requires_registration,
                    COALESCE(ed.registration_mode, 'first_come') AS registration_mode,
                    COALESCE(ed.registration_requirements, '[]'::jsonb) AS registration_requirements,
                    COALESCE((SELECT COUNT(*)::int FROM event_registrations er WHERE er.event_post_id = p.post_id AND LOWER(er.status) IN ('registered', 'attended')), 0) AS registered_count,
                    COALESCE((SELECT COUNT(*)::int FROM event_registrations er WHERE er.event_post_id = p.post_id AND LOWER(er.status) = 'pending'), 0) AS pending_registration_count,
                    TRUE AS is_owner,
                    COALESCE(pg.page_name, 'Student Affairs Office') AS page_name
             FROM posts p
             JOIN event_details ed ON p.post_id = ed.post_id
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             LEFT JOIN post_categories pc ON p.category_id = pc.category_id
             WHERE p.post_type = 'event' AND p.is_archived = FALSE ${pageFilter}
             ORDER BY p.is_pinned DESC, p.created_at DESC`,
            params
        );

        const [announcementsWithImages, eventsWithImages] = await Promise.all([
            attachPostImages(pool, annRes.rows),
            attachPostImages(pool, evRes.rows)
        ]);

        return res.status(200).json({
            announcements: announcementsWithImages,
            events: eventsWithImages,
            posts: [...announcementsWithImages, ...eventsWithImages]
        });
    } catch (err) {
        console.error('Error fetching mypage posts:', err);
        return res.status(500).json({ message: 'Failed to fetch page posts.' });
    }
});

// -------- GET /api/mypage/activities (Staff "Your Content" / Submission Activity Tracker) -------- //
router.get('/mypage/activities', async (req, res) => {
    try {
        const { pageId } = req.query;
        const access = await assertMyPageAccess(req, res, { pageId });
        if (!access) return;

        await ensureUniversityWideColumn(pool);
        await ensureEventRegistrationSchema(pool);

        let whereClause = '';
        let params = [];

        if (pageId) {
            const targetPageId = Number(pageId);
            whereClause = 'WHERE p.page_id = $1';
            params = [targetPageId];
        } else if (!access.isAdmin) {
            whereClause = 'WHERE p.page_id = ANY($1::int[])';
            params = [access.managedPageIds];
        } else {
            whereClause = '';
            params = [];
        }

        const postsRes = await pool.query(
            `SELECT p.post_id AS id,
                    p.post_id,
                    p.page_id,
                    p.creator_user_id,
                    COALESCE(NULLIF(TRIM(cu.first_name || ' ' || cu.last_name), ''), cu.email, 'Staff') AS creator_name,
                    p.category_id,
                    COALESCE(pc.category_name, 'General') AS category_name,
                    p.post_type,
                    p.title,
                    p.content,
                    CASE
                        WHEN p.post_image IS NOT NULL AND p.post_image_mime IS NOT NULL
                            THEN 'data:' || p.post_image_mime || ';base64,' || REPLACE(ENCODE(p.post_image, 'base64'), E'\n', '')
                        WHEN p.image_url LIKE 'blob:%' THEN NULL
                        ELSE p.image_url
                    END AS image_url,
                    p.audience,
                    p.is_university_wide,
                    p.is_pinned,
                    p.moderation_status,
                    p.status,
                    p.is_archived,
                    p.published_at,
                    p.expires_at,
                    p.archived_at,
                    p.archive_reason,
                    COALESCE(NULLIF(TRIM(au.first_name || ' ' || au.last_name), ''), au.email) AS archived_by_name,
                    p.created_at,
                    p.updated_at,
                    COALESCE(pg.page_name, 'Campus Page') AS page_name,
                    pg.page_code,
                    CASE WHEN pg.avatar_url LIKE 'blob:%' THEN NULL ELSE pg.avatar_url END AS page_avatar_url,
                    ed.event_date,
                    ed.end_date,
                    ed.location,
                    ed.capacity,
                    ed.registration_deadline,
                    COALESCE(ed.requires_registration, TRUE) AS requires_registration,
                    COALESCE((SELECT COUNT(*)::int FROM event_registrations er WHERE er.event_post_id = p.post_id AND LOWER(er.status) = 'registered'), 0) AS registered_count,
                    ml.decision AS latest_moderation_decision,
                    ml.reason AS latest_moderation_reason,
                    ml.created_at AS latest_moderation_at,
                    ml.reviewer_name AS latest_reviewer_name
             FROM posts p
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             LEFT JOIN post_categories pc ON p.category_id = pc.category_id
             LEFT JOIN users cu ON p.creator_user_id = cu.user_id
             LEFT JOIN users au ON p.archived_by = au.user_id
             LEFT JOIN event_details ed ON p.post_id = ed.post_id
             LEFT JOIN LATERAL (
                 SELECT pml.decision,
                        pml.reason,
                        pml.created_at,
                        COALESCE(NULLIF(TRIM(ru.first_name || ' ' || ru.last_name), ''), ru.email, 'Administrator') AS reviewer_name
                 FROM post_moderation_logs pml
                 LEFT JOIN users ru ON pml.reviewer_user_id = ru.user_id
                 WHERE pml.post_id = p.post_id
                 ORDER BY pml.created_at DESC, pml.moderation_id DESC
                 LIMIT 1
             ) ml ON TRUE
             ${whereClause}
             ORDER BY p.created_at DESC`,
            params
        );

        const postIds = postsRes.rows.map((r) => r.post_id);
        const logsByPost = new Map();

        if (postIds.length > 0) {
            const logsRes = await pool.query(
                `SELECT pml.moderation_id,
                        pml.post_id,
                        pml.decision,
                        pml.reason,
                        pml.created_at,
                        COALESCE(NULLIF(TRIM(ru.first_name || ' ' || ru.last_name), ''), ru.email, 'Administrator') AS reviewer_name
                 FROM post_moderation_logs pml
                 LEFT JOIN users ru ON pml.reviewer_user_id = ru.user_id
                 WHERE pml.post_id = ANY($1::int[])
                 ORDER BY pml.created_at ASC, pml.moderation_id ASC`,
                [postIds]
            );
            for (const log of logsRes.rows) {
                if (!logsByPost.has(log.post_id)) logsByPost.set(log.post_id, []);
                logsByPost.get(log.post_id).push(log);
            }
        }

        const counts = { all: 0, pending: 0, published: 0, declined: 0, removed_archived: 0 };

        const items = postsRes.rows.map((row) => {
            const modLower = String(row.moderation_status || '').trim().toLowerCase();
            const statusLower = String(row.status || '').trim().toLowerCase();
            const isArchived = Boolean(row.is_archived) || statusLower === 'archived';

            let activityStatus = 'published';
            if (isArchived) {
                activityStatus = 'removed_archived';
            } else if (['rejected', 'correction', 'needs_correction'].includes(modLower) || statusLower === 'rejected') {
                activityStatus = 'declined';
            } else if (modLower === 'pending' || statusLower === 'pending') {
                activityStatus = 'pending';
            } else {
                activityStatus = 'published';
            }

            counts.all += 1;
            counts[activityStatus] += 1;

            const adminReason =
                activityStatus === 'removed_archived'
                    ? (row.archive_reason || row.latest_moderation_reason || '')
                    : activityStatus === 'declined'
                        ? (row.latest_moderation_reason || row.archive_reason || '')
                        : (row.latest_moderation_reason || '');

            const rawLogs = logsByPost.get(row.post_id) || [];
            const history = [
                {
                    id: `submitted-${row.post_id}`,
                    event: 'submitted',
                    label: row.post_type === 'event' ? 'Event Submitted' : 'Announcement Submitted',
                    actor: row.creator_name || 'Staff',
                    reason: null,
                    timestamp: row.created_at
                },
                ...rawLogs.map((l) => {
                    const dec = String(l.decision || '').toLowerCase();
                    const label =
                        dec === 'approve'
                            ? 'Approved by Admin'
                            : dec === 'correction'
                                ? 'Correction Requested by Admin'
                                : 'Declined / Action by Admin';
                    return {
                        id: `mod-${l.moderation_id}`,
                        event: dec || 'review',
                        label,
                        actor: l.reviewer_name || 'Administrator',
                        reason: l.reason || null,
                        timestamp: l.created_at
                    };
                })
            ];

            if (isArchived && row.archived_at) {
                const alreadyLoggedClose = rawLogs.some(
                    (l) => l.reason && row.archive_reason && l.reason === row.archive_reason
                );
                if (!alreadyLoggedClose) {
                    history.push({
                        id: `archived-${row.post_id}`,
                        event: 'archived',
                        label: 'Removed / Archived by Admin',
                        actor: row.archived_by_name || 'Administrator',
                        reason: row.archive_reason || null,
                        timestamp: row.archived_at
                    });
                }
            }

            history.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));

            return {
                ...row,
                activity_status: activityStatus,
                admin_reason: String(adminReason || '').trim(),
                history
            };
        });

        return res.status(200).json({ items, counts });
    } catch (err) {
        console.error('Error fetching mypage activities:', err);
        return res.status(500).json({ message: 'Failed to load staff activities.' });
    }
});

// -------- GET /api/active-school-year (Public Active School Year for Sidebar Branding) -------- //
router.get('/active-school-year', async (req, res) => {
    try {
        const active = await getActiveAcademicYear(pool);
        if (!active) {
            return res.status(200).json({ academicYear: null });
        }
        return res.status(200).json({
            academicYear: {
                id: active.academic_year_id,
                start_year: active.start_year,
                end_year: active.end_year,
                semester: active.semester || null,
                label: `S.Y. ${active.start_year}-${active.end_year}`
            }
        });
    } catch (err) {
        console.error('Error fetching active school year:', err.message);
        return res.status(200).json({ academicYear: null });
    }
});

// -------- GET /api/categories -------- //
router.get('/categories', async (req, res) => {
    try {
        const result = await pool.query(`SELECT category_id, category_name, description FROM post_categories ORDER BY category_name ASC`);
        return res.status(200).json({ categories: result.rows });
    } catch (err) {
        return res.status(200).json({ categories: [{ category_id: 1, category_name: 'General' }] });
    }
});

// Every announcement/event posted (or edited) by non-admin staff must be reviewed and
// approved by an admin before it appears on the page profile or in the attendance section.
// Only admins bypass review, regardless of audience.
function requiresPublicAdminApproval(audience, user) {
    return String(user?.role || '').toLowerCase() !== 'admin';
}

async function validateAudienceForPage(db, pageId, rawAudience, isUniversityWide = false) {
    const finalAudience = canonicalizeAudience(rawAudience || 'All Campus');
    if (isCollegeOnlyAudience(finalAudience)) {
        if (isUniversityWide) {
            return {
                valid: false,
                message: 'College Only posts cannot be published to the University-Wide Spotlight.'
            };
        }
        const effectiveDept = await getPageEffectiveDepartment(db, pageId);
        if (!effectiveDept) {
            return {
                valid: false,
                message: 'College Only audience is only available for pages tied to a college department.'
            };
        }
    }
    return { valid: true, audience: finalAudience };
}

async function assertPageApprovedForPosting(res, pageId) {
    const pageRes = await pool.query(
        `SELECT page_id, page_name, status FROM pages WHERE page_id = $1 LIMIT 1`,
        [pageId]
    );
    const pageRow = pageRes.rows[0];
    const normalizedStatus = String(pageRow?.status || '').trim().toLowerCase();
    if (normalizedStatus === 'approved' || normalizedStatus === 'active') {
        return true;
    }
    const statusLabel = pageRow?.status || 'Pending';
    res.status(403).json({
        message:
            normalizedStatus === 'pending'
                ? 'Your page must be approved by an administrator before you can publish posts.'
                : `Posting is disabled because this page is currently ${statusLabel}.`,
        pageStatus: statusLabel
    });
    return false;
}

// -------- CREATE ANNOUNCEMENT (UNIFIED POSTS TABLE) -------- //
router.post('/announcements', async (req, res) => {
    try {
        const user = await assertStaffOrAdmin(req, res);
        if (!user) return;

        const { title, content, description, pageId, image_data, image_url, category_id, is_pinned, audience } = req.body;
        const bodyText = content || description || '';

        if (!title || !bodyText) {
            return res.status(400).json({ message: 'Title and content/description are required.' });
        }

        const parsedImages = parsePostImagesPayload(req.body);
        if (parsedImages.error) {
            return res.status(400).json({ message: parsedImages.error });
        }
        const primaryImg = parsedImages.items[0] || null;
        const parsedImg = primaryImg && primaryImg.buffer ? primaryImg : null;
        const fallbackUrl = primaryImg && primaryImg.fallbackUrl ? primaryImg.fallbackUrl : null;

        const userPage = await getUserPageDetails(user.user_id);
        const targetPageId = pageId ? Number(pageId) : userPage.page_id;

        if (!targetPageId) {
            return res.status(403).json({ message: 'Forbidden: You do not have an assigned page to publish announcements.' });
        }

        if (!(await canManagePage(pool, user, targetPageId))) {
            await logAudit(req, {
                action: 'Unauthorized Announcement Creation Attempt',
                module: 'posts',
                actorUserId: user.user_id,
                actorRole: user.role_name,
                targetType: 'page',
                targetId: targetPageId,
                outcome: 'DENIED',
                isSecurityEvent: true
            });
            return res.status(403).json({ message: 'Forbidden: You are not authorized to publish announcements for this page.' });
        }

        if (!(await assertPageApprovedForPosting(res, targetPageId))) {
            return;
        }

        const finalCategoryId = category_id ? Number(category_id) : await getDefaultCategoryId();
        const activeAyId = await getActiveAcademicYearId();
        await ensureUniversityWideColumn(pool);
        const spotlight = parseSpotlightOptions(req.body);
        if (!spotlight.valid) {
            return res.status(400).json({ message: spotlight.error });
        }

        const audienceCheck = await validateAudienceForPage(pool, targetPageId, audience, spotlight.isUniversityWide);
        if (!audienceCheck.valid) {
            return res.status(400).json({ message: audienceCheck.message });
        }
        const finalAudience = audienceCheck.audience;
        const needsModeration = Boolean(
            spotlight.isUniversityWide ||
            requiresPublicAdminApproval(finalAudience, user) ||
            req.body.require_approval ||
            String(req.body.moderation_status || '').toLowerCase() === 'pending'
        );
        const initModStatus = needsModeration ? 'Pending' : 'Approved';
        const initPostStatus = needsModeration ? 'Pending' : 'Published';
        const initPublishedAt = needsModeration ? null : new Date();

        const result = await pool.query(
            `INSERT INTO posts (
                page_id, creator_user_id, category_id, academic_year_id, post_type,
                title, content, image_url, post_image, post_image_mime, audience, is_pinned,
                is_university_wide, expires_at, moderation_status, status, published_at
             ) VALUES ($1, $2, $3, $4, 'announcement', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
             RETURNING *, post_id AS id, post_id AS announcement_id, content AS description`,
            [
                targetPageId,
                user.user_id,
                finalCategoryId,
                activeAyId,
                title.trim(),
                bodyText.trim(),
                fallbackUrl,
                parsedImg ? parsedImg.buffer : null,
                parsedImg ? parsedImg.mimeType : null,
                finalAudience,
                false,
                spotlight.isUniversityWide,
                spotlight.expiresAt,
                initModStatus,
                initPostStatus,
                initPublishedAt
            ]
        );

        if (result.rowCount > 0 && parsedImages.items.length > 0) {
            await savePostImages(pool, result.rows[0].post_id, parsedImages.items);
        }

        const [withImages] = result.rowCount > 0
            ? await attachPostImages(pool, [formatPostImageRow(result.rows[0])])
            : [null];
        const formattedRow = withImages || formatPostImageRow(result.rows[0]);
        const newAnnouncement = {
            ...formattedRow,
            is_university: Boolean(formattedRow.is_university_wide),
            page_name: userPage.page_name || 'Student Affairs Office'
        };

        if (spotlight.isUniversityWide) {
            await notifyAdminsOfSpotlightRequest(pool, {
                actorUserId: user.user_id,
                pageId: targetPageId,
                postId: newAnnouncement.post_id,
                postType: 'announcement',
                title: newAnnouncement.title,
                expiresAt: spotlight.expiresAt
            });
        } else if (needsModeration) {
            await notifyAdminsPendingContent(pool, {
                actorUserId: user.user_id,
                pageId: targetPageId,
                postId: newAnnouncement.post_id,
                targetType: 'announcement',
                title: newAnnouncement.title,
                pageName: userPage.page_name
            });
        } else {
            await notifyPublishedPost(pool, {
                post: formattedRow,
                actorUserId: user.user_id
            });
        }

        await logAudit(req, {
            action: spotlight.isUniversityWide ? 'Requested University-Wide Announcement' : 'Published Announcement',
            module: 'posts',
            targetType: 'post',
            targetId: newAnnouncement.post_id,
            details: { title: newAnnouncement.title, is_university_wide: spotlight.isUniversityWide }
        });

        return res.status(201).json({
            message: spotlight.isUniversityWide
                ? 'University-Wide Spotlight request submitted for Admin approval!'
                : 'Announcement published successfully!',
            announcement: newAnnouncement
        });
    } catch (err) {
        console.error('Error publishing announcement:', err);
        return res.status(500).json({ message: 'Failed to publish announcement.' });
    }
});

// -------- CREATE EVENT (UNIFIED POSTS + 1:1 EVENT_DETAILS) -------- //
router.post('/events', async (req, res) => {
    const client = await pool.connect();
    try {
        const user = await assertStaffOrAdmin(req, res);
        if (!user) return;

        const {
            event_title,
            title,
            event_description,
            description,
            content,
            pageId,
            category_id,
            event_date,
            end_date,
            location,
            venue,
            capacity,
            image_data,
            image_url,
            poster_url,
            organizer_info,
            audience,
            requires_registration,
            registration_mode,
            registration_requirements
        } = req.body;

        const eTitle = (event_title || title || '').trim();
        const eDesc = (event_description || description || content || '').trim();

        if (!eTitle || !eDesc) {
            return res.status(400).json({ message: 'Event title and description are required.' });
        }

        const parsedImages = parsePostImagesPayload(req.body);
        if (parsedImages.error) {
            return res.status(400).json({ message: parsedImages.error });
        }
        const primaryImg = parsedImages.items[0] || null;
        const parsedImg = primaryImg && primaryImg.buffer ? primaryImg : null;
        const fallbackUrl = primaryImg && primaryImg.fallbackUrl ? primaryImg.fallbackUrl : null;

        const userPage = await getUserPageDetails(user.user_id);
        const targetPageId = pageId ? Number(pageId) : userPage.page_id;

        if (!targetPageId) {
            return res.status(403).json({ message: 'Forbidden: You do not have an assigned page to publish announcements.' });
        }

        if (!(await canManagePage(pool, user, targetPageId))) {
            await logAudit(req, {
                action: 'Unauthorized Event Creation Attempt',
                module: 'events',
                actorUserId: user.user_id,
                actorRole: user.role_name,
                targetType: 'page',
                targetId: targetPageId,
                outcome: 'DENIED',
                isSecurityEvent: true
            });
            return res.status(403).json({ message: 'Forbidden: You are not authorized to publish events for this page.' });
        }

        if (!(await assertPageApprovedForPosting(res, targetPageId))) {
            return;
        }

        const finalCategoryId = category_id ? Number(category_id) : await getDefaultCategoryId();
        const activeAyId = await getActiveAcademicYearId(client);
        await ensureUniversityWideColumn(pool);
        const spotlight = parseSpotlightOptions(req.body);
        if (!spotlight.valid) {
            return res.status(400).json({ message: spotlight.error });
        }

        const eDate = event_date || new Date().toISOString();
        const eLocation = (location || venue || 'University Campus').trim();
        let capNum = null;
        if (capacity !== undefined && capacity !== null && String(capacity).trim() !== '') {
            const parsedCap = Number(capacity);
            if (!Number.isInteger(parsedCap) || parsedCap < 1) {
                return res.status(400).json({ message: 'Event capacity must be a positive whole number (at least 1).' });
            }
            capNum = parsedCap;
        }
        const requiresReg = requires_registration === undefined ? true : Boolean(requires_registration);
        const regMode = normalizeRegistrationMode(registration_mode);
        const regRequirements = requiresReg ? normalizeRegistrationRequirements(registration_requirements) : [];
        await ensureEventRegistrationSchema(pool);
        const audienceCheck = await validateAudienceForPage(pool, targetPageId, audience, spotlight.isUniversityWide);
        if (!audienceCheck.valid) {
            return res.status(400).json({ message: audienceCheck.message });
        }
        const finalAudience = audienceCheck.audience;
        const needsModeration = Boolean(
            spotlight.isUniversityWide ||
            requiresPublicAdminApproval(finalAudience, user) ||
            req.body.require_approval ||
            String(req.body.moderation_status || '').toLowerCase() === 'pending'
        );
        const initModStatus = needsModeration ? 'Pending' : 'Approved';
        const initPostStatus = needsModeration ? 'Pending' : 'Upcoming';
        const initPublishedAt = needsModeration ? null : new Date();

        await client.query('BEGIN');

        // 1. Insert into supertype posts table
        const postRes = await client.query(
            `INSERT INTO posts (
                page_id, creator_user_id, category_id, academic_year_id, post_type,
                title, content, image_url, post_image, post_image_mime, audience,
                is_university_wide, expires_at, moderation_status, status, published_at
             ) VALUES ($1, $2, $3, $4, 'event', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
             RETURNING *`,
            [
                targetPageId,
                user.user_id,
                finalCategoryId,
                activeAyId,
                eTitle,
                eDesc,
                fallbackUrl,
                parsedImg ? parsedImg.buffer : null,
                parsedImg ? parsedImg.mimeType : null,
                finalAudience,
                spotlight.isUniversityWide,
                spotlight.expiresAt,
                initModStatus,
                initPostStatus,
                initPublishedAt
            ]
        );
        if (parsedImages.items.length > 0) {
            await savePostImages(client, postRes.rows[0].post_id, parsedImages.items);
        }
        const [postWithImages] = await attachPostImages(client, [formatPostImageRow(postRes.rows[0])]);
        const postRow = postWithImages || formatPostImageRow(postRes.rows[0]);

        // 2. Insert into 1:1 subtype event_details table
        await ensureAttendanceSchema(pool);
        const geoValidation = validateEventGeofenceInput(req.body);
        if (!geoValidation.valid) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: geoValidation.message });
        }
        const geoVal = geoValidation.value;
        const detailRes = await client.query(
            `INSERT INTO event_details (
                post_id, event_date, end_date, location, organizer_info, capacity,
                requires_registration, registration_mode, registration_requirements,
                geofence_mode, geofence_lat, geofence_lng, geofence_radius_meters, geofence_label
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14)
             RETURNING *`,
            [
                postRow.post_id,
                eDate,
                end_date || null,
                eLocation,
                organizer_info || null,
                capNum,
                requiresReg,
                regMode,
                JSON.stringify(regRequirements),
                geoVal.geofence_mode,
                geoVal.geofence_lat,
                geoVal.geofence_lng,
                geoVal.geofence_radius_meters,
                geoVal.geofence_label
            ]
        );
        const detailRow = detailRes.rows[0];

        await client.query('COMMIT');

        if (spotlight.isUniversityWide) {
            await notifyAdminsOfSpotlightRequest(pool, {
                actorUserId: user.user_id,
                pageId: targetPageId,
                postId: postRow.post_id,
                postType: 'event',
                title: eTitle,
                expiresAt: spotlight.expiresAt
            });
        } else if (needsModeration) {
            await notifyAdminsPendingContent(pool, {
                actorUserId: user.user_id,
                pageId: targetPageId,
                postId: postRow.post_id,
                targetType: 'event',
                title: eTitle,
                pageName: userPage.page_name
            });
        } else {
            await notifyPublishedPost(pool, {
                post: postRow,
                actorUserId: user.user_id
            });
        }

        const newEvent = {
            ...postRow,
            ...detailRow,
            id: postRow.post_id,
            event_id: postRow.post_id,
            event_title: postRow.title,
            event_description: postRow.content,
            description: postRow.content,
            venue: detailRow.location,
            poster_url: postRow.image_url,
            is_university: Boolean(postRow.is_university_wide),
            page_name: userPage.page_name || 'Student Affairs Office'
        };

        await logAudit(req, {
            action: spotlight.isUniversityWide ? 'Requested University-Wide Event' : 'Created Campus Event',
            module: 'events',
            targetType: 'event',
            targetId: postRow.post_id,
            details: { title: eTitle, event_date: eDate, is_university_wide: spotlight.isUniversityWide }
        });

        return res.status(201).json({
            message: spotlight.isUniversityWide
                ? 'University-Wide Spotlight event request submitted for Admin approval!'
                : 'Event published successfully!',
            event: newEvent
        });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Error publishing event:', err);
        return res.status(500).json({ message: 'Failed to publish event.' });
    } finally {
        client.release();
    }
});

async function assertCanModifyPost(db, postId, postType, user) {
    if (!postId || Number.isNaN(postId)) {
        return { ok: false, status: 400, message: 'Invalid post ID' };
    }
    const checkRes = await db.query(
        `SELECT p.post_id,
                p.page_id,
                p.creator_user_id,
                pg.created_by AS page_created_by,
                pg.status AS page_status,
                EXISTS(
                    SELECT 1 FROM page_members pm
                    WHERE pm.page_id = p.page_id AND pm.user_id = $3 AND LOWER(pm.status) = 'active'
                ) AS is_page_member
         FROM posts p
         LEFT JOIN pages pg ON p.page_id = pg.page_id
         WHERE p.post_id = $1 AND p.post_type = $2`,
        [postId, postType, user.user_id]
    );
    if (checkRes.rows.length === 0) {
        return { ok: false, status: 404, message: 'Post not found' };
    }
    const row = checkRes.rows[0];
    const isAdmin = String(user.role_name || user.role || '').toLowerCase() === 'admin';
    if (isAdmin) {
        return { ok: true, post: row };
    }
    const pageStatus = String(row.page_status || '').toLowerCase();
    const isPageApproved = pageStatus === 'approved' || pageStatus === 'active';
    const isAssignedToPage =
        Boolean(row.page_id) &&
        (Number(row.page_created_by) === Number(user.user_id) || Boolean(row.is_page_member));

    if (!isAssignedToPage || !isPageApproved) {
        return { ok: false, status: 403, message: 'Not authorized to modify this post' };
    }
    return { ok: true, post: row };
}

// -------- EDIT ANNOUNCEMENT -------- //
router.put('/announcements/:id', async (req, res) => {
    try {
        const user = await assertStaffOrAdmin(req, res);
        if (!user) return;

        const editSettings = await getAllSettings(pool);
        if (String(user.role_name || '').toLowerCase() !== 'admin' && editSettings.allow_staff_edit_announcements === false) {
            return res.status(403).json({
                code: 'STAFF_EDIT_DISABLED',
                message: 'Editing announcements by staff is currently disabled by system policy.'
            });
        }

        await ensureUniversityWideColumn(pool);
        const postId = Number(req.params.id);
        const authCheck = await assertCanModifyPost(pool, postId, 'announcement', user);
        if (!authCheck.ok) {
            if (authCheck.status === 403) {
                await logAudit(req, {
                    action: 'Unauthorized Announcement Edit Attempt',
                    module: 'posts',
                    actorUserId: user.user_id,
                    actorRole: user.role_name,
                    targetType: 'post',
                    targetId: postId,
                    outcome: 'DENIED',
                    isSecurityEvent: true
                });
            }
            return res.status(authCheck.status).json({ message: authCheck.message });
        }
        const { title, content, description, category_id, image_data, image_url, is_pinned, audience, remove_image } = req.body;
        const bodyText = content || description || '';

        const hasSpotlightToggle = req.body.is_university_wide !== undefined || req.body.isUniversityWide !== undefined;
        let spotlight = { valid: true, isUniversityWide: false, expiresAt: null };
        if (hasSpotlightToggle) {
            spotlight = parseSpotlightOptions(req.body);
            if (!spotlight.valid) {
                return res.status(400).json({ message: spotlight.error });
            }
        }

        const parsedImages = parsePostImagesPayload(req.body);
        if (parsedImages.error) {
            return res.status(400).json({ message: parsedImages.error });
        }
        const rawImage = image_data ?? image_url;
        const shouldClearImage =
            remove_image === true ||
            rawImage === '' ||
            (Array.isArray(req.body.images) && parsedImages.items.length === 0);
        const primaryImg = !shouldClearImage ? parsedImages.items[0] || null : null;
        const parsedImg = primaryImg && primaryImg.buffer ? primaryImg : null;

        let nextAudience = null;
        if (audience !== undefined) {
            const audienceCheck = await validateAudienceForPage(
                pool,
                authCheck.post.page_id,
                audience,
                hasSpotlightToggle ? spotlight.isUniversityWide : false
            );
            if (!audienceCheck.valid) {
                return res.status(400).json({ message: audienceCheck.message });
            }
            nextAudience = audienceCheck.audience;
        }

        const requiresApprovalOnEdit = audience !== undefined && requiresPublicAdminApproval(nextAudience, user);

        const result = await pool.query(
            `UPDATE posts
             SET title = COALESCE($1, title),
                 content = COALESCE($2, content),
                 category_id = COALESCE($3, category_id),
                 audience = COALESCE($4, audience),
                 is_pinned = CASE WHEN ($9::boolean AND $10::boolean) OR $12::boolean THEN FALSE ELSE is_pinned END,
                 pinned_at = CASE WHEN ($9::boolean AND $10::boolean) OR $12::boolean THEN NULL ELSE pinned_at END,
                 pinned_by = CASE WHEN ($9::boolean AND $10::boolean) OR $12::boolean THEN NULL ELSE pinned_by END,
                 post_image = CASE WHEN $5::boolean THEN NULL ELSE COALESCE($6, post_image) END,
                 post_image_mime = CASE WHEN $5::boolean THEN NULL ELSE COALESCE($7, post_image_mime) END,
                 image_url = CASE WHEN $5::boolean OR $6 IS NOT NULL THEN NULL ELSE image_url END,
                 is_university_wide = CASE WHEN $9::boolean THEN $10::boolean ELSE is_university_wide END,
                 expires_at = CASE WHEN $9::boolean THEN $11::timestamptz ELSE expires_at END,
                 moderation_status = CASE WHEN ($9::boolean AND $10::boolean) OR $12::boolean THEN 'Pending' ELSE moderation_status END,
                 status = CASE WHEN ($9::boolean AND $10::boolean) OR $12::boolean THEN 'Pending' ELSE status END,
                 published_at = CASE WHEN ($9::boolean AND $10::boolean) OR $12::boolean THEN NULL ELSE published_at END
             WHERE post_id = $8 AND post_type = 'announcement'
             RETURNING *, post_id AS id, post_id AS announcement_id, content AS description`,
            [
                title || null,
                bodyText || null,
                category_id ? Number(category_id) : null,
                nextAudience,
                shouldClearImage,
                parsedImg ? parsedImg.buffer : null,
                parsedImg ? parsedImg.mimeType : null,
                postId,
                hasSpotlightToggle,
                spotlight.isUniversityWide,
                spotlight.expiresAt,
                requiresApprovalOnEdit
            ]
        );

        if (result.rowCount > 0 && hasSpotlightToggle && spotlight.isUniversityWide) {
            await notifyAdminsOfSpotlightRequest(pool, {
                actorUserId: user.user_id,
                pageId: result.rows[0].page_id,
                postId,
                postType: 'announcement',
                title: result.rows[0].title,
                expiresAt: spotlight.expiresAt
            });
        } else if (result.rowCount > 0 && requiresApprovalOnEdit) {
            await notifyAdminsPendingContent(pool, {
                actorUserId: user.user_id,
                pageId: result.rows[0].page_id,
                postId,
                targetType: 'announcement',
                title: result.rows[0].title
            });
        }

        if (result.rowCount > 0 && (shouldClearImage || parsedImages.hasImagesField)) {
            await savePostImages(pool, result.rows[0].post_id, shouldClearImage ? [] : parsedImages.items);
        }

        const [withImages] = result.rowCount > 0
            ? await attachPostImages(pool, [formatPostImageRow(result.rows[0])])
            : [null];
        const formattedRow = withImages || formatPostImageRow(result.rows[0]);
        if (formattedRow) {
            formattedRow.is_university = Boolean(formattedRow.is_university_wide);
        }
        return res.status(200).json({ announcement: formattedRow });
    } catch (err) {
        console.error('Error updating announcement:', err.message);
        return res.status(500).json({ message: 'Failed to update announcement.' });
    }
});

// -------- EDIT EVENT -------- //
router.put('/events/:id', async (req, res) => {
    const client = await pool.connect();
    try {
        const user = await assertStaffOrAdmin(req, res);
        if (!user) return;

        await ensureUniversityWideColumn(pool);
        const postId = Number(req.params.id);
        const authCheck = await assertCanModifyPost(client, postId, 'event', user);
        if (!authCheck.ok) {
            if (authCheck.status === 403) {
                await logAudit(req, {
                    action: 'Unauthorized Event Edit Attempt',
                    module: 'events',
                    actorUserId: user.user_id,
                    actorRole: user.role_name,
                    targetType: 'event',
                    targetId: postId,
                    outcome: 'DENIED',
                    isSecurityEvent: true
                });
            }
            return res.status(authCheck.status).json({ message: authCheck.message });
        }
        const {
            event_title, title, event_description, description, content,
            event_date, location, venue, capacity, audience,
            image_data, image_url, poster_url, remove_image,
            requires_registration, registration_mode, registration_requirements
        } = req.body;
        const eTitle = event_title || title || null;
        const eDesc = event_description || description || content || null;
        const eLoc = location || venue || null;
        await ensureEventRegistrationSchema(pool);
        const hasRequiresReg = Object.prototype.hasOwnProperty.call(req.body, 'requires_registration');
        const hasRegMode = Object.prototype.hasOwnProperty.call(req.body, 'registration_mode');
        const hasRegReqs = Object.prototype.hasOwnProperty.call(req.body, 'registration_requirements');
        const nextRequiresReg = hasRequiresReg ? Boolean(requires_registration) : null;
        const nextRegMode = hasRegMode ? normalizeRegistrationMode(registration_mode) : null;
        const nextRegReqs = hasRegReqs
            ? JSON.stringify(nextRequiresReg === false ? [] : normalizeRegistrationRequirements(registration_requirements))
            : null;

        const hasSpotlightToggle = req.body.is_university_wide !== undefined || req.body.isUniversityWide !== undefined;
        let spotlight = { valid: true, isUniversityWide: false, expiresAt: null };
        if (hasSpotlightToggle) {
            spotlight = parseSpotlightOptions(req.body);
            if (!spotlight.valid) {
                return res.status(400).json({ message: spotlight.error });
            }
        }

        const parsedImages = parsePostImagesPayload(req.body);
        if (parsedImages.error) {
            return res.status(400).json({ message: parsedImages.error });
        }
        const rawImage = image_data ?? image_url ?? poster_url;
        const shouldClearImage =
            remove_image === true ||
            rawImage === '' ||
            (Array.isArray(req.body.images) && parsedImages.items.length === 0);
        const primaryImg = !shouldClearImage ? parsedImages.items[0] || null : null;
        const parsedImg = primaryImg && primaryImg.buffer ? primaryImg : null;

        let nextAudience = null;
        if (audience !== undefined) {
            const audienceCheck = await validateAudienceForPage(
                client,
                authCheck.post.page_id,
                audience,
                hasSpotlightToggle ? spotlight.isUniversityWide : false
            );
            if (!audienceCheck.valid) {
                return res.status(400).json({ message: audienceCheck.message });
            }
            nextAudience = audienceCheck.audience;
        }

        const requiresApprovalOnEdit = audience !== undefined && requiresPublicAdminApproval(nextAudience, user);

        await client.query('BEGIN');

        const postRes = await client.query(
            `UPDATE posts
             SET title = COALESCE($1, title),
                 content = COALESCE($2, content),
                 audience = COALESCE($3, audience),
                 is_pinned = CASE WHEN ($8::boolean AND $9::boolean) OR $11::boolean THEN FALSE ELSE is_pinned END,
                 pinned_at = CASE WHEN ($8::boolean AND $9::boolean) OR $11::boolean THEN NULL ELSE pinned_at END,
                 pinned_by = CASE WHEN ($8::boolean AND $9::boolean) OR $11::boolean THEN NULL ELSE pinned_by END,
                 post_image = CASE WHEN $4::boolean THEN NULL ELSE COALESCE($5, post_image) END,
                 post_image_mime = CASE WHEN $4::boolean THEN NULL ELSE COALESCE($6, post_image_mime) END,
                 image_url = CASE WHEN $4::boolean OR $5 IS NOT NULL THEN NULL ELSE image_url END,
                 is_university_wide = CASE WHEN $8::boolean THEN $9::boolean ELSE is_university_wide END,
                 expires_at = CASE WHEN $8::boolean THEN $10::timestamptz ELSE expires_at END,
                 moderation_status = CASE WHEN ($8::boolean AND $9::boolean) OR $11::boolean THEN 'Pending' ELSE moderation_status END,
                 status = CASE WHEN ($8::boolean AND $9::boolean) OR $11::boolean THEN 'Pending' ELSE status END,
                 published_at = CASE WHEN ($8::boolean AND $9::boolean) OR $11::boolean THEN NULL ELSE published_at END
             WHERE post_id = $7 AND post_type = 'event'
             RETURNING *`,
            [
                eTitle,
                eDesc,
                nextAudience,
                shouldClearImage,
                parsedImg ? parsedImg.buffer : null,
                parsedImg ? parsedImg.mimeType : null,
                postId,
                hasSpotlightToggle,
                spotlight.isUniversityWide,
                spotlight.expiresAt,
                requiresApprovalOnEdit
            ]
        );

        const hasCapacityField = Object.prototype.hasOwnProperty.call(req.body, 'capacity');
        let nextCapacity = null;
        if (hasCapacityField && capacity !== undefined && capacity !== null && String(capacity).trim() !== '') {
            const parsedCap = Number(capacity);
            if (!Number.isInteger(parsedCap) || parsedCap < 1) {
                await client.query('ROLLBACK');
                return res.status(400).json({ message: 'Event capacity must be a positive whole number (at least 1).' });
            }
            nextCapacity = parsedCap;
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
        const detailRes = await client.query(
            `UPDATE event_details
             SET event_date = COALESCE($1, event_date),
                 location = COALESCE($2, location),
                 capacity = CASE WHEN $5::boolean THEN $3 ELSE capacity END,
                 requires_registration = COALESCE($6::boolean, requires_registration),
                 registration_mode = COALESCE($7, registration_mode),
                 registration_requirements = COALESCE($8::jsonb, registration_requirements),
                 geofence_mode = CASE WHEN $9::boolean THEN $10 ELSE geofence_mode END,
                 geofence_lat = CASE WHEN $9::boolean THEN $11 ELSE geofence_lat END,
                 geofence_lng = CASE WHEN $9::boolean THEN $12 ELSE geofence_lng END,
                 geofence_radius_meters = CASE WHEN $9::boolean THEN $13 ELSE geofence_radius_meters END,
                 geofence_label = CASE WHEN $9::boolean THEN $14 ELSE geofence_label END
             WHERE post_id = $4
             RETURNING *`,
            [
                event_date || null,
                eLoc,
                nextCapacity,
                postId,
                hasCapacityField,
                nextRequiresReg,
                nextRegMode,
                nextRegReqs,
                hasGeofenceField,
                geoVal ? geoVal.geofence_mode : null,
                geoVal ? geoVal.geofence_lat : null,
                geoVal ? geoVal.geofence_lng : null,
                geoVal ? geoVal.geofence_radius_meters : null,
                geoVal ? geoVal.geofence_label : null
            ]
        );

        await client.query('COMMIT');

        if (postRes.rowCount > 0 && hasSpotlightToggle && spotlight.isUniversityWide) {
            await notifyAdminsOfSpotlightRequest(pool, {
                actorUserId: user.user_id,
                pageId: postRes.rows[0].page_id,
                postId,
                postType: 'event',
                title: postRes.rows[0].title,
                expiresAt: spotlight.expiresAt
            });
        } else if (postRes.rowCount > 0 && requiresApprovalOnEdit) {
            await notifyAdminsPendingContent(pool, {
                actorUserId: user.user_id,
                pageId: postRes.rows[0].page_id,
                postId,
                targetType: 'event',
                title: postRes.rows[0].title
            });
        } else if (
            postRes.rowCount > 0 &&
            String(postRes.rows[0].moderation_status || '').toLowerCase() === 'approved' &&
            !postRes.rows[0].is_archived
        ) {
            await notifyEventUpdated(pool, {
                postId,
                title: postRes.rows[0].title,
                pageId: postRes.rows[0].page_id,
                actorUserId: user.user_id
            });
        }

        if (postRes.rowCount > 0 && (shouldClearImage || parsedImages.hasImagesField)) {
            await savePostImages(pool, postId, shouldClearImage ? [] : parsedImages.items);
        }

        const [postWithImages] = postRes.rowCount > 0
            ? await attachPostImages(pool, [formatPostImageRow(postRes.rows[0])])
            : [{}];
        const formattedPost = postWithImages || formatPostImageRow(postRes.rows[0] || {});
        const updatedEvent = {
            ...formattedPost,
            ...(detailRes.rows[0] || {}),
            id: postId,
            event_id: postId,
            event_title: formattedPost.title,
            event_description: formattedPost.content,
            is_university: Boolean(formattedPost.is_university_wide),
            poster_url: formattedPost.image_url || null
        };

        return res.status(200).json({ event: updatedEvent });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Error updating event:', err.message);
        return res.status(500).json({ message: 'Failed to update event.' });
    } finally {
        client.release();
    }
});

// -------- DELETE ANNOUNCEMENT / EVENT -------- //
router.delete('/announcements/:id', async (req, res) => {
    try {
        const user = await assertStaffOrAdmin(req, res);
        if (!user) return;
        const delSettings = await getAllSettings(pool);
        if (String(user.role_name || '').toLowerCase() !== 'admin' && delSettings.allow_staff_delete_announcements === false) {
            return res.status(403).json({
                code: 'STAFF_DELETE_DISABLED',
                message: 'Deleting announcements by staff is currently disabled by system policy.'
            });
        }
        const postId = Number(req.params.id);
        const authCheck = await assertCanModifyPost(pool, postId, 'announcement', user);
        if (!authCheck.ok) {
            if (authCheck.status === 403) {
                await logAudit(req, {
                    action: 'Unauthorized Announcement Delete Attempt',
                    module: 'posts',
                    actorUserId: user.user_id,
                    actorRole: user.role_name,
                    targetType: 'post',
                    targetId: postId,
                    outcome: 'DENIED',
                    isSecurityEvent: true
                });
            }
            return res.status(authCheck.status).json({ message: authCheck.message });
        }
        await clearPinnedStatusForPost(pool, postId);
        await pool.query(`DELETE FROM posts WHERE post_id = $1 AND post_type = 'announcement'`, [postId]);
        return res.status(200).json({ message: 'Announcement deleted successfully' });
    } catch (err) {
        return res.status(500).json({ message: 'Failed to delete announcement.' });
    }
});

router.delete('/events/:id', async (req, res) => {
    try {
        const user = await assertStaffOrAdmin(req, res);
        if (!user) return;
        const postId = Number(req.params.id);
        const authCheck = await assertCanModifyPost(pool, postId, 'event', user);
        if (!authCheck.ok) {
            if (authCheck.status === 403) {
                await logAudit(req, {
                    action: 'Unauthorized Event Delete Attempt',
                    module: 'events',
                    actorUserId: user.user_id,
                    actorRole: user.role_name,
                    targetType: 'event',
                    targetId: postId,
                    outcome: 'DENIED',
                    isSecurityEvent: true
                });
            }
            return res.status(authCheck.status).json({ message: authCheck.message });
        }
        await clearPinnedStatusForPost(pool, postId);
        await pool.query(`DELETE FROM posts WHERE post_id = $1 AND post_type = 'event'`, [postId]);
        return res.status(200).json({ message: 'Event deleted successfully' });
    } catch (err) {
        return res.status(500).json({ message: 'Failed to delete event.' });
    }
});

// -------- GET APPROVED PAGES -------- //
router.get('/approved-pages', async (req, res) => {
    try {
        const authUser = await optionalAuthenticateUser(req);
        const userId = authUser?.user_id || null;

        const result = await pool.query(
            `SELECT p.page_id AS id,
                    p.page_name AS name,
                    p.page_code AS code,
                    p.page_description AS description,
                    p.avatar_url,
                    p.status,
                    COALESCE((SELECT COUNT(*)::int FROM page_follows pf WHERE pf.page_id = p.page_id), 0) AS followers_count,
                    CASE WHEN $1::int IS NOT NULL AND EXISTS(
                        SELECT 1 FROM page_follows pf
                        WHERE pf.page_id = p.page_id AND pf.follower_user_id = $1
                    ) THEN TRUE ELSE FALSE END AS is_followed
             FROM pages p
             WHERE LOWER(p.status) IN ('approved', 'active')
             ORDER BY CASE WHEN p.page_code IN ('WMSU', 'ADMIN') OR LOWER(p.page_name) = 'western mindanao state university' THEN 0 ELSE 1 END, p.page_name ASC`,
            [userId]
        );
        return res.status(200).json({ pages: result.rows });
    } catch (err) {
        console.error('Error fetching approved pages:', err.message);
        return res.status(500).json({ message: 'Failed to fetch approved pages.' });
    }
});

// -------- PORTAL SEARCH (ANNOUNCEMENTS, EVENTS, APPROVED PAGES) -------- //
router.get('/search', async (req, res) => {
    try {
        const q = String(req.query?.q || '').trim();
        if (!q) {
            return res.status(200).json({ results: [] });
        }

        const authUser = await optionalAuthenticateUser(req);
        const tokenUserId = authUser ? Number(authUser.user_id) : null;

        const results = await searchPortalContent(pool, {
            query: q,
            type: req.query?.type || req.query?.category || 'all',
            userId: tokenUserId,
            limit: req.query?.limit,
        });

        return res.status(200).json({ results });
    } catch (err) {
        console.error('Portal search error:', err.message);
        return res.status(500).json({ message: 'Failed to search portal records.' });
    }
});

// ============================================================================
// PUBLIC & STUDENT PAGE VIEW + FOLLOW ENDPOINTS
// ============================================================================

// Helper: Handle Page Details Fetch
async function handleGetPageDetails(req, res) {
    try {
        const pageId = Number(req.params.pageId);
        if (!pageId || isNaN(pageId)) {
            return res.status(400).json({ message: 'Invalid page ID' });
        }

        const userId = await resolveUserId(req);

        const pageRes = await pool.query(
            `SELECT p.page_id, p.page_name, p.page_code, p.page_description, p.status,
                    p.page_type, p.department_id, p.organization_id, p.avatar_url, p.cover_url,
                    p.contact_email, p.allow_event_registration, p.created_at,
                    d.department_name, d.department_code,
                    o.organization_name AS org_name, o.org_code,
                    COALESCE((SELECT COUNT(*)::int FROM page_follows pf WHERE pf.page_id = p.page_id), 0) AS followers_count,
                    COALESCE((SELECT COUNT(*)::int FROM posts po WHERE po.page_id = p.page_id AND po.is_archived = FALSE AND LOWER(po.moderation_status) = 'approved'), 0) AS posts_count,
                    COALESCE((SELECT COUNT(*)::int FROM posts po WHERE po.page_id = p.page_id AND po.post_type = 'event' AND po.is_archived = FALSE AND LOWER(po.moderation_status) = 'approved'), 0) AS events_count,
                    COALESCE((SELECT COUNT(*)::int FROM posts po WHERE po.page_id = p.page_id AND po.post_type = 'announcement' AND po.is_archived = FALSE AND LOWER(po.moderation_status) = 'approved'), 0) AS announcements_count,
                    CASE WHEN $2::int IS NOT NULL AND EXISTS(
                        SELECT 1 FROM page_follows WHERE page_id = p.page_id AND follower_user_id = $2
                    ) THEN TRUE ELSE FALSE END AS is_followed,
                    CASE WHEN $2::int IS NOT NULL AND (
                        p.created_by = $2
                        OR EXISTS(SELECT 1 FROM page_members pm WHERE pm.page_id = p.page_id AND pm.user_id = $2 AND LOWER(pm.status) = 'active')
                    ) THEN TRUE ELSE FALSE END AS is_owner
             FROM pages p
             LEFT JOIN departments d ON p.department_id = d.department_id
             LEFT JOIN organizations o ON p.organization_id = o.organization_id
             WHERE p.page_id = $1
               AND (LOWER(p.status) IN ('approved', 'active') OR ($2::int IS NOT NULL AND p.created_by = $2))`,
            [pageId, userId]
        );

        if (pageRes.rows.length === 0) {
            return res.status(404).json({ message: 'Page not found' });
        }

        return res.status(200).json({ page: pageRes.rows[0] });
    } catch (err) {
        console.error('Error fetching page details:', err);
        return res.status(500).json({ message: 'Failed to fetch page details.' });
    }
}

// Helper: Handle Page Posts Fetch (Announcements & Events published by this page)
async function handleGetPagePosts(req, res) {
    try {
        const pageId = Number(req.params.pageId);
        if (!pageId || isNaN(pageId)) {
            return res.status(400).json({ message: 'Invalid page ID' });
        }

        const authUser = await optionalAuthenticateUser(req);
        const userId = authUser ? Number(authUser.user_id) : null;
        const isAdminViewer = Boolean(
            authUser &&
            (String(authUser.role_name || authUser.role || '').toLowerCase() === 'admin' || Number(authUser.role_id) === 1)
        );
        const activeAyId = await getActiveAcademicYearId(pool);

        const postsRes = await pool.query(
            `SELECT p.post_id AS id,
                    p.post_id,
                    p.page_id,
                    p.post_type,
                    p.title,
                    p.content,
                    p.content AS description,
                    CASE
                        WHEN p.post_image IS NOT NULL AND p.post_image_mime IS NOT NULL
                            THEN 'data:' || p.post_image_mime || ';base64,' || ENCODE(p.post_image, 'base64')
                        ELSE p.image_url
                    END AS image_url,
                    p.audience,
                    CASE
                        WHEN p.is_pinned = TRUE
                             AND p.is_archived = FALSE
                             AND LOWER(p.moderation_status) = 'approved'
                             AND LOWER(COALESCE(p.status, 'published')) NOT IN ('draft', 'pending', 'rejected', 'archived', 'cancelled')
                            THEN TRUE
                        ELSE FALSE
                    END AS is_pinned,
                    p.pinned_at,
                    p.status,
                    p.moderation_status,
                    p.created_at,
                    pg.page_name,
                    pg.page_code,
                    pg.avatar_url AS page_avatar_url,
                    COALESCE(pc.category_name, 'General') AS category_name,
                    ed.event_date,
                    ed.end_date,
                    ed.location,
                    ed.location AS venue,
                    ed.geofence_mode,
                    ed.geofence_lat,
                    ed.geofence_lng,
                    ed.geofence_radius_meters,
                    ed.geofence_label,
                    ed.capacity,
                    ed.capacity AS max_capacity,
                    ed.organizer_info,
                    ed.registration_deadline,
                    COALESCE(ed.requires_registration, TRUE) AS requires_registration,
                    COALESCE(ed.registration_mode, 'first_come') AS registration_mode,
                    COALESCE(ed.registration_requirements, '[]'::jsonb) AS registration_requirements,
                    COUNT(er.registration_id) FILTER (WHERE LOWER(er.status) IN ('registered', 'attended'))::int AS registered_count,
                    COUNT(er.registration_id) FILTER (WHERE LOWER(er.status) = 'pending')::int AS pending_registration_count,
                    CASE WHEN $2::int IS NOT NULL AND EXISTS(
                        SELECT 1 FROM event_registrations er2
                        WHERE er2.event_post_id = p.post_id AND er2.registrant_user_id = $2 AND LOWER(er2.status) IN ('registered', 'attended')
                    ) THEN TRUE ELSE FALSE END AS is_registered,
                    (SELECT er_me.status FROM event_registrations er_me
                     WHERE $2::int IS NOT NULL AND er_me.event_post_id = p.post_id AND er_me.registrant_user_id = $2 AND LOWER(er_me.status) != 'cancelled'
                     LIMIT 1) AS registration_status,
                    (SELECT er_me.rejection_reason FROM event_registrations er_me
                     WHERE $2::int IS NOT NULL AND er_me.event_post_id = p.post_id AND er_me.registrant_user_id = $2 AND LOWER(er_me.status) != 'cancelled'
                     LIMIT 1) AS rejection_reason,
                    CASE WHEN $2::int IS NOT NULL AND (
                        pg.created_by = $2
                        OR p.creator_user_id = $2
                        OR EXISTS(SELECT 1 FROM page_members pm WHERE pm.page_id = p.page_id AND pm.user_id = $2 AND LOWER(pm.status) = 'active')
                    ) THEN TRUE ELSE FALSE END AS is_owner
             FROM posts p
             LEFT JOIN pages pg ON p.page_id = pg.page_id
             LEFT JOIN organizations o ON pg.organization_id = o.organization_id
             LEFT JOIN post_categories pc ON p.category_id = pc.category_id
             LEFT JOIN event_details ed ON p.post_id = ed.post_id
             LEFT JOIN event_registrations er ON ed.post_id = er.event_post_id
             WHERE p.page_id = $1
               AND p.is_archived = FALSE
               AND LOWER(p.moderation_status) = 'approved'
               AND ($3::int IS NULL OR p.academic_year_id = $3)
               AND (
                   LOWER(COALESCE(pg.status, 'approved')) IN ('approved', 'active')
                   OR (
                       $2::int IS NOT NULL AND (
                           pg.created_by = $2
                           OR EXISTS(SELECT 1 FROM page_members pm WHERE pm.page_id = p.page_id AND pm.user_id = $2 AND LOWER(pm.status) = 'active')
                       )
                   )
               )
               AND ${buildPostVisibilitySql({ userParam: '$2', postAlias: 'p', pageAlias: 'pg', orgAlias: 'o', isAdminParam: '$4' })}
             GROUP BY p.post_id, pg.page_id, pc.category_id, ed.post_id
             ORDER BY p.is_pinned DESC, p.created_at DESC`,
            [pageId, userId, activeAyId, isAdminViewer]
        );

        const postsWithImages = await attachPostImages(pool, postsRes.rows);
        return res.status(200).json({ posts: postsWithImages });
    } catch (err) {
        console.error('Error fetching page posts:', err);
        return res.status(500).json({ message: 'Failed to fetch page posts.' });
    }
}

// Helper: Handle Follow
async function handleFollowPage(req, res) {
    try {
        const pageId = Number(req.params.pageId);
        if (!pageId || isNaN(pageId)) {
            return res.status(400).json({ message: 'Invalid page ID' });
        }

        const user = await authenticateUser(req, res);
        if (!user) return;
        if (!(await assertNoIdorOnPageUserScope(req, res, user))) return;
        const userId = user.user_id;

        // Verify page exists and prevent following own/managed page
        const pageCheck = await pool.query(
            `SELECT p.page_id, p.page_name, p.page_code, p.created_by,
                    EXISTS(
                        SELECT 1 FROM page_members pm
                        WHERE pm.page_id = p.page_id AND pm.user_id = $2 AND LOWER(pm.status) = 'active'
                    ) AS is_member
             FROM pages p
             WHERE p.page_id = $1`,
            [pageId, userId]
        );
        if (pageCheck.rows.length === 0) {
            return res.status(404).json({ message: 'Page not found.' });
        }

        const targetPage = pageCheck.rows[0];
        const isOfficialAdminPage =
            ['WMSU', 'ADMIN'].includes(String(targetPage.page_code || '').toUpperCase()) ||
            String(targetPage.page_name || '').trim().toLowerCase() === 'western mindanao state university';
        const isAdminUser = String(user.role_name || '').toLowerCase() === 'admin';

        if (Number(targetPage.created_by) === Number(userId) || targetPage.is_member || (isAdminUser && isOfficialAdminPage)) {
            return res.status(400).json({ message: 'You cannot follow your own page.' });
        }

        await pool.query(
            `INSERT INTO page_follows (page_id, follower_user_id)
             VALUES ($1, $2)
             ON CONFLICT (page_id, follower_user_id) DO NOTHING`,
            [pageId, userId]
        );

        const countRes = await pool.query(
            `SELECT COUNT(*)::int AS count FROM page_follows WHERE page_id = $1`,
            [pageId]
        );

        return res.status(200).json({
            success: true,
            is_followed: true,
            followers_count: countRes.rows[0].count,
            message: `You are now following ${pageCheck.rows[0].page_name}.`
        });
    } catch (err) {
        console.error('Error following page:', err);
        return res.status(500).json({ message: 'Failed to follow page.' });
    }
}

// Helper: Handle Unfollow
async function handleUnfollowPage(req, res) {
    try {
        const pageId = Number(req.params.pageId);
        if (!pageId || isNaN(pageId)) {
            return res.status(400).json({ message: 'Invalid page ID' });
        }

        const user = await authenticateUser(req, res);
        if (!user) return;
        if (!(await assertNoIdorOnPageUserScope(req, res, user))) return;
        const userId = user.user_id;

        await pool.query(
            `DELETE FROM page_follows WHERE page_id = $1 AND follower_user_id = $2`,
            [pageId, userId]
        );

        const countRes = await pool.query(
            `SELECT COUNT(*)::int AS count FROM page_follows WHERE page_id = $1`,
            [pageId]
        );

        return res.status(200).json({
            success: true,
            is_followed: false,
            followers_count: countRes.rows[0].count,
            message: 'You have unfollowed this page.'
        });
    } catch (err) {
        console.error('Error unfollowing page:', err);
        return res.status(500).json({ message: 'Failed to unfollow page.' });
    }
}

// Helper: List followed page IDs for the user
async function handleGetFollowedPages(req, res) {
    try {
        const user = await authenticateUser(req, res);
        if (!user) return;
        if (!(await assertNoIdorOnPageUserScope(req, res, user))) return;
        const userId = user.user_id;
        const r = await pool.query(
            `SELECT page_id FROM page_follows WHERE follower_user_id = $1`,
            [userId]
        );
        return res.status(200).json({ followed_page_ids: r.rows.map(x => x.page_id) });
    } catch (err) {
        return res.status(500).json({ message: 'Failed to fetch followed pages.' });
    }
}

router.post('/my-page/deactivation-request', async (req, res) => {
    try {
        const authUser = await authenticateUser(req, res);
        if (!authUser) return;
        const reason = String(req.body?.reason || '').trim();
        if (!reason) {
            return res.status(400).json({ message: 'Please provide a reason for the deactivation request.' });
        }
        const page = await getUserPageDetails(authUser.user_id);
        await logAudit(req, {
            action: 'Page Deactivation / Archiving Requested',
            module: 'pages',
            actorUserId: authUser.user_id,
            actorRole: authUser.role_name,
            targetType: 'page',
            targetId: page?.page_id || null,
            outcome: 'SUCCESS',
            details: { page_name: page?.page_name || 'Unknown Page', reason }
        });
        await pool.query(
            `INSERT INTO notifications (recipient_user_id, title, message, type, target_url, scope)
             SELECT u.user_id, $1, $2, 'system', '/admin/pages', 'admin'
             FROM users u
             JOIN roles r ON u.role_id = r.role_id
             WHERE LOWER(r.role_name) = 'admin' AND LOWER(u.account_status) = 'active'`,
            [
                `Page Deactivation Request: ${page?.page_name || 'Campus Page'}`,
                `${authUser.first_name || 'Staff'} ${authUser.last_name || ''} requested page archiving/deactivation. Reason: ${reason}`
            ]
        ).catch(() => {});
        return res.status(200).json({ message: 'Page deactivation request submitted to administration.' });
    } catch (error) {
        console.error('Page deactivation request error:', error);
        return res.status(500).json({ message: 'Failed to submit page deactivation request.' });
    }
});

// -------- PINNED POST ENDPOINTS (POST / DELETE / GET) -------- //
async function handlePinPagePost(req, res) {
    try {
        await ensurePinnedPostSchema(pool);
        const pageId = Number(req.params.pageId);
        if (!Number.isSafeInteger(pageId) || pageId <= 0) {
            return res.status(400).json({ message: 'Invalid page ID.' });
        }

        // Verify authenticated user & Staff assignment to this specific page (or Admin)
        const access = await assertMyPageAccess(req, res, { pageId });
        if (!access) return;

        const rawPostId = req.body?.postId ?? req.body?.post_id;
        const postId = Number(rawPostId);
        if (!Number.isSafeInteger(postId) || postId <= 0) {
            return res.status(400).json({ message: 'A valid postId is required.' });
        }

        const postType = req.body?.postType ?? req.body?.post_type ?? null;
        const result = await pinPostForPage(pool, {
            pageId,
            postId,
            actorUser: access.user,
            postType
        });

        if (!result.ok) {
            if (result.status === 403) {
                await logAudit(req, {
                    action: 'Unauthorized Post Pin Attempt',
                    module: 'pages',
                    actorUserId: access.user.user_id,
                    actorRole: access.user.role_name,
                    targetType: 'post',
                    targetId: postId,
                    outcome: 'FAILURE',
                    isSecurityEvent: true,
                    details: { pageId, postId, code: result.code }
                });
            }
            return res.status(result.status).json({
                code: result.code,
                message: result.message
            });
        }

        await logAudit(req, {
            action: result.replacedPrevious ? 'Replaced Pinned Post on Page' : 'Pinned Post on Page',
            module: 'pages',
            actorUserId: access.user.user_id,
            actorRole: access.user.role_name,
            targetType: 'post',
            targetId: postId,
            outcome: 'SUCCESS',
            details: {
                pageId,
                postId,
                postType: result.pinnedPost?.post_type,
                previousPinnedPostId: result.previousPinnedPostId
            }
        });

        return res.status(200).json({
            success: true,
            message: result.message,
            pinnedPost: result.pinnedPost,
            previousPinnedPostId: result.previousPinnedPostId,
            replacedPrevious: result.replacedPrevious
        });
    } catch (err) {
        console.error('Error pinning post:', err);
        return res.status(500).json({ message: 'Failed to pin post.' });
    }
}

async function handleUnpinPagePost(req, res) {
    try {
        await ensurePinnedPostSchema(pool);
        const pageId = Number(req.params.pageId);
        if (!Number.isSafeInteger(pageId) || pageId <= 0) {
            return res.status(400).json({ message: 'Invalid page ID.' });
        }

        // Verify authenticated user & Staff assignment to this specific page (or Admin)
        const access = await assertMyPageAccess(req, res, { pageId });
        if (!access) return;

        const rawPostId = req.body?.postId ?? req.body?.post_id ?? req.query?.postId ?? null;
        const result = await unpinPostForPage(pool, {
            pageId,
            postId: rawPostId
        });

        if (!result.ok) {
            return res.status(result.status).json({
                code: result.code,
                message: result.message
            });
        }

        await logAudit(req, {
            action: 'Unpinned Post from Page',
            module: 'pages',
            actorUserId: access.user.user_id,
            actorRole: access.user.role_name,
            targetType: 'post',
            targetId: result.unpinnedPostId || pageId,
            outcome: 'SUCCESS',
            details: {
                pageId,
                unpinnedPostId: result.unpinnedPostId
            }
        });

        return res.status(200).json({
            success: true,
            message: result.message,
            unpinnedPostId: result.unpinnedPostId
        });
    } catch (err) {
        console.error('Error unpinning post:', err);
        return res.status(500).json({ message: 'Failed to unpin post.' });
    }
}

async function handleGetPinnedPost(req, res) {
    try {
        await ensurePinnedPostSchema(pool);
        const pageId = Number(req.params.pageId);
        if (!Number.isSafeInteger(pageId) || pageId <= 0) {
            return res.status(400).json({ message: 'Invalid page ID.' });
        }

        const authUser = await optionalAuthenticateUser(req);
        const activeAyId = await getActiveAcademicYearId(pool);
        const result = await getPinnedPostForPage(pool, {
            pageId,
            viewerUser: authUser,
            activeAyId
        });

        if (!result.ok) {
            return res.status(result.status).json({ message: result.message });
        }

        return res.status(200).json({ pinnedPost: result.pinnedPost });
    } catch (err) {
        console.error('Error fetching pinned post:', err);
        return res.status(500).json({ message: 'Failed to fetch pinned post.' });
    }
}

// Bind routes with /pages prefix
router.get('/pages/followed/list', handleGetFollowedPages);
router.get('/pages/:pageId', handleGetPageDetails);
router.get('/pages/:pageId/posts', handleGetPagePosts);
router.get('/pages/:pageId/pinned-post', handleGetPinnedPost);
router.post('/pages/:pageId/pin', handlePinPagePost);
router.delete('/pages/:pageId/pin', handleUnpinPagePost);
router.post('/pages/:pageId/follow', handleFollowPage);
router.delete('/pages/:pageId/follow', handleUnfollowPage);
router.delete('/pages/:pageId/unfollow', handleUnfollowPage);
router.post('/pages/:pageId/unfollow', handleUnfollowPage);

module.exports = router;
