import React from 'react';
import SettingsTableCard from './SettingsTableCard';

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso) {
  if (!iso) return 'Never';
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

const SettingsOverview = ({
  overview,
  settings,
  activeSchoolYear,
  onSelectCategory,
  searchQuery,
  onSearchChange,
}) => {
  const ayLabel = activeSchoolYear?.start_year
    ? `${activeSchoolYear.start_year}–${activeSchoolYear.end_year}`
    : 'Not Set';
  const aySub = activeSchoolYear?.semester || 'Academic Term';

  const lastBackup = overview?.lastSuccessfulBackup || null;
  const isMaintenance = Boolean(settings.maintenance_mode);
  const securityStatus = overview?.securityStatus || 'Hardened';

  const categoryCards = [
    {
      id: 'general',
      group: 'General',
      title: 'General Settings',
      icon: 'fa-solid fa-gear',
      desc: 'System identity, localization, timezone, and maintenance mode controls.',
      status: isMaintenance ? 'Maintenance Active' : 'Operational',
      statusTone: isMaintenance ? 'warn' : 'ok',
    },
    {
      id: 'academic_year',
      group: 'General',
      title: 'Academic Year',
      icon: 'fa-solid fa-graduation-cap',
      desc: 'Active school year, semester lifecycle, transitions, and historical archive.',
      status: `SY ${ayLabel}`,
      statusTone: 'info',
    },
    {
      id: 'university',
      group: 'General',
      title: 'University Information',
      icon: 'fa-solid fa-building-columns',
      desc: 'Official WMSU details, institutional seal, platform logo, and footer branding.',
      status: settings.university_logo || settings.platform_logo ? 'Custom Branding' : 'Default Branding',
      statusTone: 'neutral',
    },
    {
      id: 'content',
      group: 'Platform Management',
      title: 'Content & Approval Policies',
      icon: 'fa-solid fa-file-shield',
      desc: 'Announcement moderation, event registration, QR attendance, and page governance.',
      status: settings.require_approval_public_announcements ? 'Approval Enforced' : 'Open Publishing',
      statusTone: settings.require_approval_public_announcements ? 'ok' : 'warn',
    },
    {
      id: 'users',
      group: 'Platform Management',
      title: 'User & Access Management',
      icon: 'fa-solid fa-users-gear',
      desc: 'Student registration, COR & ID verification, domain rules, and role boundaries.',
      status: settings.registration_open ? 'Registration Open' : 'Registration Closed',
      statusTone: settings.registration_open ? 'ok' : 'warn',
    },
    {
      id: 'notifications',
      group: 'Platform Management',
      title: 'Notification Settings',
      icon: 'fa-solid fa-bell',
      desc: 'In-app alerts, approval notifications, and transactional email delivery preferences.',
      status: settings.enable_in_app_notifications ? 'In-App Active' : 'In-App Paused',
      statusTone: settings.enable_in_app_notifications ? 'ok' : 'warn',
    },
    {
      id: 'security',
      group: 'System',
      title: 'Security Settings',
      icon: 'fa-solid fa-shield-halved',
      desc: 'Password policy, login lockouts, active admin sessions, and audit security.',
      status: securityStatus,
      statusTone: securityStatus === 'Hardened' ? 'ok' : securityStatus === 'Standard' ? 'info' : 'warn',
    },
    {
      id: 'data',
      group: 'System',
      title: 'Data Management',
      icon: 'fa-solid fa-database',
      desc: 'Database snapshots, integrity verification, archives, retention, and system health.',
      status: lastBackup ? `Backup: ${formatBytes(lastBackup.file_size_bytes)}` : 'No Backups Yet',
      statusTone: lastBackup ? 'ok' : 'neutral',
    },
  ];

  const q = String(searchQuery || '').trim().toLowerCase();
  const filteredCards = q
    ? categoryCards.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.desc.toLowerCase().includes(q) ||
          c.group.toLowerCase().includes(q)
      )
    : categoryCards;

  const recentChanges = Array.isArray(overview?.recentlyModified) ? overview.recentlyModified : [];

  return (
    <div className="settings-overview-wrap">
      {/* KPI Summary Cards (Matching Post Approvals Reference Style) */}
      <div className="wmsu-kpi-strip">
        <button
          type="button"
          className="wmsu-kpi-card is-accent"
          onClick={() => onSelectCategory('academic_year')}
        >
          <div className="wmsu-kpi-copy">
            <span className="wmsu-kpi-label">CURRENT ACADEMIC YEAR</span>
            <strong className="wmsu-kpi-value">{ayLabel}</strong>
            <span className="wmsu-kpi-sub">{aySub}</span>
          </div>
          <div className="wmsu-kpi-icon-box tone-maroon">
            <i className="fa-solid fa-graduation-cap" />
          </div>
        </button>

        <button
          type="button"
          className="wmsu-kpi-card"
          onClick={() => onSelectCategory('general')}
        >
          <div className="wmsu-kpi-copy">
            <span className="wmsu-kpi-label">SYSTEM STATUS</span>
            <strong className={`wmsu-kpi-value ${isMaintenance ? 'text-amber' : 'text-emerald'}`}>
              {isMaintenance ? 'Maintenance' : 'Operational'}
            </strong>
            <span className="wmsu-kpi-sub">
              {isMaintenance ? 'Admin-only access' : 'All portals active'}
            </span>
          </div>
          <div className={`wmsu-kpi-icon-box ${isMaintenance ? 'tone-amber' : 'tone-emerald'}`}>
            <i className={isMaintenance ? 'fa-solid fa-screwdriver-wrench' : 'fa-solid fa-circle-check'} />
          </div>
        </button>

        <button
          type="button"
          className="wmsu-kpi-card"
          onClick={() => onSelectCategory('security')}
        >
          <div className="wmsu-kpi-copy">
            <span className="wmsu-kpi-label">SECURITY POSTURE</span>
            <strong className="wmsu-kpi-value text-emerald">{securityStatus}</strong>
            <span className="wmsu-kpi-sub">
              {overview?.securityChecksPassed ?? 5}/{overview?.securityChecksTotal ?? 5} controls active
            </span>
          </div>
          <div className="wmsu-kpi-icon-box tone-blue">
            <i className="fa-solid fa-shield-halved" />
          </div>
        </button>

        <button
          type="button"
          className="wmsu-kpi-card"
          onClick={() => onSelectCategory('data')}
        >
          <div className="wmsu-kpi-copy">
            <span className="wmsu-kpi-label">LAST BACKUP</span>
            <strong className="wmsu-kpi-value">
              {lastBackup ? formatBytes(lastBackup.file_size_bytes) : 'None'}
            </strong>
            <span className="wmsu-kpi-sub">
              {lastBackup ? formatDateTime(lastBackup.created_at) : 'Create manual snapshot'}
            </span>
          </div>
          <div className="wmsu-kpi-icon-box tone-slate">
            <i className="fa-solid fa-hard-drive" />
          </div>
        </button>
      </div>

      {/* FB-Style Search & Category Filter Bar */}
      <div className="wmsu-search-toolbar-card">
        <div className="wmsu-search-toolbar-input">
          <i className="fa-solid fa-magnifying-glass" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search system settings categories, policies, or controls..."
            aria-label="Search system settings categories"
          />
          {searchQuery && (
            <button
              type="button"
              className="wmsu-search-clear-btn"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
            >
              <i className="fa-solid fa-xmark" />
            </button>
          )}
        </div>
        <span className="wmsu-ref-count-pill">
          {filteredCards.length} of {overview?.categoryCount || 8} Categories
        </span>
      </div>

      {/* FB-Style Configuration Category Cards */}
      <div className="fb-overview-grid">
        {filteredCards.map((card) => (
          <button
            key={card.id}
            type="button"
            className="fb-overview-card"
            onClick={() => onSelectCategory(card.id)}
          >
            <div className="fb-overview-card-icon">
              <i className={card.icon} />
            </div>
            <div className="fb-overview-card-body">
              <div className="fb-overview-card-top">
                <h3>{card.title}</h3>
                <span className={`settings-pill tone-${card.statusTone}`}>{card.status}</span>
              </div>
              <p>{card.desc}</p>
              <span className="fb-overview-card-group">{card.group}</span>
            </div>
            <i className="fa-solid fa-chevron-right fb-overview-card-chevron" aria-hidden="true" />
          </button>
        ))}
      </div>

      {/* Recently Modified Settings Table (Matching Post Approvals Table Reference) */}
      <SettingsTableCard
        icon="fa-solid fa-clock-rotate-left"
        title="Recently Modified Settings"
        countLabel="Updated"
        itemLabel="settings"
        pageSize={6}
        columns={[
          { key: 'setting', label: 'SETTING KEY' },
          { key: 'category', label: 'CATEGORY' },
          { key: 'desc', label: 'DESCRIPTION' },
          { key: 'by', label: 'MODIFIED BY' },
          { key: 'at', label: 'LAST UPDATED' },
        ]}
        rows={recentChanges}
        emptyIcon="fa-solid fa-check"
        emptyTone="emerald"
        emptyTitle="Default Configuration Active"
        emptySubtitle="No configuration modifications have been saved yet. All platform defaults are active."
        renderRow={(item) => (
          <tr key={`${item.setting_key}-${item.updated_at}`}>
            <td>
              <strong style={{ textTransform: 'capitalize' }}>
                {item.setting_key.replace(/_/g, ' ')}
              </strong>
            </td>
            <td>
              <span className="settings-pill tone-maroon">{item.category}</span>
            </td>
            <td>{item.description}</td>
            <td>{item.updated_by}</td>
            <td>{formatDateTime(item.updated_at)}</td>
          </tr>
        )}
      />
    </div>
  );
};

export default SettingsOverview;
