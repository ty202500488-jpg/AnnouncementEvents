const test = require('node:test');
const assert = require('node:assert/strict');
const {
    isCollegeOnlyAudience,
    canonicalizeAudience,
    buildPostVisibilitySql,
    canUserAccessPost
} = require('../utils/audienceVisibility');
const { canViewerSeePostAudience } = require('../utils/pinnedPostHelper');

test('college-only audience normalization and canonicalization', () => {
    assert.equal(isCollegeOnlyAudience('College Only'), true);
    assert.equal(isCollegeOnlyAudience('college'), true);
    assert.equal(isCollegeOnlyAudience('Department Only'), true);
    assert.equal(isCollegeOnlyAudience('All Campus'), false);
    assert.equal(isCollegeOnlyAudience('Followers Only'), false);
    assert.equal(canonicalizeAudience('college'), 'College Only');
    assert.equal(canonicalizeAudience('College Only'), 'College Only');
});

test('buildPostVisibilitySql restricts College Only to same-college members, page managers, or admins', () => {
    const sql = buildPostVisibilitySql({ userParam: '$1', postAlias: 'p', pageAlias: 'pg', orgAlias: 'o' });
    assert.match(sql, /'college only'/);
    assert.match(sql, /COALESCE\(pg\.department_id, o\.department_id\)/);
    assert.match(sql, /student_profiles sp_col_vis/);
    assert.match(sql, /page_members pm_col_vis/);
});

test('canViewerSeePostAudience enforces College Only for pinned posts', () => {
    const post = { audience: 'College Only' };
    assert.equal(canViewerSeePostAudience(post, { isSameCollege: false, isFollower: true }), false);
    assert.equal(canViewerSeePostAudience(post, { isSameCollege: true, isFollower: false }), true);
    assert.equal(canViewerSeePostAudience(post, { isAdmin: true, isSameCollege: false }), true);
    assert.equal(canViewerSeePostAudience(post, { isPageManager: true, isSameCollege: false }), true);
});

test('canUserAccessPost blocks anonymous and out-of-college users for College Only posts', async () => {
    const mockDb = {
        query: async (sql, params) => {
            if (sql.includes('FROM pages pg')) {
                return {
                    rows: [{ is_manager: false, is_follower: true, effective_department_id: 5 }]
                };
            }
            if (sql.includes('AS in_department')) {
                const [uid, deptId] = params;
                return { rows: [{ in_department: uid === 101 && deptId === 5 }] };
            }
            return { rows: [] };
        }
    };

    const post = { post_id: 10, page_id: 2, creator_user_id: 99, audience: 'College Only' };

    const anon = await canUserAccessPost(mockDb, post, null);
    assert.equal(anon.allowed, false);

    const otherCollegeFollower = await canUserAccessPost(mockDb, post, { user_id: 202, role_name: 'Student' });
    assert.equal(otherCollegeFollower.allowed, false);

    const sameCollegeStudent = await canUserAccessPost(mockDb, post, { user_id: 101, role_name: 'Student' });
    assert.equal(sameCollegeStudent.allowed, true);

    const adminViewer = await canUserAccessPost(mockDb, post, { user_id: 1, role_name: 'Admin' });
    assert.equal(adminViewer.allowed, true);
});
