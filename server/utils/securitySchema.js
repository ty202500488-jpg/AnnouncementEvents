/**
 * Idempotent non-destructive security schema migrations for authentication,
 * OTP attempt tracking, cooldown enforcement, account lockouts, and JWT revocation.
 */
let securitySchemaPromise = null;

function ensureSecuritySchema(pool) {
    if (!securitySchemaPromise) {
        securitySchemaPromise = (async () => {
            await pool.query(`
                ALTER TABLE users
                    ADD COLUMN IF NOT EXISTS token_version INTEGER DEFAULT 1 NOT NULL,
                    ADD COLUMN IF NOT EXISTS failed_login_attempts SMALLINT DEFAULT 0 NOT NULL,
                    ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
            `);

            await pool.query(`
                ALTER TABLE pending_registrations
                    ADD COLUMN IF NOT EXISTS otp_attempts SMALLINT DEFAULT 0 NOT NULL,
                    ADD COLUMN IF NOT EXISTS last_sent_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
                    ADD COLUMN IF NOT EXISTS student_id_back_image BYTEA,
                    ADD COLUMN IF NOT EXISTS student_id_back_mime_type VARCHAR(100);
            `);

            await pool.query(`
                ALTER TABLE student_profiles
                    ADD COLUMN IF NOT EXISTS student_id_back_image BYTEA,
                    ADD COLUMN IF NOT EXISTS student_id_back_mime_type VARCHAR(100),
                    ADD COLUMN IF NOT EXISTS verified_academic_year_id INTEGER REFERENCES academic_years(academic_year_id) ON DELETE SET NULL;
            `);

            // Backfill existing already-verified profiles to the current active school year once
            // so only subsequent school year changes trigger re-verification on sign-in.
            await pool.query(`
                UPDATE student_profiles
                SET verified_academic_year_id = (
                    SELECT academic_year_id
                    FROM academic_years
                    WHERE is_active = TRUE
                    ORDER BY academic_year_id DESC
                    LIMIT 1
                )
                WHERE LOWER(COALESCE(verification_status, '')) = 'verified'
                  AND verified_academic_year_id IS NULL
                  AND EXISTS (SELECT 1 FROM academic_years WHERE is_active = TRUE);
            `);

            await pool.query(`
                ALTER TABLE auth_tokens
                    ADD COLUMN IF NOT EXISTS otp_attempts SMALLINT DEFAULT 0 NOT NULL,
                    ADD COLUMN IF NOT EXISTS last_sent_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL;
            `);

            await pool.query(`
                DO $$
                BEGIN
                    IF EXISTS (
                        SELECT 1 FROM pg_constraint WHERE conname = 'auth_tokens_token_type_check'
                    ) THEN
                        ALTER TABLE auth_tokens DROP CONSTRAINT auth_tokens_token_type_check;
                    END IF;
                    ALTER TABLE auth_tokens
                        ADD CONSTRAINT auth_tokens_token_type_check
                        CHECK (token_type IN ('email_verification', 'email_verification_otp', 'password_reset', 'revoked_jwt'));
                EXCEPTION
                    WHEN duplicate_object THEN NULL;
                END $$;
            `);

            await pool.query(`
                CREATE INDEX IF NOT EXISTS idx_auth_tokens_lookup
                    ON auth_tokens (token_hash, token_type, expires_at);
            `);
        })().catch((err) => {
            securitySchemaPromise = null;
            throw err;
        });
    }
    return securitySchemaPromise;
}

module.exports = {
    ensureSecuritySchema
};
