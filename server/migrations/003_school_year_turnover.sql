-- =============================================================================
-- MIGRATION 003: School Year Management, System-Wide Archiving & Annual Staff Turnover
-- Safe, idempotent, non-destructive migration (preserves all existing records)
-- =============================================================================

BEGIN;

-- 1. Enhance academic_years with full lifecycle timestamps & statuses
ALTER TABLE academic_years
    ADD COLUMN IF NOT EXISTS created_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

UPDATE academic_years
SET activated_at = COALESCE(activated_at, created_at)
WHERE is_active = TRUE AND activated_at IS NULL;

UPDATE academic_years
SET completed_at = COALESCE(completed_at, archived_at)
WHERE is_active = FALSE AND archived_at IS NOT NULL AND completed_at IS NULL;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_academic_year_status') THEN
        ALTER TABLE academic_years DROP CONSTRAINT chk_academic_year_status;
    END IF;
    ALTER TABLE academic_years
        ADD CONSTRAINT chk_academic_year_status
        CHECK (status IN ('Upcoming', 'Active', 'Completed', 'Archived'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Add explicit page management_status to pages (separate from approval status)
--    Archiving a school year must NEVER automatically archive organizational pages.
ALTER TABLE pages
    ADD COLUMN IF NOT EXISTS management_status VARCHAR(30) DEFAULT 'Active' NOT NULL;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_pages_management_status') THEN
        ALTER TABLE pages DROP CONSTRAINT chk_pages_management_status;
    END IF;
    ALTER TABLE pages
        ADD CONSTRAINT chk_pages_management_status
        CHECK (management_status IN ('Active', 'Pending Turnover', 'Vacant', 'Suspended', 'Archived'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 3. Enhance page_members to preserve multi-year Staff assignment history
ALTER TABLE page_members
    ADD COLUMN IF NOT EXISTS academic_year_id INTEGER REFERENCES academic_years(academic_year_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS designation VARCHAR(150),
    ADD COLUMN IF NOT EXISTS is_primary BOOLEAN DEFAULT FALSE NOT NULL,
    ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS ended_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS end_reason TEXT;

-- Backfill active page_members with active academic_year_id and primary flag where missing
UPDATE page_members pm
SET academic_year_id = (
        SELECT academic_year_id FROM academic_years WHERE is_active = TRUE ORDER BY academic_year_id DESC LIMIT 1
    )
WHERE pm.academic_year_id IS NULL AND LOWER(pm.status) = 'active';

UPDATE page_members
SET designation = COALESCE(NULLIF(TRIM(designation), ''), CASE WHEN LOWER(role_on_page) IN ('admin', 'page_admin') THEN 'Page Administrator' ELSE 'Page Editor' END)
WHERE designation IS NULL OR TRIM(designation) = '';

-- Mark one primary active manager per page if none marked yet
WITH ranked_active AS (
    SELECT page_member_id,
           ROW_NUMBER() OVER (
               PARTITION BY page_id
               ORDER BY (CASE WHEN LOWER(role_on_page) IN ('admin', 'page_admin') THEN 0 ELSE 1 END), assigned_at ASC, page_member_id ASC
           ) AS rn
    FROM page_members
    WHERE LOWER(status) = 'active'
)
UPDATE page_members pm
SET is_primary = TRUE
FROM ranked_active ra
WHERE pm.page_member_id = ra.page_member_id
  AND ra.rn = 1
  AND NOT EXISTS (
      SELECT 1 FROM page_members pm2
      WHERE pm2.page_id = pm.page_id AND LOWER(pm2.status) = 'active' AND pm2.is_primary = TRUE
  );

-- Expand page_members status check constraint to support full assignment history
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'page_members_status_check') THEN
        ALTER TABLE page_members DROP CONSTRAINT page_members_status_check;
    END IF;
    ALTER TABLE page_members
        ADD CONSTRAINT page_members_status_check
        CHECK (status IN ('Active', 'Revoked', 'Ended', 'Retained', 'Transferred'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Allow multiple historical rows per (page_id, user_id) across school years,
-- while strictly preventing duplicate ACTIVE assignments for the same (page_id, user_id).
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_page_member_user') THEN
        ALTER TABLE page_members DROP CONSTRAINT uq_page_member_user;
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_page_members_active_user
    ON page_members (page_id, user_id)
    WHERE status = 'Active';

CREATE UNIQUE INDEX IF NOT EXISTS uq_page_members_primary_active
    ON page_members (page_id)
    WHERE status = 'Active' AND is_primary = TRUE;

CREATE INDEX IF NOT EXISTS idx_page_members_ay
    ON page_members (academic_year_id, page_id, status);

-- 4. Create page_transfer_requests table for Staff Turnover Workflow
CREATE TABLE IF NOT EXISTS page_transfer_requests (
    transfer_id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    page_id INTEGER NOT NULL REFERENCES pages(page_id) ON DELETE CASCADE,
    outgoing_staff_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    incoming_staff_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    from_academic_year_id INTEGER REFERENCES academic_years(academic_year_id) ON DELETE SET NULL,
    to_academic_year_id INTEGER REFERENCES academic_years(academic_year_id) ON DELETE SET NULL,
    requested_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    designation VARCHAR(150) NOT NULL,
    reason TEXT NOT NULL,
    supporting_document_url TEXT,
    remarks TEXT,
    status VARCHAR(40) DEFAULT 'Pending Incoming Acceptance' NOT NULL
        CHECK (status IN (
            'Pending Incoming Acceptance',
            'Pending Admin Approval',
            'Approved',
            'Rejected',
            'Cancelled'
        )),
    incoming_decision_at TIMESTAMPTZ,
    incoming_remarks TEXT,
    reviewed_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    review_remarks TEXT,
    requested_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    reviewed_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chk_transfer_not_same_user CHECK (outgoing_staff_id IS NULL OR outgoing_staff_id != incoming_staff_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_open_transfer_per_page
    ON page_transfer_requests (page_id)
    WHERE status IN ('Pending Incoming Acceptance', 'Pending Admin Approval');

CREATE INDEX IF NOT EXISTS idx_transfer_requests_incoming
    ON page_transfer_requests (incoming_staff_id, status);

CREATE INDEX IF NOT EXISTS idx_transfer_requests_outgoing
    ON page_transfer_requests (outgoing_staff_id, status);

CREATE INDEX IF NOT EXISTS idx_transfer_requests_status
    ON page_transfer_requests (status, requested_at DESC);

-- 5. Create school_year_transitions table for controlled multi-step activation
CREATE TABLE IF NOT EXISTS school_year_transitions (
    transition_id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    from_academic_year_id INTEGER REFERENCES academic_years(academic_year_id) ON DELETE RESTRICT,
    to_academic_year_id INTEGER NOT NULL REFERENCES academic_years(academic_year_id) ON DELETE RESTRICT,
    initiated_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    status VARCHAR(30) DEFAULT 'In Progress' NOT NULL
        CHECK (status IN ('In Progress', 'Ready', 'Completed', 'Cancelled')),
    pending_reviewed BOOLEAN DEFAULT FALSE NOT NULL,
    archive_completed BOOLEAN DEFAULT FALSE NOT NULL,
    staff_review_completed BOOLEAN DEFAULT FALSE NOT NULL,
    initiated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    completed_at TIMESTAMPTZ,
    completed_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    transition_summary JSONB DEFAULT '{}'::jsonb NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_active_school_year_transition
    ON school_year_transitions (status)
    WHERE status IN ('In Progress', 'Ready');

-- 6. Create school_year_transition_decisions table for per-page annual staff review
CREATE TABLE IF NOT EXISTS school_year_transition_decisions (
    decision_id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    transition_id INTEGER NOT NULL REFERENCES school_year_transitions(transition_id) ON DELETE CASCADE,
    page_id INTEGER NOT NULL REFERENCES pages(page_id) ON DELETE CASCADE,
    previous_staff_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    previous_designation VARCHAR(150),
    decision VARCHAR(30) DEFAULT 'Pending' NOT NULL
        CHECK (decision IN ('Pending', 'Retain', 'Transfer', 'Vacant')),
    incoming_staff_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    incoming_designation VARCHAR(150),
    transfer_request_id INTEGER REFERENCES page_transfer_requests(transfer_id) ON DELETE SET NULL,
    review_status VARCHAR(40) DEFAULT 'Pending Review' NOT NULL,
    remarks TEXT,
    reviewed_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT uq_transition_page_decision UNIQUE (transition_id, page_id)
);

CREATE INDEX IF NOT EXISTS idx_transition_decisions_transition
    ON school_year_transition_decisions (transition_id, decision);

-- 7. Triggers for updated_at on new tables
DROP TRIGGER IF EXISTS trg_page_transfer_requests_updated_at ON page_transfer_requests;
CREATE TRIGGER trg_page_transfer_requests_updated_at
    BEFORE UPDATE ON page_transfer_requests
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_school_year_transitions_updated_at ON school_year_transitions;
CREATE TRIGGER trg_school_year_transitions_updated_at
    BEFORE UPDATE ON school_year_transitions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_transition_decisions_updated_at ON school_year_transition_decisions;
CREATE TRIGGER trg_transition_decisions_updated_at
    BEFORE UPDATE ON school_year_transition_decisions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
