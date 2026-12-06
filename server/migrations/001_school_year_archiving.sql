-- =============================================================================
-- MIGRATION 001: School Year Management & Non-Destructive Archiving Hardening
-- Safe, idempotent, non-destructive migration (preserves all existing records)
-- =============================================================================

BEGIN;

-- 1. Ensure required columns exist on academic_years
ALTER TABLE academic_years ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE academic_years ADD COLUMN IF NOT EXISTS end_date DATE;
ALTER TABLE academic_years ADD COLUMN IF NOT EXISTS status VARCHAR(30) DEFAULT 'Upcoming' NOT NULL;
ALTER TABLE academic_years ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE academic_years ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL;

-- 2. Backfill missing dates safely without overwriting valid existing dates
UPDATE academic_years
SET
    start_date = COALESCE(start_date, make_date(start_year::int, 8, 1)),
    end_date = COALESCE(end_date, make_date(end_year::int, 5, 31))
WHERE start_date IS NULL OR end_date IS NULL;

-- 3. Normalize legacy statuses ('Archived', 'Inactive') to standardized ('Upcoming', 'Active', 'Completed')
UPDATE academic_years
SET status = CASE
    WHEN is_active = TRUE THEN 'Active'
    WHEN LOWER(COALESCE(status, '')) = 'upcoming' AND archived_at IS NULL THEN 'Upcoming'
    WHEN archived_at IS NOT NULL OR LOWER(COALESCE(status, '')) IN ('archived', 'inactive', 'completed') THEN 'Completed'
    WHEN end_date IS NOT NULL AND end_date < CURRENT_DATE THEN 'Completed'
    ELSE 'Upcoming'
END
WHERE status IS NULL
   OR status NOT IN ('Upcoming', 'Active', 'Completed')
   OR (is_active = TRUE AND status != 'Active')
   OR (is_active = FALSE AND status = 'Active');

-- 4. Enforce status & date range integrity constraints on academic_years
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_academic_year_status') THEN
        ALTER TABLE academic_years DROP CONSTRAINT chk_academic_year_status;
    END IF;
    ALTER TABLE academic_years
        ADD CONSTRAINT chk_academic_year_status
        CHECK (status IN ('Upcoming', 'Active', 'Completed'));
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_academic_year_dates') THEN
        ALTER TABLE academic_years DROP CONSTRAINT chk_academic_year_dates;
    END IF;
    ALTER TABLE academic_years
        ADD CONSTRAINT chk_academic_year_dates
        CHECK (start_date IS NULL OR end_date IS NULL OR start_date < end_date);
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 5. Enforce single active school year and unique (start_year, end_year, semester)
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_academic_year
    ON academic_years (is_active) WHERE is_active = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_year_period
    ON academic_years (start_year, end_year, LOWER(semester));

-- 6. Ensure archival metadata columns on posts (preserving all existing FK relationships)
ALTER TABLE posts ADD COLUMN IF NOT EXISTS academic_year_id INTEGER REFERENCES academic_years(academic_year_id) ON DELETE SET NULL;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS previous_status VARCHAR(30);
ALTER TABLE posts ADD COLUMN IF NOT EXISTS archive_status VARCHAR(30) DEFAULT 'active' NOT NULL;

UPDATE posts
SET archive_status = CASE WHEN is_archived = TRUE THEN 'archived' ELSE 'active' END
WHERE archive_status IS NULL OR (is_archived = TRUE AND archive_status = 'active');

-- 7. Safe date-matched backfill for legacy posts with NULL academic_year_id
--    Only matches posts whose created_at falls within a known school year's [start_date, end_date].
--    Uncertain records outside known ranges remain NULL rather than being silently assigned to the active year.
UPDATE posts p
SET academic_year_id = matched.academic_year_id
FROM (
    SELECT DISTINCT ON (p2.post_id) p2.post_id, ay.academic_year_id
    FROM posts p2
    JOIN academic_years ay
      ON ay.start_date IS NOT NULL
     AND ay.end_date IS NOT NULL
     AND p2.created_at::date BETWEEN ay.start_date AND ay.end_date
    WHERE p2.academic_year_id IS NULL
    ORDER BY p2.post_id, ay.is_active DESC, ay.academic_year_id DESC
) matched
WHERE p.post_id = matched.post_id
  AND p.academic_year_id IS NULL;

-- 8. Performance indexes for school-year filtering and historical archive queries
CREATE INDEX IF NOT EXISTS idx_posts_academic_year
    ON posts(academic_year_id, post_type, status, is_archived);

CREATE INDEX IF NOT EXISTS idx_posts_ay_moderation
    ON posts(academic_year_id, moderation_status, is_archived);

CREATE INDEX IF NOT EXISTS idx_posts_ay_archived_at
    ON posts(academic_year_id, is_archived, archived_at DESC);

CREATE INDEX IF NOT EXISTS idx_event_reg_post_status
    ON event_registrations(event_post_id, status);

CREATE INDEX IF NOT EXISTS idx_event_att_reg_status
    ON event_attendance_records(registration_id, status);

COMMIT;
