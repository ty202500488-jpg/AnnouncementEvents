import React from 'react';
import { useNavigate } from 'react-router-dom';

const UserAccessSection = ({ settings, errors, onChange }) => {
  const navigate = useNavigate();

  return (
    <div className="settings-section-stack">
      {/* Account Policies */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-user-shield" />
          </div>
          <div>
            <h3>Account &amp; Registration Policies</h3>
            <p>
              Control student onboarding, institutional email verification, and account activation
              requirements enforced by the backend authentication service.
            </p>
          </div>
        </div>

        <div className="settings-toggle-list">
          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Enable Student Registration</strong>
              <p>Allow new students to create accounts on the portal registration page.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.registration_open)}
              onChange={(e) => onChange('registration_open', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Require Student COR &amp; ID Verification</strong>
              <p>
                Require MISTO Administrator approval of uploaded Certificate of Registration (COR)
                and Student ID before newly registered students can sign in.
              </p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.require_student_id_cor_verification)}
              onChange={(e) => onChange('require_student_id_cor_verification', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Require Official WMSU Email Addresses</strong>
              <p>
                Restrict account registrations to the institutional email domain configured below.
              </p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.require_wmsu_email)}
              onChange={(e) => onChange('require_wmsu_email', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Require Email OTP Activation</strong>
              <p>
                Require new registrants to verify ownership of their email address via 6-digit OTP
                before account activation.
              </p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.require_email_activation)}
              onChange={(e) => onChange('require_email_activation', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Allow Administrator Account Suspension</strong>
              <p>
                Permit MISTO Administrators to suspend user accounts and immediately invalidate
                active JWT sessions via token version rotation.
              </p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.allow_admin_account_suspension)}
              onChange={(e) => onChange('allow_admin_account_suspension', e.target.checked)}
            />
          </label>
        </div>

        <div className="settings-form-grid" style={{ marginTop: '1rem' }}>
          <div className="form-group">
            <label htmlFor="permitted_email_domain">Permitted Institutional Email Domain</label>
            <input
              id="permitted_email_domain"
              type="text"
              value={settings.permitted_email_domain || ''}
              onChange={(e) => onChange('permitted_email_domain', e.target.value)}
              className={errors.permitted_email_domain ? 'input-error' : ''}
              placeholder="wmsu.edu.ph"
            />
            {errors.permitted_email_domain && (
              <span className="error-text">{errors.permitted_email_domain}</span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="pending_verification_expire_days">
              Pending Verification Review Window (Days)
            </label>
            <input
              id="pending_verification_expire_days"
              type="number"
              min={1}
              max={90}
              value={settings.pending_verification_expire_days ?? 7}
              onChange={(e) =>
                onChange('pending_verification_expire_days', parseInt(e.target.value, 10) || 7)
              }
            />
          </div>
        </div>
      </div>

      {/* Role Overview & Strict Role Separation */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-id-badge" />
          </div>
          <div style={{ flex: 1 }}>
            <h3>Role Architecture &amp; Access Boundaries</h3>
            <p>
              Core platform roles are strictly enforced on the backend to prevent privilege
              escalation. Manage individual accounts in User Management.
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary-outline"
            onClick={() => navigate('/admin/users')}
          >
            <i className="fa-solid fa-users" /> Open User Management
          </button>
        </div>

        <div className="settings-alert-banner banner-info" style={{ marginBottom: '1rem' }}>
          <i className="fa-solid fa-lock" />
          <div>
            <strong>Strict Staff vs. MyPage Separation Enforced</strong>
            <p>
              Having a Staff account does <strong>not</strong> automatically grant MyPage ownership
              or page management privileges. MyPage access requires explicit active assignment to an
              approved page via <code>page_members</code> or MISTO-approved ownership transfer.
            </p>
          </div>
        </div>

        <div className="settings-role-grid">
          <div className="settings-role-card">
            <div className="settings-role-header">
              <span className="settings-pill tone-maroon">Role 1</span>
              <h4>Administrator (MISTO)</h4>
            </div>
            <ul>
              <li>Full system-wide configuration &amp; governance</li>
              <li>Manage user accounts, verification &amp; staff access</li>
              <li>Approve announcements, events &amp; campus pages</li>
              <li>Manage academic years, archives &amp; backups</li>
              <li>View security audit logs &amp; active sessions</li>
            </ul>
          </div>

          <div className="settings-role-card">
            <div className="settings-role-header">
              <span className="settings-pill tone-info">Role 2</span>
              <h4>Authorized Staff</h4>
            </div>
            <ul>
              <li>Access authorized Staff dashboard &amp; campus feed</li>
              <li>Manage assigned MyPage content only when explicitly assigned</li>
              <li>Create announcements &amp; events subject to approval rules</li>
              <li>Operate event registration &amp; QR attendance sessions</li>
              <li>Submit ownership transfer requests for MISTO review</li>
            </ul>
          </div>

          <div className="settings-role-card">
            <div className="settings-role-header">
              <span className="settings-pill tone-neutral">Role 3</span>
              <h4>Student</h4>
            </div>
            <ul>
              <li>View approved campus announcements &amp; events</li>
              <li>Follow official college, office &amp; organization pages</li>
              <li>Register for events &amp; check in via dynamic QR</li>
              <li>Manage personal profile &amp; notification preferences</li>
              <li>Strictly isolated from administrative &amp; staff APIs</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UserAccessSection;
