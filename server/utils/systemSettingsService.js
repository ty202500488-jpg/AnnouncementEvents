const pool = require('../db');

const VALID_CATEGORIES = [
    'general',
    'academic_year',
    'university',
    'content',
    'users',
    'notifications',
    'security',
    'data'
];

const ALLOWED_IMAGE_DATA_URL_REGEX = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;
const MAX_LOGO_BASE64_BYTES = 2 * 1024 * 1024; // 2 MB

const SETTINGS_SCHEMA = {
    // ---------------- GENERAL ----------------
    system_name: {
        category: 'general',
        type: 'string',
        default: 'WMSU Campus Announcements & Events System',
        description: 'Official display name of the campus portal.',
        public: true,
        validate: (v) => typeof v === 'string' && v.trim().length >= 3 && v.trim().length <= 150
            ? { valid: true, value: v.trim() }
            : { valid: false, message: 'System name must be between 3 and 150 characters.' }
    },
    system_abbreviation: {
        category: 'general',
        type: 'string',
        default: 'CRIMSON',
        description: 'Short portal abbreviation displayed in headers and badges.',
        public: true,
        validate: (v) => typeof v === 'string' && v.trim().length >= 2 && v.trim().length <= 24
            ? { valid: true, value: v.trim() }
            : { valid: false, message: 'System abbreviation must be between 2 and 24 characters.' }
    },
    system_description: {
        category: 'general',
        type: 'string',
        default: 'Official announcements and event management portal for Western Mindanao State University.',
        description: 'Short overview of the platform purpose.',
        public: true,
        validate: (v) => typeof v === 'string' && v.trim().length <= 500
            ? { valid: true, value: v.trim() }
            : { valid: false, message: 'System description must be at most 500 characters.' }
    },
    default_language: {
        category: 'general',
        type: 'string',
        default: 'en',
        description: 'Default interface language.',
        public: true,
        validate: (v) => ['en', 'fil'].includes(String(v || '').trim())
            ? { valid: true, value: String(v).trim() }
            : { valid: false, message: 'Default language must be "en" or "fil".' }
    },
    default_timezone: {
        category: 'general',
        type: 'string',
        default: 'Asia/Manila',
        description: 'Default system timezone for schedules and timestamps.',
        public: true,
        validate: (v) => ['Asia/Manila', 'UTC', 'Asia/Singapore', 'Asia/Tokyo'].includes(String(v || '').trim())
            ? { valid: true, value: String(v).trim() }
            : { valid: false, message: 'Unsupported timezone selected.' }
    },
    date_format: {
        category: 'general',
        type: 'string',
        default: 'YYYY-MM-DD',
        description: 'Standard date display format across dashboards.',
        public: true,
        validate: (v) => ['YYYY-MM-DD', 'MM/DD/YYYY', 'DD/MM/YYYY', 'MMM DD, YYYY'].includes(String(v || '').trim())
            ? { valid: true, value: String(v).trim() }
            : { valid: false, message: 'Unsupported date format selected.' }
    },
    time_format: {
        category: 'general',
        type: 'string',
        default: '12h',
        description: 'Preferred time format (12-hour or 24-hour).',
        public: true,
        validate: (v) => ['12h', '24h'].includes(String(v || '').trim())
            ? { valid: true, value: String(v).trim() }
            : { valid: false, message: 'Time format must be "12h" or "24h".' }
    },
    maintenance_mode: {
        category: 'general',
        type: 'boolean',
        default: false,
        description: 'Restrict non-administrator access during system maintenance.',
        public: true,
        sensitive: true
    },
    maintenance_message: {
        category: 'general',
        type: 'string',
        default: 'The WMSU Campus Announcements & Events Portal is currently undergoing scheduled maintenance. Please check back shortly.',
        description: 'Message displayed to students and staff while Maintenance Mode is active.',
        public: true,
        validate: (v) => typeof v === 'string' && v.trim().length <= 600
            ? { valid: true, value: v.trim() }
            : { valid: false, message: 'Maintenance message must be at most 600 characters.' }
    },
    display_system_announcements: {
        category: 'general',
        type: 'boolean',
        default: true,
        description: 'Display official system-wide announcements and banners across portals.',
        public: true
    },

    // ---------------- UNIVERSITY INFORMATION ----------------
    university_name: {
        category: 'university',
        type: 'string',
        default: 'Western Mindanao State University',
        description: 'Official name of the university.',
        public: true,
        validate: (v) => typeof v === 'string' && v.trim().length >= 3 && v.trim().length <= 180
            ? { valid: true, value: v.trim() }
            : { valid: false, message: 'University name must be between 3 and 180 characters.' }
    },
    university_logo: {
        category: 'university',
        type: 'string',
        default: '',
        description: 'Official university seal or logo image (PNG, JPG, WEBP, SVG up to 2 MB).',
        public: true,
        validate: validateLogoDataUrl
    },
    university_address: {
        category: 'university',
        type: 'string',
        default: '',
        description: 'Official campus mailing address.',
        public: true,
        validate: (v) => typeof v === 'string' && v.trim().length <= 300
            ? { valid: true, value: v.trim() }
            : { valid: false, message: 'University address must be at most 300 characters.' }
    },
    official_website: {
        category: 'university',
        type: 'string',
        default: '',
        description: 'Official university website URL.',
        public: true,
        validate: (v) => {
            const s = String(v || '').trim();
            if (!s) return { valid: true, value: '' };
            if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(s) && s.length <= 250) {
                return { valid: true, value: s };
            }
            return { valid: false, message: 'Official website must be a valid http:// or https:// URL.' };
        }
    },
    official_contact_email: {
        category: 'university',
        type: 'string',
        default: '',
        description: 'Official university or MISTO contact email address.',
        public: true,
        validate: (v) => {
            const s = String(v || '').trim();
            if (!s) return { valid: true, value: '' };
            if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 150) {
                return { valid: true, value: s };
            }
            return { valid: false, message: 'Enter a valid official contact email address.' };
        }
    },
    university_description: {
        category: 'university',
        type: 'string',
        default: '',
        description: 'Brief institutional overview shown in portal information areas.',
        public: true,
        validate: (v) => typeof v === 'string' && v.trim().length <= 1000
            ? { valid: true, value: v.trim() }
            : { valid: false, message: 'University description must be at most 1000 characters.' }
    },
    platform_logo: {
        category: 'university',
        type: 'string',
        default: '',
        description: 'Custom platform header logo (PNG, JPG, WEBP, SVG up to 2 MB).',
        public: true,
        validate: validateLogoDataUrl
    },
    platform_footer_text: {
        category: 'university',
        type: 'string',
        default: 'Western Mindanao State University — Campus Announcements & Events Management System',
        description: 'Official footer text displayed across the application.',
        public: true,
        validate: (v) => typeof v === 'string' && v.trim().length <= 250
            ? { valid: true, value: v.trim() }
            : { valid: false, message: 'Platform footer text must be at most 250 characters.' }
    },
    official_branding_tagline: {
        category: 'university',
        type: 'string',
        default: 'Official Campus Announcements & Events Portal',
        description: 'Secondary branding subtitle displayed on login and public pages.',
        public: true,
        validate: (v) => typeof v === 'string' && v.trim().length <= 160
            ? { valid: true, value: v.trim() }
            : { valid: false, message: 'Branding tagline must be at most 160 characters.' }
    },

    // ---------------- CONTENT & APPROVAL POLICIES ----------------
    // A. Announcement Policies
    require_approval_public_announcements: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Require MISTO administrator approval before public announcements are published.',
        sensitive: true
    },
    require_approval_campus_wide: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Require MISTO administrator approval for university-wide spotlight announcements.',
        sensitive: true
    },
    permitted_announcement_audiences: {
        category: 'content',
        type: 'json',
        default: ['Public', 'Followers', 'Private'],
        description: 'Allowed audience visibility options for page announcements.',
        validate: (v) => {
            const allowed = ['Public', 'Followers', 'Private'];
            if (!Array.isArray(v) || v.length === 0) {
                return { valid: false, message: 'At least one announcement audience must be permitted.' };
            }
            const normalized = [...new Set(v.map((x) => String(x || '').trim()))].filter((x) => allowed.includes(x));
            if (normalized.length === 0) {
                return { valid: false, message: 'Permitted audiences must be chosen from Public, Followers, Private.' };
            }
            return { valid: true, value: normalized };
        }
    },
    allow_staff_edit_announcements: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Allow authorized page staff to edit announcements belonging to their assigned page.'
    },
    allow_staff_delete_announcements: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Allow authorized page staff to delete announcements belonging to their assigned page.'
    },
    enable_pinned_posts: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Allow authorized page managers and administrators to pin posts.'
    },
    enable_admin_moderation: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Enable administrator moderation queue and review controls for campus content.',
        sensitive: true
    },
    default_announcement_category: {
        category: 'content',
        type: 'string',
        default: 'General',
        description: 'Default category preselected when creating announcements.',
        validate: (v) => typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 80
            ? { valid: true, value: v.trim() }
            : { valid: false, message: 'Default announcement category is required.' }
    },
    default_expiration_days: {
        category: 'content',
        type: 'number',
        default: 14,
        description: 'Default number of days before standard announcements expire.',
        min: 1,
        max: 365
    },
    max_pinned_announcements: {
        category: 'content',
        type: 'number',
        default: 5,
        description: 'Maximum number of pinned announcements permitted.',
        min: 1,
        max: 20
    },
    allow_urgent_announcements: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Allow urgent/high-priority announcement flagging.'
    },

    // B. Event Policies
    enable_event_registration_default: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Enable student and staff event registration across the platform.'
    },
    enable_qr_attendance: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Enable dynamic QR code check-in attendance sessions for events.'
    },
    require_approval_events: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Require MISTO administrator approval before campus events are published.',
        sensitive: true
    },
    allow_staff_manage_events: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Allow authorized page staff to create and update events for their assigned page.'
    },
    allow_staff_correct_attendance: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Allow authorized page staff to manually correct attendance statuses with audit logging.'
    },
    auto_mark_absent_on_session_close: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Automatically mark eligible unrecorded attendees as Absent when an attendance session closes.'
    },
    qr_refresh_interval_seconds: {
        category: 'content',
        type: 'number',
        default: 30,
        description: 'Dynamic QR code refresh interval in seconds (default 30s).',
        min: 15,
        max: 120
    },
    allow_event_cancellation_with_reason: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Allow event cancellation with a mandatory documented reason.'
    },
    default_event_visibility: {
        category: 'content',
        type: 'string',
        default: 'campus-only',
        description: 'Default audience visibility for newly created events.',
        validate: (v) => ['campus-only', 'public', 'college-only'].includes(String(v || '').trim())
            ? { valid: true, value: String(v).trim() }
            : { valid: false, message: 'Invalid default event visibility.' }
    },
    default_registration_capacity: {
        category: 'content',
        type: 'number',
        default: 100,
        description: 'Default maximum participant slots for new events (0 = unlimited).',
        min: 0,
        max: 50000
    },
    registration_closing_lead_hours: {
        category: 'content',
        type: 'number',
        default: 2,
        description: 'Default hours before event start when registration closes.',
        min: 0,
        max: 168
    },

    // C. Page Policies
    require_admin_validation_pages: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Require MISTO administrator approval before newly created pages become active.',
        sensitive: true
    },
    allow_page_suspension: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Allow administrators to suspend pages with a recorded reason.'
    },
    allow_page_archiving: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Allow administrators to archive pages while preserving historical posts and records.'
    },
    enable_ownership_transfer_requests: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Allow authorized page owners/staff to submit page ownership transfer requests for MISTO review.'
    },
    require_reason_page_moderation: {
        category: 'content',
        type: 'boolean',
        default: true,
        description: 'Require a documented reason when suspending or archiving a page.'
    },
    page_creation_permission: {
        category: 'content',
        type: 'string',
        default: 'verified_staff',
        description: 'Who can submit requests to create official campus pages.',
        validate: (v) => ['admin_only', 'verified_staff'].includes(String(v || '').trim())
            ? { valid: true, value: String(v).trim() }
            : { valid: false, message: 'Page creation permission must be "admin_only" or "verified_staff".' }
    },

    // ---------------- USER & ACCESS MANAGEMENT ----------------
    registration_open: {
        category: 'users',
        type: 'boolean',
        default: true,
        description: 'Allow new WMSU student account registrations.',
        public: true,
        sensitive: true
    },
    require_student_id_cor_verification: {
        category: 'users',
        type: 'boolean',
        default: true,
        description: 'Require MISTO verification of Student ID and Certificate of Registration (COR) before login.',
        public: true,
        sensitive: true
    },
    require_wmsu_email: {
        category: 'users',
        type: 'boolean',
        default: true,
        description: 'Restrict new registrations to official WMSU institutional email addresses.',
        public: true,
        sensitive: true
    },
    permitted_email_domain: {
        category: 'users',
        type: 'string',
        default: 'wmsu.edu.ph',
        description: 'Institutional email domain enforced when WMSU email restriction is enabled.',
        public: true,
        validate: (v) => {
            const s = String(v || '').trim().toLowerCase().replace(/^@/, '');
            if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(s) && s.length <= 100) {
                return { valid: true, value: s };
            }
            return { valid: false, message: 'Enter a valid domain name (e.g., wmsu.edu.ph).' };
        }
    },
    require_email_activation: {
        category: 'users',
        type: 'boolean',
        default: true,
        description: 'Require email OTP confirmation before activating newly registered accounts.',
        sensitive: true
    },
    allow_admin_account_suspension: {
        category: 'users',
        type: 'boolean',
        default: true,
        description: 'Allow MISTO administrators to suspend user accounts and immediately invalidate active sessions.'
    },
    pending_verification_expire_days: {
        category: 'users',
        type: 'number',
        default: 7,
        description: 'Days before unreviewed pending student verification requests are flagged as overdue.',
        min: 1,
        max: 90
    },

    // ---------------- NOTIFICATION SETTINGS ----------------
    enable_in_app_notifications: {
        category: 'notifications',
        type: 'boolean',
        default: true,
        description: 'Master toggle for real-time in-app notifications.'
    },
    notify_new_registration: {
        category: 'notifications',
        type: 'boolean',
        default: true,
        description: 'Notify administrators when new student accounts are registered.'
    },
    notify_student_verification: {
        category: 'notifications',
        type: 'boolean',
        default: true,
        description: 'Notify administrators and students about COR & Student ID verification updates.'
    },
    notify_pending_approval: {
        category: 'notifications',
        type: 'boolean',
        default: true,
        description: 'Notify administrators when announcements or events require approval.'
    },
    notify_approval_decision: {
        category: 'notifications',
        type: 'boolean',
        default: true,
        description: 'Notify staff authors when their announcements or events are approved or rejected.'
    },
    notify_page_validation: {
        category: 'notifications',
        type: 'boolean',
        default: true,
        description: 'Notify administrators when new campus pages are submitted for validation.'
    },
    notify_ownership_transfer: {
        category: 'notifications',
        type: 'boolean',
        default: true,
        description: 'Notify administrators and page staff about page ownership transfer requests.'
    },
    notify_event_registration: {
        category: 'notifications',
        type: 'boolean',
        default: true,
        description: 'Send in-app confirmation notifications for event registrations.'
    },
    notify_event_cancellation: {
        category: 'notifications',
        type: 'boolean',
        default: true,
        description: 'Notify registered attendees when an event is cancelled or rescheduled.'
    },
    notify_university_announcements: {
        category: 'notifications',
        type: 'boolean',
        default: true,
        description: 'Broadcast important university-wide announcements to campus users.'
    },
    enable_email_notifications: {
        category: 'notifications',
        type: 'boolean',
        default: false,
        description: 'Enable transactional email notifications via configured server SMTP.'
    },
    email_sender_name: {
        category: 'notifications',
        type: 'string',
        default: 'CRIMSON — WMSU',
        description: 'Display name used in outgoing system emails.',
        validate: (v) => typeof v === 'string' && v.trim().length >= 2 && v.trim().length <= 100
            ? { valid: true, value: v.trim() }
            : { valid: false, message: 'Sender display name must be between 2 and 100 characters.' }
    },
    email_template_footer: {
        category: 'notifications',
        type: 'string',
        default: 'Western Mindanao State University. Automated System Notification — Please do not reply.',
        description: 'Footer notice included in outgoing system email templates.',
        validate: (v) => typeof v === 'string' && v.trim().length <= 300
            ? { valid: true, value: v.trim() }
            : { valid: false, message: 'Email footer must be at most 300 characters.' }
    },
    email_notify_verification: {
        category: 'notifications',
        type: 'boolean',
        default: true,
        description: 'Send email updates when student verification status changes.'
    },
    email_notify_approval_decision: {
        category: 'notifications',
        type: 'boolean',
        default: true,
        description: 'Send email updates when submitted posts or pages are approved or rejected.'
    },
    email_notify_event_updates: {
        category: 'notifications',
        type: 'boolean',
        default: false,
        description: 'Send email alerts for major event updates or cancellations.'
    },

    // ---------------- SECURITY SETTINGS ----------------
    min_password_length: {
        category: 'security',
        type: 'number',
        default: 8,
        description: 'Minimum required password length for new passwords (8–64 characters).',
        min: 8,
        max: 64,
        sensitive: true
    },
    max_login_attempts: {
        category: 'security',
        type: 'number',
        default: 5,
        description: 'Maximum consecutive failed logins before temporary account lockout.',
        min: 3,
        max: 20,
        sensitive: true
    },
    lockout_duration_minutes: {
        category: 'security',
        type: 'number',
        default: 15,
        description: 'Duration in minutes that an account remains locked after exceeding max login attempts.',
        min: 1,
        max: 240,
        sensitive: true
    },
    session_timeout_minutes: {
        category: 'security',
        type: 'number',
        default: 30,
        description: 'Session expiration window in minutes for issued authentication tokens.',
        min: 5,
        max: 480,
        sensitive: true
    },
    enable_rate_limiting: {
        category: 'security',
        type: 'boolean',
        default: true,
        description: 'Enforce API rate limiting on authentication and registration endpoints.',
        sensitive: true
    },
    enforce_strong_admin_auth: {
        category: 'security',
        type: 'boolean',
        default: true,
        description: 'Require strong password complexity and strict session tracking for Administrator accounts.',
        sensitive: true
    },

    // ---------------- DATA MANAGEMENT ----------------
    retention_audit_logs_days: {
        category: 'data',
        type: 'number',
        default: 365,
        description: 'Recommended retention review threshold (in days) for audit logs.',
        min: 90,
        max: 3650
    },
    retention_archived_posts_days: {
        category: 'data',
        type: 'number',
        default: 1095,
        description: 'Recommended retention review threshold (in days) for archived announcements and events.',
        min: 365,
        max: 3650
    },
    retention_notifications_days: {
        category: 'data',
        type: 'number',
        default: 180,
        description: 'Recommended retention review threshold (in days) for read/archived notifications.',
        min: 30,
        max: 1095
    },
    backup_include_audit_logs: {
        category: 'data',
        type: 'boolean',
        default: true,
        description: 'Include audit log history when generating manual database snapshots.'
    }
};

function validateLogoDataUrl(value) {
    if (value === null || value === undefined || value === '') {
        return { valid: true, value: '' };
    }
    if (typeof value !== 'string') {
        return { valid: false, message: 'Logo must be a valid image data URL.' };
    }
    const trimmed = value.trim();
    if (!trimmed) return { valid: true, value: '' };
    if (!ALLOWED_IMAGE_DATA_URL_REGEX.test(trimmed)) {
        return { valid: false, message: 'Invalid image format. Allowed formats: PNG, JPG, WEBP, or SVG.' };
    }
    const base64Part = trimmed.split(',')[1] || '';
    const approxBytes = Math.floor((base64Part.length * 3) / 4);
    if (approxBytes > MAX_LOGO_BASE64_BYTES) {
        return { valid: false, message: 'Logo image exceeds the 2 MB file size limit.' };
    }
    return { valid: true, value: trimmed };
}

const DEFAULT_SETTINGS = Object.freeze(
    Object.fromEntries(Object.entries(SETTINGS_SCHEMA).map(([k, def]) => [k, def.default]))
);

const SENSITIVE_SETTING_KEYS = new Set(
    Object.entries(SETTINGS_SCHEMA)
        .filter(([, def]) => Boolean(def.sensitive))
        .map(([k]) => k)
);

const FORBIDDEN_CREDENTIAL_KEY_REGEX = /(password|secret|smtp_pass|api_key|private_key|token_secret|jwt_secret)/i;

function coerceAndValidateSetting(key, rawValue) {
    if (FORBIDDEN_CREDENTIAL_KEY_REGEX.test(String(key)) && key !== 'min_password_length') {
        return { valid: false, message: `Setting key "${key}" is prohibited for security reasons.` };
    }
    const def = SETTINGS_SCHEMA[key];
    if (!def) {
        return { valid: false, message: `Unknown setting key "${key}".` };
    }

    if (typeof def.validate === 'function') {
        return def.validate(rawValue);
    }

    if (def.type === 'boolean') {
        if (typeof rawValue === 'boolean') return { valid: true, value: rawValue };
        if (rawValue === 'true' || rawValue === 1 || rawValue === '1') return { valid: true, value: true };
        if (rawValue === 'false' || rawValue === 0 || rawValue === '0') return { valid: true, value: false };
        return { valid: false, message: `${key} must be a boolean value.` };
    }

    if (def.type === 'number') {
        const num = Number(rawValue);
        if (!Number.isFinite(num) || !Number.isInteger(num)) {
            return { valid: false, message: `${key} must be a whole number.` };
        }
        if (def.min !== undefined && num < def.min) {
            return { valid: false, message: `${key} must be at least ${def.min}.` };
        }
        if (def.max !== undefined && num > def.max) {
            return { valid: false, message: `${key} must be at most ${def.max}.` };
        }
        return { valid: true, value: num };
    }

    if (def.type === 'string') {
        if (typeof rawValue !== 'string') {
            return { valid: false, message: `${key} must be a string.` };
        }
        return { valid: true, value: rawValue.trim() };
    }

    return { valid: true, value: rawValue };
}

// Short-lived cache for runtime lookups (invalidated on every update)
let cachedSettings = null;
let cachedAtMs = 0;
const CACHE_TTL_MS = 5000;

function invalidateSettingsCache() {
    cachedSettings = null;
    cachedAtMs = 0;
}

let schemaEnsuredPromise = null;
function ensureSystemSettingsSchema(db = pool) {
    if (schemaEnsuredPromise) return schemaEnsuredPromise;
    schemaEnsuredPromise = (async () => {
        await db.query(`
            ALTER TABLE system_settings
                ADD COLUMN IF NOT EXISTS setting_type VARCHAR(20) DEFAULT 'string' NOT NULL,
                ADD COLUMN IF NOT EXISTS description TEXT,
                ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL;
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS system_backups (
                backup_id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                filename VARCHAR(255) NOT NULL UNIQUE,
                backup_type VARCHAR(30) DEFAULT 'manual' NOT NULL
                    CHECK (backup_type IN ('manual', 'pre_restore', 'scheduled')),
                format VARCHAR(20) DEFAULT 'json' NOT NULL
                    CHECK (format IN ('json', 'sql')),
                status VARCHAR(20) DEFAULT 'completed' NOT NULL
                    CHECK (status IN ('in_progress', 'completed', 'failed', 'restored')),
                file_size_bytes BIGINT DEFAULT 0 NOT NULL,
                sha256_hash VARCHAR(64),
                record_counts JSONB DEFAULT '{}'::jsonb NOT NULL,
                storage_path TEXT NOT NULL,
                notes TEXT,
                created_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
                created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
                restored_at TIMESTAMPTZ,
                restored_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL
            );
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS user_sessions (
                session_id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
                token_hash VARCHAR(64) NOT NULL UNIQUE,
                ip_address VARCHAR(64),
                user_agent TEXT,
                created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
                last_active_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
                expires_at TIMESTAMPTZ NOT NULL,
                revoked_at TIMESTAMPTZ,
                revoked_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL
            );
        `);
    })().catch((err) => {
        schemaEnsuredPromise = null;
        throw err;
    });
    return schemaEnsuredPromise;
}

function parseStoredValue(key, rawValue) {
    const def = SETTINGS_SCHEMA[key];
    if (!def) return rawValue;
    if (rawValue === null || rawValue === undefined) return def.default;
    if (def.type === 'boolean') {
        if (typeof rawValue === 'boolean') return rawValue;
        if (typeof rawValue === 'string') return rawValue.trim().toLowerCase() === 'true' || rawValue.trim() === '1';
        return Boolean(rawValue);
    }
    if (def.type === 'number') {
        const n = Number(rawValue);
        return Number.isFinite(n) ? n : def.default;
    }
    return rawValue;
}

/**
 * Load all system settings merged with defaults.
 * Uses short-TTL cache when called with default pool unless bypassCache=true.
 */
async function getAllSettings(db = pool, { bypassCache = false } = {}) {
    const isDefaultPool = db === pool;
    if (isDefaultPool && !bypassCache && cachedSettings && Date.now() - cachedAtMs < CACHE_TTL_MS) {
        return { ...cachedSettings };
    }

    const merged = { ...DEFAULT_SETTINGS };
    try {
        const res = await db.query(`SELECT setting_key, setting_value FROM system_settings`);
        for (const row of res?.rows || []) {
            if (row.setting_key in SETTINGS_SCHEMA) {
                merged[row.setting_key] = parseStoredValue(row.setting_key, row.setting_value);
            }
        }
        if (isDefaultPool) {
            cachedSettings = { ...merged };
            cachedAtMs = Date.now();
        }
    } catch (_) {
        // Gracefully return defaults if DB is mocked or unavailable during unit tests
    }
    return merged;
}

/**
 * Retrieve a single setting value with safe default fallback.
 */
async function getSetting(key, db = pool) {
    const all = await getAllSettings(db);
    if (key in all) return all[key];
    return SETTINGS_SCHEMA[key]?.default;
}

/**
 * Extract only the public-safe subset of settings for unauthenticated / student / staff clients.
 */
async function getPublicSystemConfig(db = pool) {
    const all = await getAllSettings(db);
    const pub = {};
    for (const [key, def] of Object.entries(SETTINGS_SCHEMA)) {
        if (def.public) {
            pub[key] = all[key];
        }
    }

    pub.active_academic_year = null;
    try {
        const ayRes = await db.query(
            `SELECT academic_year_id AS id, start_year, end_year, semester
             FROM academic_years
             WHERE is_active = TRUE
             ORDER BY academic_year_id DESC
             LIMIT 1`
        );
        const row = ayRes?.rows?.[0];
        if (row && row.start_year && row.end_year) {
            pub.active_academic_year = {
                id: row.id,
                start_year: row.start_year,
                end_year: row.end_year,
                semester: row.semester || null,
                label: `SY ${row.start_year}–${row.end_year}`
            };
        }
    } catch (_) {
        // Gracefully leave active_academic_year as null if unavailable
    }

    return pub;
}

/**
 * Get keys belonging to a specific category (plus cross-referenced keys like registration_open / require_wmsu_email).
 */
function getKeysForCategory(category) {
    const cat = String(category || '').trim().toLowerCase();
    const keys = Object.entries(SETTINGS_SCHEMA)
        .filter(([, def]) => def.category === cat)
        .map(([k]) => k);

    // Cross-exposed keys so administrators can toggle them in natural sections without duplicating storage
    if (cat === 'general' && !keys.includes('registration_open')) {
        keys.push('registration_open');
    }
    if (cat === 'security' && !keys.includes('require_wmsu_email')) {
        keys.push('require_wmsu_email');
    }
    return keys;
}

/**
 * Validate a partial or full settings payload (optionally scoped to a category).
 */
function validateSettingsPayload(incoming, category = null) {
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
        return { valid: false, errors: { _form: 'Settings payload must be a JSON object.' }, sanitized: {} };
    }

    const allowedKeys = category ? new Set(getKeysForCategory(category)) : null;
    const errors = {};
    const sanitized = {};

    for (const [key, rawValue] of Object.entries(incoming)) {
        if (FORBIDDEN_CREDENTIAL_KEY_REGEX.test(key) && key !== 'min_password_length') {
            errors[key] = 'Storing credentials or secrets in system settings is strictly prohibited.';
            continue;
        }
        if (!(key in SETTINGS_SCHEMA)) {
            continue; // Ignore unknown UI metadata fields safely
        }
        if (allowedKeys && !allowedKeys.has(key)) {
            errors[key] = `Setting "${key}" does not belong to category "${category}".`;
            continue;
        }
        const check = coerceAndValidateSetting(key, rawValue);
        if (!check.valid) {
            errors[key] = check.message;
        } else {
            sanitized[key] = check.value;
        }
    }

    return {
        valid: Object.keys(errors).length === 0,
        errors,
        sanitized
    };
}

/**
 * Summarize a setting value safely for audit logs (truncate large base64 logos).
 */
function formatValueForAudit(key, val) {
    if (typeof val === 'string' && val.startsWith('data:image/')) {
        return `[image data URL, ${val.length} chars]`;
    }
    return val;
}

module.exports = {
    VALID_CATEGORIES,
    SETTINGS_SCHEMA,
    DEFAULT_SETTINGS,
    SENSITIVE_SETTING_KEYS,
    ensureSystemSettingsSchema,
    invalidateSettingsCache,
    getAllSettings,
    getSetting,
    getPublicSystemConfig,
    getKeysForCategory,
    coerceAndValidateSetting,
    validateSettingsPayload,
    formatValueForAudit
};
