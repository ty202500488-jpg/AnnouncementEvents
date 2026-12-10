# Page Turnover in Page Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire up the end-to-end 2-step Page Turnover workflow (Outgoing Staff requests → Incoming Officer accepts → Admin approves inside Page Management) with a native Page Turnover tab in Admin Page Management and an Incoming Turnover Invitation banner on Student and Staff Home feeds.

**Architecture:** Reuses the existing `page_transfer_requests` table and REST APIs in `server/Routes/turnoverRoutes.js`. Adds `p.avatar_url` to admin turnover responses and a `pendingTurnover` count to `GET /api/admin/pages`, adds a focused `turnover` tab + review & history modals to `PageManagement.jsx`, and adds a lightweight `IncomingTurnoverBanner` component mounted on Student and Staff Home feeds.

**Tech Stack:** Node.js / Express / PostgreSQL (`pg`), React (Vite), plain CSS (`PageManagement.css`).

**Spec:** `docs/superpowers/specs/2026-12-10-page-turnover-design.md`

## Global Constraints
- Strictly preserve the 2-step flow (`Pending Incoming Acceptance` → `Pending Admin Approval` → `Approved` / `Rejected`). Admin must never be able to approve a request before the incoming officer accepts.
- Never archive or delete a page's posts, events, or followers during turnover.
- Reuse existing endpoints in `server/Routes/turnoverRoutes.js`; do not introduce duplicate tables or routes.
- Never modify or commit `server/.env`.

## Review Focus
- Incoming officer is a **Verified Student** (not yet Staff): `IncomingTurnoverBanner` must render on `StudentDashboard.jsx` and allow calling `POST /api/mypage/turnover/requests/:transferId/respond` without requiring `MyPageSettings`.
- Admin views a request still in `Pending Incoming Acceptance`: the Approve button must be disabled with a clear indicator; only `Pending Admin Approval` requests can be approved.
- `page_transfer_requests` table may not exist yet on a fresh DB when `GET /api/admin/pages` queries `pendingTurnover`: handle missing table gracefully (fallback to `0`) or ensure turnover schema first.
- Page with no `avatar_url`: render the fallback circular building icon cleanly in the Turnover table.
- Empty turnover list / zero pending invitations: `IncomingTurnoverBanner` renders `null` (zero layout shift on Home feed), and the Turnover tab renders a clean empty state.

---

### Task 1: Backend Turnover Metadata (`avatar_url` & `pendingTurnover` count)

**Files:**
- Modify: `server/Routes/turnoverRoutes.js:848-876`
- Modify: `server/Routes/adminRoutes.js:2725-2790`
- Test: `server/tests/pageTurnoverApi.test.js`

**Interfaces:**
- Produces:
  - `GET /api/admin/turnover/requests` rows include `avatar_url` (null if `blob:%`).
  - `GET /api/admin/pages` `counts` object includes `pendingTurnover: number`.

- [ ] **Step 1: Add `avatar_url` to `GET /api/admin/turnover/requests`**
  In `server/Routes/turnoverRoutes.js` around line 850, select `CASE WHEN p.avatar_url LIKE 'blob:%' THEN NULL ELSE p.avatar_url END AS avatar_url` in `listRes`.

- [ ] **Step 2: Add `pendingTurnover` count to `GET /api/admin/pages`**
  In `server/Routes/adminRoutes.js` around line 2730, add a safe query (`.catch(() => ({ rows: [{ cnt: 0 }] }))`) counting `SELECT COUNT(*)::int AS cnt FROM page_transfer_requests WHERE status = 'Pending Admin Approval'` and include `pendingTurnover` in `counts`.

- [ ] **Step 3: Verify syntax and live API response**
  Run: `node -c server/Routes/turnoverRoutes.js; node -c server/Routes/adminRoutes.js`
  Expected: Exit code 0.

---

### Task 2: Incoming Turnover Invitation Banner (`IncomingTurnoverBanner.jsx`)

**Files:**
- Create: `client/src/assets/components/IncomingTurnoverBanner.jsx`
- Modify: `client/src/pages/Student/StudentDashboard.jsx`
- Modify: `client/src/pages/Staff/StaffDashboard.jsx`

**Interfaces:**
- Consumes:
  - `GET /api/mypage/turnover` → `{ incomingInvitations: Array<{ transfer_id, page_name, page_code, outgoing_staff_name, designation, reason, status, to_start_year, to_end_year }> }`
  - `POST /api/mypage/turnover/requests/:transferId/respond` with `{ decision: 'accept' | 'decline', remarks: string }`
- Produces:
  - `IncomingTurnoverBanner()` default export React component. Renders `null` when no invitations have `status === 'Pending Incoming Acceptance'`.

- [ ] **Step 1: Create `client/src/assets/components/IncomingTurnoverBanner.jsx`**
  Fetch `/api/mypage/turnover` on mount (when `token` exists). Filter `incomingInvitations` to `status === 'Pending Incoming Acceptance'`. For each pending invitation, render a crisp card banner showing the page name, outgoing officer, proposed designation/school year, reason, optional remarks input, and **Accept Turnover** / **Decline** buttons. On respond success, remove the invitation from state and display a brief inline confirmation message (`Accepted! Sent to Admin for final approval.` or `Invitation declined.`).

- [ ] **Step 2: Mount `<IncomingTurnoverBanner />` in `StudentDashboard.jsx` and `StaffDashboard.jsx`**
  Render `<IncomingTurnoverBanner />` at the top of `<main>` right above the feed list in both dashboards.

- [ ] **Step 3: Verify client build**
  Run: `cd client; npm run build`
  Expected: `✓ built` with zero errors.

---

### Task 3: Admin Page Management — Page Turnover Tab, Review Modal & History Modal

**Files:**
- Modify: `client/src/pages/Admin/PageManagement.jsx`
- Modify: `client/src/pages/styles/PageManagement.css`

**Interfaces:**
- Consumes:
  - `GET /api/admin/pages` → `counts.pendingTurnover`
  - `GET /api/admin/turnover/requests?status=...&search=...` → `{ requests }`
  - `POST /api/admin/turnover/requests/:transferId/review` with `{ decision: 'approve' | 'reject', remarks }`
  - `GET /api/admin/pages/:pageId/assignment-history` → `{ history }`

- [ ] **Step 1: Add `'turnover'` tab & KPI tile to `PageManagement.jsx`**
  - Add `'turnover'` to `VALID_PAGE_TABS`.
  - Add `pendingTurnover: 0` to `summaryCounts` initial state.
  - Add a **Page Turnover** KPI tile (clicking selects `turnover` tab, showing `summaryCounts.pendingTurnover`).
  - Add turnover state (`turnoverRequests`, `turnoverStatusFilter`, `turnoverLoading`, `selectedTurnover`, `turnoverRemarks`, `historyPage`, `assignmentHistory`, `historyLoading`).

- [ ] **Step 2: Fetch and render the Turnover Requests table when `activeTab === 'turnover'`**
  - Fetch `GET /api/admin/turnover/requests` with `status` (`all` | `Pending Admin Approval` | `Pending Incoming Acceptance` | `Approved` | `Rejected`) and `search`.
  - Render a native `.pm-table-card` table with columns: **Page** (circular avatar + name + code), **Outgoing → Incoming**, **Designation & SY**, **Status**, **Requested Date**, **Action** (Review button).

- [ ] **Step 3: Add Turnover Review Modal & Page Assignment History Modal**
  - Review modal displays full turnover details, incoming officer's acceptance status/remarks, optional supporting document link, Admin remarks textarea, and **Reject** / **Approve Turnover** buttons (`Approve Turnover` disabled with clear message when `status !== 'Pending Admin Approval'`).
  - Add a **History** icon button (`fa-solid fa-clock-rotate-left`) in the regular pages table action pill group that opens a Turnover/Assignment History modal calling `GET /api/admin/pages/:pageId/assignment-history`.

- [ ] **Step 4: Add supporting styles in `PageManagement.css`**
  Add clean status pill colors for turnover statuses (`Pending Admin Approval`, `Pending Incoming Acceptance`, `Approved`, `Rejected`) and turnover transfer arrow styling.

- [ ] **Step 5: Verify build & restart backend**
  Run: `cd client; npm run build` and restart backend server on port `5000`.
  Expected: `✓ built` with zero errors and live `/api/admin/turnover/requests` returns `200`.
