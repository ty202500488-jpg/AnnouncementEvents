import React from 'react';

const IN_APP_NOTIFICATION_ITEMS = [
  {
    key: 'notify_new_registration',
    label: 'New Account Registration',
    desc: 'Alert MISTO administrators when a new student account completes registration.',
  },
  {
    key: 'notify_student_verification',
    label: 'Student Verification Updates',
    desc: 'Notify administrators of pending COR/ID submissions and notify students of verification decisions.',
  },
  {
    key: 'notify_pending_approval',
    label: 'Announcement & Event Approval Requests',
    desc: 'Notify MISTO administrators when staff submit announcements or events for review.',
  },
  {
    key: 'notify_approval_decision',
    label: 'Announcement Approval or Rejection',
    desc: 'Notify page staff when their submitted posts are approved, rejected, or returned with remarks.',
  },
  {
    key: 'notify_page_validation',
    label: 'Page Validation Requests',
    desc: 'Notify administrators when newly created campus pages require validation.',
  },
  {
    key: 'notify_ownership_transfer',
    label: 'Page Ownership Transfer Requests',
    desc: 'Notify administrators and incoming/outgoing staff during page turnover workflows.',
  },
  {
    key: 'notify_event_registration',
    label: 'Event Registration Confirmations',
    desc: 'Send confirmation and organizer alerts when users register for or cancel event slots.',
  },
  {
    key: 'notify_event_cancellation',
    label: 'Event Cancellations & Reschedules',
    desc: 'Notify registered attendees immediately when an event is cancelled or rescheduled.',
  },
  {
    key: 'notify_university_announcements',
    label: 'Important University Announcements',
    desc: 'Deliver campus-wide spotlight announcements to students and staff.',
  },
];

const NotificationSettingsSection = ({ settings, metadata, errors, onChange }) => {
  const emailConfigured = Boolean(metadata?.emailConfigured);
  const emailTransport = metadata?.emailTransport || {};

  return (
    <div className="settings-section-stack">
      {/* In-App Notifications */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-bell" />
          </div>
          <div>
            <h3>In-App Notifications</h3>
            <p>
              Control real-time notification categories delivered across Student, Staff, MyPage, and
              Administrator portals.
            </p>
          </div>
        </div>

        <div className="settings-toggle-list">
          <label className="settings-toggle-row highlight-row">
            <div className="settings-toggle-info">
              <strong>Enable Platform In-App Notifications (Master Switch)</strong>
              <p>Disable only if pausing all non-critical in-app notification delivery temporarily.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.enable_in_app_notifications)}
              onChange={(e) => onChange('enable_in_app_notifications', e.target.checked)}
            />
          </label>

          {IN_APP_NOTIFICATION_ITEMS.map((item) => (
            <label
              key={item.key}
              className={`settings-toggle-row ${!settings.enable_in_app_notifications ? 'is-muted' : ''}`}
            >
              <div className="settings-toggle-info">
                <strong>{item.label}</strong>
                <p>{item.desc}</p>
              </div>
              <input
                type="checkbox"
                className="settings-switch"
                disabled={!settings.enable_in_app_notifications}
                checked={Boolean(settings[item.key])}
                onChange={(e) => onChange(item.key, e.target.checked)}
              />
            </label>
          ))}
        </div>
      </div>

      {/* Email Notifications */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-envelope" />
          </div>
          <div style={{ flex: 1 }}>
            <h3>Email Notifications</h3>
            <p>
              Configure outgoing email delivery preferences and sender identity. SMTP credentials
              are managed exclusively via server environment variables and are never exposed here.
            </p>
          </div>
          <span className={`settings-pill ${emailConfigured ? 'tone-ok' : 'tone-warn'}`}>
            {emailConfigured
              ? `SMTP Configured (${emailTransport.host || 'Active'})`
              : 'SMTP Not Configured'}
          </span>
        </div>

        {!emailConfigured && (
          <div className="settings-alert-banner banner-info" style={{ marginBottom: '1rem' }}>
            <i className="fa-solid fa-circle-info" />
            <div>
              <strong>Server SMTP Credentials Required</strong>
              <p>
                Configure <code>SMTP_HOST</code>, <code>SMTP_PORT</code>, <code>SMTP_USER</code>,
                and <code>SMTP_PASS</code> in the backend environment to deliver live emails.
                Passwords and API keys are intentionally hidden from this interface.
              </p>
            </div>
          </div>
        )}

        <div className="settings-toggle-list">
          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Enable Supported Email Notifications</strong>
              <p>Send automated emails for verification updates and moderation decisions when SMTP is active.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.enable_email_notifications)}
              onChange={(e) => onChange('enable_email_notifications', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Student Verification Status Emails</strong>
              <p>Email students when their COR &amp; Student ID verification is approved or requires correction.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              disabled={!settings.enable_email_notifications}
              checked={Boolean(settings.email_notify_verification)}
              onChange={(e) => onChange('email_notify_verification', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Post &amp; Page Approval Decision Emails</strong>
              <p>Email staff managers when submitted announcements, events, or pages are reviewed.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              disabled={!settings.enable_email_notifications}
              checked={Boolean(settings.email_notify_approval_decision)}
              onChange={(e) => onChange('email_notify_approval_decision', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Major Event Update &amp; Cancellation Emails</strong>
              <p>Email registered attendees when an event is cancelled or significantly rescheduled.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              disabled={!settings.enable_email_notifications}
              checked={Boolean(settings.email_notify_event_updates)}
              onChange={(e) => onChange('email_notify_event_updates', e.target.checked)}
            />
          </label>
        </div>

        <div className="settings-form-grid" style={{ marginTop: '1rem' }}>
          <div className="form-group">
            <label htmlFor="email_sender_name">Sender Display Name</label>
            <input
              id="email_sender_name"
              type="text"
              value={settings.email_sender_name || ''}
              onChange={(e) => onChange('email_sender_name', e.target.value)}
              className={errors.email_sender_name ? 'input-error' : ''}
              placeholder="CRIMSON — WMSU"
            />
            {errors.email_sender_name && <span className="error-text">{errors.email_sender_name}</span>}
          </div>

          <div className="form-group">
            <label htmlFor="email_template_footer">Email Template Footer Notice</label>
            <input
              id="email_template_footer"
              type="text"
              value={settings.email_template_footer || ''}
              onChange={(e) => onChange('email_template_footer', e.target.value)}
              placeholder="Western Mindanao State University. Automated System Notification."
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default NotificationSettingsSection;
