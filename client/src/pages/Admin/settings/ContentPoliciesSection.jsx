import React from 'react';
import { useNavigate } from 'react-router-dom';

const AUDIENCE_OPTIONS = [
  { id: 'Public', label: 'Public', desc: 'Visible across campus feeds (subject to approval rules).' },
  { id: 'Followers', label: 'Followers', desc: 'Visible to students and staff following the page.' },
  { id: 'Private', label: 'Private', desc: 'Restricted internal visibility for page managers.' },
];

const ContentPoliciesSection = ({
  settings,
  errors,
  categories = [],
  onChange,
  onOpenTaxonomy,
}) => {
  const navigate = useNavigate();

  const currentAudiences = Array.isArray(settings.permitted_announcement_audiences)
    ? settings.permitted_announcement_audiences
    : ['Public', 'Followers', 'Private'];

  const toggleAudience = (audienceId) => {
    const exists = currentAudiences.includes(audienceId);
    if (exists && currentAudiences.length === 1) {
      return; // Always keep at least one audience enabled
    }
    const next = exists
      ? currentAudiences.filter((a) => a !== audienceId)
      : [...currentAudiences, audienceId];
    onChange('permitted_announcement_audiences', next);
  };

  return (
    <div className="settings-section-stack">
      {/* A. ANNOUNCEMENT POLICIES */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-bullhorn" />
          </div>
          <div style={{ flex: 1 }}>
            <h3>A. Announcement Policies</h3>
            <p>
              Govern official announcement approvals, permitted audiences, moderation controls, and
              pinning rules. Audience changes never bypass required administrator approval.
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary-outline"
            onClick={() => navigate('/admin/post-approval')}
          >
            <i className="fa-solid fa-file-circle-check" /> Approval Queue
          </button>
        </div>

        <div className="settings-toggle-list">
          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Require Administrator Approval for Public Announcements</strong>
              <p>Public announcements submitted by staff enter the MISTO approval queue before publishing.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.require_approval_public_announcements)}
              onChange={(e) => onChange('require_approval_public_announcements', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Require Administrator Approval for University-Wide Announcements</strong>
              <p>Mandatory MISTO review for campus-wide spotlight announcements with expiration schedules.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.require_approval_campus_wide)}
              onChange={(e) => onChange('require_approval_campus_wide', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Enable Administrator Moderation</strong>
              <p>Keep centralized moderation logging, rejection remarks, and review workflows active.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.enable_admin_moderation)}
              onChange={(e) => onChange('enable_admin_moderation', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Allow Authorized Staff to Edit Their Announcements</strong>
              <p>Enforced on the backend for assigned page managers editing announcements.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.allow_staff_edit_announcements)}
              onChange={(e) => onChange('allow_staff_edit_announcements', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Allow Authorized Staff to Delete Their Announcements</strong>
              <p>Enforced on the backend for assigned page managers deleting announcements.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.allow_staff_delete_announcements)}
              onChange={(e) => onChange('allow_staff_delete_announcements', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Enable Pinned Posts</strong>
              <p>Allow authorized page managers and administrators to pin important posts to their page.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.enable_pinned_posts)}
              onChange={(e) => onChange('enable_pinned_posts', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Allow Urgent Announcement Flagging</strong>
              <p>Permit high-priority urgency badges on critical university advisories.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.allow_urgent_announcements)}
              onChange={(e) => onChange('allow_urgent_announcements', e.target.checked)}
            />
          </label>
        </div>

        {/* Permitted Announcement Audiences */}
        <div className="settings-subsection-block">
          <span className="settings-subsection-label">Permitted Announcement Audiences</span>
          <div className="settings-audience-grid">
            {AUDIENCE_OPTIONS.map((aud) => {
              const active = currentAudiences.includes(aud.id);
              return (
                <label
                  key={aud.id}
                  className={`settings-audience-chip ${active ? 'is-selected' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => toggleAudience(aud.id)}
                  />
                  <div>
                    <strong>{aud.label}</strong>
                    <span>{aud.desc}</span>
                  </div>
                </label>
              );
            })}
          </div>
          {errors.permitted_announcement_audiences && (
            <span className="error-text">{errors.permitted_announcement_audiences}</span>
          )}
        </div>

        <div className="settings-form-grid" style={{ marginTop: '1rem' }}>
          <div className="form-group">
            <label htmlFor="default_announcement_category">Default Announcement Category</label>
            <select
              id="default_announcement_category"
              value={settings.default_announcement_category || 'General'}
              onChange={(e) => onChange('default_announcement_category', e.target.value)}
            >
              <option value="General">General</option>
              {categories.map((cat) => (
                <option key={cat.category_id || cat.id || cat.name} value={cat.name || cat.category_name}>
                  {cat.name || cat.category_name}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="default_expiration_days">Default Expiration (Days)</label>
            <input
              id="default_expiration_days"
              type="number"
              min={1}
              max={365}
              value={settings.default_expiration_days ?? 14}
              onChange={(e) => onChange('default_expiration_days', parseInt(e.target.value, 10) || 14)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="max_pinned_announcements">Max Pinned Posts Limit</label>
            <input
              id="max_pinned_announcements"
              type="number"
              min={1}
              max={20}
              value={settings.max_pinned_announcements ?? 5}
              onChange={(e) => onChange('max_pinned_announcements', parseInt(e.target.value, 10) || 5)}
            />
          </div>
        </div>
      </div>

      {/* B. EVENT POLICIES */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-calendar-check" />
          </div>
          <div>
            <h3>B. Event &amp; Attendance Policies</h3>
            <p>
              Configure event registration, dynamic 30-second QR attendance, automatic Absent
              marking on session close, and authorized staff attendance corrections.
            </p>
          </div>
        </div>

        <div className="settings-toggle-list">
          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Enable Event Registration</strong>
              <p>Allow students and staff to register for campus events. Disabling blocks new registrations.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.enable_event_registration_default)}
              onChange={(e) => onChange('enable_event_registration_default', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Enable Dynamic QR Attendance</strong>
              <p>Allow authorized event staff to open attendance sessions with rotating QR codes.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.enable_qr_attendance)}
              onChange={(e) => onChange('enable_qr_attendance', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Require Administrator Approval Before Publishing Events</strong>
              <p>Events created by staff require MISTO review before appearing in public campus feeds.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.require_approval_events)}
              onChange={(e) => onChange('require_approval_events', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Allow Authorized Staff to Manage Their Events</strong>
              <p>Permit assigned page managers to create, update, and manage registrations for their events.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.allow_staff_manage_events)}
              onChange={(e) => onChange('allow_staff_manage_events', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Allow Authorized Staff to Correct Attendance</strong>
              <p>Permit audited manual overrides of Present / Absent / Not Marked attendance statuses.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.allow_staff_correct_attendance)}
              onChange={(e) => onChange('allow_staff_correct_attendance', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Automatically Mark Unrecorded Attendees Absent on Session Close</strong>
              <p>Preserves the standard attendance workflow when an attendance session closes.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.auto_mark_absent_on_session_close)}
              onChange={(e) => onChange('auto_mark_absent_on_session_close', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Allow Event Cancellation with Recorded Reason</strong>
              <p>Require a documented cancellation reason and notify registered attendees automatically.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.allow_event_cancellation_with_reason)}
              onChange={(e) => onChange('allow_event_cancellation_with_reason', e.target.checked)}
            />
          </label>
        </div>

        <div className="settings-form-grid" style={{ marginTop: '1rem' }}>
          <div className="form-group">
            <label htmlFor="qr_refresh_interval_seconds">QR Refresh Interval (Seconds)</label>
            <input
              id="qr_refresh_interval_seconds"
              type="number"
              min={15}
              max={120}
              value={settings.qr_refresh_interval_seconds ?? 30}
              onChange={(e) => onChange('qr_refresh_interval_seconds', parseInt(e.target.value, 10) || 30)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="default_registration_capacity">Default Capacity (0 = Unlimited)</label>
            <input
              id="default_registration_capacity"
              type="number"
              min={0}
              max={50000}
              value={settings.default_registration_capacity ?? 100}
              onChange={(e) => onChange('default_registration_capacity', parseInt(e.target.value, 10) || 0)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="registration_closing_lead_hours">Registration Close Lead Time (Hours)</label>
            <input
              id="registration_closing_lead_hours"
              type="number"
              min={0}
              max={168}
              value={settings.registration_closing_lead_hours ?? 2}
              onChange={(e) => onChange('registration_closing_lead_hours', parseInt(e.target.value, 10) || 0)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="default_event_visibility">Default Event Visibility</label>
            <select
              id="default_event_visibility"
              value={settings.default_event_visibility || 'campus-only'}
              onChange={(e) => onChange('default_event_visibility', e.target.value)}
            >
              <option value="campus-only">Campus-Only (Verified WMSU Users)</option>
              <option value="public">Public</option>
              <option value="college-only">College / Department Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* C. PAGE POLICIES */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-layer-group" />
          </div>
          <div style={{ flex: 1 }}>
            <h3>C. Page &amp; Ownership Governance Policies</h3>
            <p>
              Control campus page validation, suspension, archiving, and MISTO-reviewed ownership
              transfer requests. Archiving a page never deletes its historical records.
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary-outline"
            onClick={() => navigate('/admin/pages')}
          >
            <i className="fa-solid fa-layer-group" /> Manage Pages
          </button>
        </div>

        <div className="settings-toggle-list">
          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Require Admin Validation for Newly Created Pages</strong>
              <p>New campus pages remain Pending until verified and approved by MISTO.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.require_admin_validation_pages)}
              onChange={(e) => onChange('require_admin_validation_pages', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Allow Page Suspension</strong>
              <p>Enable MISTO Administrators to temporarily suspend non-compliant pages.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.allow_page_suspension)}
              onChange={(e) => onChange('allow_page_suspension', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Allow Page Archiving</strong>
              <p>Archive inactive pages while preserving all historical announcements, events, and attendance.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.allow_page_archiving)}
              onChange={(e) => onChange('allow_page_archiving', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Enable Ownership Transfer Requests</strong>
              <p>Allow authorized page staff to submit ownership turnover requests for MISTO approval.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.enable_ownership_transfer_requests)}
              onChange={(e) => onChange('enable_ownership_transfer_requests', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Require Documented Reasons for Suspension &amp; Archiving</strong>
              <p>Ensure every page suspension or archive action records an official reason in Audit Logs.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.require_reason_page_moderation)}
              onChange={(e) => onChange('require_reason_page_moderation', e.target.checked)}
            />
          </label>
        </div>

        <div className="settings-form-grid" style={{ marginTop: '1rem' }}>
          <div className="form-group">
            <label htmlFor="page_creation_permission">Page Creation Permissions</label>
            <select
              id="page_creation_permission"
              value={settings.page_creation_permission || 'verified_staff'}
              onChange={(e) => onChange('page_creation_permission', e.target.value)}
            >
              <option value="verified_staff">Authorized Staff (Requires Admin Validation)</option>
              <option value="admin_only">MISTO Administrators Only</option>
            </select>
          </div>

          {onOpenTaxonomy && (
            <div className="form-group" style={{ justifyContent: 'flex-end' }}>
              <label>Taxonomy Reference Data</label>
              <button
                type="button"
                className="btn-secondary-outline"
                onClick={onOpenTaxonomy}
                style={{ alignSelf: 'flex-start' }}
              >
                <i className="fa-solid fa-tags" /> Manage Post Categories &amp; Colleges
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ContentPoliciesSection;
