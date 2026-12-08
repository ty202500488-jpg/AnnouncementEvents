const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_suite_jwt_secret_wmsu_crimson_2026';

const { JWT_SECRET, assertMyPageAccess } = require('../middleware/auth');
const {
  isPostEligibleForPinning,
  canViewerSeePostAudience,
  clearPinnedStatusForPost,
  pinPostForPage,
  unpinPostForPage,
  getPinnedPostForPage,
} = require('../utils/pinnedPostHelper');

function makeToken(user) {
  return jwt.sign(
    {
      userId: user.user_id,
      role: user.role_name,
      tokenVersion: user.token_version ?? 1,
    },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

/**
 * In-memory PostgreSQL pool mock supporting transactions, page/post updates,
 * auth queries, follower checks, and pinned-post queries.
 */
function createStatefulMockPool({
  users = [],
  pages = [],
  pageMembers = [],
  pageFollows = [],
  posts = [],
} = {}) {
  const state = {
    users: users.map((u) => ({ ...u })),
    pages: pages.map((p) => ({ pinned_post_id: null, ...p })),
    pageMembers: pageMembers.map((pm) => ({ ...pm })),
    pageFollows: pageFollows.map((pf) => ({ ...pf })),
    posts: posts.map((p) => ({
      is_pinned: false,
      pinned_at: null,
      pinned_by: null,
      is_archived: false,
      moderation_status: 'Approved',
      status: 'Published',
      audience: 'All Campus',
      ...p,
    })),
    txLog: [],
  };

  async function executeQuery(sql, params = []) {
    const text = String(sql || '').trim();
    const upper = text.toUpperCase();

    if (upper === 'BEGIN' || upper === 'COMMIT' || upper === 'ROLLBACK') {
      state.txLog.push(upper);
      return { rows: [], rowCount: 0 };
    }

    if (text.includes('FROM auth_tokens')) {
      return { rows: [], rowCount: 0 };
    }
    if (text.includes('INSERT INTO audit_logs')) {
      return { rows: [], rowCount: 1 };
    }

    // Auth user lookup
    if (text.includes('FROM users u') && text.includes('JOIN roles r')) {
      const uid = Number(params[0]);
      const user = state.users.find((u) => Number(u.user_id) === uid);
      return { rows: user ? [user] : [], rowCount: user ? 1 : 0 };
    }

    // getAssignedActivePages
    if (text.includes('SELECT DISTINCT p.page_id') && text.includes('FROM pages p')) {
      const uid = Number(params[0]);
      const matched = state.pages.filter((p) => {
        const isApproved = ['approved', 'active'].includes(String(p.status || 'pending').toLowerCase());
        const isCreator = Number(p.created_by) === uid;
        const isMember = state.pageMembers.some(
          (pm) =>
            Number(pm.page_id) === Number(p.page_id) &&
            Number(pm.user_id) === uid &&
            String(pm.status || '').toLowerCase() === 'active'
        );
        return isApproved && (isCreator || isMember);
      });
      return { rows: matched, rowCount: matched.length };
    }

    // Lock page row in pinPostForPage / unpinPostForPage
    if (text.includes('FROM pages') && text.includes('FOR UPDATE')) {
      const pid = Number(params[0]);
      const page = state.pages.find((p) => Number(p.page_id) === pid);
      return { rows: page ? [{ ...page }] : [], rowCount: page ? 1 : 0 };
    }

    // Lock post row in pinPostForPage
    if (text.includes('FROM posts') && text.includes('WHERE post_id = $1') && text.includes('FOR UPDATE')) {
      const postId = Number(params[0]);
      const post = state.posts.find((p) => Number(p.post_id) === postId);
      return { rows: post ? [{ ...post }] : [], rowCount: post ? 1 : 0 };
    }

    // Find currently pinned post on page (inside pin/unpin transaction)
    if (text.includes('SELECT post_id, title, post_type') && text.includes('WHERE page_id = $1 AND is_pinned = TRUE')) {
      const pid = Number(params[0]);
      const pinned = state.posts.filter((p) => Number(p.page_id) === pid && p.is_pinned === true);
      return { rows: pinned.map((p) => ({ ...p })), rowCount: pinned.length };
    }

    // Unpin previous posts on page (with post_id != $2)
    if (text.includes('UPDATE posts') && text.includes('SET is_pinned = FALSE') && text.includes('post_id != $2')) {
      const pid = Number(params[0]);
      const keepId = Number(params[1]);
      let count = 0;
      for (const p of state.posts) {
        if (Number(p.page_id) === pid && p.is_pinned === true && Number(p.post_id) !== keepId) {
          p.is_pinned = false;
          p.pinned_at = null;
          p.pinned_by = null;
          count++;
        }
      }
      return { rows: [], rowCount: count };
    }

    // Unpin all pinned posts on page
    if (text.includes('UPDATE posts') && text.includes('SET is_pinned = FALSE') && text.includes('WHERE page_id = $1 AND is_pinned = TRUE')) {
      const pid = Number(params[0]);
      let count = 0;
      for (const p of state.posts) {
        if (Number(p.page_id) === pid && p.is_pinned === true) {
          p.is_pinned = false;
          p.pinned_at = null;
          p.pinned_by = null;
          count++;
        }
      }
      return { rows: [], rowCount: count };
    }

    // Clear pinned status for a single post
    if (text.includes('UPDATE posts') && text.includes('SET is_pinned = FALSE') && text.includes('WHERE post_id = $1 AND is_pinned = TRUE')) {
      const postId = Number(params[0]);
      let count = 0;
      for (const p of state.posts) {
        if (Number(p.post_id) === postId && p.is_pinned === true) {
          p.is_pinned = false;
          p.pinned_at = null;
          p.pinned_by = null;
          count++;
        }
      }
      return { rows: [], rowCount: count };
    }

    // Pin target post (preserving created_at & published_at)
    if (text.includes('UPDATE posts') && text.includes('SET is_pinned = TRUE')) {
      const postId = Number(params[0]);
      const actorId = params[1];
      const pid = Number(params[2]);
      const post = state.posts.find((p) => Number(p.post_id) === postId && Number(p.page_id) === pid);
      if (!post) return { rows: [], rowCount: 0 };
      post.is_pinned = true;
      post.pinned_at = new Date().toISOString();
      post.pinned_by = actorId;
      return { rows: [{ ...post }], rowCount: 1 };
    }

    // Update pages.pinned_post_id = $1 WHERE page_id = $2
    if (text.includes('UPDATE pages') && text.includes('SET pinned_post_id = $1')) {
      const postId = Number(params[0]);
      const pid = Number(params[1]);
      const page = state.pages.find((p) => Number(p.page_id) === pid);
      if (page) page.pinned_post_id = postId;
      return { rows: [], rowCount: page ? 1 : 0 };
    }

    // Update pages.pinned_post_id = NULL WHERE page_id = $1
    if (text.includes('UPDATE pages') && text.includes('SET pinned_post_id = NULL') && text.includes('WHERE page_id = $1')) {
      const pid = Number(params[0]);
      const page = state.pages.find((p) => Number(p.page_id) === pid);
      if (page) page.pinned_post_id = null;
      return { rows: [], rowCount: page ? 1 : 0 };
    }

    // Update pages.pinned_post_id = NULL WHERE pinned_post_id = $1
    if (text.includes('UPDATE pages') && text.includes('SET pinned_post_id = NULL') && text.includes('WHERE pinned_post_id = $1')) {
      const postId = Number(params[0]);
      let count = 0;
      for (const page of state.pages) {
        if (Number(page.pinned_post_id) === postId) {
          page.pinned_post_id = null;
          count++;
        }
      }
      return { rows: [], rowCount: count };
    }

    // getPinnedPostForPage -> page lookup with is_page_manager & is_follower
    if (text.includes('AS is_page_manager') && text.includes('FROM pages p')) {
      const pid = Number(params[0]);
      const uid = params[1] !== null && params[1] !== undefined ? Number(params[1]) : null;
      const page = state.pages.find((p) => Number(p.page_id) === pid);
      if (!page) return { rows: [], rowCount: 0 };
      const isManager =
        uid !== null &&
        (Number(page.created_by) === uid ||
          state.pageMembers.some(
            (pm) =>
              Number(pm.page_id) === pid &&
              Number(pm.user_id) === uid &&
              String(pm.status || '').toLowerCase() === 'active'
          ));
      const isFollower =
        uid !== null &&
        state.pageFollows.some(
          (pf) => Number(pf.page_id) === pid && Number(pf.follower_user_id) === uid
        );
      return {
        rows: [{ ...page, is_page_manager: isManager, is_follower: isFollower }],
        rowCount: 1,
      };
    }

    // getPinnedPostForPage -> pinned post query
    if (text.includes('WHERE p.page_id = $1') && text.includes('AND p.is_pinned = TRUE')) {
      const pid = Number(params[0]);
      const matched = state.posts.filter((p) => Number(p.page_id) === pid && p.is_pinned === true);
      return {
        rows: matched.map((p) => ({ id: p.post_id, ...p })),
        rowCount: matched.length,
      };
    }

    return { rows: [], rowCount: 0 };
  }

  return {
    state,
    query: executeQuery,
    async connect() {
      return {
        query: executeQuery,
        release() {},
      };
    },
  };
}

// Shared fixtures
const adminUser = {
  user_id: 1,
  role_id: 1,
  role_name: 'admin',
  first_name: 'MISTO',
  last_name: 'Admin',
  email: 'admin@wmsu.edu.ph',
  account_status: 'Active',
  is_email_verified: true,
  token_version: 1,
};

const ccsStaff = {
  user_id: 2,
  role_id: 2,
  role_name: 'staff',
  first_name: 'CCS',
  last_name: 'Staff',
  email: 'ccs@wmsu.edu.ph',
  account_status: 'Active',
  is_email_verified: true,
  token_version: 1,
};

const coeStaff = {
  user_id: 3,
  role_id: 2,
  role_name: 'staff',
  first_name: 'COE',
  last_name: 'Staff',
  email: 'coe@wmsu.edu.ph',
  account_status: 'Active',
  is_email_verified: true,
  token_version: 1,
};

const followerStudent = {
  user_id: 10,
  role_id: 3,
  role_name: 'student',
  first_name: 'Maria',
  last_name: 'Follower',
  email: 'maria@wmsu.edu.ph',
  account_status: 'Active',
  is_email_verified: true,
  token_version: 1,
};

const nonFollowerStudent = {
  user_id: 11,
  role_id: 3,
  role_name: 'student',
  first_name: 'Pedro',
  last_name: 'NonFollower',
  email: 'pedro@wmsu.edu.ph',
  account_status: 'Active',
  is_email_verified: true,
  token_version: 1,
};

function buildBaseFixtures() {
  return {
    users: [adminUser, ccsStaff, coeStaff, followerStudent, nonFollowerStudent],
    pages: [
      { page_id: 100, page_name: 'College of Computing Studies', page_code: 'CCS', created_by: 2, status: 'Approved', pinned_post_id: null },
      { page_id: 200, page_name: 'College of Engineering', page_code: 'COE', created_by: 3, status: 'Approved', pinned_post_id: null },
    ],
    pageMembers: [
      { page_id: 100, user_id: 2, role_on_page: 'Admin', status: 'Active' },
      { page_id: 200, user_id: 3, role_on_page: 'Admin', status: 'Active' },
    ],
    pageFollows: [
      { page_id: 100, follower_user_id: 10 },
    ],
    posts: [
      {
        post_id: 1001,
        page_id: 100,
        creator_user_id: 2,
        post_type: 'announcement',
        title: 'Enrollment Advisory',
        content: 'Enrollment opens Monday.',
        audience: 'All Campus',
        moderation_status: 'Approved',
        status: 'Published',
        is_archived: false,
        created_at: '2026-10-01T08:00:00Z',
        published_at: '2026-10-01T08:05:00Z',
      },
      {
        post_id: 1002,
        page_id: 100,
        creator_user_id: 2,
        post_type: 'event',
        title: 'CCS Hackathon 2026',
        content: 'Annual coding competition.',
        audience: 'All Campus',
        moderation_status: 'Approved',
        status: 'Upcoming',
        is_archived: false,
        created_at: '2026-10-05T09:00:00Z',
        published_at: '2026-10-05T09:05:00Z',
      },
      {
        post_id: 1003,
        page_id: 100,
        creator_user_id: 2,
        post_type: 'announcement',
        title: 'Pending Spotlight Notice',
        content: 'Awaiting MISTO approval.',
        audience: 'All Campus',
        moderation_status: 'Pending',
        status: 'Pending',
        is_archived: false,
        created_at: '2026-10-06T10:00:00Z',
        published_at: null,
      },
      {
        post_id: 1004,
        page_id: 100,
        creator_user_id: 2,
        post_type: 'announcement',
        title: 'CCS Followers-Only Update',
        content: 'Internal lab schedule for followers.',
        audience: 'Followers Only',
        moderation_status: 'Approved',
        status: 'Published',
        is_archived: false,
        created_at: '2026-10-07T11:00:00Z',
        published_at: '2026-10-07T11:00:00Z',
      },
      {
        post_id: 2001,
        page_id: 200,
        creator_user_id: 3,
        post_type: 'announcement',
        title: 'COE General Assembly',
        content: 'Engineering assembly.',
        audience: 'All Campus',
        moderation_status: 'Approved',
        status: 'Published',
        is_archived: false,
        created_at: '2026-10-02T08:00:00Z',
        published_at: '2026-10-02T08:00:00Z',
      },
    ],
  };
}

test('1. Staff pins an announcement on their assigned page', async () => {
  const db = createStatefulMockPool(buildBaseFixtures());
  const res = await pinPostForPage(db, { pageId: 100, postId: 1001, actorUser: ccsStaff });

  assert.equal(res.ok, true);
  assert.equal(res.replacedPrevious, false);
  assert.equal(res.pinnedPost.post_id, 1001);
  assert.equal(res.pinnedPost.is_pinned, true);
  assert.equal(db.state.pages.find((p) => p.page_id === 100).pinned_post_id, 1001);
  assert.deepEqual(db.state.txLog, ['BEGIN', 'COMMIT']);
});

test('2. Staff pins an event on their assigned page', async () => {
  const db = createStatefulMockPool(buildBaseFixtures());
  const res = await pinPostForPage(db, { pageId: 100, postId: 1002, actorUser: ccsStaff, postType: 'event' });

  assert.equal(res.ok, true);
  assert.equal(res.pinnedPost.post_id, 1002);
  assert.equal(res.pinnedPost.post_type, 'event');
  assert.equal(db.state.pages.find((p) => p.page_id === 100).pinned_post_id, 1002);
});

test('3. Staff replaces an existing pinned post atomically while preserving original timestamps and enforcing one pin per page', async () => {
  const db = createStatefulMockPool(buildBaseFixtures());
  const originalAnnCreatedAt = db.state.posts.find((p) => p.post_id === 1001).created_at;
  const originalAnnPublishedAt = db.state.posts.find((p) => p.post_id === 1001).published_at;

  await pinPostForPage(db, { pageId: 100, postId: 1001, actorUser: ccsStaff });
  const replaceRes = await pinPostForPage(db, { pageId: 100, postId: 1002, actorUser: ccsStaff });

  assert.equal(replaceRes.ok, true);
  assert.equal(replaceRes.replacedPrevious, true);
  assert.equal(replaceRes.previousPinnedPostId, 1001);

  const pinnedPostsOnPage = db.state.posts.filter((p) => p.page_id === 100 && p.is_pinned === true);
  assert.equal(pinnedPostsOnPage.length, 1);
  assert.equal(pinnedPostsOnPage[0].post_id, 1002);
  assert.equal(db.state.pages.find((p) => p.page_id === 100).pinned_post_id, 1002);

  // Original publication date and chronological timestamp preserved
  const unpinnedOld = db.state.posts.find((p) => p.post_id === 1001);
  assert.equal(unpinnedOld.is_pinned, false);
  assert.equal(unpinnedOld.created_at, originalAnnCreatedAt);
  assert.equal(unpinnedOld.published_at, originalAnnPublishedAt);
});

test('4. Staff unpins a pinned post', async () => {
  const db = createStatefulMockPool(buildBaseFixtures());
  await pinPostForPage(db, { pageId: 100, postId: 1001, actorUser: ccsStaff });

  const unpinRes = await unpinPostForPage(db, { pageId: 100, postId: 1001 });
  assert.equal(unpinRes.ok, true);
  assert.equal(unpinRes.unpinnedPostId, 1001);
  assert.equal(db.state.posts.find((p) => p.post_id === 1001).is_pinned, false);
  assert.equal(db.state.pages.find((p) => p.page_id === 100).pinned_post_id, null);
});

test('5. Unauthorized Staff is denied pinning another page or another page post', async () => {
  const db = createStatefulMockPool(buildBaseFixtures());

  // 5a: COE Staff tries to manage CCS page (100)
  const req = {
    headers: { authorization: `Bearer ${makeToken(coeStaff)}` },
    originalUrl: '/api/pages/100/pin',
    method: 'POST',
  };
  const res = createMockRes();
  const access = await assertMyPageAccess(req, res, { db, pageId: 100 });
  assert.equal(access, null);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, 'PAGE_ACCESS_DENIED');

  // 5b: CCS Staff tries to pin COE's post (2001) onto CCS page (100)
  const crossPostRes = await pinPostForPage(db, { pageId: 100, postId: 2001, actorUser: ccsStaff });
  assert.equal(crossPostRes.ok, false);
  assert.equal(crossPostRes.status, 403);
  assert.equal(crossPostRes.code, 'POST_PAGE_MISMATCH');
});

test('6. Student is denied pinning a post', async () => {
  const db = createStatefulMockPool(buildBaseFixtures());
  const req = {
    headers: { authorization: `Bearer ${makeToken(followerStudent)}` },
    originalUrl: '/api/pages/100/pin',
    method: 'POST',
  };
  const res = createMockRes();
  const access = await assertMyPageAccess(req, res, { db, pageId: 100 });
  assert.equal(access, null);
  assert.equal(res.statusCode, 403);
});

test('7. Pending, rejected, archived, draft, and cancelled posts cannot be pinned', async () => {
  const db = createStatefulMockPool(buildBaseFixtures());

  // Pending post via pinPostForPage
  const pendingRes = await pinPostForPage(db, { pageId: 100, postId: 1003, actorUser: ccsStaff });
  assert.equal(pendingRes.ok, false);
  assert.equal(pendingRes.status, 400);
  assert.equal(pendingRes.code, 'POST_NOT_APPROVED');

  // Direct eligibility checks
  assert.equal(isPostEligibleForPinning({ post_type: 'announcement', is_archived: true, moderation_status: 'Approved', status: 'Archived' }).eligible, false);
  assert.equal(isPostEligibleForPinning({ post_type: 'announcement', is_archived: false, moderation_status: 'Rejected', status: 'Rejected' }).eligible, false);
  assert.equal(isPostEligibleForPinning({ post_type: 'event', is_archived: false, moderation_status: 'Approved', status: 'Cancelled' }).eligible, false);
  assert.equal(isPostEligibleForPinning({ post_type: 'announcement', is_archived: false, moderation_status: 'Approved', status: 'Draft' }).eligible, false);
  assert.equal(isPostEligibleForPinning({ post_type: 'announcement', is_archived: false, moderation_status: 'Approved', status: 'Published' }).eligible, true);
  assert.equal(isPostEligibleForPinning({ post_type: 'event', is_archived: false, moderation_status: 'Approved', status: 'Upcoming' }).eligible, true);
});

test('8. Archived or deleted pinned post is automatically cleared', async () => {
  const db = createStatefulMockPool(buildBaseFixtures());
  await pinPostForPage(db, { pageId: 100, postId: 1001, actorUser: ccsStaff });

  // Simulate post becoming archived
  const post = db.state.posts.find((p) => p.post_id === 1001);
  post.is_archived = true;
  post.status = 'Archived';

  // Reading pinned post automatically detects archived status and clears pin
  const fetchRes = await getPinnedPostForPage(db, { pageId: 100, viewerUser: followerStudent });
  assert.equal(fetchRes.ok, true);
  assert.equal(fetchRes.pinnedPost, null);
  assert.equal(post.is_pinned, false);
  assert.equal(db.state.pages.find((p) => p.page_id === 100).pinned_post_id, null);

  // Explicit clear on delete
  await pinPostForPage(db, { pageId: 100, postId: 1002, actorUser: ccsStaff });
  await clearPinnedStatusForPost(db, 1002);
  assert.equal(db.state.posts.find((p) => p.post_id === 1002).is_pinned, false);
  assert.equal(db.state.pages.find((p) => p.page_id === 100).pinned_post_id, null);
});

test('9. Followers-only pinned post remains hidden from non-followers and visible to followers/staff/admin', async () => {
  const db = createStatefulMockPool(buildBaseFixtures());
  await pinPostForPage(db, { pageId: 100, postId: 1004, actorUser: ccsStaff });

  // Non-follower student cannot see it
  const nonFollowerRes = await getPinnedPostForPage(db, { pageId: 100, viewerUser: nonFollowerStudent });
  assert.equal(nonFollowerRes.ok, true);
  assert.equal(nonFollowerRes.pinnedPost, null);

  // Unauthenticated guest cannot see it
  const guestRes = await getPinnedPostForPage(db, { pageId: 100, viewerUser: null });
  assert.equal(guestRes.ok, true);
  assert.equal(guestRes.pinnedPost, null);

  // Follower student CAN see it
  const followerRes = await getPinnedPostForPage(db, { pageId: 100, viewerUser: followerStudent });
  assert.equal(followerRes.ok, true);
  assert.equal(followerRes.pinnedPost.post_id, 1004);

  // Page staff manager CAN see it
  const staffRes = await getPinnedPostForPage(db, { pageId: 100, viewerUser: ccsStaff });
  assert.equal(staffRes.ok, true);
  assert.equal(staffRes.pinnedPost.post_id, 1004);

  // Admin CAN see it
  const adminRes = await getPinnedPostForPage(db, { pageId: 100, viewerUser: adminUser });
  assert.equal(adminRes.ok, true);
  assert.equal(adminRes.pinnedPost.post_id, 1004);

  // Private post hidden from followers too
  assert.equal(canViewerSeePostAudience({ audience: 'Private' }, { isFollower: true }), false);
  assert.equal(canViewerSeePostAudience({ audience: 'Private' }, { isPageManager: true }), true);
});

test('10. Admin (MISTO) retains moderation authority to pin and unpin across pages', async () => {
  const db = createStatefulMockPool(buildBaseFixtures());
  const req = {
    headers: { authorization: `Bearer ${makeToken(adminUser)}` },
    originalUrl: '/api/pages/100/pin',
    method: 'POST',
  };
  const res = createMockRes();
  const access = await assertMyPageAccess(req, res, { db, pageId: 100 });
  assert.ok(access);
  assert.equal(access.isAdmin, true);

  const pinRes = await pinPostForPage(db, { pageId: 100, postId: 1001, actorUser: adminUser });
  assert.equal(pinRes.ok, true);
  assert.equal(pinRes.pinnedPost.post_id, 1001);
});

test('11. Pinned post deduplication ensures pinned post appears first and only once', () => {
  // Mirror sortPostsWithPinnedFirst logic from PortalShellElements
  const sortPostsWithPinnedFirst = (posts) => {
    const seen = new Set();
    const unique = [];
    for (const post of posts) {
      const key = String(post.post_id ?? post.id);
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(post);
    }
    return unique.sort((a, b) => {
      const aPinned = Boolean(a.is_pinned) ? 1 : 0;
      const bPinned = Boolean(b.is_pinned) ? 1 : 0;
      if (bPinned !== aPinned) return bPinned - aPinned;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  };

  const raw = [
    { post_id: 2, title: 'Newer Post', is_pinned: false, created_at: '2026-10-10T10:00:00Z' },
    { post_id: 1, title: 'Older Pinned Post', is_pinned: true, created_at: '2026-10-01T10:00:00Z' },
    { post_id: 1, title: 'Older Pinned Post', is_pinned: true, created_at: '2026-10-01T10:00:00Z' },
    { post_id: 3, title: 'Middle Post', is_pinned: false, created_at: '2026-10-05T10:00:00Z' },
  ];

  const ordered = sortPostsWithPinnedFirst(raw);
  assert.equal(ordered.length, 3);
  assert.equal(ordered[0].post_id, 1);
  assert.equal(ordered[1].post_id, 2);
  assert.equal(ordered[2].post_id, 3);
  assert.equal(ordered.filter((p) => p.post_id === 1).length, 1);
});
