-- =============================================================================
-- MIGRATION 002: Pinned Posts on WMSU MyPage Profiles
-- Safe, idempotent, non-destructive migration (preserves all existing records)
-- =============================================================================

BEGIN;

-- 1. Associate at most one pinned post (announcement or event) with each page
--    using a foreign key to the unified posts supertype table.
--    ON DELETE SET NULL guarantees deleted posts automatically clear the pin.
ALTER TABLE pages
    ADD COLUMN IF NOT EXISTS pinned_post_id INTEGER REFERENCES posts(post_id) ON DELETE SET NULL;

-- 2. Add optional pin audit metadata to posts (reusing existing posts.is_pinned)
ALTER TABLE posts
    ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT FALSE NOT NULL,
    ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS pinned_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL;

-- 3. Clear any ineligible pinned posts (archived, unapproved, draft, pending, rejected, cancelled)
UPDATE posts
SET is_pinned = FALSE,
    pinned_at = NULL,
    pinned_by = NULL
WHERE is_pinned = TRUE
  AND (
      is_archived = TRUE
      OR LOWER(COALESCE(moderation_status, 'pending')) != 'approved'
      OR LOWER(COALESCE(status, 'draft')) IN ('draft', 'pending', 'rejected', 'archived', 'cancelled')
  );

-- 4. Deduplicate any legacy multiple pinned posts per page before enforcing uniqueness
--    (keeps the most recently pinned/created eligible post per page)
WITH ranked_pins AS (
    SELECT post_id,
           ROW_NUMBER() OVER (
               PARTITION BY page_id
               ORDER BY pinned_at DESC NULLS LAST, updated_at DESC NULLS LAST, created_at DESC, post_id DESC
           ) AS rn
    FROM posts
    WHERE is_pinned = TRUE
)
UPDATE posts p
SET is_pinned = FALSE,
    pinned_at = NULL,
    pinned_by = NULL
FROM ranked_pins rp
WHERE p.post_id = rp.post_id
  AND rp.rn > 1;

-- 5. Enforce strictly ONE pinned post per page at the database level
CREATE UNIQUE INDEX IF NOT EXISTS uq_posts_one_pinned_per_page
    ON posts (page_id)
    WHERE is_pinned = TRUE;

-- 6. Synchronize pages.pinned_post_id with existing valid pinned posts
UPDATE pages pg
SET pinned_post_id = p.post_id
FROM posts p
WHERE p.page_id = pg.page_id
  AND p.is_pinned = TRUE
  AND pg.pinned_post_id IS DISTINCT FROM p.post_id;

UPDATE pages pg
SET pinned_post_id = NULL
WHERE pg.pinned_post_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1
      FROM posts p
      WHERE p.post_id = pg.pinned_post_id
        AND p.page_id = pg.page_id
        AND p.is_pinned = TRUE
        AND p.is_archived = FALSE
        AND LOWER(COALESCE(p.moderation_status, 'pending')) = 'approved'
        AND LOWER(COALESCE(p.status, 'draft')) NOT IN ('draft', 'pending', 'rejected', 'archived', 'cancelled')
  );

CREATE INDEX IF NOT EXISTS idx_pages_pinned_post_id
    ON pages (pinned_post_id)
    WHERE pinned_post_id IS NOT NULL;

-- 7. Automatically clear pinned status if a pinned post becomes archived, rejected, or unavailable
CREATE OR REPLACE FUNCTION clear_unavailable_pinned_post()
RETURNS TRIGGER AS $$
BEGIN
    IF (
        NEW.is_archived = TRUE
        OR LOWER(COALESCE(NEW.moderation_status, 'pending')) != 'approved'
        OR LOWER(COALESCE(NEW.status, 'draft')) IN ('draft', 'pending', 'rejected', 'archived', 'cancelled')
    ) THEN
        IF NEW.is_pinned = TRUE OR OLD.is_pinned = TRUE THEN
            NEW.is_pinned := FALSE;
            NEW.pinned_at := NULL;
            NEW.pinned_by := NULL;
            UPDATE pages
            SET pinned_post_id = NULL
            WHERE page_id = NEW.page_id
              AND pinned_post_id = NEW.post_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_posts_clear_unavailable_pin ON posts;
CREATE TRIGGER trg_posts_clear_unavailable_pin
    BEFORE UPDATE ON posts
    FOR EACH ROW
    EXECUTE FUNCTION clear_unavailable_pinned_post();

COMMIT;
