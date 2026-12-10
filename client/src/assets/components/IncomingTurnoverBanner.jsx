import React, { useState, useEffect, useCallback } from 'react';

/**
 * Compact banner shown at the top of Student and Staff Home feeds ONLY when
 * the signed-in user has a pending Page Turnover invitation awaiting their
 * acceptance (Step 1 of the 2-step handover flow).
 */
export default function IncomingTurnoverBanner() {
  const [invitations, setInvitations] = useState([]);
  const [remarksMap, setRemarksMap] = useState({});
  const [submittingId, setSubmittingId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const loadInvitations = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const res = await fetch('/api/mypage/turnover', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      const pending = (data.incomingInvitations || []).filter(
        (inv) => inv.status === 'Pending Incoming Acceptance'
      );
      setInvitations(pending);
    } catch {
      // Non-fatal: never block feed rendering
    }
  }, []);

  useEffect(() => {
    loadInvitations();
  }, [loadInvitations]);

  const handleRespond = async (transferId, decision) => {
    const token = localStorage.getItem('token');
    if (!token) return;
    setSubmittingId(transferId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/mypage/turnover/requests/${transferId}/respond`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          decision,
          remarks: (remarksMap[transferId] || '').trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'error', message: json.message || 'Failed to submit your response.' });
        return;
      }
      setInvitations((prev) => prev.filter((item) => item.transfer_id !== transferId));
      setFeedback({
        type: 'success',
        message:
          decision === 'accept'
            ? 'Turnover accepted! Sent to Admin for final approval.'
            : 'Turnover invitation declined.',
      });
    } catch {
      setFeedback({ type: 'error', message: 'Network error while responding to invitation.' });
    } finally {
      setSubmittingId(null);
    }
  };

  if (invitations.length === 0 && !feedback) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {feedback && (
        <div
          role="status"
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '0.75rem',
            backgroundColor: feedback.type === 'error' ? '#fff1f2' : '#ecfdf5',
            border: `1px solid ${feedback.type === 'error' ? '#fecdd3' : '#a7f3d0'}`,
            color: feedback.type === 'error' ? '#be123c' : '#065f46',
            fontSize: '0.84rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <i
              className={`fa-solid ${feedback.type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check'}`}
              aria-hidden="true"
            ></i>
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: '0.9rem' }}
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>
      )}

      {invitations.map((inv) => {
        const isBusy = submittingId === inv.transfer_id;
        const syLabel =
          inv.to_start_year && inv.to_end_year
            ? `SY ${inv.to_start_year}–${inv.to_end_year}`
            : null;

        return (
          <section
            key={inv.transfer_id}
            aria-label="Page turnover invitation"
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '0.875rem',
              border: '1.5px solid #fecdd3',
              boxShadow: '0 4px 14px rgba(123, 13, 30, 0.08)',
              padding: '1rem 1.15rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '50%',
                    backgroundColor: '#fff1f2',
                    color: '#7B0D1E',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <i className="fa-solid fa-right-left" aria-hidden="true"></i>
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#7B0D1E', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Page Ownership Turnover Invitation
                  </div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
                    {inv.page_name} {inv.page_code ? `(${inv.page_code})` : ''}
                  </div>
                </div>
              </div>
              <span
                style={{
                  padding: '0.2rem 0.65rem',
                  borderRadius: '9999px',
                  backgroundColor: '#fef3c7',
                  color: '#92400e',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                }}
              >
                Action Required
              </span>
            </div>

            <div style={{ fontSize: '0.83rem', color: '#334155', lineHeight: 1.45 }}>
              <strong>{inv.outgoing_staff_name || 'Current Officer'}</strong> nominated you to take over this page as{' '}
              <strong>{inv.designation || 'Page Manager'}</strong>
              {syLabel ? ` for ${syLabel}` : ''}.
              {inv.reason && (
                <div style={{ marginTop: '0.25rem', color: '#475569' }}>
                  <strong>Reason:</strong> {inv.reason}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="Optional note or remarks..."
                value={remarksMap[inv.transfer_id] || ''}
                onChange={(e) =>
                  setRemarksMap((prev) => ({ ...prev, [inv.transfer_id]: e.target.value }))
                }
                disabled={isBusy}
                style={{
                  flex: '1 1 200px',
                  padding: '0.45rem 0.75rem',
                  borderRadius: '0.5rem',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.8rem',
                  outline: 'none',
                }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleRespond(inv.transfer_id, 'decline')}
                  style={{
                    padding: '0.45rem 0.85rem',
                    borderRadius: '0.5rem',
                    border: '1px solid #fecdd3',
                    backgroundColor: '#fff1f2',
                    color: '#be123c',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: isBusy ? 'not-allowed' : 'pointer',
                  }}
                >
                  Decline
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleRespond(inv.transfer_id, 'accept')}
                  style={{
                    padding: '0.45rem 0.95rem',
                    borderRadius: '0.5rem',
                    border: 'none',
                    backgroundColor: '#7B0D1E',
                    color: '#ffffff',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: isBusy ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <i className="fa-solid fa-check" aria-hidden="true"></i>
                  <span>{isBusy ? 'Saving...' : 'Accept Turnover'}</span>
                </button>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
