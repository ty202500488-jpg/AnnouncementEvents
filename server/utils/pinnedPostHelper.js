const INELIGIBLE_PIN_STATUSES = new Set([
    'draft',
    'pending',
    'rejected',
    'archived',
    'cancelled'
]);

const FOLLOWERS_ONLY_AUDIENCES = new Set([
    'followers',
    'followers only',
    'only followers'
]);

let schemaEnsured = false;

/**
 * Idempotently ensure the non-destructive pinned-post schema additions exist.
 */
async function ensurePinnedPostSchema(db) {
    if (schemaEnsured || !db || typeof db.query !== 'function') return;
    try {
        await db.query(`
            ALTER TABLE pages
                ADD COLUMN IF NOT EXISTS pinned_post_id INTEGER REFERENCES posts(post_id) ON DELETE SET NULL;
        `);
        await db.query(`
            ALTER TABLE posts
                ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT FALSE NOT NULL,
                ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ,
                ADD COLUMN IF NOT EXISTS pinned_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL;
        `);
        await db.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS uq_posts_one_pinned_per_page
                ON posts (page_id)
                WHERE is_pinned = TRUE;
        `);
        await db.query(`
            CREATE INDEX IF NOT EXISTS idx_pages_pinned_post_id
                ON pages (pinned_post_id)
                WHERE pinned_post_id IS NOT NULL;
        `);
        schemaEnsured = true;
    } catch (err) {
        console.warn('Warning: ensurePinnedPostSchema skipped:', err.message);
    }
}

/**
 * Validate whether a post is eligible to be pinned on a MyPage profile.
 * Pending, rejected, archived, draft, cancelled, or unapproved posts cannot be pinned.
 */
function isPostEligibleForPinning(post) {
    if (!post) {
        return { eligible: false, code: 'POST_NOT_FOUND', message: 'Post not found.' };
    }

    const postType = String(post.post_type || '').trim().toLowerCase();
    if (postType !== 'announcement' && postType !== 'event') {
        return { eligible: false, code: 'INVALID_POST_TYPE', message: 'Only announcements and events can be pinned.' };
    }

    if (post.is_archived === true) {
        return { eligible: false, code: 'POST_ARCHIVED', message: 'Archived posts cannot be pinned.' };
    }

    const modStatus = String(post.moderation_status || '').trim().toLowerCase();
    if (modStatus !== 'approved') {
        return {
            eligible: false,
            code: 'POST_NOT_APPROVED',
            message: modStatus === 'pending'
                ? 'Pending posts cannot be pinned until approved by an administrator.'
                : 'Only approved posts can be pinned.'
        };
    }

    const status = String(post.status || '').trim().toLowerCase();
    if (INELIGIBLE_PIN_STATUSES.has(status)) {
        return {
            eligible: false,
            code: 'POST_STATUS_INELIGIBLE',
            message: `Posts with status "${post.status}" cannot be pinned.`
        };
    }

    return { eligible: true };
}

const {
    COLLEGE_ONLY_AUDIENCES,
    isCollegeOnlyAudience,
    buildSameCollegeMembershipSql
} = require('./audienceVisibility');

/**
 * Normalize audience string for visibility comparisons.
 */
function normalizeAudienceValue(audience) {
    return String(audience || 'All Campus').trim().toLowerCase();
}

/**
 * Check whether a viewer is authorized to see a post based on its audience setting.
 * Pinning must NEVER expose Followers-only, College-only, or Private content to unauthorized viewers.
 */
function canViewerSeePostAudience(post, viewerContext = {}) {
    if (!post) return false;
    const audience = normalizeAudienceValue(post.audience);
    const isAdmin = Boolean(viewerContext.isAdmin);
    const isPageManager = Boolean(viewerContext.isPageManager);
    const isCreator = Boolean(viewerContext.isCreator);
    const isFollower = Boolean(viewerContext.isFollower);
    const isSameCollege = Boolean(viewerContext.isSameCollege);

    if (isAdmin || isPageManager || isCreator) {
        return true;
    }

    if (audience === 'private') {
        return false;
    }

    if (FOLLOWERS_ONLY_AUDIENCES.has(audience)) {
        return isFollower;
    }

    if (isCollegeOnlyAudience(audience) || COLLEGE_ONLY_AUDIENCES.has(audience)) {
        return isSameCollege;
    }

    return true;
}

/**
 * Explicitly clear pinned status on a post (and any page referencing it)
 * when a post is archived, rejected, cancelled, or deleted.
 */
async function clearPinnedStatusForPost(db, postId) {
    const pid = Number(postId);
    if (!db || typeof db.query !== 'function' || !Number.isSafeInteger(pid) || pid <= 0) {
        return false;
    }
    try {
        await db.query(
            `UPDATE pages
             SET pinned_post_id = NULL
             WHERE pinned_post_id = $1`,
            [pid]
        );
        await db.query(
            `UPDATE posts
             SET is_pinned = FALSE,
                 pinned_at = NULL,
                 pinned_by = NULL
             WHERE post_id = $1 AND is_pinned = TRUE`,
            [pid]
        );
        return true;
    } catch (err) {
        console.warn('Warning: clearPinnedStatusForPost failed:', err.message);
        return false;
    }
}

/**
 * Atomically pin a post (announcement or event) to a page inside a DB transaction.
 * Replaces any previously pinned post on that page while preserving original timestamps.
 */
async function pinPostForPage(pool, { pageId, postId, actorUser, postType = null }) {
    const numericPageId = Number(pageId);
    const numericPostId = Number(postId);

    if (!Number.isSafeInteger(numericPageId) || numericPageId <= 0) {
        return { ok: false, status: 400, code: 'INVALID_PAGE_ID', message: 'Invalid page ID.' };
    }
    if (!Number.isSafeInteger(numericPostId) || numericPostId <= 0) {
        return { ok: false, status: 400, code: 'INVALID_POST_ID', message: 'A valid postId is required.' };
    }

    const client = typeof pool.connect === 'function' ? await pool.connect() : pool;
    const shouldRelease = client !== pool && typeof client.release === 'function';

    try {
        await client.query('BEGIN');

        // 1. Lock the page row to serialize concurrent pin updates on the same page
        const pageRes = await client.query(
            `SELECT page_id, page_name, status, pinned_post_id
             FROM pages
             WHERE page_id = $1
             FOR UPDATE`,
            [numericPageId]
        );

        if (!pageRes.rows || pageRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return { ok: false, status: 404, code: 'PAGE_NOT_FOUND', message: 'Page not found.' };
        }

        const page = pageRes.rows[0];
        const isAdmin = String(actorUser?.role_name || actorUser?.role || '').toLowerCase() === 'admin' || Number(actorUser?.role_id) === 1;
        const pageStatus = String(page.status || 'pending').toLowerCase();
        if (!isAdmin && !['approved', 'active'].includes(pageStatus)) {
            await client.query('ROLLBACK');
            return {
                ok: false,
                status: 403,
                code: 'PAGE_NOT_ACTIVE',
                message: 'Pinned posts can only be managed on approved, active pages.'
            };
        }

        // 2. Fetch and validate target post ownership & eligibility
        const postRes = await client.query(
            `SELECT post_id, page_id, post_type, title, audience,
                    moderation_status, status, is_archived, is_pinned,
                    created_at, published_at
             FROM posts
             WHERE post_id = $1
             FOR UPDATE`,
            [numericPostId]
        );

        if (!postRes.rows || postRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return { ok: false, status: 404, code: 'POST_NOT_FOUND', message: 'Post not found.' };
        }

        const targetPost = postRes.rows[0];

        if (Number(targetPost.page_id) !== numericPageId) {
            await client.query('ROLLBACK');
            return {
                ok: false,
                status: 403,
                code: 'POST_PAGE_MISMATCH',
                message: 'Forbidden: This post does not belong to the specified page.'
            };
        }

        if (postType && String(postType).trim().toLowerCase() !== String(targetPost.post_type || '').trim().toLowerCase()) {
            await client.query('ROLLBACK');
            return {
                ok: false,
                status: 400,
                code: 'POST_TYPE_MISMATCH',
                message: 'Post type does not match the target post.'
            };
        }

        const eligibility = isPostEligibleForPinning(targetPost);
        if (!eligibility.eligible) {
            await client.query('ROLLBACK');
            return {
                ok: false,
                status: 400,
                code: eligibility.code,
                message: eligibility.message
            };
        }

        // 3. Find any existing pinned post on this page
        const prevPinRes = await client.query(
            `SELECT post_id, title, post_type
             FROM posts
             WHERE page_id = $1 AND is_pinned = TRUE`,
            [numericPageId]
        );
        const prevPinnedRow = prevPinRes.rows?.[0] || null;
        const previousPinnedPostId = prevPinnedRow
            ? Number(prevPinnedRow.post_id)
            : (page.pinned_post_id ? Number(page.pinned_post_id) : null);

        // 4. Unpin any previously pinned post on this page (preserving created_at & published_at)
        await client.query(
            `UPDATE posts
             SET is_pinned = FALSE,
                 pinned_at = NULL,
                 pinned_by = NULL
             WHERE page_id = $1 AND is_pinned = TRUE AND post_id != $2`,
            [numericPageId, numericPostId]
        );

        // 5. Pin the target post (preserving original created_at & published_at)
        const pinRes = await client.query(
            `UPDATE posts
             SET is_pinned = TRUE,
                 pinned_at = NOW(),
                 pinned_by = $2
             WHERE post_id = $1 AND page_id = $3
             RETURNING post_id, page_id, post_type, title, is_pinned, pinned_at, pinned_by, created_at, published_at`,
            [numericPostId, Number(actorUser?.user_id || actorUser?.id) || null, numericPageId]
        );

        // 6. Sync pages.pinned_post_id FK
        await client.query(
            `UPDATE pages
             SET pinned_post_id = $1
             WHERE page_id = $2`,
            [numericPostId, numericPageId]
        );

        await client.query('COMMIT');

        const replacedPrevious = Boolean(previousPinnedPostId && previousPinnedPostId !== numericPostId);

        return {
            ok: true,
            status: 200,
            pinnedPost: pinRes.rows?.[0] || { ...targetPost, is_pinned: true },
            previousPinnedPostId,
            replacedPrevious,
            message: replacedPrevious
                ? 'Pinned post replaced successfully.'
                : 'Post pinned to page profile.'
        };
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        if (shouldRelease) {
            client.release();
        }
    }
}

/**
 * Atomically unpin the current pinned post for a page inside a DB transaction.
 */
async function unpinPostForPage(pool, { pageId, postId = null }) {
    const numericPageId = Number(pageId);
    const numericPostId = postId !== null && postId !== undefined && postId !== '' ? Number(postId) : null;

    if (!Number.isSafeInteger(numericPageId) || numericPageId <= 0) {
        return { ok: false, status: 400, code: 'INVALID_PAGE_ID', message: 'Invalid page ID.' };
    }
    if (numericPostId !== null && (!Number.isSafeInteger(numericPostId) || numericPostId <= 0)) {
        return { ok: false, status: 400, code: 'INVALID_POST_ID', message: 'Invalid post ID.' };
    }

    const client = typeof pool.connect === 'function' ? await pool.connect() : pool;
    const shouldRelease = client !== pool && typeof client.release === 'function';

    try {
        await client.query('BEGIN');

        const pageRes = await client.query(
            `SELECT page_id, page_name, pinned_post_id
             FROM pages
             WHERE page_id = $1
             FOR UPDATE`,
            [numericPageId]
        );

        if (!pageRes.rows || pageRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return { ok: false, status: 404, code: 'PAGE_NOT_FOUND', message: 'Page not found.' };
        }

        const currentPinRes = await client.query(
            `SELECT post_id, title, post_type
             FROM posts
             WHERE page_id = $1 AND is_pinned = TRUE`,
            [numericPageId]
        );
        const currentPinned = currentPinRes.rows?.[0] || null;
        const unpinnedPostId = currentPinned
            ? Number(currentPinned.post_id)
            : (pageRes.rows[0].pinned_post_id ? Number(pageRes.rows[0].pinned_post_id) : null);

        if (numericPostId !== null && unpinnedPostId !== null && numericPostId !== unpinnedPostId) {
            await client.query('ROLLBACK');
            return {
                ok: false,
                status: 400,
                code: 'POST_NOT_PINNED',
                message: 'The specified post is not currently pinned on this page.'
            };
        }

        await client.query(
            `UPDATE posts
             SET is_pinned = FALSE,
                 pinned_at = NULL,
                 pinned_by = NULL
             WHERE page_id = $1 AND is_pinned = TRUE`,
            [numericPageId]
        );

        await client.query(
            `UPDATE pages
             SET pinned_post_id = NULL
             WHERE page_id = $1`,
            [numericPageId]
        );

        await client.query('COMMIT');

        return {
            ok: true,
            status: 200,
            unpinnedPostId,
            message: unpinnedPostId ? 'Post unpinned from page profile.' : 'No pinned post to remove.'
        };
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        if (shouldRelease) {
            client.release();
        }
    }
}

/**
 * Fetch the currently pinned post for a page, enforcing:
 * - Page existence & visibility
 * - Post eligibility (auto-clears stale/archived/unapproved pins)
 * - Audience visibility (Followers-only / Private never exposed to unauthorized viewers)
 */
async function getPinnedPostForPage(db, { pageId, viewerUser = null, activeAyId = null }) {
    const numericPageId = Number(pageId);
    if (!Number.isSafeInteger(numericPageId) || numericPageId <= 0) {
        return { ok: false, status: 400, message: 'Invalid page ID.' };
    }

    const viewerUserId = viewerUser ? Number(viewerUser.user_id || viewerUser.id) : null;
    const isAdmin = Boolean(
        viewerUser &&
        (String(viewerUser.role_name || viewerUser.role || '').toLowerCase() === 'admin' || Number(viewerUser.role_id) === 1)
    );

    const pageRes = await db.query(
        `SELECT p.page_id, p.page_name, p.page_code, p.status, p.created_by, p.avatar_url,
                CASE WHEN $2::int IS NOT NULL AND (
                    p.created_by = $2
                    OR EXISTS(SELECT 1 FROM page_members pm WHERE pm.page_id = p.page_id AND pm.user_id = $2 AND LOWER(pm.status) = 'active')
                ) THEN TRUE ELSE FALSE END AS is_page_manager,
                CASE WHEN $2::int IS NOT NULL AND EXISTS(
                    SELECT 1 FROM page_follows pf WHERE pf.page_id = p.page_id AND pf.follower_user_id = $2
                ) THEN TRUE ELSE FALSE END AS is_follower,
                CASE WHEN $2::int IS NOT NULL AND ${buildSameCollegeMembershipSql({ userParam: '$2', pageAlias: 'p', orgAlias: 'o' })}
                THEN TRUE ELSE FALSE END AS is_same_college
         FROM pages p
         LEFT JOIN organizations o ON p.organization_id = o.organization_id
         WHERE p.page_id = $1
         LIMIT 1`,
        [numericPageId, viewerUserId]
    );

    if (!pageRes.rows || pageRes.rows.length === 0) {
        return { ok: false, status: 404, message: 'Page not found.' };
    }

    const page = pageRes.rows[0];
    const isPageApproved = ['approved', 'active'].includes(String(page.status || 'pending').toLowerCase());
    if (!isPageApproved && !isAdmin && !page.is_page_manager) {
        return { ok: false, status: 404, message: 'Page not found.' };
    }

    const postRes = await db.query(
        `SELECT p.post_id AS id,
                p.post_id,
                p.page_id,
                p.creator_user_id,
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
                p.is_pinned,
                p.pinned_at,
                p.pinned_by,
                p.is_archived,
                p.status,
                p.moderation_status,
                p.academic_year_id,
                p.created_at,
                p.published_at,
                pg.page_name,
                pg.page_code,
                pg.avatar_url AS page_avatar_url,
                COALESCE(pc.category_name, 'General') AS category_name,
                ed.event_date,
                ed.end_date,
                ed.location,
                ed.location AS venue,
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
                 LIMIT 1) AS rejection_reason
         FROM posts p
         LEFT JOIN pages pg ON p.page_id = pg.page_id
         LEFT JOIN post_categories pc ON p.category_id = pc.category_id
         LEFT JOIN event_details ed ON p.post_id = ed.post_id
         LEFT JOIN event_registrations er ON ed.post_id = er.event_post_id
         WHERE p.page_id = $1
           AND p.is_pinned = TRUE
         GROUP BY p.post_id, pg.page_id, pc.category_id, ed.post_id
         ORDER BY p.pinned_at DESC NULLS LAST, p.created_at DESC
         LIMIT 1`,
        [numericPageId, viewerUserId]
    );

    if (!postRes.rows || postRes.rows.length === 0) {
        return { ok: true, status: 200, pinnedPost: null };
    }

    const post = postRes.rows[0];

    // Auto-clear if pinned post became archived, unapproved, rejected, or unavailable
    const eligibility = isPostEligibleForPinning(post);
    if (!eligibility.eligible) {
        await clearPinnedStatusForPost(db, post.post_id);
        return { ok: true, status: 200, pinnedPost: null };
    }

    // Respect active academic year scoping if provided
    if (activeAyId && post.academic_year_id && Number(post.academic_year_id) !== Number(activeAyId)) {
        return { ok: true, status: 200, pinnedPost: null };
    }

    // Respect audience permissions (Followers-only / College-only / Private)
    const isCreator = Boolean(viewerUserId && Number(post.creator_user_id) === viewerUserId);
    const canSee = canViewerSeePostAudience(post, {
        isAdmin,
        isPageManager: Boolean(page.is_page_manager),
        isCreator,
        isFollower: Boolean(page.is_follower),
        isSameCollege: Boolean(page.is_same_college)
    });

    if (!canSee) {
        return { ok: true, status: 200, pinnedPost: null };
    }

const { attachPostImages } = require('./postImagesHelper');

    const [postWithImages] = await attachPostImages(db, [post]);
    return {
        ok: true,
        status: 200,
        pinnedPost: {
            ...(postWithImages || post),
            is_owner: Boolean(isAdmin || page.is_page_manager || isCreator)
        }
    };
}

module.exports = {
    INELIGIBLE_PIN_STATUSES,
    FOLLOWERS_ONLY_AUDIENCES,
    ensurePinnedPostSchema,
    isPostEligibleForPinning,
    canViewerSeePostAudience,
    clearPinnedStatusForPost,
    pinPostForPage,
    unpinPostForPage,
    getPinnedPostForPage
};
