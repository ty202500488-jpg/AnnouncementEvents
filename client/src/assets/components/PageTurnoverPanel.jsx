import React, { useState, useEffect, useCallback } from 'react';

export default function PageTurnoverPanel({ onToast }) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState({
    managedPage: null,
    outgoingRequests: [],
    incomingInvitations: [],
    assignmentHistory: [],
    eligibleCandidates: [],
    academicYears: [],
  });

  // Request Form State
  const [incomingStaffId, setIncomingStaffId] = useState('');
  const [designation, setDesignation] = useState('');
  const [reason, setReason] = useState('');
  const [supportingDocumentUrl, setSupportingDocumentUrl] = useState('');
  const [remarks, setRemarks] = useState('');
  const [toAcademicYearId, setToAcademicYearId] = useState('');

  // Respond remarks state per transferId
  const [responseRemarks, setResponseRemarks] = useState({});

  const authHeaders = useCallback(() => {
    const token = localStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, []);

  const notify = useCallback(
    (successMsg, errorMsg = '') => {
      if (typeof onToast === 'function') {
        onToast(successMsg, errorMsg);
      }
    },
    [onToast]
  );

  const fetchTurnoverData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/mypage/turnover', { headers: authHeaders() });
      if (res.ok) {
        const json = await res.json();
        setData({
          managedPage: json.managedPage || null,
          outgoingRequests: json.outgoingRequests || [],
          incomingInvitations: json.incomingInvitations || [],
          assignmentHistory: json.assignmentHistory || [],
          eligibleCandidates: json.eligibleCandidates || [],
          academicYears: json.academicYears || [],
        });
      }
    } catch (err) {
      console.error('Failed to load turnover data:', err);
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    fetchTurnoverData();
  }, [fetchTurnoverData]);

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    if (!data.managedPage?.page_id) {
      notify('', 'No active managed page found.');
      return;
    }
    if (!incomingStaffId || !designation.trim() || !reason.trim()) {
      notify('', 'Please select an incoming Staff member, designation, and reason.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/mypage/turnover/request', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          pageId: data.managedPage.page_id,
          incomingStaffId: Number(incomingStaffId),
          designation: designation.trim(),
          reason: reason.trim(),
          supportingDocumentUrl: supportingDocumentUrl.trim() || null,
          remarks: remarks.trim() || null,
          toAcademicYearId: toAcademicYearId ? Number(toAcademicYearId) : null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || 'Failed to submit turnover request.');
      notify(json.message || 'Turnover request submitted!');
      setIncomingStaffId('');
      setDesignation('');
      setReason('');
      setSupportingDocumentUrl('');
      setRemarks('');
      await fetchTurnoverData();
    } catch (err) {
      notify('', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRespond = async (transferId, decision) => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/mypage/turnover/requests/${transferId}/respond`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          decision,
          remarks: responseRemarks[transferId] || '',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || 'Failed to submit response.');
      notify(json.message || 'Response recorded.');
      await fetchTurnoverData();
    } catch (err) {
      notify('', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelRequest = async (transferId) => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/mypage/turnover/requests/${transferId}/cancel`, {
        method: 'POST',
        headers: authHeaders(),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || 'Failed to cancel request.');
      notify(json.message || 'Turnover request cancelled.');
      await fetchTurnoverData();
    } catch (err) {
      notify('', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="lp-card" style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
        <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: '0.5rem', color: '#7B0D1E' }}></i>
        Loading Page Turnover details...
      </div>
    );
  }

  const hasOpenOutgoing = data.outgoingRequests.some((r) =>
    ['Pending Incoming Acceptance', 'Pending Admin Approval'].includes(r.status)
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      {/* 1. Incoming Turnover Invitations (if current user was nominated for a page) */}
      {data.incomingInvitations.length > 0 && (
        <div className="lp-card" style={{ borderLeft: '4px solid #7B0D1E' }}>
          <h3 style={{ margin: '0 0 0.35rem', fontSize: '1rem', fontWeight: 800, color: '#7B0D1E' }}>
            <i className="fa-solid fa-inbox" style={{ marginRight: '0.45rem' }}></i>
            Incoming Page Management Invitations
          </h3>
          <p style={{ margin: '0 0 0.85rem', fontSize: '0.82rem', color: '#475569' }}>
            Review proposed page responsibilities below. Accepting forwards the transfer to MISTO Admin for final verification.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {data.incomingInvitations.map((inv) => (
              <div
                key={inv.transfer_id}
                style={{ padding: '0.85rem', borderRadius: '0.65rem', border: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                  <strong>{inv.page_name} — {inv.designation}</strong>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '0.18rem 0.55rem', borderRadius: '9999px', backgroundColor: '#fff1f2', color: '#881337', border: '1px solid #fecdd3' }}>
                    {inv.status}
                  </span>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '0.35rem' }}>
                  Outgoing Manager: <strong>{inv.outgoing_staff_name || 'MISTO Admin'}</strong> &bull; Reason: {inv.reason}
                </div>
                {inv.status === 'Pending Incoming Acceptance' && (
                  <div style={{ marginTop: '0.65rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <input
                      type="text"
                      placeholder="Optional remarks..."
                      value={responseRemarks[inv.transfer_id] || ''}
                      onChange={(e) => setResponseRemarks((prev) => ({ ...prev, [inv.transfer_id]: e.target.value }))}
                      style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '0.45rem', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                    />
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleRespond(inv.transfer_id, 'accept')}
                        style={{ padding: '0.45rem 0.9rem', borderRadius: '0.45rem', border: 'none', backgroundColor: '#15803d', color: '#ffffff', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
                      >
                        Accept Responsibility
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleRespond(inv.transfer_id, 'decline')}
                        style={{ padding: '0.45rem 0.9rem', borderRadius: '0.45rem', border: '1px solid #fecaca', backgroundColor: '#fef2f2', color: '#991b1b', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. Request Page Management Turnover Form */}
      {data.managedPage && (
        <div className="lp-card">
          <h3 style={{ margin: '0 0 0.25rem', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
            <i className="fa-solid fa-right-left" style={{ marginRight: '0.45rem', color: '#7B0D1E' }}></i>
            Page Turnover Request
          </h3>
          <p style={{ margin: '0 0 1rem', fontSize: '0.82rem', color: '#64748b' }}>
            Transfer management of <strong>{data.managedPage.page_name}</strong> to an incoming verified WMSU officer. The page profile, followers, and all historical announcements and events remain intact.
          </p>

          {hasOpenOutgoing ? (
            <div style={{ padding: '0.85rem', borderRadius: '0.6rem', backgroundColor: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.82rem' }}>
              <i className="fa-solid fa-clock" style={{ marginRight: '0.45rem' }}></i>
              A turnover request is currently active for this page. Track its progress or cancel it below before creating a new request.
            </div>
          ) : (
            <form onSubmit={handleSubmitRequest} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.3rem' }}>
                  Incoming Staff Member (Verified WMSU Account) *
                </label>
                <select
                  required
                  value={incomingStaffId}
                  onChange={(e) => setIncomingStaffId(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                >
                  <option value="">Select verified student or staff...</option>
                  {data.eligibleCandidates.map((c) => (
                    <option key={c.user_id} value={c.user_id}>
                      {c.full_name} ({c.email}){c.student_number ? ` — ${c.student_number}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.3rem' }}>
                    Proposed Position / Designation *
                  </label>
                  <input
                    type="text"
                    required
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Incoming Organization President"
                    style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.85rem', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.3rem' }}>
                    Target Academic Year
                  </label>
                  <select
                    value={toAcademicYearId}
                    onChange={(e) => setToAcademicYearId(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                  >
                    <option value="">Current / Next Cycle</option>
                    {data.academicYears.map((ay) => (
                      <option key={ay.academic_year_id} value={ay.academic_year_id}>
                        SY {ay.start_year}–{ay.end_year} ({ay.semester}) — {ay.is_active ? 'Active' : ay.status}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.3rem' }}>
                  Reason for Turnover *
                </label>
                <textarea
                  required
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. End of academic term / newly elected student council officers"
                  style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.85rem', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.3rem' }}>
                  Supporting Document Link (Optional)
                </label>
                <input
                  type="url"
                  value={supportingDocumentUrl}
                  onChange={(e) => setSupportingDocumentUrl(e.target.value)}
                  placeholder="https://... (appointment letter or officer list)"
                  style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.85rem', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.3rem' }}>
                  Additional Remarks (Optional)
                </label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Handover notes for MISTO or incoming officer..."
                  style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.85rem', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: '0.6rem 1.25rem',
                    borderRadius: '0.5rem',
                    border: 'none',
                    backgroundColor: '#7B0D1E',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                  }}
                >
                  {submitting ? 'Submitting...' : 'Submit Turnover Request'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 3. Page Turnover Request History */}
      {data.outgoingRequests.length > 0 && (
        <div className="lp-card">
          <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
            Turnover Request Status &amp; History
          </h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {data.outgoingRequests.map((r) => (
              <div
                key={r.transfer_id}
                style={{
                  padding: '0.75rem',
                  borderRadius: '0.55rem',
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0f172a' }}>
                    To: {r.incoming_staff_name} ({r.designation})
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                    Status: <strong>{r.status}</strong> &bull; {r.reason}
                  </div>
                </div>
                {['Pending Incoming Acceptance', 'Pending Admin Approval'].includes(r.status) && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleCancelRequest(r.transfer_id)}
                    style={{
                      padding: '0.35rem 0.7rem',
                      borderRadius: '0.45rem',
                      border: '1px solid #fecaca',
                      backgroundColor: '#fef2f2',
                      color: '#991b1b',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Cancel Request
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Multi-Year Assignment History */}
      {data.assignmentHistory.length > 0 && (
        <div className="lp-card">
          <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
            Page Management History
          </h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {data.assignmentHistory.map((h) => (
              <div
                key={h.page_member_id}
                style={{ fontSize: '0.8rem', color: '#334155', display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.4rem' }}
              >
                <span>
                  <strong>{h.staff_name}</strong> — {h.designation || 'Page Manager'}
                  {h.start_year ? ` (SY ${h.start_year}–${h.end_year})` : ''}
                </span>
                <span style={{ fontWeight: 700, color: h.status === 'Active' ? '#15803d' : '#64748b' }}>{h.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
