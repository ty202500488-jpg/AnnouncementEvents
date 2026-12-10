# Page Turnover in Page Management — Design Doc

## Intent & Why
Campus organization and department pages change officers every school year. Outgoing page staff need a clean way to request a turnover to the incoming officer, the incoming officer must confirm acceptance, and the Admin needs to review and approve/reject turnover requests directly inside **Page Management**—preserving the page's followers, posts, events, and historical officer trail.

## Goals
- Surface all page turnover requests in a dedicated **Page Turnover** tab inside **Admin → Page Management** (`/admin/pages?tab=turnover`), matching Page Management's native table, KPI card, filter, and modal patterns.
- Preserve the **2-step handover flow**:
  1. Outgoing staff submits a turnover request (`Pending Incoming Acceptance`) via **MyPage Settings → Page Turnover**.
  2. Nominated incoming officer (active Staff or Verified Student) sees and accepts/declines the invitation (`Pending Admin Approval` or `Rejected`).
  3. Admin reviews and approves/rejects in **Page Management → Page Turnover** (`Approved` transfers page stewardship and promotes a verified student to Staff if needed; `Rejected` keeps current ownership intact).
- Provide an obvious, zero-friction **Incoming Turnover Invitation** banner at the top of the Student and Staff Home feeds whenever the signed-in user has a `Pending Incoming Acceptance` invitation, so nominated students and page-less staff can accept or decline without needing access to `MyPageSettings`.
- Allow Admin to inspect a page's past officer assignment/turnover history from Page Management.

## Non-Goals & Anti-Goals
- **Non-goal:** Re-introducing the heavy full School Year Transition wizard into Page Management (keep Page Management focused on pages and turnover requests).
- **Anti-goal:** Allowing Admin to approve a turnover before the incoming officer has accepted (backend already guards this; UI will clearly indicate `Waiting for Incoming Acceptance` and keep Approve disabled until accepted).
- **Anti-goal:** Archiving or deleting the page's posts, events, or followers during ownership transfer.

## Constraints
- Reuse the existing schema (`page_transfer_requests`, `page_members` history, `pages.management_status`) and REST endpoints in `server/Routes/turnoverRoutes.js`:
  - `GET /api/mypage/turnover`
  - `POST /api/mypage/turnover/request`
  - `POST /api/mypage/turnover/requests/:transferId/respond`
  - `POST /api/mypage/turnover/requests/:transferId/cancel`
  - `GET /api/admin/turnover/requests`
  - `POST /api/admin/turnover/requests/:transferId/review`
  - `GET /api/admin/pages/:pageId/assignment-history`

## Approaches Considered
1. **Approach A (Chosen): Native "Page Turnover" Tab in Page Management + Incoming Invitation Banner**
   - *Pros:* Matches Page Management's visual language cleanly, keeps Admin UX lightweight, and solves the incoming-student acceptance gap.
   - *Trade-off:* Requires building a focused turnover table/modal inside `PageManagement.jsx` and a reusable `IncomingTurnoverBanner` component.
2. **Approach B: Embed `AdminSchoolYearTurnoverSection` into Page Management**
   - *Pros:* Reuses an existing component directly.
   - *Trade-off:* Pulls in unrelated school-year transition steps and mismatched `SystemSettings.css` styling.

## Concrete Design

### 1. Admin — Page Management (`client/src/pages/Admin/PageManagement.jsx`)
- Add `'turnover'` to `VALID_PAGE_TABS` and add a **Turnover Requests** KPI tile (showing count of `Pending Admin Approval` requests) alongside the existing KPI tiles.
- When `activeTab === 'turnover'`:
  - Fetch `GET /api/admin/turnover/requests` (with optional status filter: `All`, `Pending Admin Approval`, `Pending Incoming Acceptance`, `Approved`, `Rejected`, plus search).
  - Render a Page Management table with columns:
    - **Page** (avatar + page name + code)
    - **Outgoing → Incoming** (names & emails)
    - **Designation & School Year**
    - **Reason / Remarks**
    - **Status** (color-coded pill)
    - **Action** (View/Review button; Approve & Reject enabled when `status === 'Pending Admin Approval'`, with clear tooltip when still waiting on incoming officer)
  - Review modal displays full details (page, outgoing, incoming, designation, reason, incoming officer's response remarks, optional supporting document link, and Admin remarks textarea) with **Reject** and **Approve Turnover** buttons calling `POST /api/admin/turnover/requests/:transferId/review`.
- Add a **Turnover History** button/modal per page (or section inside the existing Page Review/Staff modal) calling `GET /api/admin/pages/:pageId/assignment-history`.

### 2. Incoming Officer — Acceptance Banner (`client/src/assets/components/IncomingTurnoverBanner.jsx`)
- Reusable component mounted at the top of `StudentDashboard.jsx` and `StaffDashboard.jsx` Home feeds.
- Fetches `GET /api/mypage/turnover` on mount and renders **only** when `incomingInvitations` contains items with `status === 'Pending Incoming Acceptance'`.
- Displays the page name, outgoing officer, proposed designation, reason, an optional remarks input, and **Accept** / **Decline** buttons calling `POST /api/mypage/turnover/requests/:transferId/respond`.
- On Accept, shows confirmation toast ("Accepted! Sent to Admin for final approval.") and removes the banner.

### 3. Outgoing Staff (`MyPageSettings.jsx` + `PageTurnoverPanel.jsx`)
- Keep the existing **Page Turnover** tab in `MyPageSettings.jsx` (`PageTurnoverPanel.jsx`).
- Minor polish: ensure the `PageTurnoverPanel` clearly shows the 2-step progress (`Step 1: Incoming Acceptance` → `Step 2: Admin Approval`) and handles error/success toasts cleanly.

### 4. Backend (`server/Routes/turnoverRoutes.js`)
- Include `p.avatar_url` in `GET /api/admin/turnover/requests` so Page Management displays the page's circular profile photo consistently.
- Return `pendingTurnoverCount` in `GET /api/admin/pages` `counts` (or fetch via `/api/admin/turnover/requests`) so the KPI tile badge is always accurate even before clicking the Turnover tab.

## What's Left to the Builder
- Exact CSS spacing/badge tokens in `PageManagement.css` to match existing pills and modals.
- Verification tests for `GET /api/admin/turnover/requests` and client build verification.
