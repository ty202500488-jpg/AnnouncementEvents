/**
 * Shared post/event audience visibility helpers.
 *
 * Supported audience scopes:
 * - Public ('All Campus', 'Public', 'Everyone', 'Campus', etc.)
 * - Followers Only ('Followers Only', 'Followers', 'Only Followers')
 * - College Only ('College Only', 'College', 'Department Only', 'My College')
 *   -> Only available to pages tied to a college department (either via
 *      pages.department_id or organizations.department_id).
 *   -> Visible only to users within that same college department (students via
 *      student_profiles.department_id, staff via pages/page_members tied to that
 *      department), plus the page's managers/creator and Admins.
 * - Private ('Private') -> Visible only to page managers/creator and Admins.
 */

const FOLLOWERS_ONLY_AUDIENCES = new Set(['followers', 'followers only', 'only followers']);
const COLLEGE_ONLY_AUDIENCES = new Set(['college only', 'college', 'department only', 'my college']);

function normalizeAudience(audience) {
    return String(audience || 'All Campus').trim().toLowerCase();
}

function isPrivateAudience(audience) {
    return normalizeAudience(audience) === 'private';
}

function isFollowersOnlyAudience(audience) {
    return FOLLOWERS_ONLY_AUDIENCES.has(normalizeAudience(audience));
}

function isCollegeOnlyAudience(audience) {
    return COLLEGE_ONLY_AUDIENCES.has(normalizeAudience(audience));
}

function canonicalizeAudience(audience) {
    if (isCollegeOnlyAudience(audience)) return 'College Only';
    if (isFollowersOnlyAudience(audience)) return 'Followers Only';
    if (isPrivateAudience(audience)) return 'Private';
    return String(audience || 'All Campus').trim() || 'All Campus';
}

/**
 * Resolve the effective college department for a page (either direct pages.department_id
 * or inherited from organizations.department_id).
 */
async function getPageEffectiveDepartment(db, pageId) {
    const pid = Number(pageId);
    if (!Number.isSafeInteger(pid) || pid <= 0) return null;
    const res = await db.query(
        `SELECT COALESCE(p.department_id, o.department_id) AS department_id,
                d.department_name,
                d.department_code
         FROM pages p
         LEFT JOIN organizations o ON p.organization_id = o.organization_id
         LEFT JOIN departments d ON COALESCE(p.department_id, o.department_id) = d.department_id
         WHERE p.page_id = $1
         LIMIT 1`,
        [pid]
    );
    const row = res.rows[0];
    if (!row || !row.department_id) return null;
    return {
        department_id: Number(row.department_id),
        department_name: row.department_name || null,
        department_code: row.department_code || null
    };
}

/**
 * SQL predicate checking whether viewer ($userParam) belongs to the same college
 * department as the post's page (COALESCE(pg.department_id, o.department_id)).
 *
 * Requires the query to join:
 *   LEFT JOIN pages <pageAlias> ON <postAlias>.page_id = <pageAlias>.page_id
 *   LEFT JOIN organizations <orgAlias> ON <pageAlias>.organization_id = <orgAlias>.organization_id
 */
function buildSameCollegeMembershipSql({ userParam, pageAlias = 'pg', orgAlias = 'o' }) {
    const deptExpr = `COALESCE(${pageAlias}.department_id, ${orgAlias}.department_id)`;
    return `(
        ${deptExpr} IS NOT NULL
        AND (
            EXISTS (
                SELECT 1
                FROM student_profiles sp_col_vis
                WHERE sp_col_vis.user_id = ${userParam}
                  AND sp_col_vis.department_id = ${deptExpr}
            )
            OR EXISTS (
                SELECT 1
                FROM pages mp_col_vis
                LEFT JOIN organizations mo_col_vis ON mp_col_vis.organization_id = mo_col_vis.organization_id
                LEFT JOIN page_members pm_col_vis
                    ON mp_col_vis.page_id = pm_col_vis.page_id
                   AND pm_col_vis.user_id = ${userParam}
                   AND LOWER(pm_col_vis.status) = 'active'
                WHERE (mp_col_vis.created_by = ${userParam} OR pm_col_vis.user_id = ${userParam})
                  AND COALESCE(mp_col_vis.department_id, mo_col_vis.department_id) = ${deptExpr}
            )
        )
    )`;
}

/**
 * Build a complete SQL visibility clause for posts respecting:
 *   - Public (everyone)
 *   - Followers Only (page followers, page owners/members, admins)
 *   - College Only (users in the same college department, page owners/members, admins)
 *   - Private (page owners/members, admins)
 *
 * Requires the query to join:
 *   LEFT JOIN pages <pageAlias> ON <postAlias>.page_id = <pageAlias>.page_id
 *   LEFT JOIN organizations <orgAlias> ON <pageAlias>.organization_id = <orgAlias>.organization_id
 */
function buildPostVisibilitySql({
    userParam = '$1',
    postAlias = 'p',
    pageAlias = 'pg',
    orgAlias = 'o',
    isAdminParam = null,
    followAlias = null,
    includeAdminSubquery = true
}) {
    const audExpr = `TRIM(LOWER(COALESCE(${postAlias}.audience, 'All Campus')))`;
    const restrictedList = `'followers', 'followers only', 'only followers', 'college only', 'college', 'department only', 'my college', 'private'`;
    const followersList = `'followers', 'followers only', 'only followers'`;
    const collegeList = `'college only', 'college', 'department only', 'my college'`;

    const followCheck = followAlias
        ? `${followAlias}.follow_id IS NOT NULL`
        : `EXISTS (SELECT 1 FROM page_follows pf_vis WHERE pf_vis.page_id = ${postAlias}.page_id AND pf_vis.follower_user_id = ${userParam})`;

    const sameCollegeCheck = buildSameCollegeMembershipSql({ userParam, pageAlias, orgAlias });

    const adminParts = [];
    if (isAdminParam) {
        adminParts.push(`${isAdminParam}::boolean = TRUE`);
    }
    if (includeAdminSubquery && !isAdminParam) {
        adminParts.push(`(
            ${userParam}::int IS NOT NULL AND EXISTS (
                SELECT 1
                FROM users u_adm_vis
                JOIN roles r_adm_vis ON u_adm_vis.role_id = r_adm_vis.role_id
                WHERE u_adm_vis.user_id = ${userParam}
                  AND LOWER(r_adm_vis.role_name) = 'admin'
            )
        )`);
    }

    const adminClause = adminParts.length > 0 ? `OR ${adminParts.join(' OR ')}` : '';

    return `(
        ${audExpr} NOT IN (${restrictedList})
        ${adminClause}
        OR (
            ${userParam}::int IS NOT NULL AND (
                ${pageAlias}.created_by = ${userParam}
                OR ${postAlias}.creator_user_id = ${userParam}
                OR EXISTS (
                    SELECT 1 FROM page_members pm_vis
                    WHERE pm_vis.page_id = ${postAlias}.page_id
                      AND pm_vis.user_id = ${userParam}
                      AND LOWER(pm_vis.status) = 'active'
                )
                OR (
                    ${audExpr} IN (${followersList})
                    AND ${followCheck}
                )
                OR (
                    ${audExpr} IN (${collegeList})
                    AND ${sameCollegeCheck}
                )
            )
        )
    )`;
}

/**
 * Check in JS/DB whether a given user (or null for anonymous) belongs to a specific
 * college department.
 */
async function isUserInDepartment(db, userId, departmentId) {
    const uid = Number(userId);
    const deptId = Number(departmentId);
    if (!Number.isSafeInteger(uid) || uid <= 0 || !Number.isSafeInteger(deptId) || deptId <= 0) {
        return false;
    }
    const res = await db.query(
        `SELECT (
            EXISTS (
                SELECT 1 FROM student_profiles
                WHERE user_id = $1 AND department_id = $2
            )
            OR EXISTS (
                SELECT 1
                FROM pages mp
                LEFT JOIN organizations mo ON mp.organization_id = mo.organization_id
                LEFT JOIN page_members pm ON mp.page_id = pm.page_id AND pm.user_id = $1 AND LOWER(pm.status) = 'active'
                WHERE (mp.created_by = $1 OR pm.user_id = $1)
                  AND COALESCE(mp.department_id, mo.department_id) = $2
            )
        ) AS in_department`,
        [uid, deptId]
    );
    return Boolean(res.rows[0]?.in_department);
}

/**
 * Verify whether a viewer can access a specific post based on its audience
 * (used by event registration and single-post access checks).
 */
async function canUserAccessPost(db, postRow, viewerUser) {
    if (!postRow) return { allowed: false, reason: 'Post unavailable' };

    const audience = normalizeAudience(postRow.audience);
    if (
        !isPrivateAudience(audience) &&
        !isFollowersOnlyAudience(audience) &&
        !isCollegeOnlyAudience(audience)
    ) {
        return { allowed: true };
    }

    const viewerId = viewerUser?.user_id ? Number(viewerUser.user_id) : null;
    if (!viewerId) {
        return { allowed: false, reason: 'Sign in required to access this post.' };
    }

    const roleName = String(viewerUser?.role_name || viewerUser?.role || '').trim().toLowerCase();
    if (roleName === 'admin' || Number(viewerUser?.role_id) === 1) {
        return { allowed: true };
    }

    if (postRow.creator_user_id && Number(postRow.creator_user_id) === viewerId) {
        return { allowed: true };
    }

    const pageId = postRow.page_id ? Number(postRow.page_id) : null;
    if (pageId) {
        const mgrRes = await db.query(
            `SELECT (
                pg.created_by = $2
                OR EXISTS (
                    SELECT 1 FROM page_members pm
                    WHERE pm.page_id = pg.page_id AND pm.user_id = $2 AND LOWER(pm.status) = 'active'
                )
            ) AS is_manager,
            EXISTS (
                SELECT 1 FROM page_follows pf
                WHERE pf.page_id = pg.page_id AND pf.follower_user_id = $2
            ) AS is_follower,
            COALESCE(pg.department_id, o.department_id) AS effective_department_id
            FROM pages pg
            LEFT JOIN organizations o ON pg.organization_id = o.organization_id
            WHERE pg.page_id = $1
            LIMIT 1`,
            [pageId, viewerId]
        );
        const pageInfo = mgrRes.rows[0];
        if (pageInfo?.is_manager) {
            return { allowed: true };
        }
        if (isPrivateAudience(audience)) {
            return { allowed: false, reason: 'This post is private to page managers.' };
        }
        if (isFollowersOnlyAudience(audience)) {
            return pageInfo?.is_follower
                ? { allowed: true }
                : { allowed: false, reason: 'This post is only available to page followers.' };
        }
        if (isCollegeOnlyAudience(audience)) {
            const deptId = pageInfo?.effective_department_id ? Number(pageInfo.effective_department_id) : null;
            if (!deptId) {
                return { allowed: false, reason: 'This post is restricted to its college department.' };
            }
            const inDept = await isUserInDepartment(db, viewerId, deptId);
            return inDept
                ? { allowed: true }
                : { allowed: false, reason: 'This event is restricted to members of the hosting college department.' };
        }
    }

    return { allowed: false, reason: 'You do not have permission to access this post.' };
}

module.exports = {
    FOLLOWERS_ONLY_AUDIENCES,
    COLLEGE_ONLY_AUDIENCES,
    normalizeAudience,
    isPrivateAudience,
    isFollowersOnlyAudience,
    isCollegeOnlyAudience,
    canonicalizeAudience,
    getPageEffectiveDepartment,
    buildSameCollegeMembershipSql,
    buildPostVisibilitySql,
    isUserInDepartment,
    canUserAccessPost
};
