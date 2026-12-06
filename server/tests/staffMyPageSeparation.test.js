const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_suite_jwt_secret_wmsu_crimson_2026';

const {
  JWT_SECRET,
  canManagePage,
  assertMyPageAccess,
  getAssignedActivePages,
} = require('../middleware/auth');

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

function createMockDb({ users = [], pages = [], pageMembers = [] }) {
  return {
    async query(sql, params = []) {
      const text = String(sql || '');

      if (text.includes('FROM auth_tokens')) {
        return { rows: [], rowCount: 0 };
      }

      if (text.includes('INSERT INTO audit_logs')) {
        return { rows: [], rowCount: 1 };
      }

      if (text.includes('FROM users u') && text.includes('JOIN roles r')) {
        const uid = Number(params[0]);
        const user = users.find((u) => Number(u.user_id) === uid);
        return { rows: user ? [user] : [], rowCount: user ? 1 : 0 };
      }

      // getAssignedActivePages
      if (text.includes('SELECT DISTINCT p.page_id') && text.includes('FROM pages p')) {
        const uid = Number(params[0]);
        const matched = pages.filter((p) => {
          const isApproved = ['approved', 'active'].includes(String(p.status || 'pending').toLowerCase());
          const isCreator = Number(p.created_by) === uid;
          const isMember = pageMembers.some(
            (pm) =>
              Number(pm.page_id) === Number(p.page_id) &&
              Number(pm.user_id) === uid &&
              String(pm.status || '').toLowerCase() === 'active'
          );
          return isApproved && (isCreator || isMember);
        });
        return { rows: matched, rowCount: matched.length };
      }

      // canManagePage
      if (text.includes('SELECT p.page_id, p.status') && text.includes('FROM pages p')) {
        const pid = Number(params[0]);
        const uid = Number(params[1]);
        const requireApproved = text.includes("IN ('approved', 'active')");
        const matched = pages.filter((p) => {
          if (Number(p.page_id) !== pid) return false;
          const isCreator = Number(p.created_by) === uid;
          const isMember = pageMembers.some(
            (pm) =>
              Number(pm.page_id) === pid &&
              Number(pm.user_id) === uid &&
              String(pm.status || '').toLowerCase() === 'active'
          );
          if (!isCreator && !isMember) return false;
          if (requireApproved) {
            return ['approved', 'active'].includes(String(p.status || 'pending').toLowerCase());
          }
          return true;
        });
        return { rows: matched, rowCount: matched.length };
      }

      return { rows: [], rowCount: 0 };
    },
  };
}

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

const studentUser = {
  user_id: 10,
  role_id: 3,
  role_name: 'student',
  first_name: 'Juan',
  last_name: 'Student',
  email: 'student@wmsu.edu.ph',
  account_status: 'Active',
  is_email_verified: true,
  token_version: 1,
};

const unassignedStaff = {
  user_id: 20,
  role_id: 2,
  role_name: 'staff',
  first_name: 'Ana',
  last_name: 'Unassigned',
  email: 'unassigned@wmsu.edu.ph',
  account_status: 'Active',
  is_email_verified: true,
  token_version: 1,
};

const assignedStaff = {
  user_id: 21,
  role_id: 2,
  role_name: 'staff',
  first_name: 'Carlos',
  last_name: 'Assigned',
  email: 'assigned@wmsu.edu.ph',
  account_status: 'Active',
  is_email_verified: true,
  token_version: 1,
};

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

const baseDbState = {
  users: [studentUser, unassignedStaff, assignedStaff, adminUser],
  pages: [
    { page_id: 101, page_name: 'CCS Official', page_code: 'CCS', created_by: 21, status: 'Approved' },
    { page_id: 102, page_name: 'SAO Official', page_code: 'SAO', created_by: 99, status: 'Approved' },
    { page_id: 103, page_name: 'Suspended Org', page_code: 'SUS', created_by: 20, status: 'Suspended' },
  ],
  pageMembers: [
    { page_id: 101, user_id: 21, status: 'Active' },
  ],
};

test('Student is denied MyPage API access', async () => {
  const db = createMockDb(baseDbState);
  const req = { headers: { authorization: `Bearer ${makeToken(studentUser)}` }, originalUrl: '/api/mypage/posts', method: 'GET' };
  const res = createMockRes();
  const result = await assertMyPageAccess(req, res, { db });
  assert.equal(result, null);
  assert.equal(res.statusCode, 403);
});

test('Staff without an active/approved assigned page is denied MyPage API access', async () => {
  const db = createMockDb(baseDbState);
  const req = { headers: { authorization: `Bearer ${makeToken(unassignedStaff)}` }, originalUrl: '/api/mypage/posts', method: 'GET' };
  const res = createMockRes();
  const result = await assertMyPageAccess(req, res, { db });
  assert.equal(result, null);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, 'NO_ASSIGNED_PAGE');
});

test('Staff with an approved assigned page is allowed MyPage access for their own page', async () => {
  const db = createMockDb(baseDbState);
  const req = { headers: { authorization: `Bearer ${makeToken(assignedStaff)}` }, originalUrl: '/api/mypage/posts?pageId=101', method: 'GET' };
  const res = createMockRes();
  const result = await assertMyPageAccess(req, res, { db, pageId: 101 });
  assert.ok(result);
  assert.equal(result.isAdmin, false);
  assert.deepEqual(result.managedPageIds, [101]);
});

test('Assigned Staff is denied cross-page access to another page', async () => {
  const db = createMockDb(baseDbState);
  const req = { headers: { authorization: `Bearer ${makeToken(assignedStaff)}` }, originalUrl: '/api/mypage/posts?pageId=102', method: 'GET' };
  const res = createMockRes();
  const result = await assertMyPageAccess(req, res, { db, pageId: 102 });
  assert.equal(result, null);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, 'PAGE_ACCESS_DENIED');
});

test('Staff cannot manage a suspended page even if listed as creator', async () => {
  const db = createMockDb(baseDbState);
  const allowed = await canManagePage(db, unassignedStaff, 103);
  assert.equal(allowed, false);
});

test('Revoked Staff (demoted to student + token_version bumped) is immediately denied MyPage API access', async () => {
  const oldToken = makeToken(assignedStaff);
  const revokedUser = { ...assignedStaff, role_id: 3, role_name: 'student', token_version: 2 };
  const db = createMockDb({
    ...baseDbState,
    users: [studentUser, unassignedStaff, revokedUser, adminUser],
    pageMembers: [{ page_id: 101, user_id: 21, status: 'Inactive' }],
  });
  const req = { headers: { authorization: `Bearer ${oldToken}` }, originalUrl: '/api/mypage/posts', method: 'GET' };
  const res = createMockRes();
  const result = await assertMyPageAccess(req, res, { db });
  assert.equal(result, null);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.code, 'TOKEN_VERSION_MISMATCH');
});

test('Admin retains full administrative access across pages', async () => {
  const db = createMockDb(baseDbState);
  const req = { headers: { authorization: `Bearer ${makeToken(adminUser)}` }, originalUrl: '/api/mypage/posts?pageId=102', method: 'GET' };
  const res = createMockRes();
  const result = await assertMyPageAccess(req, res, { db, pageId: 102 });
  assert.ok(result);
  assert.equal(result.isAdmin, true);
  assert.equal(await canManagePage(db, adminUser, 102), true);
});

test('getAssignedActivePages returns only approved/active assigned pages', async () => {
  const db = createMockDb(baseDbState);
  const activeForAssigned = await getAssignedActivePages(db, assignedStaff.user_id);
  const activeForUnassigned = await getAssignedActivePages(db, unassignedStaff.user_id);
  assert.equal(activeForAssigned.length, 1);
  assert.equal(activeForAssigned[0].page_id, 101);
  assert.equal(activeForUnassigned.length, 0);
});
