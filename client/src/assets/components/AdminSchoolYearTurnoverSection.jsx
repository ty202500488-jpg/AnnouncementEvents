import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Pagination from './Pagination';

const STATUS_BADGE_STYLES = {
  Active: { bg: '#dcfce7', color: '#166534', border: '#bbf7d0' },
  Ready: { bg: '#dcfce7', color: '#166534', border: '#bbf7d0' },
  Approved: { bg: '#dcfce7', color: '#166534', border: '#bbf7d0' },
  Applied: { bg: '#dcfce7', color: '#166534', border: '#bbf7d0' },
  Completed: { bg: '#dcfce7', color: '#166534', border: '#bbf7d0' },
  'Pending Admin Approval': { bg: '#fef3c7', color: '#92400e', border: '#fde68a' },
  'Pending Incoming Acceptance': { bg: '#e0f2fe', color: '#075985', border: '#bae6fd' },
  'Pending Review': { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' },
  Pending: { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' },
  Retain: { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  Transfer: { bg: '#fff1f2', color: '#881337', border: '#fecdd3' },
  Vacant: { bg: '#fef3c7', color: '#92400e', border: '#fde68a' },
  Rejected: { bg: '#fee2e2', color: '#991b1b', border: '#fecaca' },
  Cancelled: { bg: '#f1f5f9', color: '#64748b', border: '#cbd5e1' },
};

function StatusChip({ label }) {
  const style = STATUS_BADGE_STYLES[label] || STATUS_BADGE_STYLES.Pending;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '0.18rem 0.55rem',
        borderRadius: '9999px',
        fontSize: '0.7rem',
        fontWeight: 700,
        backgroundColor: style.bg,
        color: style.color,
        border: `1px solid ${style.border}`,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </span>
  );
}

export default function AdminSchoolYearTurnoverSection({ onSchoolYearActivated, showNotification }) {
  const [subTab, setSubTab] = useState('turnover'); // 'turnover' | 'requests' | 'vacant' | 'history'
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);
  const [transferRequests, setTransferRequests] = useState([]);
  const [candidates, setCandidates] = useState([]);

  // Initiate transition state
  const [selectedUpcomingId, setSelectedUpcomingId] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Filters & Pagination for Annual Turnover table
  const [pageSearch, setPageSearch] = useState('');
  const [decisionFilter, setDecisionFilter] = useState('all');
  const [tablePage, setTablePage] = useState(1);
  const [tablePageSize, setTablePageSize] = useState(8);

  // Transfer Request filters
  const [reqSearch, setReqSearch] = useState('');
  const [reqStatusFilter, setReqStatusFilter] = useState('all');

  // Transfer Modal (for setting a page decision to Transfer or assigning a Vacant page)
  const [transferModal, setTransferModal] = useState(null); // { mode: 'decision' | 'vacant', pageId, pageName, currentStaffName }
  const [modalCandidateId, setModalCandidateId] = useState('');
  const [modalDesignation, setModalDesignation] = useState('Page Administrator');
  const [modalRemarks, setModalRemarks] = useState('');

  // Admin Review Modal for Transfer Requests
  const [reviewModal, setReviewModal] = useState(null); // { request, decision: 'approve' | 'reject' }
  const [reviewRemarks, setReviewRemarks] = useState('');

  // Final Activation Confirmation Modal
  const [activateModalOpen, setActivateModalOpen] = useState(false);
  const [activationReason, setActivationReason] = useState('');

  const authHeaders = useCallback(() => {
    const token = localStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, []);

  const notify = useCallback(
    (type, msg) => {
      if (typeof showNotification === 'function') {
        showNotification(type, msg);
      }
    },
    [showNotification]
  );

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const headers = authHeaders();
      const [ovRes, reqRes, candRes] = await Promise.all([
        fetch('/api/admin/school-year-transitions/overview', { headers }),
        fetch('/api/admin/turnover/requests', { headers }),
        fetch('/api/admin/turnover/eligible-candidates', { headers }),
      ]);

      if (ovRes.ok) {
        const ovData = await ovRes.json();
        setOverview(ovData);
        if (ovData.upcomingYears?.length > 0) {
          setSelectedUpcomingId((prev) => prev || String(ovData.upcomingYears[0].academic_year_id));
        }
      }
      if (reqRes.ok) {
        const reqData = await reqRes.json();
        setTransferRequests(reqData.requests || []);
      }
      if (candRes.ok) {
        const candData = await candRes.json();
        setCandidates(candData.candidates || []);
      }
    } catch (err) {
      console.error('Failed to load turnover overview:', err);
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const activeTransition = overview?.activeTransition || null;
  const decisions = activeTransition?.decisions || [];
  const validation = activeTransition?.validation || null;
  const pendingItems = activeTransition?.pendingItems || {};

  const filteredDecisions = useMemo(() => {
    const q = pageSearch.trim().toLowerCase();
    return decisions.filter((d) => {
      if (decisionFilter !== 'all' && d.decision !== decisionFilter) return false;
      if (!q) return true;
      return (
        String(d.page_name || '').toLowerCase().includes(q) ||
        String(d.previous_staff_name || '').toLowerCase().includes(q) ||
        String(d.incoming_staff_name || '').toLowerCase().includes(q) ||
        String(d.page_category || '').toLowerCase().includes(q)
      );
    });
  }, [decisions, pageSearch, decisionFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredDecisions.length / tablePageSize));
  const pagedDecisions = filteredDecisions.slice(
    (tablePage - 1) * tablePageSize,
    tablePage * tablePageSize
  );

  const filteredRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return transferRequests.filter((r) => {
      if (reqStatusFilter !== 'all' && r.status !== reqStatusFilter) return false;
      if (!q) return true;
      return (
        String(r.page_name || '').toLowerCase().includes(q) ||
        String(r.outgoing_staff_name || '').toLowerCase().includes(q) ||
        String(r.incoming_staff_name || '').toLowerCase().includes(q) ||
        String(r.designation || '').toLowerCase().includes(q)
      );
    });
  }, [transferRequests, reqSearch, reqStatusFilter]);

  const handleInitiateTransition = async () => {
    if (!selectedUpcomingId) {
      notify('error', 'Please select an Upcoming school year first.');
      return;
    }
    setActionBusy(true);
    try {
      const res = await fetch('/api/admin/school-year-transitions/initiate', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ toAcademicYearId: Number(selectedUpcomingId) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to initiate transition.');
      notify('success', data.message || 'Annual school year transition initiated.');
      await loadAll();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleTogglePendingReviewed = async (nextVal) => {
    if (!activeTransition?.transition?.transition_id) return;
    setActionBusy(true);
    try {
      const res = await fetch(
        `/api/admin/school-year-transitions/${activeTransition.transition.transition_id}/pending-reviewed`,
        {
          method: 'PATCH',
          headers: authHeaders(),
          body: JSON.stringify({ reviewed: nextVal }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to update pending review.');
      notify('success', 'Pending activities review acknowledged.');
      await loadAll();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleQuickDecision = async (pageId, decision) => {
    if (!activeTransition?.transition?.transition_id) return;
    setActionBusy(true);
    try {
      const res = await fetch(
        `/api/admin/school-year-transitions/${activeTransition.transition.transition_id}/decisions/${pageId}`,
        {
          method: 'PUT',
          headers: authHeaders(),
          body: JSON.stringify({ decision }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || `Failed to save ${decision} decision.`);
      notify('success', data.message || `Page marked as ${decision}.`);
      await loadAll();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleSubmitTransferModal = async (e) => {
    e.preventDefault();
    if (!transferModal || !modalCandidateId) {
      notify('error', 'Please select a verified WMSU account.');
      return;
    }
    setActionBusy(true);
    try {
      const url =
        transferModal.mode === 'vacant'
          ? `/api/admin/pages/${transferModal.pageId}/assign-vacant`
          : `/api/admin/school-year-transitions/${activeTransition.transition.transition_id}/decisions/${transferModal.pageId}`;
      const method = transferModal.mode === 'vacant' ? 'POST' : 'PUT';
      const body =
        transferModal.mode === 'vacant'
          ? {
              incomingStaffId: Number(modalCandidateId),
              designation: modalDesignation.trim() || 'Page Administrator',
              reason: modalRemarks.trim() || 'Assigned Manager to Vacant Page',
            }
          : {
              decision: 'Transfer',
              incomingStaffId: Number(modalCandidateId),
              incomingDesignation: modalDesignation.trim() || 'Page Administrator',
              remarks: modalRemarks.trim() || 'Annual Staff Turnover',
            };

      const res = await fetch(url, { method, headers: authHeaders(), body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Action failed.');
      notify('success', data.message || 'Assignment updated.');
      setTransferModal(null);
      setModalCandidateId('');
      setModalRemarks('');
      await loadAll();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleSubmitReviewRequest = async (e) => {
    e.preventDefault();
    if (!reviewModal) return;
    setActionBusy(true);
    try {
      const res = await fetch(
        `/api/admin/turnover/requests/${reviewModal.request.transfer_id}/review`,
        {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            decision: reviewModal.decision,
            remarks: reviewRemarks.trim(),
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Review failed.');
      notify('success', data.message || 'Turnover request updated.');
      setReviewModal(null);
      setReviewRemarks('');
      await loadAll();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleFinalizeActivation = async (e) => {
    e.preventDefault();
    if (!activeTransition?.transition?.transition_id) return;
    setActionBusy(true);
    try {
      const res = await fetch(
        `/api/admin/school-year-transitions/${activeTransition.transition.transition_id}/activate`,
        {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ reason: activationReason.trim() }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Activation validation failed.');
      notify('success', data.message || 'New Academic Year activated successfully.');
      setActivateModalOpen(false);
      setActivationReason('');
      await loadAll();
      if (typeof onSchoolYearActivated === 'function') {
        onSchoolYearActivated();
      }
    } catch (err) {
      notify('error', err.message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancelTransition = async () => {
    if (!activeTransition?.transition?.transition_id) return;
    setActionBusy(true);
    try {
      const res = await fetch(
        `/api/admin/school-year-transitions/${activeTransition.transition.transition_id}/cancel`,
        { method: 'POST', headers: authHeaders() }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to cancel transition.');
      notify('success', data.message || 'Transition cancelled.');
      await loadAll();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setActionBusy(false);
    }
  };

  if (loading && !overview) {
    return (
      <div style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', fontSize: '0.875rem' }}>
        <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: '0.45rem', color: '#7B0D1E' }}></i>
        Loading Annual Staff Turnover &amp; Transition status...
      </div>
    );
  }

  const stats = overview?.overviewStats || {};
  const stages = [
    { label: '1. Review Records', done: Boolean(activeTransition) },
    { label: '2. Pending Items', done: Boolean(activeTransition?.transition?.pending_reviewed) },
    { label: '3. Staff Review', done: Boolean(validation && validation.counts.unreviewedPages === 0 && validation.counts.totalPages >= 0) },
    { label: '4. Incoming Acceptance', done: Boolean(validation && validation.counts.awaitingAcceptanceCount === 0 && validation.counts.unreviewedPages === 0) },
    { label: '5. Ready to Activate', done: Boolean(validation?.ready) },
  ];

  return (
    <div className="sy-turnover-root">
      {/* Overview KPI Strip (Matching Post Approvals Reference Style) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
          gap: '0.85rem',
          marginBottom: '1.15rem',
        }}
      >
        {[
          { label: 'Org Pages', value: stats.totalOrgPages ?? 0, icon: 'fa-building-columns', tone: 'tone-maroon' },
          { label: 'Reviewed Assignments', value: stats.reviewedAssignments ?? 0, icon: 'fa-user-check', tone: 'tone-emerald' },
          { label: 'Pending Transfers', value: stats.pendingTransfers ?? 0, icon: 'fa-right-left', tone: 'tone-amber' },
          { label: 'Vacant Pages', value: stats.vacantPages ?? 0, icon: 'fa-door-open', tone: 'tone-maroon' },
          { label: 'Archived Records', value: stats.totalArchivedRecords ?? 0, icon: 'fa-box-archive', tone: 'tone-slate' },
        ].map((kpi) => (
          <div key={kpi.label} className="wmsu-kpi-card" style={{ cursor: 'default' }}>
            <div className="wmsu-kpi-copy">
              <span className="wmsu-kpi-label">{kpi.label}</span>
              <strong className="wmsu-kpi-value">{kpi.value}</strong>
            </div>
            <div className={`wmsu-kpi-icon-box ${kpi.tone}`}>
              <i className={`fa-solid ${kpi.icon}`} />
            </div>
          </div>
        ))}
      </div>

      {/* Clean Segmented Sub-navigation Tabs */}
      <div className="sy-turnover-tab-bar" role="tablist" aria-label="Turnover views">
        {[
          { id: 'turnover', label: 'Annual Staff Turnover', icon: 'fa-users-gear' },
          { id: 'requests', label: `Transfer Requests (${stats.pendingTransfers || 0})`, icon: 'fa-right-left' },
          { id: 'vacant', label: `Vacant Pages (${stats.vacantPages || 0})`, icon: 'fa-door-open' },
          { id: 'history', label: 'Transition History', icon: 'fa-clock-rotate-left' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={subTab === tab.id}
            className={`sy-turnover-tab-btn ${subTab === tab.id ? 'is-active' : ''}`}
            onClick={() => setSubTab(tab.id)}
          >
            <i className={`fa-solid ${tab.icon}`} aria-hidden="true"></i>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: ANNUAL STAFF TURNOVER & CONTROLLED TRANSITION */}
      {subTab === 'turnover' && (
        <div>
          {!activeTransition ? (
            <div className="settings-card sy-transition-launch-card">
              <div className="sy-transition-launch-info">
                <div className="card-header-icon">
                  <i className="fa-solid fa-arrows-rotate" aria-hidden="true" />
                </div>
                <div className="sy-transition-launch-copy">
                  <h3>Controlled School Year Transition &amp; Annual Staff Turnover</h3>
                  <p>
                    Start the guided workflow to review pending activities, archive the current
                    academic year, and confirm Retain, Transfer, or Vacant decisions for every page
                    before activating the next school year.
                  </p>
                </div>
              </div>

              <div className="sy-transition-launch-actions">
                <select
                  value={selectedUpcomingId}
                  onChange={(e) => setSelectedUpcomingId(e.target.value)}
                  className="sy-transition-select"
                  aria-label="Select upcoming school year"
                >
                  <option value="">Select Upcoming School Year...</option>
                  {(overview?.upcomingYears || []).map((y) => (
                    <option key={y.academic_year_id} value={y.academic_year_id}>
                      SY {y.start_year}–{y.end_year} ({y.semester})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={actionBusy || !selectedUpcomingId}
                  onClick={handleInitiateTransition}
                  className="btn-primary-maroon sy-transition-start-btn"
                >
                  <i className="fa-solid fa-play" aria-hidden="true" />
                  <span>Start Annual Transition</span>
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Transition Progress Stepper */}
              <div
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '0.85rem',
                  padding: '1rem 1.15rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#7B0D1E', textTransform: 'uppercase' }}>
                      Active School Year Transition
                    </div>
                    <div style={{ fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
                      {activeTransition.transition.from_start_year
                        ? `SY ${activeTransition.transition.from_start_year}–${activeTransition.transition.from_end_year} (${activeTransition.transition.from_semester})`
                        : 'Current Year'}{' '}
                      → SY {activeTransition.transition.to_start_year}–{activeTransition.transition.to_end_year} ({activeTransition.transition.to_semester})
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={handleCancelTransition}
                      style={{
                        padding: '0.4rem 0.75rem',
                        borderRadius: '0.45rem',
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#ffffff',
                        color: '#475569',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Cancel Transition
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy || !validation?.ready}
                      onClick={() => setActivateModalOpen(true)}
                      className="btn btn-primary"
                      style={{ opacity: validation?.ready ? 1 : 0.55 }}
                    >
                      <i className="fa-solid fa-power-off"></i> Activate New School Year
                    </button>
                  </div>
                </div>

                {/* Progress Steps */}
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
                  {stages.map((st) => (
                    <span
                      key={st.label}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                        padding: '0.25rem 0.6rem',
                        borderRadius: '9999px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        backgroundColor: st.done ? '#dcfce7' : '#f1f5f9',
                        color: st.done ? '#166534' : '#64748b',
                        border: `1px solid ${st.done ? '#bbf7d0' : '#e2e8f0'}`,
                      }}
                    >
                      <i className={`fa-solid ${st.done ? 'fa-circle-check' : 'fa-circle'}`}></i>
                      {st.label}
                    </span>
                  ))}
                </div>

                {/* Step 1 & 2 Pending Activities Review Bar */}
                <div
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '0.6rem',
                    padding: '0.75rem 0.9rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                  }}
                >
                  <div style={{ fontSize: '0.78rem', color: '#334155' }}>
                    <strong>Current Year Summary:</strong> {pendingItems.totalAnnouncements || 0} Announcements &bull;{' '}
                    {pendingItems.totalEvents || 0} Events &bull; {pendingItems.totalRegistrations || 0} Registrations &bull;{' '}
                    {pendingItems.totalAttendance || 0} Attendance &bull;{' '}
                    <span style={{ color: '#b45309', fontWeight: 700 }}>
                      {(pendingItems.pendingAnnouncements || 0) + (pendingItems.pendingEvents || 0)} Pending Approvals
                    </span>{' '}
                    &bull;{' '}
                    <span style={{ color: '#0369a1', fontWeight: 700 }}>
                      {pendingItems.unfinishedEvents || 0} Ongoing/Unfinished Events
                    </span>
                  </div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', fontWeight: 700, color: '#0f172a', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(activeTransition.transition.pending_reviewed)}
                      disabled={actionBusy}
                      onChange={(e) => handleTogglePendingReviewed(e.target.checked)}
                    />
                    Pending activities &amp; unfinished events reviewed
                  </label>
                </div>

                {/* Blockers List */}
                {validation && !validation.ready && validation.blockers.length > 0 && (
                  <div
                    style={{
                      marginTop: '0.75rem',
                      padding: '0.65rem 0.85rem',
                      borderRadius: '0.55rem',
                      backgroundColor: '#fffbeb',
                      border: '1px solid #fde68a',
                      color: '#92400e',
                      fontSize: '0.78rem',
                    }}
                  >
                    <strong>Activation Blockers:</strong>
                    <ul style={{ margin: '0.25rem 0 0 1.1rem', padding: 0 }}>
                      {validation.blockers.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Annual Staff Turnover Review Table */}
              <div className="history-subsection" style={{ marginTop: 0 }}>
                <div className="sy-history-toolbar">
                  <h3 style={{ margin: 0 }}>
                    <i className="fa-solid fa-users-gear"></i> Annual Staff Assignment Review ({decisions.length} Pages)
                  </h3>
                  <div className="sy-history-filters">
                    <input
                      type="text"
                      placeholder="Search page or staff..."
                      value={pageSearch}
                      onChange={(e) => {
                        setPageSearch(e.target.value);
                        setTablePage(1);
                      }}
                      className="sy-filter-control"
                    />
                    <select
                      value={decisionFilter}
                      onChange={(e) => {
                        setDecisionFilter(e.target.value);
                        setTablePage(1);
                      }}
                      className="sy-filter-control"
                    >
                      <option value="all">All Decisions</option>
                      <option value="Pending">Pending</option>
                      <option value="Retain">Retain</option>
                      <option value="Transfer">Transfer</option>
                      <option value="Vacant">Vacant</option>
                    </select>
                  </div>
                </div>

                <div className="table-responsive">
                  <table className="history-table sy-compact-table">
                    <thead>
                      <tr>
                        <th>Page</th>
                        <th>Previous Staff</th>
                        <th>Incoming Staff</th>
                        <th>Designation</th>
                        <th>Review Status</th>
                        <th>Decision</th>
                        <th style={{ textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedDecisions.length === 0 ? (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: '1.25rem', color: '#64748b' }}>
                            No organizational pages match this filter.
                          </td>
                        </tr>
                      ) : (
                        pagedDecisions.map((d) => (
                          <tr key={d.decision_id}>
                            <td>
                              <div style={{ fontWeight: 700, color: '#0f172a' }}>{d.page_name}</div>
                              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{d.page_category}</div>
                            </td>
                            <td>
                              {d.previous_staff_name ? (
                                <div>
                                  <div style={{ fontWeight: 600 }}>{d.previous_staff_name}</div>
                                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{d.previous_designation || 'Page Manager'}</div>
                                </div>
                              ) : (
                                <span style={{ color: '#94a3b8' }}>None (Vacant)</span>
                              )}
                            </td>
                            <td>
                              {d.decision === 'Retain'
                                ? d.previous_staff_name || '—'
                                : d.decision === 'Transfer'
                                  ? d.incoming_staff_name || 'Pending Selection'
                                  : d.decision === 'Vacant'
                                    ? <span style={{ color: '#94a3b8' }}>None (Vacant)</span>
                                    : <span style={{ color: '#94a3b8' }}>Unassigned</span>}
                            </td>
                            <td style={{ fontSize: '0.76rem' }}>
                              {d.incoming_designation || d.previous_designation || '—'}
                            </td>
                            <td>
                              <StatusChip label={d.transfer_status || d.review_status || 'Pending Review'} />
                            </td>
                            <td>
                              <StatusChip label={d.decision || 'Pending'} />
                            </td>
                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                                {d.previous_staff_id && (
                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() => handleQuickDecision(d.page_id, 'Retain')}
                                    style={{ padding: '0.28rem 0.55rem', borderRadius: '0.375rem', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff', color: '#1d4ed8', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                                  >
                                    Retain
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => {
                                    setTransferModal({
                                      mode: 'decision',
                                      pageId: d.page_id,
                                      pageName: d.page_name,
                                      currentStaffName: d.previous_staff_name,
                                    });
                                    setModalCandidateId(d.incoming_staff_id ? String(d.incoming_staff_id) : '');
                                    setModalDesignation(d.incoming_designation || 'Page Administrator');
                                    setModalRemarks(d.remarks || '');
                                  }}
                                  style={{ padding: '0.28rem 0.55rem', borderRadius: '0.375rem', border: '1px solid #fecdd3', backgroundColor: '#fff1f2', color: '#881337', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                                >
                                  Transfer
                                </button>
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => handleQuickDecision(d.page_id, 'Vacant')}
                                  style={{ padding: '0.28rem 0.55rem', borderRadius: '0.375rem', border: '1px solid #fde68a', backgroundColor: '#fffbeb', color: '#92400e', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                                >
                                  Vacant
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <Pagination
                  currentPage={tablePage}
                  totalPages={totalPages}
                  totalRecords={filteredDecisions.length}
                  pageSize={tablePageSize}
                  onPageChange={setTablePage}
                  onPageSizeChange={(s) => {
                    setTablePageSize(s);
                    setTablePage(1);
                  }}
                  itemLabel="pages"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TRANSFER REQUESTS */}
      {subTab === 'requests' && (
        <div className="history-subsection" style={{ marginTop: 0 }}>
          <div className="sy-history-toolbar">
            <h3 style={{ margin: 0 }}>
              <i className="fa-solid fa-right-left"></i> Staff Turnover Transfer Requests
            </h3>
            <div className="sy-history-filters">
              <input
                type="text"
                placeholder="Search page or staff..."
                value={reqSearch}
                onChange={(e) => setReqSearch(e.target.value)}
                className="sy-filter-control"
              />
              <select
                value={reqStatusFilter}
                onChange={(e) => setReqStatusFilter(e.target.value)}
                className="sy-filter-control"
              >
                <option value="all">All Statuses</option>
                <option value="Pending Incoming Acceptance">Pending Incoming Acceptance</option>
                <option value="Pending Admin Approval">Pending Admin Approval</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="table-responsive">
            <table className="history-table sy-compact-table">
              <thead>
                <tr>
                  <th>Page</th>
                  <th>Outgoing Staff</th>
                  <th>Incoming Staff</th>
                  <th>Designation &amp; Reason</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRequests.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '1.25rem', color: '#64748b' }}>
                      No turnover transfer requests found.
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map((r) => (
                    <tr key={r.transfer_id}>
                      <td style={{ fontWeight: 700 }}>{r.page_name}</td>
                      <td>{r.outgoing_staff_name || 'Vacant / Admin'}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{r.incoming_staff_name}</div>
                        <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{r.incoming_staff_email}</div>
                      </td>
                      <td style={{ fontSize: '0.76rem' }}>
                        <strong>{r.designation}</strong>
                        <div style={{ color: '#64748b' }}>{r.reason}</div>
                      </td>
                      <td><StatusChip label={r.status} /></td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {['Pending Incoming Acceptance', 'Pending Admin Approval'].includes(r.status) ? (
                          <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                            <button
                              type="button"
                              disabled={r.status !== 'Pending Admin Approval' || actionBusy}
                              title={r.status !== 'Pending Admin Approval' ? 'Incoming Staff must accept first' : 'Approve turnover'}
                              onClick={() => {
                                setReviewModal({ request: r, decision: 'approve' });
                                setReviewRemarks('');
                              }}
                              style={{
                                padding: '0.28rem 0.6rem',
                                borderRadius: '0.375rem',
                                border: 'none',
                                backgroundColor: r.status === 'Pending Admin Approval' ? '#15803d' : '#cbd5e1',
                                color: '#ffffff',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                cursor: r.status === 'Pending Admin Approval' ? 'pointer' : 'not-allowed',
                              }}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => {
                                setReviewModal({ request: r, decision: 'reject' });
                                setReviewRemarks('');
                              }}
                              style={{
                                padding: '0.28rem 0.6rem',
                                borderRadius: '0.375rem',
                                border: '1px solid #fecaca',
                                backgroundColor: '#fef2f2',
                                color: '#991b1b',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.72rem', color: '#64748b' }}>{r.reviewed_by_name || '—'}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: VACANT PAGES */}
      {subTab === 'vacant' && (
        <div className="history-subsection" style={{ marginTop: 0 }}>
          <h3 style={{ margin: '0 0 0.75rem' }}>
            <i className="fa-solid fa-door-open"></i> Vacant Organizational Pages
          </h3>
          {(overview?.vacantPages || []).length === 0 ? (
            <p className="no-history-text">All approved organizational pages currently have active Staff managers.</p>
          ) : (
            <div className="table-responsive">
              <table className="history-table sy-compact-table">
                <thead>
                  <tr>
                    <th>Page</th>
                    <th>Category</th>
                    <th>Followers Preserved</th>
                    <th>Management Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.vacantPages.map((pg) => (
                    <tr key={pg.page_id}>
                      <td style={{ fontWeight: 700 }}>{pg.page_name}</td>
                      <td>{pg.page_category}</td>
                      <td>{pg.followers_count || 0}</td>
                      <td><StatusChip label="Vacant" /></td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ padding: '0.32rem 0.7rem', fontSize: '0.76rem' }}
                          onClick={() => {
                            setTransferModal({
                              mode: 'vacant',
                              pageId: pg.page_id,
                              pageName: pg.page_name,
                              currentStaffName: null,
                            });
                            setModalCandidateId('');
                            setModalDesignation('Page Administrator');
                            setModalRemarks('');
                          }}
                        >
                          <i className="fa-solid fa-user-plus"></i> Assign Manager
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: TRANSITION HISTORY */}
      {subTab === 'history' && (
        <div className="history-subsection" style={{ marginTop: 0 }}>
          <h3 style={{ margin: '0 0 0.75rem' }}>
            <i className="fa-solid fa-clock-rotate-left"></i> School Year Transition History
          </h3>
          {(overview?.transitionHistory || []).length === 0 ? (
            <p className="no-history-text">No school year transitions have been recorded yet.</p>
          ) : (
            <div className="table-responsive">
              <table className="history-table sy-compact-table">
                <thead>
                  <tr>
                    <th>Transition</th>
                    <th>Initiated By</th>
                    <th>Summary</th>
                    <th>Status</th>
                    <th>Completed</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.transitionHistory.map((tr) => {
                    const s = tr.transition_summary || {};
                    return (
                      <tr key={tr.transition_id}>
                        <td style={{ fontWeight: 700 }}>
                          {tr.from_start_year ? `SY ${tr.from_start_year}–${tr.from_end_year}` : 'Initial'} → SY {tr.to_start_year}–{tr.to_end_year} ({tr.to_semester})
                        </td>
                        <td>{tr.initiated_by_name}</td>
                        <td style={{ fontSize: '0.74rem', color: '#475569' }}>
                          {tr.status === 'Completed'
                            ? `${s.archivedAnnouncementsCount || 0} Ann / ${s.archivedEventsCount || 0} Evt archived • ${s.retainedCount || 0} Retained, ${s.transferredCount || 0} Transferred, ${s.vacantCount || 0} Vacant`
                            : 'In progress or cancelled'}
                        </td>
                        <td><StatusChip label={tr.status} /></td>
                        <td style={{ fontSize: '0.74rem', color: '#64748b' }}>
                          {tr.completed_at ? new Date(tr.completed_at).toLocaleString() : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL: TRANSFER / ASSIGN MANAGER */}
      {transferModal && (
        <div
          style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.55)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
          onClick={() => !actionBusy && setTransferModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ backgroundColor: '#ffffff', borderRadius: '0.9rem', padding: '1.35rem', maxWidth: '460px', width: '100%', maxHeight: '90dvh', overflowY: 'auto', border: '1px solid #e2e8f0', boxShadow: '0 20px 45px rgba(15,23,42,0.22)' }}
          >
            <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
              {transferModal.mode === 'vacant' ? `Assign Manager: ${transferModal.pageName}` : `Transfer Page: ${transferModal.pageName}`}
            </h3>
            <p style={{ margin: '0 0 1rem', fontSize: '0.8rem', color: '#64748b' }}>
              {transferModal.mode === 'vacant'
                ? 'Select a verified WMSU student or active Staff account to manage this vacant page.'
                : 'Nominate a verified WMSU account. The incoming officer must accept before final activation.'}
            </p>
            <form onSubmit={handleSubmitTransferModal} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>
                  Verified Incoming Staff *
                </label>
                <select
                  required
                  value={modalCandidateId}
                  onChange={(e) => setModalCandidateId(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', fontSize: '0.84rem' }}
                >
                  <option value="">Select verified WMSU user...</option>
                  {candidates.map((c) => (
                    <option key={c.user_id} value={c.user_id}>
                      {c.full_name} ({c.email}) [{c.role_name}]
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>
                  Incoming Position / Designation *
                </label>
                <input
                  type="text"
                  required
                  value={modalDesignation}
                  onChange={(e) => setModalDesignation(e.target.value)}
                  placeholder="e.g. Organization President / Page Admin"
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', fontSize: '0.84rem', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>
                  Remarks
                </label>
                <textarea
                  rows={2}
                  value={modalRemarks}
                  onChange={(e) => setModalRemarks(e.target.value)}
                  placeholder="Optional transition notes..."
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', fontSize: '0.84rem', boxSizing: 'border-box' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setTransferModal(null)} style={{ padding: '0.5rem 0.9rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: 'pointer', fontWeight: 600 }}>
                  Cancel
                </button>
                <button type="submit" disabled={actionBusy} className="btn btn-primary">
                  {actionBusy ? 'Saving...' : transferModal.mode === 'vacant' ? 'Assign Manager' : 'Save Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADMIN APPROVE/REJECT TRANSFER REQUEST */}
      {reviewModal && (
        <div
          style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.55)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
          onClick={() => !actionBusy && setReviewModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ backgroundColor: '#ffffff', borderRadius: '0.9rem', padding: '1.35rem', maxWidth: '440px', width: '100%', maxHeight: '90dvh', overflowY: 'auto', border: '1px solid #e2e8f0' }}
          >
            <h3 style={{ margin: '0 0 0.4rem', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
              {reviewModal.decision === 'approve' ? 'Approve Staff Turnover?' : 'Reject Staff Turnover?'}
            </h3>
            <p style={{ margin: '0 0 0.85rem', fontSize: '0.82rem', color: '#475569' }}>
              Page: <strong>{reviewModal.request.page_name}</strong> &bull; Incoming:{' '}
              <strong>{reviewModal.request.incoming_staff_name}</strong> ({reviewModal.request.designation})
            </p>
            <form onSubmit={handleSubmitReviewRequest} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <textarea
                rows={3}
                value={reviewRemarks}
                onChange={(e) => setReviewRemarks(e.target.value)}
                placeholder="Enter MISTO review remarks..."
                required={reviewModal.decision === 'reject'}
                style={{ width: '100%', padding: '0.55rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', fontSize: '0.84rem', boxSizing: 'border-box' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.5rem' }}>
                <button type="button" onClick={() => setReviewModal(null)} style={{ padding: '0.5rem 0.9rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: 'pointer', fontWeight: 600 }}>
                  Cancel
                </button>
                <button type="submit" disabled={actionBusy} className="btn btn-primary">
                  {actionBusy ? 'Processing...' : reviewModal.decision === 'approve' ? 'Confirm Approval' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: FINAL SCHOOL YEAR ACTIVATION */}
      {activateModalOpen && activeTransition && (
        <div
          style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.55)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
          onClick={() => !actionBusy && setActivateModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ backgroundColor: '#ffffff', borderRadius: '0.9rem', padding: '1.35rem', maxWidth: '470px', width: '100%', maxHeight: '90dvh', overflowY: 'auto', border: '1px solid #e2e8f0' }}
          >
            <h3 style={{ margin: '0 0 0.45rem', fontSize: '1.08rem', fontWeight: 800, color: '#7B0D1E' }}>
              <i className="fa-solid fa-power-off" style={{ marginRight: '0.45rem' }}></i>
              Activate SY {activeTransition.transition.to_start_year}–{activeTransition.transition.to_end_year}?
            </h3>
            <p style={{ margin: '0 0 0.85rem', fontSize: '0.82rem', color: '#475569', lineHeight: 1.5 }}>
              This atomic transaction will complete and archive the previous school year&apos;s announcements &amp; past events (preserving all registrations, attendance, pages, and followers) and apply all{' '}
              <strong>{validation?.counts?.retainCount || 0} Retain</strong>,{' '}
              <strong>{validation?.counts?.transferCount || 0} Transfer</strong>, and{' '}
              <strong>{validation?.counts?.vacantCount || 0} Vacant</strong> decisions.
            </p>
            <form onSubmit={handleFinalizeActivation} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <textarea
                rows={2}
                value={activationReason}
                onChange={(e) => setActivationReason(e.target.value)}
                placeholder="Optional audit note for this academic year activation..."
                style={{ width: '100%', padding: '0.55rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', fontSize: '0.84rem', boxSizing: 'border-box' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.5rem' }}>
                <button type="button" onClick={() => setActivateModalOpen(false)} style={{ padding: '0.5rem 0.9rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', cursor: 'pointer', fontWeight: 600 }}>
                  Cancel
                </button>
                <button type="submit" disabled={actionBusy} className="btn btn-primary">
                  {actionBusy ? 'Activating...' : 'Confirm & Activate New Year'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
