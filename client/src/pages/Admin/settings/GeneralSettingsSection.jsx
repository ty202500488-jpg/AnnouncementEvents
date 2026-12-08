import React from 'react';

const GeneralSettingsSection = ({
  settings,
  errors,
  onChange,
  onToggleMaintenance,
}) => {
  const isMaintenance = Boolean(settings.maintenance_mode);

  return (
    <div className="settings-section-stack">
      {/* Maintenance Status Banner when active */}
      {isMaintenance && (
        <div className="settings-alert-banner banner-warning" role="status">
          <i className="fa-solid fa-triangle-exclamation" />
          <div>
            <strong>Maintenance Mode is Currently Active</strong>
            <p>
              Students and Staff are currently restricted from accessing the platform and APIs.
              MISTO Administrator accounts retain full operational access.
            </p>
          </div>
        </div>
      )}

      {/* System Information Card */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-sliders" />
          </div>
          <div>
            <h3>System Information</h3>
            <p>Core identity, language, timezone, and date/time presentation defaults.</p>
          </div>
        </div>

        <div className="settings-form-grid">
          <div className="form-group">
            <label htmlFor="system_name">System Name *</label>
            <input
              id="system_name"
              type="text"
              value={settings.system_name || ''}
              onChange={(e) => onChange('system_name', e.target.value)}
              className={errors.system_name ? 'input-error' : ''}
              placeholder="WMSU Campus Announcements & Events System"
            />
            {errors.system_name && <span className="error-text">{errors.system_name}</span>}
          </div>

          <div className="form-group">
            <label htmlFor="system_abbreviation">System Abbreviation *</label>
            <input
              id="system_abbreviation"
              type="text"
              value={settings.system_abbreviation || ''}
              onChange={(e) => onChange('system_abbreviation', e.target.value)}
              className={errors.system_abbreviation ? 'input-error' : ''}
              placeholder="CRIMSON"
            />
            {errors.system_abbreviation && (
              <span className="error-text">{errors.system_abbreviation}</span>
            )}
          </div>

          <div className="form-group span-2">
            <label htmlFor="system_description">System Description</label>
            <textarea
              id="system_description"
              rows={3}
              value={settings.system_description || ''}
              onChange={(e) => onChange('system_description', e.target.value)}
              placeholder="Official announcements and event management portal for Western Mindanao State University."
            />
            {errors.system_description && (
              <span className="error-text">{errors.system_description}</span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="default_language">Default Language</label>
            <select
              id="default_language"
              value={settings.default_language || 'en'}
              onChange={(e) => onChange('default_language', e.target.value)}
            >
              <option value="en">English (en)</option>
              <option value="fil">Filipino (fil)</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="default_timezone">Timezone</label>
            <select
              id="default_timezone"
              value={settings.default_timezone || 'Asia/Manila'}
              onChange={(e) => onChange('default_timezone', e.target.value)}
            >
              <option value="Asia/Manila">Asia/Manila (PST, UTC+8)</option>
              <option value="UTC">UTC (Coordinated Universal Time)</option>
              <option value="Asia/Singapore">Asia/Singapore (SGT, UTC+8)</option>
              <option value="Asia/Tokyo">Asia/Tokyo (JST, UTC+9)</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="date_format">Date Format</label>
            <select
              id="date_format"
              value={settings.date_format || 'YYYY-MM-DD'}
              onChange={(e) => onChange('date_format', e.target.value)}
            >
              <option value="YYYY-MM-DD">YYYY-MM-DD (2026-12-08)</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY (12/08/2026)</option>
              <option value="DD/MM/YYYY">DD/MM/YYYY (08/12/2026)</option>
              <option value="MMM DD, YYYY">MMM DD, YYYY (Dec 08, 2026)</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="time_format">Time Format</label>
            <select
              id="time_format"
              value={settings.time_format || '12h'}
              onChange={(e) => onChange('time_format', e.target.value)}
            >
              <option value="12h">12-Hour (e.g., 6:00 PM)</option>
              <option value="24h">24-Hour (e.g., 18:00)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Platform Configuration Card */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-power-off" />
          </div>
          <div>
            <h3>Platform Configuration &amp; Maintenance</h3>
            <p>
              Control platform availability, student onboarding, and system announcement banners.
              Maintenance Mode is enforced directly by the backend API middleware.
            </p>
          </div>
        </div>

        <div className="settings-toggle-list">
          <div className="settings-toggle-row highlight-row">
            <div className="settings-toggle-info">
              <div className="settings-toggle-title">
                <strong>Maintenance Mode</strong>
                <span className={`settings-pill ${isMaintenance ? 'tone-warn' : 'tone-ok'}`}>
                  {isMaintenance ? 'Active' : 'Operational'}
                </span>
              </div>
              <p>
                Displays an official maintenance screen to Students and Staff and returns HTTP 503
                for non-admin API requests. MISTO Administrators retain full access.
              </p>
            </div>
            <button
              type="button"
              className={isMaintenance ? 'btn-secondary-outline' : 'btn-danger-outline'}
              onClick={() => onToggleMaintenance(!isMaintenance)}
            >
              <i className={isMaintenance ? 'fa-solid fa-play' : 'fa-solid fa-screwdriver-wrench'} />
              {isMaintenance ? 'Deactivate Maintenance' : 'Activate Maintenance'}
            </button>
          </div>

          <div className="settings-toggle-field-row">
            <div className="form-group" style={{ margin: 0 }}>
              <label htmlFor="maintenance_message">Maintenance Message</label>
              <textarea
                id="maintenance_message"
                rows={3}
                value={settings.maintenance_message || ''}
                onChange={(e) => onChange('maintenance_message', e.target.value)}
                placeholder="Explain the maintenance window to students and staff..."
              />
              {errors.maintenance_message && (
                <span className="error-text">{errors.maintenance_message}</span>
              )}
            </div>
          </div>

          <label className="settings-toggle-row">
            <div className="settings-toggle-info">
              <strong>Allow Student Registration</strong>
              <p>
                Permit new WMSU students to submit account registration forms. Disabling blocks
                registration at the backend API level.
              </p>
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
              <strong>Display System Announcements</strong>
              <p>
                Show official university-wide system notices and banners across Student and Staff
                dashboards.
              </p>
            </div>
            <input
              type="checkbox"
              className="settings-switch"
              checked={Boolean(settings.display_system_announcements)}
              onChange={(e) => onChange('display_system_announcements', e.target.checked)}
            />
          </label>
        </div>
      </div>
    </div>
  );
};

export default GeneralSettingsSection;
