const VALID_SEMESTERS = ['1st Semester', '2nd Semester', 'Summer'];
const VALID_STATUSES = ['Upcoming', 'Active', 'Completed', 'Archived'];

let schemaEnsuredPromise = null;

/**
 * Idempotently ensures the School Year & Archiving schema hardening is applied.
 * Non-destructive: preserves all existing tables, rows, and foreign keys.
 */
async function ensureSchoolYearSchema(db) {
    if (schemaEnsuredPromise) return schemaEnsuredPromise;

    schemaEnsuredPromise = (async () => {
        await db.query(`ALTER TABLE academic_years ADD COLUMN IF NOT EXISTS start_date DATE`);
        await db.query(`ALTER TABLE academic_years ADD COLUMN IF NOT EXISTS end_date DATE`);
        await db.query(`ALTER TABLE academic_years ADD COLUMN IF NOT EXISTS status VARCHAR(30) DEFAULT 'Upcoming' NOT NULL`);
        await db.query(`ALTER TABLE academic_years ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ`);
        await db.query(`ALTER TABLE academic_years ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL`);

        await db.query(`
            UPDATE academic_years
            SET start_date = COALESCE(start_date, make_date(start_year::int, 8, 1)),
                end_date = COALESCE(end_date, make_date(end_year::int, 5, 31))
            WHERE start_date IS NULL OR end_date IS NULL
        `);

        await db.query(`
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
               OR (is_active = FALSE AND status = 'Active')
        `);

        await db.query(`
            DO $$
            BEGIN
                IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_academic_year_status') THEN
                    ALTER TABLE academic_years DROP CONSTRAINT chk_academic_year_status;
                END IF;
                ALTER TABLE academic_years
                    ADD CONSTRAINT chk_academic_year_status
                    CHECK (status IN ('Upcoming', 'Active', 'Completed', 'Archived'));
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$
        `);

        await db.query(`
            DO $$
            BEGIN
                IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_academic_year_dates') THEN
                    ALTER TABLE academic_years DROP CONSTRAINT chk_academic_year_dates;
                END IF;
                ALTER TABLE academic_years
                    ADD CONSTRAINT chk_academic_year_dates
                    CHECK (start_date IS NULL OR end_date IS NULL OR start_date < end_date);
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$
        `);

        await db.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS uq_active_academic_year
            ON academic_years (is_active) WHERE is_active = TRUE
        `);
        await db.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_year_period
            ON academic_years (start_year, end_year, LOWER(semester))
        `);

        await db.query(`ALTER TABLE posts ADD COLUMN IF NOT EXISTS academic_year_id INTEGER REFERENCES academic_years(academic_year_id) ON DELETE SET NULL`);
        await db.query(`ALTER TABLE posts ADD COLUMN IF NOT EXISTS previous_status VARCHAR(30)`);
        await db.query(`ALTER TABLE posts ADD COLUMN IF NOT EXISTS archive_status VARCHAR(30) DEFAULT 'active' NOT NULL`);

        await db.query(`
            UPDATE posts
            SET archive_status = CASE WHEN is_archived = TRUE THEN 'archived' ELSE 'active' END
            WHERE archive_status IS NULL OR (is_archived = TRUE AND archive_status = 'active')
        `);

        // Safe date-matched backfill only; never silently assign uncertain historical records
        await db.query(`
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
              AND p.academic_year_id IS NULL
        `);

        await db.query(`CREATE INDEX IF NOT EXISTS idx_posts_academic_year ON posts(academic_year_id, post_type, status, is_archived)`);
        await db.query(`CREATE INDEX IF NOT EXISTS idx_posts_ay_moderation ON posts(academic_year_id, moderation_status, is_archived)`);
        await db.query(`CREATE INDEX IF NOT EXISTS idx_posts_ay_archived_at ON posts(academic_year_id, is_archived, archived_at DESC)`);
        await db.query(`CREATE INDEX IF NOT EXISTS idx_event_reg_post_status ON event_registrations(event_post_id, status)`);
        await db.query(`CREATE INDEX IF NOT EXISTS idx_event_att_reg_status ON event_attendance_records(registration_id, status)`);
    })().catch((err) => {
        schemaEnsuredPromise = null;
        throw err;
    });

    return schemaEnsuredPromise;
}

/**
 * Fetches the strictly active academic year record (never silently falls back to an archived/completed year).
 */
async function getActiveAcademicYear(db) {
    const res = await db.query(
        `SELECT academic_year_id AS id,
                academic_year_id,
                start_year,
                end_year,
                semester,
                start_date,
                end_date,
                status,
                is_active,
                archived_at,
                created_at,
                updated_at
         FROM academic_years
         WHERE is_active = TRUE
         ORDER BY academic_year_id DESC
         LIMIT 1`
    );
    return res.rows[0] || null;
}

async function getActiveAcademicYearId(db) {
    const active = await getActiveAcademicYear(db);
    return active ? active.academic_year_id : null;
}

function normalizeSchoolYearStatus(rawStatus, isActive = false) {
    if (isActive) return 'Active';
    const lower = String(rawStatus || '').trim().toLowerCase();
    if (lower === 'active') return 'Active';
    if (lower === 'upcoming') return 'Upcoming';
    if (lower === 'archived') return 'Archived';
    if (lower === 'completed' || lower === 'inactive') return 'Completed';
    return 'Upcoming';
}

function formatSchoolYearName(row) {
    if (!row) return 'N/A';
    return `${row.start_year}–${row.end_year}`;
}

function formatSchoolYearLabel(row) {
    if (!row) return 'N/A';
    return row.semester ? `${row.start_year}–${row.end_year} (${row.semester})` : `${row.start_year}–${row.end_year}`;
}

/**
 * Validates School Year input fields cleanly.
 */
function validateSchoolYearInput({ start_year, end_year, semester = '1st Semester', start_date, end_date, status }) {
    const errors = [];
    const sYear = Number(start_year);
    const eYear = Number(end_year);
    const cleanSemester = String(semester || '1st Semester').trim();

    if (!Number.isInteger(sYear) || sYear < 2000 || sYear > 2100) {
        errors.push('Start year must be a valid year between 2000 and 2100.');
    }
    if (!Number.isInteger(eYear) || eYear !== sYear + 1) {
        errors.push('End year must be exactly Start Year + 1 (e.g., 2026–2027).');
    }
    if (!VALID_SEMESTERS.includes(cleanSemester)) {
        errors.push(`Semester must be one of: ${VALID_SEMESTERS.join(', ')}.`);
    }

    const effStart = start_date ? String(start_date).slice(0, 10) : `${sYear}-08-01`;
    const effEnd = end_date ? String(end_date).slice(0, 10) : `${eYear}-05-31`;
    const startObj = new Date(`${effStart}T00:00:00Z`);
    const endObj = new Date(`${effEnd}T00:00:00Z`);

    if (Number.isNaN(startObj.getTime()) || Number.isNaN(endObj.getTime())) {
        errors.push('Start date and end date must be valid dates (YYYY-MM-DD).');
    } else if (startObj >= endObj) {
        errors.push('Start date must be strictly earlier than end date.');
    } else {
        const startDateYear = startObj.getUTCFullYear();
        const endDateYear = endObj.getUTCFullYear();
        if (startDateYear < sYear - 1 || startDateYear > eYear || endDateYear < sYear || endDateYear > eYear + 1) {
            errors.push(`Date range (${effStart} to ${effEnd}) must fall within the ${sYear}–${eYear} academic cycle.`);
        }
    }

    const normalizedStatus = status ? normalizeSchoolYearStatus(status, false) : 'Upcoming';
    if (!VALID_STATUSES.includes(normalizedStatus)) {
        errors.push(`Status must be one of: ${VALID_STATUSES.join(', ')}.`);
    }

    return {
        valid: errors.length === 0,
        errors,
        normalized: {
            start_year: sYear,
            end_year: eYear,
            semester: cleanSemester,
            start_date: effStart,
            end_date: effEnd,
            status: normalizedStatus
        }
    };
}

/**
 * Checks for duplicate (start_year, end_year, semester) or overlapping date ranges
 * across different academic years.
 */
async function checkSchoolYearConflicts(db, { start_year, end_year, semester, start_date, end_date, excludeId = null }) {
    const dupRes = await db.query(
        `SELECT academic_year_id, start_year, end_year, semester, is_active, status
         FROM academic_years
         WHERE start_year = $1
           AND end_year = $2
           AND LOWER(semester) = LOWER($3)
           AND ($4::int IS NULL OR academic_year_id != $4)
         LIMIT 1`,
        [start_year, end_year, semester, excludeId]
    );
    if (dupRes.rowCount > 0) {
        return {
            conflictType: 'duplicate',
            existing: dupRes.rows[0],
            message: `School Year ${start_year}–${end_year} (${semester}) already exists.`
        };
    }

    const overlapRes = await db.query(
        `SELECT academic_year_id, start_year, end_year, semester, start_date, end_date, status
         FROM academic_years
         WHERE ($1::int IS NULL OR academic_year_id != $1)
           AND start_date IS NOT NULL
           AND end_date IS NOT NULL
           AND NOT (start_year = $2 AND end_year = $3)
           AND start_date <= $5::date
           AND end_date >= $4::date
         LIMIT 1`,
        [excludeId, start_year, end_year, start_date, end_date]
    );
    if (overlapRes.rowCount > 0) {
        const row = overlapRes.rows[0];
        return {
            conflictType: 'overlap',
            existing: row,
            message: `Date range (${start_date} to ${end_date}) overlaps with existing School Year ${row.start_year}–${row.end_year} (${row.semester}: ${String(row.start_date).slice(0, 10)} to ${String(row.end_date).slice(0, 10)}).`
        };
    }

    return null;
}

module.exports = {
    VALID_SEMESTERS,
    VALID_STATUSES,
    ensureSchoolYearSchema,
    getActiveAcademicYear,
    getActiveAcademicYearId,
    normalizeSchoolYearStatus,
    formatSchoolYearName,
    formatSchoolYearLabel,
    validateSchoolYearInput,
    checkSchoolYearConflicts
};
