import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import MyPageManagementLayout from '../../../assets/components/MyPageManagementLayout';
import Pagination from '../../../assets/components/Pagination';
import ConfirmationModal from '../../../assets/components/ConfirmationModal';
import { toLocalDateTimeInputValue } from '../../../utils/attendanceUtils';
import '../../styles/MyPageAttendance.css';

const API_BASE = '/api/mypage/attendance';

function formatDisplayDateTime(value) {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not set';
  return date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

function wrapCanvasText(ctx, text, maxWidth) {
  const words = String(text || 'Event Attendance').trim().split(/\s+/);
  const lines = [];
  let currentLine = '';

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate;
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines.slice(0, 3);
}

export default function MyPageAttendance() {
  const navigate = useNavigate();
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [eventData, setEventData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showQrModal, setShowQrModal] = useState(false);

  // Attendance Records & Filters
  const [records, setRecords] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [recordsPage, setRecordsPage] = useState(1);
  const RECORDS_PAGE_SIZE = 10;

  // Static QR Display State
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrCreatedAt, setQrCreatedAt] = useState(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState('');
  const [regeneratingQr, setRegeneratingQr] = useState(false);
  const [qrSecondsLeft, setQrSecondsLeft] = useState(30);

  // Schedule Window State
  const [scheduleStart, setScheduleStart] = useState('');
  const [scheduleEnd, setScheduleEnd] = useState('');
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleFeedback, setScheduleFeedback] = useState(null); // { type: 'error'|'success', text: string }

  // Correction Modal
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [correctionStatus, setCorrectionStatus] = useState('PRESENT');
  const [correctionReason, setCorrectionReason] = useState('');
  const [showCorrectionModal, setShowCorrectionModal] = useState(false);

  // In-page Toast & Confirmation Modal (replaces native window.alert/confirm)
  const [toast, setToast] = useState(null);
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    type: null,
    payload: null,
    loading: false,
  });

  const showToast = useCallback((type, message) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const eventFetchIdRef = useRef(0);
  const qrFetchIdRef = useRef(0);
  const [showQuickActions, setShowQuickActions] = useState(false);
  const quickActionsRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (quickActionsRef.current && !quickActionsRef.current.contains(e.target)) {
        setShowQuickActions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const buildLocalQrDataUrl = useCallback(async (qrPayload) => {
    return QRCode.toDataURL(qrPayload, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M'
    });
  }, []);

  const fetchAuthorizedEvents = useCallback(async () => {
    setLoading(true);
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${API_BASE}/events`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (response.ok && data.events) {
        setEvents(data.events);
        if (data.events.length > 0) {
          setSelectedEventId(String(data.events[0].id));
        }
      } else {
        setError(data.message || 'Failed to load authorized events.');
      }
    } catch (err) {
      console.error('Error fetching authorized events:', err);
      setError('Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchEventAttendanceData = useCallback(async (eventId) => {
    const reqId = ++eventFetchIdRef.current;
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${API_BASE}/events/${eventId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (reqId !== eventFetchIdRef.current) return;
      if (response.ok) {
        setEventData(data);
        setRecords(data.records || []);
        setScheduleStart(toLocalDateTimeInputValue(data.session?.scheduled_open_time));
        setScheduleEnd(toLocalDateTimeInputValue(data.session?.scheduled_close_time));
      } else {
        setError(data.message || 'Failed to load event attendance info.');
      }
    } catch (err) {
      if (reqId !== eventFetchIdRef.current) return;
      console.error('Error fetching event details:', err);
    }
  }, []);

  const fetchStaticQrCredential = useCallback(async (eventId) => {
    if (!eventId) return;
    const reqId = ++qrFetchIdRef.current;
    setQrLoading(true);
    setQrDataUrl('');
    setQrCreatedAt(null);
    setQrError('');
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${API_BASE}/events/${eventId}/qr-credential`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (reqId !== qrFetchIdRef.current) return;
      if (response.ok && data.qrPayload) {
        const dataUrl = await buildLocalQrDataUrl(data.qrPayload);
        if (reqId !== qrFetchIdRef.current) return;
        setQrDataUrl(dataUrl);
        setQrCreatedAt(data.qrCreatedAt || null);
      } else {
        setQrDataUrl('');
        setQrCreatedAt(null);
        setQrError(data.message || 'QR credential unavailable.');
      }
    } catch (err) {
      if (reqId !== qrFetchIdRef.current) return;
      console.error('Failed to load static QR credential:', err);
      setQrDataUrl('');
      setQrCreatedAt(null);
      setQrError('Unable to generate local QR code.');
    } finally {
      if (reqId === qrFetchIdRef.current) {
        setQrLoading(false);
      }
    }
  }, [buildLocalQrDataUrl]);

  useEffect(() => {
    fetchAuthorizedEvents();
  }, [fetchAuthorizedEvents]);

  useEffect(() => {
    if (!selectedEventId) return;
    fetchEventAttendanceData(selectedEventId);
    fetchStaticQrCredential(selectedEventId);
  }, [selectedEventId, fetchEventAttendanceData, fetchStaticQrCredential]);

  useEffect(() => {
    if (!scheduleFeedback || scheduleFeedback.type !== 'success') return undefined;
    const timer = setTimeout(() => {
      setScheduleFeedback(null);
    }, 4500);
    return () => clearTimeout(timer);
  }, [scheduleFeedback]);

  const regenerateQrCredential = useCallback(async (eventId, { silent = false } = {}) => {
    if (!eventId) return;
    const reqId = ++qrFetchIdRef.current;
    if (!silent) {
      setConfirmModal((prev) => ({ ...prev, loading: true }));
      setRegeneratingQr(true);
      setQrError('');
    }
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${API_BASE}/events/${eventId}/qr-credential/regenerate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (reqId !== qrFetchIdRef.current) return;
      if (response.ok && data.qrPayload) {
        const dataUrl = await buildLocalQrDataUrl(data.qrPayload);
        if (reqId !== qrFetchIdRef.current) return;
        setQrDataUrl(dataUrl);
        setQrCreatedAt(data.qrCreatedAt || new Date().toISOString());
        setQrError('');
        if (!silent) {
          fetchEventAttendanceData(eventId);
          showToast('success', 'Event QR code regenerated.');
          setConfirmModal({ isOpen: false, type: null, payload: null, loading: false });
        }
      } else if (!silent) {
        setQrError(data.message || 'Failed to regenerate QR code.');
        setConfirmModal({ isOpen: false, type: null, payload: null, loading: false });
      }
    } catch (err) {
      if (reqId !== qrFetchIdRef.current) return;
      console.error('Error regenerating QR credential:', err);
      if (!silent) {
        setQrError('Unable to regenerate QR code.');
        setConfirmModal({ isOpen: false, type: null, payload: null, loading: false });
      }
    } finally {
      if (!silent) {
        setRegeneratingQr(false);
      }
    }
  }, [buildLocalQrDataUrl, fetchEventAttendanceData, showToast]);

  useEffect(() => {
    if (!selectedEventId || !showQrModal || !eventData) return undefined;
    setQrSecondsLeft(30);
    const intervalId = setInterval(() => {
      setQrSecondsLeft((prev) => {
        if (prev <= 1) {
          if (!regeneratingQr) {
            regenerateQrCredential(selectedEventId, { silent: true });
          }
          return 30;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(intervalId);
  }, [selectedEventId, showQrModal, eventData, regeneratingQr, regenerateQrCredential]);

  const handleRegenerateQr = () => {
    if (!selectedEventId || regeneratingQr) return;
    setConfirmModal({
      isOpen: true,
      type: 'regenerate_qr',
      payload: null,
      loading: false,
    });
  };

  const executeRegenerateQr = async () => {
    if (!selectedEventId || regeneratingQr) return;
    await regenerateQrCredential(selectedEventId, { silent: false });
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl || !selectedEventId) return;

    const qrImage = new Image();
    qrImage.onload = () => {
      const width = 640;
      const paddingX = 48;
      const maxTextWidth = width - paddingX * 2;
      const qrSize = 400;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.font = '700 24px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const titleLines = wrapCanvasText(ctx, eventData?.event?.title || 'Event Attendance', maxTextWidth);
      const headerHeight = 68 + titleLines.length * 32 + 34;
      const height = headerHeight + qrSize + 92;

      canvas.width = width;
      canvas.height = height;

      // White card background & crimson top accent
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = '#7B0D1E';
      ctx.fillRect(0, 0, width, 12);

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, width - 2, height - 2);

      // Event Title
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 24px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      titleLines.forEach((line, idx) => {
        ctx.fillText(line, width / 2, 56 + idx * 32, maxTextWidth);
      });

      // Subtitle
      ctx.fillStyle = '#7B0D1E';
      ctx.font = '600 15px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText('Scan in Crimson · WMSU Main Campus', width / 2, 56 + titleLines.length * 32 + 6, maxTextWidth);

      // QR Code
      const qrX = (width - qrSize) / 2;
      const qrY = headerHeight;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(qrImage, qrX, qrY, qrSize, qrSize);

      // Footer
      ctx.fillStyle = '#64748b';
      ctx.font = '500 13px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(`Event #${selectedEventId} · Official Attendance QR`, width / 2, qrY + qrSize + 44, maxTextWidth);

      const triggerDownload = (href) => {
        const link = document.createElement('a');
        link.href = href;
        link.download = `attendance_qr_event_${selectedEventId}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
      };

      if (canvas.toBlob) {
        canvas.toBlob((blob) => {
          if (!blob) {
            triggerDownload(canvas.toDataURL('image/png'));
            return;
          }
          const url = window.URL.createObjectURL(blob);
          triggerDownload(url);
          setTimeout(() => window.URL.revokeObjectURL(url), 1000);
        }, 'image/png');
      } else {
        triggerDownload(canvas.toDataURL('image/png'));
      }
    };
    qrImage.src = qrDataUrl;
  };

  const handleToggleAttendanceWindow = (action) => {
    setConfirmModal({
      isOpen: true,
      type: 'window',
      payload: action,
      loading: false,
    });
  };

  const executeToggleAttendanceWindow = async (action) => {
    setConfirmModal((prev) => ({ ...prev, loading: true }));
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${API_BASE}/events/${selectedEventId}/window`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ action })
      });
      const data = await response.json();
      if (response.ok) {
        fetchEventAttendanceData(selectedEventId);
        showToast(
          'success',
          action === 'OPEN' ? 'Attendance window activated.' : 'Attendance window deactivated.'
        );
      } else {
        showToast('error', data.message || 'Action failed.');
      }
    } catch (err) {
      console.error('Action error:', err);
      showToast('error', 'Unable to update attendance window.');
    } finally {
      setConfirmModal({ isOpen: false, type: null, payload: null, loading: false });
    }
  };

  const handleSaveSchedule = async (e) => {
    e.preventDefault();
    setScheduleFeedback(null);

    if (!scheduleStart || !scheduleEnd) {
      setScheduleFeedback({
        type: 'error',
        text: 'Please provide both a Schedule Start and Schedule End date/time.'
      });
      return;
    }

    const startDate = new Date(scheduleStart);
    const endDate = new Date(scheduleEnd);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setScheduleFeedback({
        type: 'error',
        text: 'Please enter valid date and time values.'
      });
      return;
    }

    if (endDate.getTime() <= startDate.getTime()) {
      setScheduleFeedback({
        type: 'error',
        text: 'Schedule End must be after Schedule Start.'
      });
      return;
    }

    setScheduleSaving(true);
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${API_BASE}/events/${selectedEventId}/schedule`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          scheduledOpenTime: startDate.toISOString(),
          scheduledCloseTime: endDate.toISOString()
        })
      });
      const data = await response.json();
      if (response.ok) {
        setScheduleFeedback({
          type: 'success',
          text: data.message || 'Attendance schedule saved.'
        });
        fetchEventAttendanceData(selectedEventId);
      } else {
        setScheduleFeedback({
          type: 'error',
          text: data.message || 'Failed to save attendance schedule.'
        });
      }
    } catch (err) {
      console.error('Schedule save error:', err);
      setScheduleFeedback({
        type: 'error',
        text: 'Unable to save schedule right now.'
      });
    } finally {
      setScheduleSaving(false);
    }
  };

  const handleClearSchedule = async () => {
    setScheduleFeedback(null);
    setScheduleSaving(true);
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${API_BASE}/events/${selectedEventId}/schedule`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ clear: true })
      });
      const data = await response.json();
      if (response.ok) {
        setScheduleStart('');
        setScheduleEnd('');
        setScheduleFeedback({
          type: 'success',
          text: data.message || 'Attendance schedule cleared.'
        });
        fetchEventAttendanceData(selectedEventId);
      } else {
        setScheduleFeedback({
          type: 'error',
          text: data.message || 'Failed to clear schedule.'
        });
      }
    } catch (err) {
      console.error('Schedule clear error:', err);
      setScheduleFeedback({
        type: 'error',
        text: 'Unable to clear schedule right now.'
      });
    } finally {
      setScheduleSaving(false);
    }
  };

  const handleSubmitCorrection = async (e) => {
    e.preventDefault();
    if (!correctionReason.trim()) {
      showToast('error', 'A reason is required for manual attendance correction.');
      return;
    }

    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${API_BASE}/records/${selectedRecord.id}/correct`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          status: correctionStatus,
          reason: correctionReason
        })
      });
      const data = await response.json();
      if (response.ok) {
        setShowCorrectionModal(false);
        setCorrectionReason('');
        fetchEventAttendanceData(selectedEventId);
        showToast('success', 'Attendance record corrected.');
      } else {
        showToast('error', data.message || 'Correction failed.');
      }
    } catch (err) {
      console.error('Correction submission error:', err);
      showToast('error', 'Unable to submit correction.');
    }
  };

  const handleExportCSV = async () => {
    if (!selectedEventId) return;
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${API_BASE}/events/${selectedEventId}/export`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) {
        showToast('error', 'Failed to export attendance CSV.');
        return;
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance_event_${selectedEventId}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export CSV error:', err);
    }
  };

  const effectiveStatus =
    eventData?.session?.effective_status ||
    (eventData?.session?.status === 'OPEN' ? 'ACTIVE' : 'CLOSED');

  const hasSavedSchedule = Boolean(
    eventData?.session?.scheduled_open_time || eventData?.session?.scheduled_close_time
  );

  const filteredRecords = records.filter((r) => {
    const matchesSearch =
      (r.student_name && r.student_name.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (r.student_id && r.student_id.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesStatus = statusFilter === 'ALL' || r.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  if (loading) {
    return (
      <MyPageManagementLayout activeTab="attendance">
        <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
          Loading attendance module...
        </div>
      </MyPageManagementLayout>
    );
  }

  return (
    <MyPageManagementLayout activeTab="attendance">
      <div className="attendance-page-container">
        {/* ADMIN-OVERVIEW STYLE PAGE HEADER */}
        <div className="ov-page-header">
          <div className="ov-page-title-block">
            <div className="ov-breadcrumb">
              <i className="fa-solid fa-house" aria-hidden="true"></i>
              <span>Event Management</span>
              <span aria-hidden="true">/</span>
              <span className="is-current">Attendance Management</span>
            </div>
            <h1 className="overview-title">Attendance Management</h1>
          </div>

          <div className="ov-page-actions">
            <button
              type="button"
              className="ov-btn ov-btn-primary"
              onClick={() => setShowQrModal(true)}
              disabled={!selectedEventId || !eventData}
            >
              <i className="fa-solid fa-qrcode" aria-hidden="true"></i>
              <span>Attendance QR</span>
            </button>

            <div className="ov-quick-actions-wrap" ref={quickActionsRef}>
              <button
                type="button"
                className="ov-btn ov-btn-secondary"
                onClick={() => setShowQuickActions((prev) => !prev)}
                aria-expanded={showQuickActions}
              >
                <i className="fa-solid fa-sliders" aria-hidden="true"></i>
                <span>Quick Actions</span>
                <i className="fa-solid fa-caret-down" style={{ fontSize: '0.7rem' }} aria-hidden="true"></i>
              </button>

              {showQuickActions && (
                <div className="ov-quick-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={loading}
                    onClick={() => {
                      setShowQuickActions(false);
                      if (selectedEventId) {
                        fetchEventAttendanceData(selectedEventId);
                        fetchStaticQrCredential(selectedEventId);
                      } else {
                        fetchAuthorizedEvents();
                      }
                    }}
                  >
                    <i className={`fa-solid fa-rotate-right ${loading ? 'fa-spin' : ''}`} aria-hidden="true"></i>
                    Refresh
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!selectedEventId || !eventData}
                    onClick={() => {
                      setShowQuickActions(false);
                      handleExportCSV();
                    }}
                  >
                    <i className="fa-solid fa-file-csv" aria-hidden="true"></i>
                    Export CSV
                  </button>
                  <div style={{ height: '1px', backgroundColor: '#e2e8f0', margin: '0.25rem 0.4rem' }} role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowQuickActions(false);
                      navigate('/staff/mypage/registrations');
                    }}
                  >
                    <i className="fa-solid fa-users-rectangle" aria-hidden="true"></i>
                    Event Registrations
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowQuickActions(false);
                      navigate('/staff/mypage/reports');
                    }}
                  >
                    <i className="fa-solid fa-chart-column" aria-hidden="true"></i>
                    Reports
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowQuickActions(false);
                      navigate('/staff/mypage/events');
                    }}
                  >
                    <i className="fa-solid fa-calendar-days" aria-hidden="true"></i>
                    Page Events
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowQuickActions(false);
                      navigate('/staff/mypage/dashboard');
                    }}
                  >
                    <i className="fa-solid fa-house" aria-hidden="true"></i>
                    Page Dashboard
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {error && (
          <div className="overview-alert-banner" role="alert">
            <div className="alert-content">
              <i className="fa-solid fa-triangle-exclamation alert-icon" aria-hidden="true"></i>
              <span>{error}</span>
            </div>
          </div>
        )}

        {!eventData && events.length === 0 && (
          <section className="ov-filter-bar-card" aria-label="Event Selector">
            <div className="att-filter-row">
              <div className="ov-filter-field att-event-select-field">
                <label htmlFor="eventSelect" className="ov-filter-label">
                  <i className="fa-solid fa-calendar-days" aria-hidden="true"></i>
                  <span>Select Event:</span>
                </label>
                <select id="eventSelect" className="ov-filter-select att-event-select" value="" disabled>
                  <option value="">No authorized events found</option>
                </select>
              </div>
            </div>
          </section>
        )}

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

        {eventData && (
          <>
            {/* ADMIN-OVERVIEW STYLE EVENT SELECTOR & WINDOW CONTROL BAR */}
            <section className="ov-filter-bar-card" aria-label="Event Selector and Attendance Window Controls">
              <div className="att-filter-row">
                <div className="ov-filter-field att-event-select-field">
                  <label htmlFor="eventSelect" className="ov-filter-label">
                    <i className="fa-solid fa-calendar-days" aria-hidden="true"></i>
                    <span>Select Event:</span>
                  </label>
                  <select
                    id="eventSelect"
                    className="ov-filter-select att-event-select"
                    value={selectedEventId}
                    onChange={(e) => {
                      setScheduleFeedback(null);
                      setQrError('');
                      setSelectedEventId(e.target.value);
                    }}
                  >
                    {events.map((evt) => {
                      const parsedDate = evt.event_date ? new Date(evt.event_date) : null;
                      const formattedDate =
                        parsedDate && !Number.isNaN(parsedDate.getTime())
                          ? parsedDate.toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })
                          : '';
                      const label = formattedDate
                        ? `${evt.title || 'Untitled Event'} — ${formattedDate}`
                        : (evt.title || 'Untitled Event');
                      return (
                        <option key={evt.id} value={evt.id}>
                          {label}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="att-window-actions">
                  {effectiveStatus !== 'ACTIVE' ? (
                    <button
                      type="button"
                      className="ov-btn ov-btn-primary"
                      onClick={() => handleToggleAttendanceWindow('OPEN')}
                    >
                      <i className="fa-solid fa-circle-play" aria-hidden="true"></i>
                      <span>Activate Attendance</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ov-btn ov-btn-deep"
                      onClick={() => handleToggleAttendanceWindow('CLOSE')}
                    >
                      <i className="fa-solid fa-circle-stop" aria-hidden="true"></i>
                      <span>Deactivate Attendance</span>
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* ADMIN-OVERVIEW STYLE 4-COLUMN KPI CARDS */}
            <section className="att-kpi-grid" aria-label="Attendance Key Performance Indicators">
              <div className="ov-kpi-card att-kpi-static">
                <div className="ov-kpi-top">
                  <span className="ov-kpi-label">Total Eligible</span>
                  <div className="ov-kpi-icon ov-icon-maroon" aria-hidden="true">
                    <i className="fa-solid fa-users"></i>
                  </div>
                </div>
                <div className="ov-kpi-value ov-val-maroon">
                  {(eventData.summary?.totalEligible || 0).toLocaleString()}
                </div>
                <div className="ov-kpi-subtext-line">
                  <span>Registered Students</span>
                </div>
              </div>

              <div className="ov-kpi-card att-kpi-static att-kpi-present">
                <div className="ov-kpi-top">
                  <span className="ov-kpi-label">Present</span>
                  <div className="ov-kpi-icon" aria-hidden="true">
                    <i className="fa-solid fa-circle-check"></i>
                  </div>
                </div>
                <div className="ov-kpi-value">
                  {(eventData.summary?.present || 0).toLocaleString()}
                </div>
                <div className="ov-kpi-subtext-line">
                  <span>{eventData.summary?.presentPct || 0}% of total</span>
                </div>
              </div>

              <div className="ov-kpi-card att-kpi-static att-kpi-absent">
                <div className="ov-kpi-top">
                  <span className="ov-kpi-label">Absent</span>
                  <div className="ov-kpi-icon" aria-hidden="true">
                    <i className="fa-solid fa-circle-xmark"></i>
                  </div>
                </div>
                <div className="ov-kpi-value">
                  {(eventData.summary?.absent || 0).toLocaleString()}
                </div>
                <div className="ov-kpi-subtext-line">
                  <span>{eventData.summary?.absentPct || 0}% of total</span>
                </div>
              </div>

              <div className="ov-kpi-card att-kpi-static att-kpi-unmarked">
                <div className="ov-kpi-top">
                  <span className="ov-kpi-label">Not Marked</span>
                  <div className="ov-kpi-icon" aria-hidden="true">
                    <i className="fa-solid fa-clock"></i>
                  </div>
                </div>
                <div className="ov-kpi-value">
                  {(eventData.summary?.unmarked || 0).toLocaleString()}
                </div>
                <div className="ov-kpi-subtext-line">
                  <span>{eventData.summary?.unmarkedPct || 0}% remaining</span>
                </div>
              </div>
            </section>

            {/* ADMIN-OVERVIEW SECTION HEADER BAR */}
            <div className="ov-section-bar">
              <div className="ov-section-heading">
                <h2>Attendance Workspace</h2>
              </div>

              <div className="ov-section-connector" aria-hidden="true">
                <span className="ov-connector-dot" />
                <span className="ov-connector-line" />
                <span className="ov-connector-pill" />
                <span className="ov-connector-line" />
                <span className="ov-connector-dot" />
              </div>

              <div className="ov-scope-pill">
                <i className="fa-solid fa-shield-halved" aria-hidden="true"></i>
                <span>Status: {effectiveStatus}</span>
              </div>
            </div>

            {(() => {
              const totalRecords = filteredRecords.length;
              const totalPages = Math.max(1, Math.ceil(totalRecords / RECORDS_PAGE_SIZE));
              const safePage = Math.min(recordsPage, totalPages);
              const startIdx = (safePage - 1) * RECORDS_PAGE_SIZE;
              const paginatedRecords = filteredRecords.slice(startIdx, startIdx + RECORDS_PAGE_SIZE);

              return (
              <div className="ov-card ov-activity-card">
                <div className="ov-activity-header">
                  <div className="ov-card-heading-group">
                    <h3 className="ov-card-title">Student Attendance Records</h3>
                    <p className="ov-card-desc">
                      {totalRecords} {totalRecords === 1 ? 'student' : 'students'} matching current filters
                    </p>
                  </div>

                  <div className="att-records-controls">
                    <div className="ov-search-input-wrap att-records-search">
                      <i className="fa-solid fa-magnifying-glass ov-search-leading-icon" aria-hidden="true"></i>
                      <input
                        type="text"
                        className="ov-search-input"
                        placeholder="Search by student name or ID..."
                        value={searchTerm}
                        onChange={(e) => { setSearchTerm(e.target.value); setRecordsPage(1); }}
                      />
                      {searchTerm && (
                        <button
                          type="button"
                          className="ov-search-clear-btn"
                          onClick={() => { setSearchTerm(''); setRecordsPage(1); }}
                          aria-label="Clear search"
                        >
                          <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                        </button>
                      )}
                    </div>

                    <select
                      className="ov-filter-select"
                      value={statusFilter}
                      onChange={(e) => { setStatusFilter(e.target.value); setRecordsPage(1); }}
                      aria-label="Filter by attendance status"
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="PRESENT">Present</option>
                      <option value="ABSENT">Absent</option>
                      <option value="NOT_MARKED">Not Marked</option>
                    </select>
                  </div>
                </div>

                <div className="table-responsive">
                  <table className="ov-activity-table">
                    <thead>
                      <tr>
                        <th>Student ID</th>
                        <th>Student Name</th>
                        <th>Status</th>
                        <th>Check-in Time</th>
                        <th style={{ textAlign: 'right' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedRecords.length === 0 ? (
                        <tr>
                          <td colSpan="5" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
                            <div style={{ display: 'inline-flex', width: '2.75rem', height: '2.75rem', borderRadius: '9999px', backgroundColor: '#f1f5f9', color: '#94a3b8', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem', marginBottom: '0.5rem' }}>
                              <i className="fa-solid fa-users"></i>
                            </div>
                            <div style={{ fontSize: '0.875rem', fontWeight: 700, color: '#334155' }}>
                              No matching student records found
                            </div>
                            <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '0.15rem' }}>
                              Attendance check-ins for eligible students will appear here.
                            </div>
                          </td>
                        </tr>
                      ) : (
                        paginatedRecords.map((r) => (
                          <tr key={r.id}>
                            <td style={{ fontWeight: 600 }}>{r.student_id || 'N/A'}</td>
                            <td style={{ fontWeight: 600, color: '#0f172a' }}>{r.student_name}</td>
                            <td>
                              <span className={`status-badge ${r.status.toLowerCase()}`}>
                                {r.status}
                              </span>
                            </td>
                            <td>{r.checkin_time ? new Date(r.checkin_time).toLocaleTimeString() : '—'}</td>
                            <td style={{ textAlign: 'right' }}>
                              <button
                                type="button"
                                className="ov-btn ov-btn-secondary ov-btn-sm"
                                onClick={() => {
                                  setSelectedRecord(r);
                                  setCorrectionStatus(r.status);
                                  setShowCorrectionModal(true);
                                }}
                              >
                                <i className="fa-solid fa-pen-to-square" aria-hidden="true"></i>
                                <span>Correct</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <Pagination
                  currentPage={safePage}
                  totalPages={totalPages}
                  totalRecords={totalRecords}
                  pageSize={RECORDS_PAGE_SIZE}
                  onPageChange={(page) => setRecordsPage(page)}
                  itemLabel="students"
                />
              </div>
              );
            })()}
          </>
        )}

        {showQrModal && eventData && (
          <div
            className="modal-overlay"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowQrModal(false);
            }}
          >
            <div className="modal-content att-qr-modal" role="dialog" aria-modal="true" aria-labelledby="att-qr-modal-title">
              <div className="att-qr-modal-header">
                <div className="att-qr-modal-title-wrap">
                  <span className="att-qr-modal-icon" aria-hidden="true">
                    <i className="fa-solid fa-qrcode"></i>
                  </span>
                  <div className="ov-card-heading-group" style={{ minWidth: 0 }}>
                    <h3 id="att-qr-modal-title" className="ov-card-title">Event Attendance QR</h3>
                    <p className="ov-card-desc" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {eventData.event.title}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="ov-btn ov-btn-ghost ov-btn-sm"
                  onClick={() => setShowQrModal(false)}
                  aria-label="Close QR modal"
                >
                  <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                </button>
              </div>

              <div className="att-qr-modal-body">
                <div className="att-qr-meta-strip">
                  <span className={`status-badge ${effectiveStatus.toLowerCase()}`}>
                    {effectiveStatus === 'ACTIVE' && <span className="att-live-dot" aria-hidden="true" />}
                    <span>Window: {effectiveStatus}</span>
                  </span>
                  <span className="ov-scope-pill">
                    <i className="fa-solid fa-rotate" aria-hidden="true"></i>
                    <span>Auto-refresh in {qrSecondsLeft}s</span>
                  </span>
                </div>

                <div className="qr-box">
                  {qrLoading ? (
                    <p style={{ padding: '3rem 2rem', color: '#64748b', margin: 0 }}>Generating QR Code...</p>
                  ) : qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="Event Attendance QR Code"
                      className="qr-rendered-image"
                    />
                  ) : (
                    <p style={{ padding: '3rem 2rem', color: '#dc2626', margin: 0 }}>
                      {qrError || 'QR Credential Unavailable'}
                    </p>
                  )}
                </div>

                {qrError && qrDataUrl && (
                  <div className="schedule-feedback error">{qrError}</div>
                )}
              </div>

              <div className="att-qr-modal-footer">
                <button
                  type="button"
                  className="ov-btn ov-btn-ghost"
                  onClick={() => setShowQrModal(false)}
                >
                  Close
                </button>
                <div className="qr-actions-row">
                  <button
                    type="button"
                    className="ov-btn ov-btn-secondary"
                    onClick={handleRegenerateQr}
                    disabled={qrLoading || regeneratingQr}
                  >
                    <i className="fa-solid fa-rotate" aria-hidden="true"></i>
                    <span>{regeneratingQr ? 'Regenerating...' : 'Regenerate QR'}</span>
                  </button>
                  <button
                    type="button"
                    className="ov-btn ov-btn-primary"
                    onClick={handleDownloadQr}
                    disabled={!qrDataUrl || qrLoading}
                  >
                    <i className="fa-solid fa-download" aria-hidden="true"></i>
                    <span>Download QR</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {showCorrectionModal && selectedRecord && (
          <div className="modal-overlay">
            <div className="modal-content">
              <div className="ov-card-header" style={{ marginBottom: '0.85rem' }}>
                <div className="ov-card-heading-group">
                  <h3 className="ov-card-title">Correct Attendance Record</h3>
                  <p className="ov-card-desc">
                    Student: <strong>{selectedRecord.student_name}</strong> ({selectedRecord.student_id})
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmitCorrection}>
                <div className="ov-filter-field" style={{ marginBottom: '1rem' }}>
                  <label htmlFor="att-correction-status" className="ov-filter-label">
                    <i className="fa-solid fa-user-check" aria-hidden="true"></i>
                    <span>New Status</span>
                  </label>
                  <select
                    id="att-correction-status"
                    className="ov-filter-select"
                    value={correctionStatus}
                    onChange={(e) => setCorrectionStatus(e.target.value)}
                    style={{ width: '100%' }}
                  >
                    <option value="PRESENT">PRESENT</option>
                    <option value="ABSENT">ABSENT</option>
                    <option value="NOT_MARKED">NOT MARKED</option>
                  </select>
                </div>

                <div className="ov-filter-field" style={{ marginBottom: '1.15rem' }}>
                  <label htmlFor="att-correction-reason" className="ov-filter-label">
                    <i className="fa-solid fa-comment-dots" aria-hidden="true"></i>
                    <span>Reason for Correction (Required)</span>
                  </label>
                  <textarea
                    id="att-correction-reason"
                    className="att-modal-textarea"
                    rows="3"
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                    placeholder="e.g., Student scanned late due to system delay..."
                    required
                  ></textarea>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="ov-btn ov-btn-secondary"
                    onClick={() => setShowCorrectionModal(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="ov-btn ov-btn-primary">
                    <i className="fa-solid fa-check" aria-hidden="true"></i>
                    <span>Submit Correction</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        <ConfirmationModal
          isOpen={confirmModal.isOpen}
          title={
            confirmModal.type === 'regenerate_qr'
              ? 'Regenerate Event QR Code?'
              : confirmModal.payload === 'OPEN'
              ? 'Activate Attendance Window?'
              : 'Deactivate Attendance Window?'
          }
          itemName={eventData?.event?.title || ''}
          variant={
            confirmModal.type === 'regenerate_qr'
              ? 'warning'
              : confirmModal.payload === 'OPEN'
              ? 'primary'
              : 'danger'
          }
          confirmText={
            confirmModal.type === 'regenerate_qr'
              ? 'Regenerate QR'
              : confirmModal.payload === 'OPEN'
              ? 'Activate'
              : 'Deactivate'
          }
          cancelText="Cancel"
          loading={confirmModal.loading}
          message={
            confirmModal.type === 'regenerate_qr'
              ? 'Any previously shared QR screenshots will immediately stop working.'
              : `Are you sure you want to ${confirmModal.payload === 'OPEN' ? 'activate' : 'deactivate'} the attendance window for this event?`
          }
          onConfirm={() => {
            if (confirmModal.type === 'regenerate_qr') {
              executeRegenerateQr();
            } else if (confirmModal.type === 'window') {
              executeToggleAttendanceWindow(confirmModal.payload);
            }
          }}
          onCancel={() => {
            if (!confirmModal.loading) {
              setConfirmModal({ isOpen: false, type: null, payload: null, loading: false });
            }
          }}
        />
      </div>
    </MyPageManagementLayout>
  );
}
