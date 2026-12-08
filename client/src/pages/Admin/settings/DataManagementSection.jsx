import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import SettingsTableCard from './SettingsTableCard';

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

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

const DataManagementSection = ({
  settings,
  onChange,
  getHeaders,
  showNotification,
  onSettingsRestored,
}) => {
  const navigate = useNavigate();
  const [health, setHealth] = useState(null);
  const [backups, setBackups] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [backupNotes, setBackupNotes] = useState('');
  const [verifyingId, setVerifyingId] = useState(null);

  // Restricted Restore Modal State
  const [restoreModal, setRestoreModal] = useState({
    isOpen: false,
    backup: null,
    confirmationPhrase: '',
    reason: '',
    restoring: false,
    error: '',
  });

  const loadDataStatus = useCallback(async () => {
    setLoadingData(true);
    try {
      const headers = getHeaders();
      const [hRes, bRes] = await Promise.all([
        fetch('/api/admin/settings/data/health', { headers }),
        fetch('/api/admin/settings/data/backups', { headers }),
      ]);
      if (hRes.ok) {
        setHealth(await hRes.json());
      }
      if (bRes.ok) {
        const bData = await bRes.json();
        setBackups(bData.backups || []);
      }
    } catch (_) {
      showNotification('error', 'Unable to load database health and backup records.');
    } finally {
      setLoadingData(false);
    }
  }, [getHeaders, showNotification]);

  useEffect(() => {
    loadDataStatus();
  }, [loadDataStatus]);

  const handleCreateBackup = async () => {
    setCreatingBackup(true);
    try {
      const res = await fetch('/api/admin/settings/data/backups', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          notes: backupNotes.trim(),
          includeAuditLogs: Boolean(settings.backup_include_audit_logs),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to create database backup.');
      showNotification('success', data.message || 'Backup snapshot created successfully.');
      setBackupNotes('');
      await loadDataStatus();
    } catch (err) {
      showNotification('error', err.message || 'Backup creation failed.');
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDownloadBackup = async (backup) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/admin/settings/data/backups/${backup.backup_id}/download`, {
        headers: { Authorization: token ? `Bearer ${token}` : '' },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to download backup.');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = backup.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showNotification('success', `Downloaded ${backup.filename}.`);
    } catch (err) {
      showNotification('error', err.message || 'Download failed.');
    }
  };

  const handleVerifyBackup = async (backupId) => {
    setVerifyingId(backupId);
    try {
      const res = await fetch(`/api/admin/settings/data/backups/${backupId}/verify`, {
        method: 'POST',
        headers: getHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.valid) {
        throw new Error(data.message || 'Backup integrity verification failed.');
      }
      showNotification('success', data.message || 'SHA-256 checksum verified.');
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setVerifyingId(null);
    }
  };

  const handleConfirmRestore = async (e) => {
    e.preventDefault();
    if (!restoreModal.backup) return;
    if (restoreModal.confirmationPhrase.trim() !== 'RESTORE BACKUP') {
      setRestoreModal((p) => ({
        ...p,
        error: 'Type the exact confirmation phrase RESTORE BACKUP to proceed.',
      }));
      return;
    }
    if (restoreModal.reason.trim().length < 5) {
      setRestoreModal((p) => ({
        ...p,
        error: 'Please enter a brief justification reason (at least 5 characters).',
      }));
      return;
    }

    setRestoreModal((p) => ({ ...p, restoring: true, error: '' }));
    try {
      const res = await fetch(
        `/api/admin/settings/data/backups/${restoreModal.backup.backup_id}/restore`,
        {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({
            confirmationPhrase: restoreModal.confirmationPhrase.trim(),
            reason: restoreModal.reason.trim(),
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Restore operation failed.');
      showNotification('success', data.message || 'Settings restored successfully.');
      setRestoreModal({
        isOpen: false,
        backup: null,
        confirmationPhrase: '',
        reason: '',
        restoring: false,
        error: '',
      });
      await loadDataStatus();
      if (onSettingsRestored) await onSettingsRestored();
    } catch (err) {
      setRestoreModal((p) => ({ ...p, restoring: false, error: err.message }));
    }
  };

  const db = health?.database || {};
  const archives = health?.archives || {};
  const retention = health?.retentionReview || {};
  const maintHistory = health?.maintenanceHistory || [];

  return (
    <div className="settings-section-stack">
      {/* System Health KPI Strip */}
      <div className="wmsu-kpi-strip">
        <div className="wmsu-kpi-card is-accent">
          <div className="wmsu-kpi-copy">
            <span className="wmsu-kpi-label">DATABASE STATUS</span>
            <strong className={`wmsu-kpi-value ${db.connected ? 'text-emerald' : 'text-amber'}`}>
              {db.connected ? 'Connected' : 'Checking'}
            </strong>
            <span className="wmsu-kpi-sub">{db.name || 'PostgreSQL'}</span>
          </div>
          <div className="wmsu-kpi-icon-box tone-emerald">
            <i className="fa-solid fa-database" />
          </div>
        </div>

        <div className="wmsu-kpi-card">
          <div className="wmsu-kpi-copy">
            <span className="wmsu-kpi-label">STORAGE SIZE</span>
            <strong className="wmsu-kpi-value">{db.sizePretty || '—'}</strong>
            <span className="wmsu-kpi-sub">PostgreSQL footprint</span>
          </div>
          <div className="wmsu-kpi-icon-box tone-blue">
            <i className="fa-solid fa-hard-drive" />
          </div>
        </div>

        <div className="wmsu-kpi-card">
          <div className="wmsu-kpi-copy">
            <span className="wmsu-kpi-label">TOTAL RECORDS</span>
            <strong className="wmsu-kpi-value">{health?.counts?.total_posts ?? 0}</strong>
            <span className="wmsu-kpi-sub">{health?.counts?.total_users ?? 0} registered users</span>
          </div>
          <div className="wmsu-kpi-icon-box tone-maroon">
            <i className="fa-solid fa-layer-group" />
          </div>
        </div>

        <div className="wmsu-kpi-card">
          <div className="wmsu-kpi-copy">
            <span className="wmsu-kpi-label">ARCHIVED ITEMS</span>
            <strong className="wmsu-kpi-value">
              {(archives.archived_announcements ?? 0) + (archives.archived_events ?? 0)}
            </strong>
            <span className="wmsu-kpi-sub">
              {archives.archived_academic_years ?? 0} past school year(s)
            </span>
          </div>
          <div className="wmsu-kpi-icon-box tone-amber">
            <i className="fa-solid fa-box-archive" />
          </div>
        </div>
      </div>

      {/* A. BACKUP CONTROLS */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-cloud-arrow-down" />
          </div>
          <div style={{ flex: 1 }}>
            <h3>A. Create Database Backup Snapshot</h3>
            <p>
              Generate a SHA-256 verified logical snapshot of campus configuration, academic years,
              pages, posts, registrations, and attendance.
            </p>
          </div>
        </div>

        <div className="settings-alert-banner banner-info" style={{ marginBottom: '1rem' }}>
          <i className="fa-solid fa-circle-info" />
          <div>
            <strong>Automated Scheduled Backups Notice</strong>
            <p>
              {health?.automatedBackups?.note ||
                'Automated scheduled cron backups are not configured inside this Express runtime. Manual on-demand snapshots with SHA-256 integrity verification are fully supported here.'}
            </p>
          </div>
        </div>

        <div className="settings-backup-create-bar">
          <input
            type="text"
            value={backupNotes}
            onChange={(e) => setBackupNotes(e.target.value)}
            placeholder="Optional backup label or reason (e.g., Pre-semester configuration snapshot)..."
            aria-label="Backup notes"
          />
          <button
            type="button"
            className="btn-primary-maroon"
            disabled={creatingBackup}
            onClick={handleCreateBackup}
          >
            <i className={creatingBackup ? 'fa-solid fa-spinner fa-spin' : 'fa-solid fa-download'} />
            {creatingBackup ? 'Creating Snapshot...' : 'Create Database Backup'}
          </button>
        </div>

        <label className="settings-toggle-row" style={{ marginTop: '0.85rem' }}>
          <div className="settings-toggle-info">
            <strong>Include Audit Logs in Manual Snapshots</strong>
            <p>Include the full security audit trail when creating new JSON database backups.</p>
          </div>
          <input
            type="checkbox"
            className="settings-switch"
            checked={Boolean(settings.backup_include_audit_logs)}
            onChange={(e) => onChange('backup_include_audit_logs', e.target.checked)}
          />
        </label>
      </div>

      {/* Backup History Table (Reference Maroon Header Table) */}
      <SettingsTableCard
        icon="fa-solid fa-database"
        title="Backup History & Snapshots"
        countLabel="Backups"
        itemLabel="backups"
        pageSize={6}
        headerActions={
          <button
            type="button"
            className="btn-secondary-outline btn-xs"
            onClick={loadDataStatus}
            disabled={loadingData}
          >
            <i className="fa-solid fa-rotate-right" /> Refresh
          </button>
        }
        columns={[
          { key: 'file', label: 'BACKUP FILE' },
          { key: 'date', label: 'DATE & TIME' },
          { key: 'status', label: 'STATUS' },
          { key: 'size', label: 'FILE SIZE' },
          { key: 'by', label: 'CREATED BY' },
          { key: 'action', label: 'ACTION' },
        ]}
        rows={backups}
        emptyIcon="fa-solid fa-check"
        emptyTone="emerald"
        emptyTitle="No Backups Created Yet"
        emptySubtitle="Click 'Create Database Backup' above to generate your first SHA-256 verified snapshot."
        renderRow={(b) => (
          <tr key={b.backup_id}>
            <td>
              <strong>{b.filename}</strong>
              {b.notes && <div className="table-subtext">{b.notes}</div>}
            </td>
            <td>{formatDateTime(b.created_at)}</td>
            <td>
              <span className={`settings-pill ${b.status === 'failed' ? 'tone-warn' : 'tone-ok'}`}>
                {b.status}
              </span>
            </td>
            <td>{formatBytes(b.file_size_bytes)}</td>
            <td>{b.created_by_name}</td>
            <td>
              <div className="settings-inline-actions">
                <button
                  type="button"
                  className="btn-secondary-outline btn-xs"
                  onClick={() => handleDownloadBackup(b)}
                >
                  Download
                </button>
                <button
                  type="button"
                  className="btn-secondary-outline btn-xs"
                  disabled={verifyingId === b.backup_id}
                  onClick={() => handleVerifyBackup(b.backup_id)}
                >
                  {verifyingId === b.backup_id ? 'Checking...' : 'Verify'}
                </button>
                <button
                  type="button"
                  className="btn-danger-outline btn-xs"
                  onClick={() =>
                    setRestoreModal({
                      isOpen: true,
                      backup: b,
                      confirmationPhrase: '',
                      reason: '',
                      restoring: false,
                      error: '',
                    })
                  }
                >
                  Restore
                </button>
              </div>
            </td>
          </tr>
        )}
      />

      {/* B. ARCHIVE MANAGEMENT */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-box-archive" />
          </div>
          <div style={{ flex: 1 }}>
            <h3>B. Archive Management</h3>
            <p>
              Historical academic years, announcements, events, and pages are preserved safely and
              never deleted automatically. Manage and restore eligible records in the Archives module.
            </p>
          </div>
          <button
            type="button"
            className="btn-primary-maroon"
            onClick={() => navigate('/admin/archives')}
          >
            <i className="fa-solid fa-box-archive" /> Open Archives Module
          </button>
        </div>

        <div className="settings-mini-stats">
          <div className="settings-mini-stat">
            <span>Archived Academic Years</span>
            <strong>{archives.archived_academic_years ?? 0}</strong>
          </div>
          <div className="settings-mini-stat">
            <span>Archived Announcements</span>
            <strong>{archives.archived_announcements ?? 0}</strong>
          </div>
          <div className="settings-mini-stat">
            <span>Archived Events</span>
            <strong>{archives.archived_events ?? 0}</strong>
          </div>
          <div className="settings-mini-stat">
            <span>Archived Pages</span>
            <strong>{archives.archived_pages ?? 0}</strong>
          </div>
        </div>
      </div>

      {/* C. DATA RETENTION */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-hourglass-half" />
          </div>
          <div>
            <h3>C. Data Retention Review</h3>
            <p>
              Configure retention review thresholds. Historical academic records are never
              permanently deleted automatically; counts below indicate records eligible for manual
              administrative review.
            </p>
          </div>
        </div>

        <div className="settings-form-grid">
          <div className="form-group">
            <label htmlFor="retention_audit_logs_days">Audit Logs Review Threshold (Days)</label>
            <input
              id="retention_audit_logs_days"
              type="number"
              min={90}
              max={3650}
              value={settings.retention_audit_logs_days ?? 365}
              onChange={(e) =>
                onChange('retention_audit_logs_days', parseInt(e.target.value, 10) || 365)
              }
            />
            <span className="field-hint">
              Eligible for review: <strong>{retention.audit_logs_review ?? 0}</strong> record(s)
            </span>
          </div>

          <div className="form-group">
            <label htmlFor="retention_archived_posts_days">Archived Posts Review Threshold (Days)</label>
            <input
              id="retention_archived_posts_days"
              type="number"
              min={365}
              max={3650}
              value={settings.retention_archived_posts_days ?? 1095}
              onChange={(e) =>
                onChange('retention_archived_posts_days', parseInt(e.target.value, 10) || 1095)
              }
            />
            <span className="field-hint">
              Eligible for review: <strong>{retention.archived_posts_review ?? 0}</strong> record(s)
            </span>
          </div>

          <div className="form-group">
            <label htmlFor="retention_notifications_days">Read Notifications Review Threshold (Days)</label>
            <input
              id="retention_notifications_days"
              type="number"
              min={30}
              max={1095}
              value={settings.retention_notifications_days ?? 180}
              onChange={(e) =>
                onChange('retention_notifications_days', parseInt(e.target.value, 10) || 180)
              }
            />
            <span className="field-hint">
              Eligible for review: <strong>{retention.notifications_review ?? 0}</strong> record(s)
            </span>
          </div>
        </div>
      </div>

      {/* D. MAINTENANCE HISTORY TABLE (Reference Maroon Header Table) */}
      <SettingsTableCard
        icon="fa-solid fa-heart-pulse"
        title="D. System Maintenance & Backup History"
        countLabel="Records"
        itemLabel="events"
        pageSize={6}
        columns={[
          { key: 'action', label: 'MAINTENANCE ACTION' },
          { key: 'module', label: 'MODULE' },
          { key: 'actor', label: 'PERFORMED BY' },
          { key: 'outcome', label: 'STATUS' },
          { key: 'time', label: 'DATE & TIME' },
        ]}
        rows={maintHistory}
        emptyIcon="fa-solid fa-check"
        emptyTone="emerald"
        emptyTitle="No Maintenance Events Recorded"
        emptySubtitle="Maintenance toggles, backups, restorations, and school year transitions will be logged here."
        renderRow={(m) => (
          <tr key={m.log_id}>
            <td><strong>{m.action}</strong></td>
            <td><span className="settings-pill tone-neutral">{m.module}</span></td>
            <td>{m.actor_name}</td>
            <td>
              <span className={`settings-pill ${m.outcome === 'FAILURE' ? 'tone-warn' : 'tone-ok'}`}>
                {m.outcome || 'SUCCESS'}
              </span>
            </td>
            <td>{formatDateTime(m.created_at)}</td>
          </tr>
        )}
      />

      {/* Restricted Backup Restore Modal */}
      {restoreModal.isOpen && restoreModal.backup && (
        <div className="settings-modal-backdrop" role="dialog" aria-modal="true">
          <div className="settings-modal-box">
            <h3>Restricted Configuration Restore</h3>
            <p>
              You are about to restore system configuration settings from{' '}
              <strong>{restoreModal.backup.filename}</strong>. The server will first verify the
              SHA-256 checksum and automatically create a pre-restore safety snapshot. Historical
              academic years, posts, events, attendance, and audit logs will be preserved.
            </p>
            <form onSubmit={handleConfirmRestore}>
              <div className="form-group" style={{ marginBottom: '0.85rem' }}>
                <label htmlFor="restore-phrase">
                  Type <code>RESTORE BACKUP</code> to confirm *
                </label>
                <input
                  id="restore-phrase"
                  type="text"
                  value={restoreModal.confirmationPhrase}
                  onChange={(e) =>
                    setRestoreModal((p) => ({ ...p, confirmationPhrase: e.target.value, error: '' }))
                  }
                  placeholder="RESTORE BACKUP"
                  autoComplete="off"
                />
              </div>
              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label htmlFor="restore-reason">Reason for Restoration *</label>
                <textarea
                  id="restore-reason"
                  rows={2}
                  value={restoreModal.reason}
                  onChange={(e) =>
                    setRestoreModal((p) => ({ ...p, reason: e.target.value, error: '' }))
                  }
                  placeholder="Document why this configuration snapshot is being restored..."
                />
              </div>
              {restoreModal.error && (
                <div className="error-text" style={{ marginBottom: '0.75rem' }}>
                  {restoreModal.error}
                </div>
              )}
              <div className="settings-modal-actions">
                <button
                  type="button"
                  className="btn-secondary-outline"
                  disabled={restoreModal.restoring}
                  onClick={() =>
                    setRestoreModal({
                      isOpen: false,
                      backup: null,
                      confirmationPhrase: '',
                      reason: '',
                      restoring: false,
                      error: '',
                    })
                  }
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-danger-solid"
                  disabled={restoreModal.restoring}
                >
                  {restoreModal.restoring ? 'Restoring...' : 'Verify & Restore Settings'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DataManagementSection;
