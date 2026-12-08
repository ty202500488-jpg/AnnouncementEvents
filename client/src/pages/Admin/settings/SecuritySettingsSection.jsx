import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import SettingsTableCard from './SettingsTableCard';

function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return String(iso);
  }
}

const SecuritySettingsSection = ({
  settings,
  errors,
  onChange,
  getHeaders,
  showNotification,
}) => {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState([]);
  const [loginActivity, setLoginActivity] = useState([]);
  const [loadingSec, setLoadingSec] = useState(true);
  const [revokingId, setRevokingId] = useState(null);

  const loadSecurityTelemetry = useCallback(async () => {
    setLoadingSec(true);
    try {
      const headers = getHeaders();
      const [sessRes, actRes] = await Promise.all([
        fetch('/api/admin/settings/security/sessions', { headers }),
        fetch('/api/admin/settings/security/login-activity?limit=20', { headers }),
      ]);
      if (sessRes.ok) {
        const sData = await sessRes.json();
        setSessions(sData.sessions || []);
      }
      if (actRes.ok) {
        const aData = await actRes.json();
        setLoginActivity(aData.activity || []);
      }
    } catch (_) {
      // Non-fatal
    } finally {
      setLoadingSec(false);
    }
  }, [getHeaders]);

  useEffect(() => {
    loadSecurityTelemetry();
  }, [loadSecurityTelemetry]);

  const handleRevokeSession = async (sessionId) => {
    setRevokingId(sessionId);
    try {
      const res = await fetch(`/api/admin/settings/security/sessions/${sessionId}/revoke`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ reason: 'Revoked from System Security Settings' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to revoke session.');
      showNotification('success', data.message || 'Session revoked.');
      await loadSecurityTelemetry();
    } catch (err) {
      showNotification('error', err.message || 'Unable to revoke session.');
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="settings-section-stack">
      {/* Audit Security Guarantee */}
      <div className="settings-alert-banner banner-ok">
        <i className="fa-solid fa-shield-check" />
        <div style={{ flex: 1 }}>
          <strong>Immutable Audit Logging is Permanently Active</strong>
          <p>
            All sensitive configuration updates, authentication attempts, session revocations, and
            backup actions are automatically recorded with actor identity, previous/updated values,
            and timestamps. Audit logging cannot be disabled through system settings.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary-outline"
          onClick={() => navigate('/admin/audit-logs')}
        >
          View Audit Logs
        </button>
      </div>

      {/* Account Security Policy */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-lock" />
          </div>
          <div>
            <h3>Account &amp; Authentication Security</h3>
            <p>
              All controls below are enforced server-side on login, registration, password updates,
              and JWT session issuance.
            </p>
          </div>
        </div>

        <div className="settings-form-grid">
          <div className="form-group">
            <label htmlFor="min_password_length">Minimum Password Length (8–64)</label>
            <input
              id="min_password_length"
              type="number"
              min={8}
              max={64}
              value={settings.min_password_length ?? 8}
              onChange={(e) => onChange('min_password_length', parseInt(e.target.value, 10) || 8)}
              className={errors.min_password_length ? 'input-error' : ''}
            />
            {errors.min_password_length && (
              <span className="error-text">{errors.min_password_length}</span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="max_login_attempts">Max Failed Login Attempts (3–20)</label>
            <input
              id="max_login_attempts"
              type="number"
              min={3}
              max={20}
              value={settings.max_login_attempts ?? 5}
              onChange={(e) => onChange('max_login_attempts', parseInt(e.target.value, 10) || 5)}
              className={errors.max_login_attempts ? 'input-error' : ''}
            />
            {errors.max_login_attempts && (
              <span className="error-text">{errors.max_login_attempts}</span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="lockout_duration_minutes">Temporary Lockout Duration (Minutes)</label>
            <input
              id="lockout_duration_minutes"
              type="number"
              min={1}
              max={240}
              value={settings.lockout_duration_minutes ?? 15}
              onChange={(e) =>
                onChange('lockout_duration_minutes', parseInt(e.target.value, 10) || 15)
              }
              className={errors.lockout_duration_minutes ? 'input-error' : ''}
            />
            {errors.lockout_duration_minutes && (
              <span className="error-text">{errors.lockout_duration_minutes}</span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="session_timeout_minutes">Session Timeout (Minutes, 5–480)</label>
            <input
              id="session_timeout_minutes"
              type="number"
              min={5}
              max={480}
              value={settings.session_timeout_minutes ?? 30}
              onChange={(e) =>
                onChange('session_timeout_minutes', parseInt(e.target.value, 10) || 30)
              }
              className={errors.session_timeout_minutes ? 'input-error' : ''}
            />
            {errors.session_timeout_minutes && (
              <span className="error-text">{errors.session_timeout_minutes}</span>
            )}
          </div>
        </div>

        <div className="settings-toggle-list" style={{ marginTop: '1rem' }}>
          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Require Institutional WMSU Email Addresses</strong>
              <p>Reject non-institutional email registrations at the backend API layer.</p>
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
              <strong>Enable API Rate Limiting</strong>
              <p>Throttle repeated login, OTP verification, and password reset requests per IP.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.enable_rate_limiting)}
              onChange={(e) => onChange('enable_rate_limiting', e.target.checked)}
            />
          </label>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Enforce Enhanced Administrator Account Protection</strong>
              <p>Track active MISTO administrator sessions and enforce immediate JWT revocation on logout or suspension.</p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.enforce_strong_admin_auth)}
              onChange={(e) => onChange('enforce_strong_admin_auth', e.target.checked)}
            />
          </label>
        </div>
      </div>

      {/* Active Administrator Sessions (Reference Maroon Header Table) */}
      <SettingsTableCard
        icon="fa-solid fa-desktop"
        title="Active Administrator Sessions"
        countLabel="Active"
        itemLabel="sessions"
        pageSize={6}
        headerActions={
          <button
            type="button"
            className="btn-secondary-outline btn-xs"
            onClick={loadSecurityTelemetry}
            disabled={loadingSec}
          >
            <i className="fa-solid fa-rotate-right" /> Refresh
          </button>
        }
        columns={[
          { key: 'admin', label: 'ADMINISTRATOR' },
          { key: 'ip', label: 'IP ADDRESS' },
          { key: 'device', label: 'CLIENT / DEVICE' },
          { key: 'started', label: 'STARTED' },
          { key: 'expires', label: 'EXPIRES' },
          { key: 'action', label: 'ACTION' },
        ]}
        rows={sessions}
        emptyIcon="fa-solid fa-check"
        emptyTone="emerald"
        emptyTitle="No Active Tracked Sessions"
        emptySubtitle="New MISTO administrator sign-ins will automatically appear here for session monitoring and revocation."
        renderRow={(s) => (
          <tr key={s.session_id}>
            <td>
              <strong>{s.admin_name}</strong>
              <div className="table-subtext">{s.email}</div>
            </td>
            <td><code>{s.ip_address}</code></td>
            <td className="table-truncate" title={s.user_agent}>{s.user_agent}</td>
            <td>{formatDateTime(s.created_at)}</td>
            <td>{formatDateTime(s.expires_at)}</td>
            <td>
              {s.is_current ? (
                <span className="settings-pill tone-ok">Current Session</span>
              ) : (
                <button
                  type="button"
                  className="btn-danger-outline btn-xs"
                  disabled={revokingId === s.session_id}
                  onClick={() => handleRevokeSession(s.session_id)}
                >
                  {revokingId === s.session_id ? 'Revoking...' : 'Revoke'}
                </button>
              )}
            </td>
          </tr>
        )}
      />

      {/* Recent Authentication & Security Activity (Reference Maroon Header Table) */}
      <SettingsTableCard
        icon="fa-solid fa-user-clock"
        title="Recent Authentication & Security Activity"
        countLabel="Events"
        itemLabel="events"
        pageSize={8}
        columns={[
          { key: 'event', label: 'SECURITY EVENT' },
          { key: 'account', label: 'ACCOUNT / ROLE' },
          { key: 'outcome', label: 'STATUS' },
          { key: 'ip', label: 'IP ADDRESS' },
          { key: 'time', label: 'TIMESTAMP' },
        ]}
        rows={loginActivity}
        emptyIcon="fa-solid fa-check"
        emptyTone="emerald"
        emptyTitle="No Recent Security Events"
        emptySubtitle="Authentication sign-ins, failed lockouts, and security actions will appear here automatically."
        renderRow={(item) => (
          <tr key={item.log_id}>
            <td><strong>{item.action}</strong></td>
            <td>
              <strong>{item.actor_name}</strong>
              {item.actor_role && <div className="table-subtext">{item.actor_role}</div>}
            </td>
            <td>
              <span className={`settings-pill ${item.outcome === 'SUCCESS' ? 'tone-ok' : 'tone-warn'}`}>
                {item.outcome}
              </span>
            </td>
            <td><code>{item.ip_address || '—'}</code></td>
            <td>{formatDateTime(item.created_at)}</td>
          </tr>
        )}
      />
    </div>
  );
};

export default SecuritySettingsSection;
