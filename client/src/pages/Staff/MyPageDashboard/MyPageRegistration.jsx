import { useState, useEffect, useCallback } from 'react';
import MyPageManagementLayout from '../../../assets/components/MyPageManagementLayout';
import { RegistrationSubmissionPreview } from '../../../assets/components/EventRegistrationsManagerModal';
import Pagination from '../../../assets/components/Pagination';

export default function MyPageRegistration({ onSwitchToStaffDashboard }) {
  // Stats & Event Options State
  const [summary, setSummary] = useState({ total_registrations: 0, total_events_with_registrations: 0 });
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');

  // Table & Registrants Data State
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filter & Search Controls
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [paginationInfo, setPaginationInfo] = useState({ totalPages: 1, totalRecords: 0 });

  // Detail Inspection & Status Review Modal
  const [selectedRegistrant, setSelectedRegistrant] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reasonPrompt, setReasonPrompt] = useState(null); // { reg, action: 'reject' | 'remove' }
  const [reasonText, setReasonText] = useState('');
  const [reviewSaving, setReviewSaving] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Authentication Headers
  const getAuthHeaders = () => {
    const token = localStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` })
    };
  };

  // 1. Fetch Summary Totals
  const fetchSummary = async () => {
    try {
      const res = await fetch('/api/mypage/registrations/summary', { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setSummary(data);
      }
    } catch (err) {
      console.error('Failed to load summary stats:', err);
    }
  };

  // 2. Fetch Accessible Events Dropdown
  const fetchEvents = async () => {
    try {
      const res = await fetch('/api/mypage/registrations/events', { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        const eventList = data.events || [];
        setEvents(eventList);
        if (eventList.length > 0 && !selectedEventId) {
          setSelectedEventId(eventList[0].id);
        }
      }
    } catch (err) {
      console.error('Failed to fetch events:', err);
      setError('Unable to fetch accessible event list.');
    }
  };

  // 3. Fetch Registrants for Selected Event with Search & Pagination
  const fetchRegistrations = useCallback(async () => {
    if (!selectedEventId) {
      setLoading(false);
      setRegistrations([]);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        search: searchTerm,
        status: statusFilter,
        page: currentPage,
        limit: 10
      });

      const res = await fetch(`/api/mypage/registrations/events/${selectedEventId}/students?${params}`, {
        headers: getAuthHeaders()
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.message || 'Failed to fetch student registrations.');
      }

      const data = await res.json();
      setRegistrations(data.registrations || []);
      setPaginationInfo(data.pagination || { totalPages: 1, totalRecords: 0 });
    } catch (err) {
      setError(err.message);
      setRegistrations([]);
    } finally {
      setLoading(false);
    }
  }, [selectedEventId, searchTerm, statusFilter, currentPage]);

  useEffect(() => {
    fetchSummary();
    fetchEvents();
  }, []);

  useEffect(() => {
    fetchRegistrations();
  }, [fetchRegistrations]);

  // Load Single Registration Details
  const handleViewDetails = async (registrationId) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/mypage/registrations/events/${selectedEventId}/students/${registrationId}`, {
        headers: getAuthHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        setSelectedRegistrant(data);
      }
    } catch (err) {
      console.error('Failed to load detail modal:', err);
    } finally {
      setDetailLoading(false);
    }
  };

  // CSV Export
  const handleExportCSV = async () => {
    if (!selectedEventId) return;

    try {
      const response = await fetch(`/api/mypage/registrations/events/${selectedEventId}/export`, {
        headers: getAuthHeaders()
      });

      if (!response.ok) throw new Error('Export failed');

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `event_${selectedEventId}_registrations.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setToast({ type: 'error', message: 'Failed to export CSV: ' + err.message });
    }
  };

  const handleReviewStatus = async (reg, action, reason = '') => {
    if (!selectedEventId || !reg || reviewSaving) return;
    if ((action === 'reject' || action === 'remove') && !reason.trim()) {
      setToast({ type: 'error', message: 'Please provide a reason.' });
      return;
    }
    setReviewSaving(true);
    try {
      const res = await fetch(
        `/api/mypage/registrations/events/${selectedEventId}/students/${reg.id}/status`,
        {
          method: 'PUT',
          headers: getAuthHeaders(),
          body: JSON.stringify({ action, reason: reason.trim() }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToast({ type: 'error', message: data.message || 'Failed to update registration status.' });
        return;
      }
      setReasonPrompt(null);
      setReasonText('');
      setSelectedRegistrant((prev) =>
        prev && prev.id === reg.id
          ? {
              ...prev,
              status: action === 'approve' ? 'Registered' : 'Rejected',
              rejection_reason: action === 'approve' ? null : reason.trim(),
            }
          : prev
      );
      setToast({
        type: 'success',
        message: action === 'approve' ? 'Registration approved.' : 'Registration updated.',
      });
      await Promise.all([fetchSummary(), fetchEvents(), fetchRegistrations()]);
    } catch {
      setToast({ type: 'error', message: 'Network error while updating registration.' });
    } finally {
      setReviewSaving(false);
    }
  };

  const getStatusBadge = (status) => {
    switch (String(status).toLowerCase()) {
      case 'pending':
        return { label: 'Pending', bg: '#fef3c7', color: '#b45309', icon: 'fa-clock' };
      case 'rejected':
        return { label: 'Rejected', bg: '#ffe4e6', color: '#be123c', icon: 'fa-circle-xmark' };
      case 'cancelled':
        return { label: 'Cancelled', bg: '#f1f5f9', color: '#64748b', icon: 'fa-ban' };
      case 'registered':
      default:
        return { label: 'Accepted', bg: 'var(--emerald-100, #d1fae5)', color: 'var(--emerald-700, #047857)', icon: 'fa-circle-check' };
    }
  };

  return (
    <MyPageManagementLayout activeTab="registrations" onSwitchToStaffDashboard={onSwitchToStaffDashboard}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', width: '100%' }}>
        
        {/* ADMIN-OVERVIEW STYLE PAGE HEADER */}
        <div className="ov-page-header">
          <div className="ov-page-title-block">
            <div className="ov-breadcrumb">
              <i className="fa-solid fa-house" aria-hidden="true"></i>
              <span>Event Management</span>
              <span aria-hidden="true">/</span>
              <span className="is-current">Event Registrations</span>
            </div>
            <h1 className="overview-title">Event Registrations</h1>
          </div>

          <div className="ov-page-actions">
            <button
              type="button"
              className="ov-btn ov-btn-secondary"
              onClick={() => {
                fetchSummary();
                fetchEvents();
                fetchRegistrations();
              }}
              disabled={loading}
            >
              <i className={`fa-solid fa-rotate-right ${loading ? 'fa-spin' : ''}`} aria-hidden="true"></i>
              <span>Refresh</span>
            </button>

            <button
              type="button"
              className="ov-btn ov-btn-primary"
              disabled={!selectedEventId || registrations.length === 0}
              onClick={handleExportCSV}
              style={{
                opacity: selectedEventId && registrations.length > 0 ? 1 : 0.5,
                cursor: selectedEventId && registrations.length > 0 ? 'pointer' : 'not-allowed',
              }}
            >
              <i className="fa-solid fa-file-csv" aria-hidden="true"></i>
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {toast && (
          <div
            role="alert"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              padding: '0.75rem 1rem',
              borderRadius: '0.75rem',
              backgroundColor: toast.type === 'success' ? '#ecfdf5' : '#fef2f2',
              border: `1px solid ${toast.type === 'success' ? '#a7f3d0' : '#fecaca'}`,
              color: toast.type === 'success' ? '#047857' : '#b91c1c',
              fontSize: '0.84rem',
              fontWeight: 600,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
              <i className={`fa-solid ${toast.type === 'success' ? 'fa-circle-check' : 'fa-triangle-exclamation'}`} aria-hidden="true"></i>
              <span>{toast.message}</span>
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: '0.2rem' }}
            >
              <i className="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>
          </div>
        )}

        {/* ADMIN-OVERVIEW STYLE KPI CARDS */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '12px',
            width: '100%',
          }}
        >
          <div className="ov-kpi-card" style={{ cursor: 'default' }}>
            <div className="ov-kpi-top">
              <span className="ov-kpi-label">Total Registrations</span>
              <div className="ov-kpi-icon ov-icon-maroon" aria-hidden="true">
                <i className="fa-solid fa-users"></i>
              </div>
            </div>
            <div className="ov-kpi-value ov-val-maroon">
              {(Number(summary.total_registrations) || 0).toLocaleString()}
            </div>
            <div className="ov-kpi-subtext-line">
              <span>All Event Sign-ups</span>
            </div>
          </div>

          <div className="ov-kpi-card" style={{ cursor: 'default' }}>
            <div className="ov-kpi-top">
              <span className="ov-kpi-label">Events With Registrations</span>
              <div className="ov-kpi-icon ov-icon-maroon" aria-hidden="true">
                <i className="fa-solid fa-calendar-check"></i>
              </div>
            </div>
            <div className="ov-kpi-value ov-val-maroon">
              {(Number(summary.total_events_with_registrations) || 0).toLocaleString()}
            </div>
            <div className="ov-kpi-subtext-line">
              <span>Active Events</span>
            </div>
          </div>
        </div>

        {/* SINGLE-ROW SEARCH & FILTERS BAR */}
        <div className="ov-filter-bar-card">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '0.75rem',
              alignItems: 'end',
            }}
          >
            {/* Event Selector */}
            <div style={{ minWidth: 0 }}>
              <label htmlFor="reg-event-select" style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.04em', display: 'block', marginBottom: '0.35rem' }}>
                SELECT EVENT
              </label>
              <select
                id="reg-event-select"
                value={selectedEventId}
                onChange={(e) => { setSelectedEventId(e.target.value); setCurrentPage(1); }}
                style={{
                  width: '100%',
                  maxWidth: '100%',
                  height: '38px',
                  padding: '0 0.75rem',
                  borderRadius: '0.5rem',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#0f172a',
                  fontSize: '0.84rem',
                  fontWeight: 500,
                  outline: 'none',
                  boxSizing: 'border-box',
                  textOverflow: 'ellipsis'
                }}
              >
                {events.length === 0 && <option value="">No events available</option>}
                {events.map((evt) => {
                  const rawDate = evt.event_date || evt.date;
                  const parsedDate = rawDate ? new Date(rawDate) : null;
                  const formattedDate =
                    parsedDate && !Number.isNaN(parsedDate.getTime())
                      ? parsedDate.toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })
                      : '';
                  const regCount = Number(evt.registration_count) || 0;
                  const label = [
                    evt.title || 'Untitled Event',
                    formattedDate ? `— ${formattedDate}` : '',
                    `(${regCount} Registered)`,
                  ]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <option key={evt.id} value={evt.id}>
                      {label}
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Status Filter */}
            <div style={{ minWidth: 0 }}>
              <label htmlFor="reg-status-select" style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.04em', display: 'block', marginBottom: '0.35rem' }}>
                REGISTRATION STATUS
              </label>
              <select
                id="reg-status-select"
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
                style={{
                  width: '100%',
                  maxWidth: '100%',
                  height: '38px',
                  padding: '0 0.75rem',
                  borderRadius: '0.5rem',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#0f172a',
                  fontSize: '0.84rem',
                  fontWeight: 500,
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              >
                <option value="all">All Statuses</option>
                <option value="pending">Pending Approval</option>
                <option value="registered">Accepted / Registered</option>
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            {/* Search Field */}
            <div style={{ minWidth: 0 }}>
              <label htmlFor="reg-search-input" style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.04em', display: 'block', marginBottom: '0.35rem' }}>
                SEARCH REGISTRANT
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', height: '38px', padding: '0 0.85rem', border: '1px solid #cbd5e1', borderRadius: '0.5rem', backgroundColor: '#f8fafc', boxSizing: 'border-box' }}>
                <i className="fa-solid fa-magnifying-glass" style={{ color: '#94a3b8', fontSize: '0.825rem' }}></i>
                <input
                  id="reg-search-input"
                  type="text"
                  placeholder="Search by student name, ID, or email..."
                  value={searchTerm}
                  onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    border: 'none',
                    outline: 'none',
                    backgroundColor: 'transparent',
                    color: '#0f172a',
                    fontSize: '0.84rem',
                    fontFamily: 'inherit'
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* REGISTRATIONS TABLE CARD */}
        <div
          className="ov-card ov-activity-card"
          style={{
            padding: 0,
            overflow: 'hidden',
            borderRadius: '14px',
            border: '1px solid #cbd5e1',
            backgroundColor: '#ffffff',
            boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)'
          }}
        >
          {error && (
            <div style={{ padding: '0.85rem 1.25rem', color: '#be123c', backgroundColor: '#fff1f2', borderBottom: '1px solid #fecdd3', fontSize: '0.8125rem', fontWeight: 600 }}>
              {error}
            </div>
          )}

          <div className="table-responsive">
            <table className="ov-activity-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.8125rem' }}>
              <thead>
                <tr>
                  <th style={{ borderTop: 'none', padding: '0.85rem 1.25rem' }}>Student</th>
                  <th style={{ borderTop: 'none', padding: '0.85rem 1rem' }}>Student ID</th>
                  <th style={{ borderTop: 'none', padding: '0.85rem 1rem' }}>College / Program</th>
                  <th style={{ borderTop: 'none', padding: '0.85rem 1rem', whiteSpace: 'nowrap' }}>Registered Date</th>
                  <th style={{ borderTop: 'none', padding: '0.85rem 1rem' }}>Status</th>
                  <th style={{ borderTop: 'none', padding: '0.85rem 1.25rem', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="6" style={{ padding: '3rem 1rem', textAlign: 'center', color: '#64748b', borderBottom: 'none' }}>
                      <i className="fa-solid fa-circle-notch fa-spin" style={{ color: '#881337', marginRight: '0.5rem' }}></i>
                      Loading registration records...
                    </td>
                  </tr>
                ) : registrations.length === 0 ? (
                  <tr>
                    <td colSpan="6" style={{ padding: '3.25rem 1rem', textAlign: 'center', borderBottom: 'none' }}>
                      <div style={{ display: 'inline-flex', width: '3rem', height: '3rem', borderRadius: '9999px', backgroundColor: '#fff1f2', border: '1px solid #fecdd3', color: '#881337', alignItems: 'center', justifyContent: 'center', fontSize: '1.15rem', marginBottom: '0.7rem' }}>
                        <i className="fa-solid fa-users"></i>
                      </div>
                      <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f172a' }}>
                        No student registrations found
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.25rem' }}>
                        Registered students for the selected event and filter will appear here.
                      </div>
                    </td>
                  </tr>
                ) : (
                  registrations.map((reg) => {
                    const badge = getStatusBadge(reg.status);
                    return (
                      <tr key={reg.id} style={{ transition: 'background-color 0.15s ease' }}>
                        <td style={{ padding: '0.85rem 1.25rem' }}>
                          <div style={{ fontWeight: 700, color: '#0f172a' }}>{reg.student_name}</div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '1px' }}>{reg.email}</div>
                        </td>

                        <td style={{ padding: '0.85rem 1rem', color: '#334155', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                          {reg.student_id || 'N/A'}
                        </td>

                        <td style={{ padding: '0.85rem 1rem' }}>
                          <div style={{ color: '#0f172a', fontWeight: 600 }}>{reg.program || 'N/A'}</div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '1px' }}>{reg.college || ''}</div>
                        </td>

                        <td style={{ padding: '0.85rem 1rem', color: '#475569', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                          {reg.registered_at ? new Date(reg.registered_at).toLocaleDateString() : 'N/A'}
                        </td>

                        <td style={{ padding: '0.85rem 1rem' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              backgroundColor: badge.bg,
                              color: badge.color,
                              padding: '0.22rem 0.6rem',
                              borderRadius: '9999px',
                              fontSize: '0.72rem',
                              fontWeight: 700
                            }}
                          >
                            <i className={`fa-solid ${badge.icon}`} style={{ fontSize: '9px' }}></i>
                            {badge.label}
                          </span>
                        </td>

                        <td style={{ padding: '0.85rem 1.25rem', textAlign: 'right' }}>
                          <button
                            type="button"
                            className="action-btn"
                            onClick={() => handleViewDetails(reg.id)}
                            title="View registration details"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              border: '1px solid #cbd5e1',
                              backgroundColor: '#ffffff',
                              color: '#0f172a',
                              borderRadius: '9999px',
                              padding: '0.32rem 0.8rem',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                          >
                            <i className="fa-solid fa-eye" style={{ color: '#881337' }}></i>
                            <span>View</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* PAGINATION */}
          <Pagination
            currentPage={currentPage}
            totalPages={Math.max(1, paginationInfo.totalPages || 1)}
            totalRecords={paginationInfo.totalRecords ?? registrations.length}
            pageSize={10}
            onPageChange={(page) => setCurrentPage(page)}
            loading={loading}
            itemLabel="registrations"
          />
        </div>

        {/* DETAILS MODAL */}
        {selectedRegistrant && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.5)',
              backdropFilter: 'blur(4px)',
              zIndex: 1000,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0.75rem',
              backdropFilter: 'blur(3px)'
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedRegistrant(null);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="reg-details-modal-title"
              style={{
                maxWidth: '620px',
                width: '100%',
                maxHeight: 'calc(100dvh - 1.5rem)',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                backgroundColor: '#ffffff',
                borderRadius: '16px',
                border: '1px solid #e2e8f0',
                boxShadow: '0 20px 40px -8px rgba(15, 23, 42, 0.22)'
              }}
            >
              {/* Modal Header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  padding: '1rem 1.35rem',
                  borderBottom: '1px solid #e2e8f0',
                  background: 'linear-gradient(180deg, #fff1f2 0%, #ffffff 100%)',
                  flexShrink: 0
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                  <span
                    style={{
                      width: '38px',
                      height: '38px',
                      borderRadius: '10px',
                      backgroundColor: '#7B0D1E',
                      color: '#ffffff',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1rem',
                      flexShrink: 0
                    }}
                    aria-hidden="true"
                  >
                    <i className="fa-solid fa-id-card"></i>
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <h3 id="reg-details-modal-title" className="ov-card-title" style={{ margin: 0 }}>
                      Registration Details
                    </h3>
                    <p
                      className="ov-card-desc"
                      style={{ margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                    >
                      {selectedRegistrant.event_title || 'Event Registration'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="ov-btn ov-btn-ghost ov-btn-sm"
                  onClick={() => setSelectedRegistrant(null)}
                  aria-label="Close registration details"
                >
                  <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                </button>
              </div>

              {/* Scrollable Modal Body */}
              <div
                style={{
                  padding: '1.25rem 1.35rem',
                  overflowY: 'auto',
                  backgroundColor: '#f8fafc',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  fontSize: '0.8125rem'
                }}
              >
                {detailLoading ? (
                  <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                    Loading registration details...
                  </div>
                ) : (
                  <>
                    {/* Student Identity & Status Card */}
                    <div
                      style={{
                        padding: '0.95rem 1.1rem',
                        backgroundColor: '#ffffff',
                        borderRadius: '12px',
                        border: '1px solid #e2e8f0',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.75rem',
                        boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                        <span
                          style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '9999px',
                            backgroundColor: '#fff1f2',
                            color: '#881337',
                            border: '1px solid #fecdd3',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 800,
                            fontSize: '0.85rem',
                            flexShrink: 0
                          }}
                          aria-hidden="true"
                        >
                          {String(selectedRegistrant.student_name || 'ST')
                            .trim()
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((w) => w[0]?.toUpperCase() || '')
                            .join('') || 'ST'}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: '0.975rem', color: '#0f172a' }}>
                            {selectedRegistrant.student_name}
                          </div>
                          <div style={{ color: '#64748b', fontSize: '0.75rem', marginTop: '2px', wordBreak: 'break-word' }}>
                            ID: {selectedRegistrant.student_id || 'N/A'} • {selectedRegistrant.email}
                          </div>
                        </div>
                      </div>

                      {(() => {
                        const statusLower = String(selectedRegistrant.status || '').toLowerCase();
                        const badgeStyle =
                          statusLower === 'registered'
                            ? { backgroundColor: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0' }
                            : statusLower === 'pending'
                              ? { backgroundColor: '#fffbeb', color: '#b45309', border: '1px solid #fde68a' }
                              : { backgroundColor: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca' };
                        return (
                          <span
                            style={{
                              ...badgeStyle,
                              padding: '0.28rem 0.7rem',
                              borderRadius: '9999px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              textTransform: 'uppercase',
                              letterSpacing: '0.03em',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {selectedRegistrant.status}
                          </span>
                        );
                      })()}
                    </div>

                    {/* Structured Info Grid */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                        gap: '0.75rem'
                      }}
                    >
                      <div style={{ padding: '0.8rem 0.95rem', backgroundColor: '#ffffff', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                        <span className="ov-filter-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: '0.25rem' }}>
                          <i className="fa-solid fa-building-columns" style={{ color: '#881337' }} aria-hidden="true"></i>
                          <span>COLLEGE</span>
                        </span>
                        <div style={{ fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>
                          {selectedRegistrant.college || 'N/A'}
                        </div>
                      </div>

                      <div style={{ padding: '0.8rem 0.95rem', backgroundColor: '#ffffff', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                        <span className="ov-filter-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: '0.25rem' }}>
                          <i className="fa-solid fa-graduation-cap" style={{ color: '#881337' }} aria-hidden="true"></i>
                          <span>PROGRAM &amp; YEAR</span>
                        </span>
                        <div style={{ fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>
                          {selectedRegistrant.program || 'N/A'} {selectedRegistrant.year_level ? `(${selectedRegistrant.year_level})` : ''}
                        </div>
                      </div>

                      <div style={{ padding: '0.8rem 0.95rem', backgroundColor: '#ffffff', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                        <span className="ov-filter-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: '0.25rem' }}>
                          <i className="fa-solid fa-calendar-days" style={{ color: '#881337' }} aria-hidden="true"></i>
                          <span>EVENT</span>
                        </span>
                        <div style={{ fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>
                          {selectedRegistrant.event_title}
                        </div>
                      </div>

                      <div style={{ padding: '0.8rem 0.95rem', backgroundColor: '#ffffff', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                        <span className="ov-filter-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: '0.25rem' }}>
                          <i className="fa-regular fa-clock" style={{ color: '#881337' }} aria-hidden="true"></i>
                          <span>REGISTRATION DATE</span>
                        </span>
                        <div style={{ fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>
                          {selectedRegistrant.registered_at ? new Date(selectedRegistrant.registered_at).toLocaleString() : 'N/A'}
                        </div>
                      </div>
                    </div>

                    {selectedRegistrant.rejection_reason && (
                      <div style={{ padding: '0.75rem 0.95rem', borderRadius: '10px', backgroundColor: '#fff1f2', border: '1px solid #fecdd3', color: '#9f1239' }}>
                        <strong>Decline / Removal Reason:</strong> {selectedRegistrant.rejection_reason}
                      </div>
                    )}

                    {/* Submitted Requirements Card */}
                    <div style={{ padding: '0.95rem 1.05rem', backgroundColor: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', color: '#475569', fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.04em', marginBottom: '0.65rem' }}>
                        <i className="fa-solid fa-file-circle-check" style={{ color: '#881337' }} aria-hidden="true"></i>
                        <span>SUBMITTED REQUIREMENTS</span>
                      </span>
                      <RegistrationSubmissionPreview
                        submissionData={selectedRegistrant.submission_data}
                        requirements={selectedRegistrant.registration_requirements || []}
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Sticky Modal Footer */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  flexWrap: 'wrap',
                  padding: '0.95rem 1.35rem',
                  borderTop: '1px solid #e2e8f0',
                  backgroundColor: '#ffffff',
                  flexShrink: 0
                }}
              >
                <button
                  type="button"
                  className="ov-btn ov-btn-ghost"
                  onClick={() => setSelectedRegistrant(null)}
                >
                  Close
                </button>

                {!detailLoading && (
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {String(selectedRegistrant.status).toLowerCase() === 'pending' && (
                      <>
                        <button
                          type="button"
                          className="ov-btn ov-btn-deep"
                          disabled={reviewSaving}
                          onClick={() => { setReasonPrompt({ reg: selectedRegistrant, action: 'reject' }); setReasonText(''); }}
                        >
                          <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          className="ov-btn ov-btn-primary"
                          disabled={reviewSaving}
                          onClick={() => handleReviewStatus(selectedRegistrant, 'approve')}
                        >
                          <i className="fa-solid fa-check" aria-hidden="true"></i>
                          <span>Approve</span>
                        </button>
                      </>
                    )}
                    {String(selectedRegistrant.status).toLowerCase() === 'registered' && (
                      <button
                        type="button"
                        className="ov-btn ov-btn-deep"
                        disabled={reviewSaving}
                        onClick={() => { setReasonPrompt({ reg: selectedRegistrant, action: 'remove' }); setReasonText(''); }}
                      >
                        <i className="fa-solid fa-user-minus" aria-hidden="true"></i>
                        <span>Remove Registration</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {reasonPrompt && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.65)',
              zIndex: 1200,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem'
            }}
            onClick={() => !reviewSaving && setReasonPrompt(null)}
          >
            <div
              style={{ backgroundColor: '#ffffff', borderRadius: '1rem', maxWidth: '420px', width: '100%', padding: '1.25rem', boxShadow: '0 20px 40px rgba(15,23,42,0.25)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <h4 style={{ margin: '0 0 0.4rem 0', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                {reasonPrompt.action === 'remove' ? 'Remove Registration' : 'Reject Registration'}
              </h4>
              <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.8125rem', color: '#475569' }}>
                Enter the reason for <strong>{reasonPrompt.reg.student_name}</strong>. It will be sent to their notifications.
              </p>
              <textarea
                rows="3"
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder="Reason..."
                style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.875rem', boxSizing: 'border-box' }}
                autoFocus
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.875rem' }}>
                <button
                  type="button"
                  disabled={reviewSaving}
                  onClick={() => setReasonPrompt(null)}
                  style={{ padding: '0.45rem 0.9rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', color: '#334155', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={reviewSaving || !reasonText.trim()}
                  onClick={() => handleReviewStatus(reasonPrompt.reg, reasonPrompt.action, reasonText)}
                  style={{ padding: '0.45rem 1rem', borderRadius: '0.5rem', border: 'none', backgroundColor: '#e11d48', color: '#ffffff', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', opacity: !reasonText.trim() ? 0.6 : 1 }}
                >
                  {reviewSaving ? 'Sending...' : 'Confirm & Notify'}
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </MyPageManagementLayout>
  );
}