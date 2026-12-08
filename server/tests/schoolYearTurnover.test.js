const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_suite_jwt_secret_wmsu_crimson_2026';

const {
  validateIncomingCandidate,
  createTransferRequest,
  respondToTransferRequest,
  reviewTransferRequestByAdmin,
  markPageVacantInTransaction,
  retainPageStaffInTransaction,
  assignVacantPageManager,
  evaluateTransitionValidation,
} = require('../utils/turnoverHelper');

const { validateSchoolYearInput, normalizeSchoolYearStatus } = require('../utils/schoolYearHelper');

/**
 * Stateful in-memory PostgreSQL pool mock for testing transactions,
 * turnover requests, role promotion, multi-year page_members history, and vacant pages.
 */
function createTurnoverMockPool({
  users = [],
  pages = [],
  pageMembers = [],
  transferRequests = [],
} = {}) {
  let nextMemberId = 100;
  let nextTransferId = 500;

  const state = {
    users: users.map((u) => ({ ...u })),
    pages: pages.map((p) => ({ management_status: 'Active', ...p })),
    pageMembers: pageMembers.map((pm) => ({ is_primary: false, ended_at: null, ...pm })),
    transferRequests: transferRequests.map((tr) => ({ ...tr })),
    notifications: [],
    txLog: [],
  };

  async function query(sql, params = []) {
    const text = String(sql || '').trim();
    const upper = text.toUpperCase();

    if (upper === 'BEGIN' || upper === 'COMMIT' || upper === 'ROLLBACK') {
      state.txLog.push(upper);
      return { rows: [], rowCount: 0 };
    }

    if (text.includes('INSERT INTO notifications')) {
      state.notifications.push({ recipient: params[0], title: params[5], message: params[6] });
      return { rows: [], rowCount: 1 };
    }

    // validateIncomingCandidate
    if (text.includes('FROM users u') && text.includes('LEFT JOIN student_profiles sp')) {
      const uid = Number(params[0]);
      const u = state.users.find((x) => Number(x.user_id) === uid);
      return { rows: u ? [{ ...u }] : [], rowCount: u ? 1 : 0 };
    }

    // Lock page
    if (text.includes('FROM pages') && text.includes('WHERE page_id = $1') && text.includes('FOR UPDATE')) {
      const pid = Number(params[0]);
      const p = state.pages.find((x) => Number(x.page_id) === pid);
      return { rows: p ? [{ ...p }] : [], rowCount: p ? 1 : 0 };
    }

    // Duplicate open transfer check
    if (text.includes('FROM page_transfer_requests') && text.includes("IN ('Pending Incoming Acceptance', 'Pending Admin Approval')")) {
      const pid = Number(params[0]);
      const open = state.transferRequests.filter(
        (r) => Number(r.page_id) === pid && ['Pending Incoming Acceptance', 'Pending Admin Approval'].includes(r.status)
      );
      return { rows: open.map((r) => ({ ...r })), rowCount: open.length };
    }

    // Insert transfer request
    if (text.includes('INSERT INTO page_transfer_requests')) {
      const row = {
        transfer_id: ++nextTransferId,
        page_id: Number(params[0]),
        outgoing_staff_id: params[1] ? Number(params[1]) : null,
        incoming_staff_id: Number(params[2]),
        from_academic_year_id: params[3] ? Number(params[3]) : null,
        to_academic_year_id: params[4] ? Number(params[4]) : null,
        requested_by: params[5] ? Number(params[5]) : null,
        designation: params[6],
        reason: params[7],
        supporting_document_url: params[8],
        remarks: params[9],
        status: 'Pending Incoming Acceptance',
        requested_at: new Date().toISOString(),
      };
      state.transferRequests.push(row);
      return { rows: [{ ...row }], rowCount: 1 };
    }

    // Lock transfer request with page_name
    if (text.includes('FROM page_transfer_requests r') && text.includes('WHERE r.transfer_id = $1')) {
      const tid = Number(params[0]);
      const tr = state.transferRequests.find((r) => Number(r.transfer_id) === tid);
      if (!tr) return { rows: [], rowCount: 0 };
      const pg = state.pages.find((p) => Number(p.page_id) === Number(tr.page_id));
      return { rows: [{ ...tr, page_name: pg?.page_name || 'Page' }], rowCount: 1 };
    }

    // Update transfer request (incoming accept/decline)
    if (text.includes('UPDATE page_transfer_requests') && text.includes('incoming_decision_at = NOW()')) {
      const nextStatus = params[0];
      const remarks = params[1];
      const tid = Number(params[2]);
      const tr = state.transferRequests.find((r) => Number(r.transfer_id) === tid);
      if (tr) {
        tr.status = nextStatus;
        tr.incoming_remarks = remarks;
        tr.incoming_decision_at = new Date().toISOString();
      }
      return { rows: tr ? [{ ...tr }] : [], rowCount: tr ? 1 : 0 };
    }

    // Update transfer request (admin reject)
    if (text.includes('UPDATE page_transfer_requests') && text.includes("SET status = 'Rejected'")) {
      const adminId = Number(params[0]);
      const remarks = params[1];
      const tid = Number(params[2]);
      const tr = state.transferRequests.find((r) => Number(r.transfer_id) === tid);
      if (tr) {
        tr.status = 'Rejected';
        tr.reviewed_by = adminId;
        tr.review_remarks = remarks;
        tr.reviewed_at = new Date().toISOString();
      }
      return { rows: tr ? [{ ...tr }] : [], rowCount: tr ? 1 : 0 };
    }

    // Update transfer request (admin approve)
    if (text.includes('UPDATE page_transfer_requests') && text.includes("SET status = 'Approved'")) {
      const adminId = Number(params[0]);
      const remarks = params[1];
      const tid = Number(params[2]);
      const tr = state.transferRequests.find((r) => Number(r.transfer_id) === tid);
      if (tr) {
        tr.status = 'Approved';
        tr.reviewed_by = adminId;
        tr.review_remarks = remarks;
        tr.reviewed_at = new Date().toISOString();
        tr.completed_at = new Date().toISOString();
      }
      return { rows: tr ? [{ ...tr }] : [], rowCount: tr ? 1 : 0 };
    }

    // Check active page_members count
    if (text.includes('SELECT 1 FROM page_members WHERE page_id = $1')) {
      const pid = Number(params[0]);
      const has = state.pageMembers.some((pm) => Number(pm.page_id) === pid && pm.status.toLowerCase() === 'active');
      return { rows: has ? [{ '?column?': 1 }] : [], rowCount: has ? 1 : 0 };
    }

    // End outgoing page_members (Transferred)
    if (text.includes('UPDATE page_members') && text.includes("SET status = 'Transferred'")) {
      const adminId = Number(params[0]);
      const reason = params[1];
      const pid = Number(params[2]);
      const outId = params[3] ? Number(params[3]) : null;
      for (const pm of state.pageMembers) {
        if (Number(pm.page_id) === pid && pm.status.toLowerCase() === 'active' && (pm.is_primary || (outId && Number(pm.user_id) === outId))) {
          pm.status = 'Transferred';
          pm.is_primary = false;
          pm.ended_at = new Date().toISOString();
          pm.ended_by = adminId;
          pm.end_reason = reason;
        }
      }
      return { rows: [], rowCount: 1 };
    }

    // End active page_members (Retained)
    if (text.includes('UPDATE page_members') && text.includes("SET status = 'Retained'")) {
      const adminId = Number(params[0]);
      const pid = text.includes('end_reason = $2') ? Number(params[2]) : Number(params[1]);
      const uid = text.includes('end_reason = $2') ? Number(params[3]) : Number(params[2]);
      for (const pm of state.pageMembers) {
        if (Number(pm.page_id) === pid && Number(pm.user_id) === uid && pm.status.toLowerCase() === 'active') {
          pm.status = 'Retained';
          pm.is_primary = false;
          pm.ended_at = new Date().toISOString();
          pm.ended_by = adminId;
        }
      }
      return { rows: [], rowCount: 1 };
    }

    // End active page_members (Vacant -> Ended)
    if (text.includes('UPDATE page_members') && text.includes("SET status = 'Ended'")) {
      const adminId = Number(params[0]);
      const reason = params[1];
      const pid = Number(params[2]);
      for (const pm of state.pageMembers) {
        if (Number(pm.page_id) === pid && pm.status.toLowerCase() === 'active') {
          pm.status = 'Ended';
          pm.is_primary = false;
          pm.ended_at = new Date().toISOString();
          pm.ended_by = adminId;
          pm.end_reason = reason;
        }
      }
      return { rows: [], rowCount: 1 };
    }

    // Promote student to staff
    if (text.includes('UPDATE users') && text.includes('SET role_id')) {
      const uid = Number(params[0]);
      const u = state.users.find((x) => Number(x.user_id) === uid);
      if (u && u.role_name === 'student') {
        u.role_id = 2;
        u.role_name = 'staff';
      }
      return { rows: [], rowCount: u ? 1 : 0 };
    }

    // Insert new page_members row (preserves history!)
    if (text.includes('INSERT INTO page_members')) {
      const row = {
        page_member_id: ++nextMemberId,
        page_id: Number(params[0]),
        user_id: Number(params[1]),
        role_on_page: 'Admin',
        designation: params[2],
        academic_year_id: params[3] ? Number(params[3]) : null,
        assigned_by: Number(params[4]),
        status: 'Active',
        is_primary: true,
        assigned_at: new Date().toISOString(),
        ended_at: null,
      };
      state.pageMembers.push(row);
      return { rows: [{ ...row }], rowCount: 1 };
    }

    // Update pages.management_status
    if (text.includes('UPDATE pages') && text.includes('SET management_status')) {
      const isLiteralPending = text.includes("'Pending Turnover'");
      const isLiteralActive = text.includes("'Active'");
      const isLiteralVacant = text.includes("'Vacant'");
      const pid = isLiteralPending || isLiteralActive || isLiteralVacant ? Number(params[0]) : Number(params[1]);
      const nextStatus = isLiteralPending ? 'Pending Turnover' : isLiteralActive ? 'Active' : isLiteralVacant ? 'Vacant' : params[0];
      const pg = state.pages.find((p) => Number(p.page_id) === pid);
      if (pg) pg.management_status = nextStatus;
      return { rows: pg ? [{ ...pg }] : [], rowCount: pg ? 1 : 0 };
    }

    return { rows: [], rowCount: 0 };
  }

  return {
    state,
    query,
    async connect() {
      return { query, release() {} };
    },
  };
}

const fixtures = () => ({
  users: [
    { user_id: 1, role_id: 1, role_name: 'admin', first_name: 'MISTO', last_name: 'Admin', email: 'admin@wmsu.edu.ph', account_status: 'Active', is_email_verified: true },
    { user_id: 2, role_id: 2, role_name: 'staff', first_name: 'Officer', last_name: 'Alpha', email: 'alpha@wmsu.edu.ph', account_status: 'Active', is_email_verified: true },
    { user_id: 3, role_id: 3, role_name: 'student', first_name: 'Officer', last_name: 'Beta', email: 'beta@wmsu.edu.ph', account_status: 'Active', is_email_verified: true, verification_status: 'Verified', student_number: '2026-00123' },
    { user_id: 4, role_id: 3, role_name: 'student', first_name: 'Unverified', last_name: 'Student', email: 'unv@wmsu.edu.ph', account_status: 'Active', is_email_verified: true, verification_status: 'Pending', student_number: '2026-00999' },
  ],
  pages: [
    { page_id: 10, page_name: 'College of Computing Studies', page_code: 'CCS', status: 'Approved', management_status: 'Active' },
  ],
  pageMembers: [
    { page_member_id: 1, page_id: 10, user_id: 2, role_on_page: 'Admin', designation: 'CCS Governor', academic_year_id: 1, status: 'Active', is_primary: true },
  ],
});

test('1. School Year validation supports Upcoming, Active, Completed, and Archived statuses', () => {
  assert.equal(normalizeSchoolYearStatus('Archived', false), 'Archived');
  assert.equal(normalizeSchoolYearStatus('Completed', false), 'Completed');
  const res = validateSchoolYearInput({
    start_year: 2027,
    end_year: 2028,
    semester: '1st Semester',
    start_date: '2027-08-01',
    end_date: '2028-05-31',
    status: 'Upcoming',
  });
  assert.equal(res.valid, true);
});

test('2. Incoming Staff validation rejects unverified students and self-transfers', async () => {
  const db = createTurnoverMockPool(fixtures());

  const unverified = await validateIncomingCandidate(db, { incomingUserId: 4, outgoingUserId: 2 });
  assert.equal(unverified.valid, false);
  assert.equal(unverified.code, 'STUDENT_NOT_VERIFIED');

  const selfTransfer = await validateIncomingCandidate(db, { incomingUserId: 2, outgoingUserId: 2 });
  assert.equal(selfTransfer.valid, false);
  assert.equal(selfTransfer.code, 'SAME_USER_TRANSFER');

  const valid = await validateIncomingCandidate(db, { incomingUserId: 3, outgoingUserId: 2 });
  assert.equal(valid.valid, true);
});

test('3. Full Staff Turnover workflow: Request -> Incoming Accept -> MISTO Approve preserves page ID & assignment history', async () => {
  const db = createTurnoverMockPool(fixtures());

  // 1. Outgoing Officer Alpha submits turnover request for Verified Student Beta
  const created = await createTransferRequest(db, {
    pageId: 10,
    outgoingStaffId: 2,
    incomingStaffId: 3,
    requestedBy: 2,
    designation: 'Incoming CCS Governor',
    reason: 'New student council officers elected for SY 2027–2028',
    fromAcademicYearId: 1,
    toAcademicYearId: 2,
  });
  assert.equal(created.ok, true);
  assert.equal(created.request.status, 'Pending Incoming Acceptance');
  assert.equal(db.state.pages[0].management_status, 'Pending Turnover');

  // 2. Duplicate open request on same page is blocked (409)
  const dup = await createTransferRequest(db, {
    pageId: 10,
    outgoingStaffId: 2,
    incomingStaffId: 3,
    requestedBy: 2,
    designation: 'Duplicate',
    reason: 'Duplicate attempt',
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.status, 409);

  // 3. MISTO cannot approve before incoming Staff accepts
  const earlyApprove = await reviewTransferRequestByAdmin(db, {
    transferId: created.request.transfer_id,
    adminUserId: 1,
    decision: 'approve',
  });
  assert.equal(earlyApprove.ok, false);
  assert.equal(earlyApprove.code, 'INCOMING_ACCEPTANCE_REQUIRED');

  // 4. Outgoing staff cannot accept on behalf of incoming staff
  const forgedAccept = await respondToTransferRequest(db, {
    transferId: created.request.transfer_id,
    actorUserId: 2,
    decision: 'accept',
  });
  assert.equal(forgedAccept.ok, false);
  assert.equal(forgedAccept.status, 403);

  // 5. Incoming Officer Beta accepts
  const accepted = await respondToTransferRequest(db, {
    transferId: created.request.transfer_id,
    actorUserId: 3,
    decision: 'accept',
    remarks: 'Ready to manage CCS Page',
  });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.request.status, 'Pending Admin Approval');

  // 6. MISTO approves transfer atomically
  const approved = await reviewTransferRequestByAdmin(db, {
    transferId: created.request.transfer_id,
    adminUserId: 1,
    decision: 'approve',
    remarks: 'Verified officer appointment',
    targetAcademicYearId: 2,
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.request.status, 'Approved');

  // Verify data integrity: same page_id, no duplicate pages, full historical trail preserved!
  assert.equal(db.state.pages.length, 1);
  assert.equal(db.state.pages[0].page_id, 10);
  assert.equal(db.state.pages[0].management_status, 'Active');

  const oldAssignment = db.state.pageMembers.find((m) => m.user_id === 2);
  const newAssignment = db.state.pageMembers.find((m) => m.user_id === 3);
  assert.equal(oldAssignment.status, 'Transferred');
  assert.equal(oldAssignment.is_primary, false);
  assert.ok(oldAssignment.ended_at);
  assert.equal(newAssignment.status, 'Active');
  assert.equal(newAssignment.is_primary, true);
  assert.equal(newAssignment.academic_year_id, 2);

  // Incoming verified student promoted to staff role
  assert.equal(db.state.users.find((u) => u.user_id === 3).role_name, 'staff');
});

test('4. Incoming Staff declining turnover request restores page management_status to Active', async () => {
  const db = createTurnoverMockPool(fixtures());
  const created = await createTransferRequest(db, {
    pageId: 10,
    outgoingStaffId: 2,
    incomingStaffId: 3,
    requestedBy: 2,
    designation: 'Incoming Officer',
    reason: 'End of term',
  });

  const declined = await respondToTransferRequest(db, {
    transferId: created.request.transfer_id,
    actorUserId: 3,
    decision: 'decline',
    remarks: 'Unavailable next semester',
  });
  assert.equal(declined.ok, true);
  assert.equal(declined.request.status, 'Rejected');
  assert.equal(db.state.pages[0].management_status, 'Active');
});

test('5. Retain existing Staff preserves previous school year record and creates new year assignment', async () => {
  const db = createTurnoverMockPool(fixtures());
  const retained = await retainPageStaffInTransaction(db, {
    pageId: 10,
    staffUserId: 2,
    designation: 'CCS Governor',
    newAcademicYearId: 2,
    adminUserId: 1,
  });

  assert.equal(retained.user_id, 2);
  assert.equal(retained.academic_year_id, 2);
  assert.equal(retained.status, 'Active');
  assert.equal(db.state.pageMembers.length, 2);
  assert.equal(db.state.pageMembers[0].status, 'Retained');
  assert.equal(db.state.pageMembers[1].status, 'Active');
});

test('6. Mark page Vacant preserves page and allows assigning a new manager later', async () => {
  const db = createTurnoverMockPool(fixtures());
  const vacantPage = await markPageVacantInTransaction(db, {
    pageId: 10,
    adminUserId: 1,
    reason: 'No confirmed incoming officer yet',
  });
  assert.equal(vacantPage.page_id, 10);
  assert.equal(vacantPage.management_status, 'Vacant');
  assert.equal(db.state.pageMembers[0].status, 'Ended');

  // Later, MISTO assigns verified student 3 to the vacant page
  const assigned = await assignVacantPageManager(db, {
    pageId: 10,
    incomingStaffId: 3,
    designation: 'Interim CCS Officer',
    adminUserId: 1,
    academicYearId: 2,
  });
  assert.equal(assigned.ok, true);
  assert.equal(db.state.pages[0].management_status, 'Active');
  assert.equal(db.state.pageMembers.filter((m) => m.status === 'Active').length, 1);
  assert.equal(db.state.pageMembers.find((m) => m.status === 'Active').user_id, 3);
});

test('7. Transition validation blocks activation when pages are unreviewed, pending items unacknowledged, or incoming Staff has not accepted', () => {
  const blocked = evaluateTransitionValidation({
    transition: { transition_id: 1, pending_reviewed: false },
    targetYear: { is_active: false },
    pendingItems: { pendingAnnouncements: 2, pendingEvents: 1, unfinishedEvents: 1 },
    decisions: [
      { page_id: 10, decision: 'Pending', previous_staff_id: 2 },
      { page_id: 11, decision: 'Transfer', transfer_status: 'Pending Incoming Acceptance', previous_staff_id: 5 },
    ],
  });
  assert.equal(blocked.ready, false);
  assert.equal(blocked.blockers.length, 3);

  const ready = evaluateTransitionValidation({
    transition: { transition_id: 1, pending_reviewed: true },
    targetYear: { is_active: false },
    pendingItems: { pendingAnnouncements: 0, pendingEvents: 0, unfinishedEvents: 0 },
    decisions: [
      { page_id: 10, decision: 'Retain', previous_staff_id: 2 },
      { page_id: 11, decision: 'Transfer', transfer_status: 'Pending Admin Approval', previous_staff_id: 5 },
      { page_id: 12, decision: 'Vacant', previous_staff_id: 6 },
    ],
  });
  assert.equal(ready.ready, true);
  assert.equal(ready.blockers.length, 0);
  assert.equal(ready.counts.retainCount, 1);
  assert.equal(ready.counts.transferCount, 1);
  assert.equal(ready.counts.vacantCount, 1);
});
