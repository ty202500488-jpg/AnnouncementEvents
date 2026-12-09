import React, { useState, useEffect, useCallback, useRef } from 'react';
import QRCode from 'qrcode';
import MyPageManagementLayout from '../../../assets/components/MyPageManagementLayout';
import { RegistrationSubmissionPreview } from '../../../assets/components/EventRegistrationsManagerModal';
import Pagination from '../../../assets/components/Pagination';
import ConfirmationModal from '../../../assets/components/ConfirmationModal';
import EventGeofenceField from '../../../assets/components/EventGeofenceField';
import { formatGeofenceSummary, normalizeEventGeofenceValue } from '../../../utils/attendanceUtils';
import '../../styles/MyPageAttendance.css';

const ATT_API_BASE = '/api/mypage/attendance';
const REG_API_BASE = '/api/mypage/registrations';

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

function getRegistrationStatusBadge(status) {
  switch (String(status || '').toLowerCase()) {
    case 'pending':
      return { label: 'Pending', bg: '#fef3c7', color: '#b45309', icon: 'fa-clock' };
    case 'rejected':
      return { label: 'Rejected', bg: '#ffe4e6', color: '#be123c', icon: 'fa-circle-xmark' };
    case 'cancelled':
      return { label: 'Cancelled', bg: '#f1f5f9', color: '#64748b', icon: 'fa-ban' };
    case 'registered':
    default:
      return {
        label: 'Accepted',
        bg: 'var(--emerald-100, #d1fae5)',
        color: 'var(--emerald-700, #047857)',
        icon: 'fa-circle-check',
      };
  }
}

export default function MyPageEventParticipants({
  initialTab = 'registrations',
  onSwitchToStaffDashboard,
}) {
  const [activeView, setActiveView] = useState(
    initialTab === 'attendance' ? 'attendance' : 'registrations'
  );

  useEffect(() => {
    setActiveView(initialTab === 'attendance' ? 'attendance' : 'registrations');
  }, [initialTab]);

  // Shared Event State
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState(null);

  // Registration State
  const [regSummary, setRegSummary] = useState({
    total_registrations: 0,
    total_events_with_registrations: 0,
  });
  const [registrations, setRegistrations] = useState([]);
  const [regLoading, setRegLoading] = useState(false);
  const [regSearch, setRegSearch] = useState('');
  const [regStatusFilter, setRegStatusFilter] = useState('all');
  const [regPage, setRegPage] = useState(1);
  const [regPagination, setRegPagination] = useState({ totalPages: 1, totalRecords: 0 });
  const [selectedRegistrant, setSelectedRegistrant] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reasonPrompt, setReasonPrompt] = useState(null);
  const [reasonText, setReasonText] = useState('');
  const [reviewSaving, setReviewSaving] = useState(false);

  // Attendance State
  const [eventData, setEventData] = useState(null);
  const [attRecords, setAttRecords] = useState([]);
  const [attLoading, setAttLoading] = useState(false);
  const [attSearch, setAttSearch] = useState('');
  const [attStatusFilter, setAttStatusFilter] = useState('ALL');
  const [attPage, setAttPage] = useState(1);
  const ATT_PAGE_SIZE = 10;

  // QR Modal State
  const [showQrModal, setShowQrModal] = useState(false);
  const [editingGeofence, setEditingGeofence] = useState(false);
  const [geofenceDraft, setGeofenceDraft] = useState(() => normalizeEventGeofenceValue(null));
  const [geofenceSaving, setGeofenceSaving] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState('');
  const [regeneratingQr, setRegeneratingQr] = useState(false);
  const [qrSecondsLeft, setQrSecondsLeft] = useState(30);

  // Correction Modal State
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [correctionStatus, setCorrectionStatus] = useState('PRESENT');
  const [correctionReason, setCorrectionReason] = useState('');
  const [showCorrectionModal, setShowCorrectionModal] = useState(false);

  // Toast & Confirmation Modal
  const [toast, setToast] = useState(null);
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    type: null,
    payload: null,
    loading: false,
  });

  const eventFetchIdRef = useRef(0);
  const qrFetchIdRef = useRef(0);

  const showToast = useCallback((type, message) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const getAuthHeaders = useCallback(() => {
    const token = localStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    };
  }, []);

  const buildLocalQrDataUrl = useCallback(async (qrPayload) => {
    return QRCode.toDataURL(qrPayload, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
    });
  }, []);

  const fetchSummaryAndEvents = useCallback(async () => {
    setInitialLoading((prev) => (events.length === 0 ? prev : false));
    setError(null);
    const headers = getAuthHeaders();
    try {
      const [summaryRes, regEventsRes, attEventsRes] = await Promise.all([
        fetch(`${REG_API_BASE}/summary`, { headers }),
        fetch(`${REG_API_BASE}/events`, { headers }),
        fetch(`${ATT_API_BASE}/events`, { headers }),
      ]);

      if (summaryRes.ok) {
        const sData = await summaryRes.json();
        setRegSummary(sData);
      }

      const mergedMap = new Map();

      if (regEventsRes.ok) {
        const rData = await regEventsRes.json();
        for (const evt of rData.events || []) {
          mergedMap.set(String(evt.id), {
            id: String(evt.id),
            title: evt.title,
            event_date: evt.event_date || null,
            registration_count: Number(evt.registration_count) || 0,
          });
        }
      }

      if (attEventsRes.ok) {
        const aData = await attEventsRes.json();
        for (const evt of aData.events || []) {
          const key = String(evt.id);
          const existing = mergedMap.get(key);
          mergedMap.set(key, {
            id: key,
            title: existing?.title || evt.title,
            event_date: evt.event_date || existing?.event_date || null,
            registration_count: existing?.registration_count ?? 0,
          });
        }
      }

      const mergedEvents = Array.from(mergedMap.values());
      setEvents(mergedEvents);
      setSelectedEventId((prev) => {
        if (prev && mergedMap.has(String(prev))) return String(prev);
        return mergedEvents.length > 0 ? String(mergedEvents[0].id) : '';
      });
    } catch (err) {
      console.error('Failed to load event management data:', err);
      setError('Unable to reach server to load events.');
    } finally {
      setInitialLoading(false);
    }
  }, [getAuthHeaders]);

  const fetchRegistrations = useCallback(async () => {
    if (!selectedEventId) {
      setRegistrations([]);
      setRegPagination({ totalPages: 1, totalRecords: 0 });
      setRegLoading(false);
      return;
    }

    setRegLoading(true);
    try {
      const params = new URLSearchParams({
        search: regSearch,
        status: regStatusFilter,
        page: regPage,
        limit: 10,
      });

      const res = await fetch(
        `${REG_API_BASE}/events/${selectedEventId}/students?${params}`,
        { headers: getAuthHeaders() }
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to fetch student registrations.');
      }
      const data = await res.json();
      setRegistrations(data.registrations || []);
      setRegPagination(data.pagination || { totalPages: 1, totalRecords: 0 });
    } catch (err) {
      setError(err.message);
      setRegistrations([]);
    } finally {
      setRegLoading(false);
    }
  }, [selectedEventId, regSearch, regStatusFilter, regPage, getAuthHeaders]);

  const fetchEventAttendanceData = useCallback(async (eventId) => {
    if (!eventId) {
      setEventData(null);
      setAttRecords([]);
      return;
    }
    const reqId = ++eventFetchIdRef.current;
    setAttLoading(true);
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${ATT_API_BASE}/events/${eventId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (reqId !== eventFetchIdRef.current) return;
      if (response.ok) {
        setEventData(data);
        setAttRecords(data.records || []);
      } else {
        setEventData(null);
        setAttRecords([]);
      }
    } catch (err) {
      if (reqId !== eventFetchIdRef.current) return;
      console.error('Error fetching event attendance details:', err);
    } finally {
      if (reqId === eventFetchIdRef.current) {
        setAttLoading(false);
      }
    }
  }, []);

  const fetchStaticQrCredential = useCallback(
    async (eventId) => {
      if (!eventId) return;
      const reqId = ++qrFetchIdRef.current;
      setQrLoading(true);
      setQrDataUrl('');
      setQrError('');
      const token = localStorage.getItem('token');
      try {
        const response = await fetch(`${ATT_API_BASE}/events/${eventId}/qr-credential`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json();
        if (reqId !== qrFetchIdRef.current) return;
        if (response.ok && data.qrPayload) {
          const dataUrl = await buildLocalQrDataUrl(data.qrPayload);
          if (reqId !== qrFetchIdRef.current) return;
          setQrDataUrl(dataUrl);
        } else {
          setQrDataUrl('');
          setQrError(data.message || 'QR credential unavailable.');
        }
      } catch (err) {
        if (reqId !== qrFetchIdRef.current) return;
        console.error('Failed to load static QR credential:', err);
        setQrDataUrl('');
        setQrError('Unable to generate local QR code.');
      } finally {
        if (reqId === qrFetchIdRef.current) {
          setQrLoading(false);
        }
      }
    },
    [buildLocalQrDataUrl]
  );

  useEffect(() => {
    fetchSummaryAndEvents();
  }, [fetchSummaryAndEvents]);

  useEffect(() => {
    fetchRegistrations();
  }, [fetchRegistrations]);

  useEffect(() => {
    if (!selectedEventId) return;
    fetchEventAttendanceData(selectedEventId);
    fetchStaticQrCredential(selectedEventId);
  }, [selectedEventId, fetchEventAttendanceData, fetchStaticQrCredential]);

  const regenerateQrCredential = useCallback(
    async (eventId, { silent = false } = {}) => {
      if (!eventId) return;
      const reqId = ++qrFetchIdRef.current;
      if (!silent) {
        setConfirmModal((prev) => ({ ...prev, loading: true }));
        setRegeneratingQr(true);
        setQrError('');
      }
      const token = localStorage.getItem('token');
      try {
        const response = await fetch(
          `${ATT_API_BASE}/events/${eventId}/qr-credential/regenerate`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        const data = await response.json();
        if (reqId !== qrFetchIdRef.current) return;
        if (response.ok && data.qrPayload) {
          const dataUrl = await buildLocalQrDataUrl(data.qrPayload);
          if (reqId !== qrFetchIdRef.current) return;
          setQrDataUrl(dataUrl);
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
    },
    [buildLocalQrDataUrl, fetchEventAttendanceData, showToast]
  );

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

  const handleRefreshAll = () => {
    fetchSummaryAndEvents();
    fetchRegistrations();
    if (selectedEventId) {
      fetchEventAttendanceData(selectedEventId);
      fetchStaticQrCredential(selectedEventId);
    }
  };

  // Registration Handlers
  const handleViewDetails = async (registrationId) => {
    setDetailLoading(true);
    try {
      const res = await fetch(
        `${REG_API_BASE}/events/${selectedEventId}/students/${registrationId}`,
        { headers: getAuthHeaders() }
      );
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

  const handleReviewStatus = async (reg, action, reason = '') => {
    if (!selectedEventId || !reg || reviewSaving) return;
    if ((action === 'reject' || action === 'remove') && !reason.trim()) {
      showToast('error', 'Please provide a reason.');
      return;
    }
    setReviewSaving(true);
    try {
      const res = await fetch(
        `${REG_API_BASE}/events/${selectedEventId}/students/${reg.id}/status`,
        {
          method: 'PUT',
          headers: getAuthHeaders(),
          body: JSON.stringify({ action, reason: reason.trim() }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('error', data.message || 'Failed to update registration status.');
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
      showToast(
        'success',
        action === 'approve' ? 'Registration approved.' : 'Registration updated.'
      );
      await Promise.all([
        fetchSummaryAndEvents(),
        fetchRegistrations(),
        fetchEventAttendanceData(selectedEventId),
      ]);
    } catch {
      showToast('error', 'Network error while updating registration.');
    } finally {
      setReviewSaving(false);
    }
  };

  // Attendance Handlers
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
      const response = await fetch(`${ATT_API_BASE}/events/${selectedEventId}/window`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action }),
      });
      const data = await response.json();
      if (response.ok) {
        fetchEventAttendanceData(selectedEventId);
        showToast(
          'success',
          action === 'OPEN'
            ? 'Attendance window activated.'
            : 'Attendance window deactivated.'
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

  const handleSubmitCorrection = async (e) => {
    e.preventDefault();
    if (!correctionReason.trim()) {
      showToast('error', 'A reason is required for manual attendance correction.');
      return;
    }

    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${ATT_API_BASE}/records/${selectedRecord.id}/correct`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status: correctionStatus,
          reason: correctionReason,
        }),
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
      const titleLines = wrapCanvasText(
        ctx,
        eventData?.event?.title || 'Event Attendance',
        maxTextWidth
      );
      const headerHeight = 68 + titleLines.length * 32 + 34;
      const height = headerHeight + qrSize + 92;

      canvas.width = width;
      canvas.height = height;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = '#7B0D1E';
      ctx.fillRect(0, 0, width, 12);

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, width - 2, height - 2);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 24px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      titleLines.forEach((line, idx) => {
        ctx.fillText(line, width / 2, 56 + idx * 32, maxTextWidth);
      });

      ctx.fillStyle = '#7B0D1E';
      ctx.font = '600 15px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(
        'Scan in Crimson · WMSU Main Campus',
        width / 2,
        56 + titleLines.length * 32 + 6,
        maxTextWidth
      );

      const qrX = (width - qrSize) / 2;
      const qrY = headerHeight;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(qrImage, qrX, qrY, qrSize, qrSize);

      ctx.fillStyle = '#64748b';
      ctx.font = '500 13px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(
        `Event #${selectedEventId} · Official Attendance QR`,
        width / 2,
        qrY + qrSize + 44,
        maxTextWidth
      );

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

  // Context-aware CSV export
  const handleExportCSV = async () => {
    if (!selectedEventId) return;
    const isAttendance = activeView === 'attendance';
    const url = isAttendance
      ? `${ATT_API_BASE}/events/${selectedEventId}/export`
      : `${REG_API_BASE}/events/${selectedEventId}/export`;
    const filename = isAttendance
      ? `attendance_event_${selectedEventId}.csv`
      : `event_${selectedEventId}_registrations.csv`;

    try {
      const response = await fetch(url, { headers: getAuthHeaders() });
      if (!response.ok) throw new Error('Export failed');
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      showToast('error', `Failed to export CSV: ${err.message}`);
    }
  };

  const effectiveStatus =
    eventData?.session?.effective_status ||
    (eventData?.session?.status === 'OPEN' ? 'ACTIVE' : 'CLOSED');

  const filteredAttRecords = attRecords.filter((r) => {
    const q = attSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (r.student_name && r.student_name.toLowerCase().includes(q)) ||
      (r.student_id && String(r.student_id).toLowerCase().includes(q));
    const matchesStatus = attStatusFilter === 'ALL' || r.status === attStatusFilter;
    return matchesSearch && matchesStatus;
  });

  const attTotalRecords = filteredAttRecords.length;
  const attTotalPages = Math.max(1, Math.ceil(attTotalRecords / ATT_PAGE_SIZE));
  const attSafePage = Math.min(attPage, attTotalPages);
  const paginatedAttRecords = filteredAttRecords.slice(
    (attSafePage - 1) * ATT_PAGE_SIZE,
    attSafePage * ATT_PAGE_SIZE
  );

  const canExport =
    Boolean(selectedEventId) &&
    (activeView === 'attendance' ? Boolean(eventData) : registrations.length > 0);
  const isRefreshing = initialLoading || regLoading || attLoading;

  return (
    <MyPageManagementLayout
      activeTab="registrations"
      onSwitchToStaffDashboard={onSwitchToStaffDashboard}
    >
      <div className="attendance-page-container">
        {/* UNIFIED PAGE HEADER */}
        <div className="ov-page-header">
          <div className="ov-page-title-block">
            <div className="ov-breadcrumb">
              <i className="fa-solid fa-house" aria-hidden="true"></i>
              <span>Event Management</span>
              <span aria-hidden="true">/</span>
              <span className="is-current">Registrations &amp; Attendance</span>
            </div>
            <h1 className="overview-title">Registrations &amp; Attendance</h1>
          </div>

          <div className="ov-page-actions">
            <button
              type="button"
              className="ov-btn ov-btn-secondary"
              onClick={handleRefreshAll}
              disabled={isRefreshing}
            >
              <i
                className={`fa-solid fa-rotate-right ${isRefreshing ? 'fa-spin' : ''}`}
                aria-hidden="true"
              ></i>
              <span>Refresh</span>
            </button>

            <button
              type="button"
              className="ov-btn ov-btn-secondary"
              disabled={!canExport}
              onClick={handleExportCSV}
              title={
                activeView === 'attendance'
                  ? 'Export Attendance CSV'
                  : 'Export Registrations CSV'
              }
              style={{
                opacity: canExport ? 1 : 0.55,
                cursor: canExport ? 'pointer' : 'not-allowed',
              }}
            >
              <i className="fa-solid fa-file-csv" aria-hidden="true"></i>
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              className="ov-btn ov-btn-primary"
              onClick={() => setShowQrModal(true)}
              disabled={!selectedEventId || !eventData}
            >
              <i className="fa-solid fa-qrcode" aria-hidden="true"></i>
              <span>Attendance QR</span>
            </button>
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
              <i
                className={`fa-solid ${
                  toast.type === 'success' ? 'fa-circle-check' : 'fa-triangle-exclamation'
                }`}
                aria-hidden="true"
              ></i>
              <span>{toast.message}</span>
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              style={{
                background: 'none',
                border: 'none',
                color: 'inherit',
                cursor: 'pointer',
                padding: '0.2rem',
              }}
            >
              <i className="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>
          </div>
        )}

        {/* SHARED EVENT SELECTOR & ATTENDANCE WINDOW BAR */}
        {eventData?.event && (
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '0.85rem',
              padding: '0.75rem 1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.83rem', color: '#0f172a' }}>
                <i className="fa-solid fa-location-dot" style={{ color: '#7B0D1E' }} aria-hidden="true"></i>
                <strong>Attendance Check-In Location:</strong>
                <span style={{ color: '#475569' }}>
                  {formatGeofenceSummary(eventData.event, eventData.event.location)}
                </span>
              </div>
              {!editingGeofence ? (
                <button
                  type="button"
                  className="ov-btn ov-btn-secondary ov-btn-sm"
                  onClick={() => {
                    setGeofenceDraft(normalizeEventGeofenceValue(eventData.event));
                    setEditingGeofence(true);
                  }}
                >
                  <i className="fa-solid fa-map-pin" aria-hidden="true"></i>
                  <span>Edit Location</span>
                </button>
              ) : (
                <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                  <button
                    type="button"
                    className="ov-btn ov-btn-ghost ov-btn-sm"
                    disabled={geofenceSaving}
                    onClick={() => setEditingGeofence(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="ov-btn ov-btn-primary ov-btn-sm"
                    disabled={geofenceSaving}
                    onClick={async () => {
                      if (
                        (geofenceDraft.geofence_mode === 'current_location' || geofenceDraft.geofence_mode === 'custom_pin') &&
                        (geofenceDraft.geofence_lat === null || geofenceDraft.geofence_lng === null)
                      ) {
                        setToast({ type: 'error', message: 'Please set a GPS location or map pin before saving.' });
                        return;
                      }
                      setGeofenceSaving(true);
                      try {
                        const res = await fetch(`${ATT_API_BASE}/events/${selectedEventId}/geofence`, {
                          method: 'PATCH',
                          headers: {
                            ...getAuthHeaders(),
                            'Content-Type': 'application/json',
                          },
                          body: JSON.stringify(geofenceDraft),
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) {
                          setToast({ type: 'error', message: data.message || 'Failed to update attendance location.' });
                          return;
                        }
                        setEventData((prev) =>
                          prev
                            ? {
                                ...prev,
                                event: {
                                  ...prev.event,
                                  geofence_mode: data.geofence?.geofence_mode ?? geofenceDraft.geofence_mode,
                                  geofence_lat: data.geofence?.geofence_lat ?? geofenceDraft.geofence_lat,
                                  geofence_lng: data.geofence?.geofence_lng ?? geofenceDraft.geofence_lng,
                                  geofence_radius_meters: data.geofence?.geofence_radius_meters ?? geofenceDraft.geofence_radius_meters,
                                  geofence_label: data.geofence?.geofence_label ?? geofenceDraft.geofence_label,
                                },
                              }
                            : prev
                        );
                        setEditingGeofence(false);
                        setToast({ type: 'success', message: 'Attendance location updated.' });
                      } catch {
                        setToast({ type: 'error', message: 'Network error while updating attendance location.' });
                      } finally {
                        setGeofenceSaving(false);
                      }
                    }}
                  >
                    {geofenceSaving ? 'Saving...' : 'Save Location'}
                  </button>
                </div>
              )}
            </div>

            {editingGeofence && (
              <EventGeofenceField
                value={geofenceDraft}
                venueName={eventData.event.location || ''}
                onChange={setGeofenceDraft}
                disabled={geofenceSaving}
              />
            )}
          </div>
        )}

        <section
          className="ov-filter-bar-card"
          aria-label="Event Selector and Attendance Window Controls"
        >
          <div className="att-filter-row">
            <div className="ov-filter-field att-event-select-field">
              <label htmlFor="unified-event-select" className="ov-filter-label">
                <i className="fa-solid fa-calendar-days" aria-hidden="true"></i>
                <span>Select Event:</span>
              </label>
              <select
                id="unified-event-select"
                className="ov-filter-select att-event-select"
                value={selectedEventId}
                disabled={events.length === 0}
                onChange={(e) => {
                  setQrError('');
                  setEditingGeofence(false);
                  setRegPage(1);
                  setAttPage(1);
                  setSelectedEventId(e.target.value);
                }}
              >
                {events.length === 0 && <option value="">No events available</option>}
                {events.map((evt) => {
                  const datePart = evt.event_date
                    ? ` · ${new Date(evt.event_date).toLocaleDateString()}`
                    : '';
                  const countPart = ` (${evt.registration_count} reg.)`;
                  return (
                    <option key={evt.id} value={evt.id}>
                      {evt.title}
                      {datePart}
                      {countPart}
                    </option>
                  );
                })}
              </select>
            </div>

            {eventData && (
              <div className="att-window-actions">
                <span className={`status-badge ${effectiveStatus.toLowerCase()}`}>
                  {effectiveStatus === 'ACTIVE' && (
                    <span className="att-live-dot" aria-hidden="true" />
                  )}
                  <span>Status: {effectiveStatus}</span>
                </span>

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
            )}
          </div>
        </section>

        {/* UNIFIED 4-COLUMN KPI CARDS */}
        <section
          className="att-kpi-grid"
          aria-label="Event Registration and Attendance Summary"
        >
          <div className="ov-kpi-card att-kpi-static">
            <div className="ov-kpi-top">
              <span className="ov-kpi-label">Total Registered</span>
              <div className="ov-kpi-icon ov-icon-maroon" aria-hidden="true">
                <i className="fa-solid fa-users"></i>
              </div>
            </div>
            <div className="ov-kpi-value ov-val-maroon">
              {(
                eventData?.summary?.totalEligible ??
                regPagination.totalRecords ??
                Number(regSummary.total_registrations) ??
                0
              ).toLocaleString()}
            </div>
            <div className="ov-kpi-subtext-line">
              <span>
                {(Number(regSummary.total_registrations) || 0).toLocaleString()} across{' '}
                {(Number(regSummary.total_events_with_registrations) || 0).toLocaleString()}{' '}
                {Number(regSummary.total_events_with_registrations) === 1 ? 'event' : 'events'}
              </span>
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
              {(eventData?.summary?.present || 0).toLocaleString()}
            </div>
            <div className="ov-kpi-subtext-line">
              <span>{eventData?.summary?.presentPct || 0}% of eligible</span>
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
              {(eventData?.summary?.absent || 0).toLocaleString()}
            </div>
            <div className="ov-kpi-subtext-line">
              <span>{eventData?.summary?.absentPct || 0}% of eligible</span>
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
              {(eventData?.summary?.unmarked || 0).toLocaleString()}
            </div>
            <div className="ov-kpi-subtext-line">
              <span>{eventData?.summary?.unmarkedPct || 0}% remaining</span>
            </div>
          </div>
        </section>

        {/* WORKSPACE SECTION BAR WITH SEGMENTED TAB SWITCHER */}
        <div className="ov-section-bar att-unified-section-bar">
          <div className="att-view-tabs" role="tablist" aria-label="Event Management Workspace">
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'registrations'}
              className={`att-view-tab ${activeView === 'registrations' ? 'is-active' : ''}`}
              onClick={() => setActiveView('registrations')}
            >
              <i className="fa-solid fa-users-rectangle" aria-hidden="true"></i>
              <span>Registrations</span>
              <span className="att-view-tab-count">
                {(regPagination.totalRecords ?? registrations.length).toLocaleString()}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'attendance'}
              className={`att-view-tab ${activeView === 'attendance' ? 'is-active' : ''}`}
              onClick={() => setActiveView('attendance')}
            >
              <i className="fa-solid fa-clipboard-user" aria-hidden="true"></i>
              <span>Attendance</span>
              <span className="att-view-tab-count">{attRecords.length.toLocaleString()}</span>
            </button>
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
            <span>Window: {effectiveStatus}</span>
          </div>
        </div>

        {/* ACTIVE WORKSPACE TABLE CARD */}
        {activeView === 'registrations' ? (
          <div className="ov-card ov-activity-card">
            <div className="ov-activity-header">
              <div className="ov-card-heading-group">
                <h3 className="ov-card-title">Event Registrations</h3>
                <p className="ov-card-desc">
                  {(regPagination.totalRecords ?? registrations.length)}{' '}
                  {(regPagination.totalRecords ?? registrations.length) === 1
                    ? 'registrant'
                    : 'registrants'}{' '}
                  matching current filters
                </p>
              </div>

              <div className="att-records-controls">
                <div className="ov-search-input-wrap att-records-search">
                  <i
                    className="fa-solid fa-magnifying-glass ov-search-leading-icon"
                    aria-hidden="true"
                  ></i>
                  <input
                    type="text"
                    className="ov-search-input"
                    placeholder="Search by student name, ID, or email..."
                    value={regSearch}
                    onChange={(e) => {
                      setRegSearch(e.target.value);
                      setRegPage(1);
                    }}
                  />
                  {regSearch && (
                    <button
                      type="button"
                      className="ov-search-clear-btn"
                      onClick={() => {
                        setRegSearch('');
                        setRegPage(1);
                      }}
                      aria-label="Clear search"
                    >
                      <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                    </button>
                  )}
                </div>

                <select
                  className="ov-filter-select"
                  value={regStatusFilter}
                  onChange={(e) => {
                    setRegStatusFilter(e.target.value);
                    setRegPage(1);
                  }}
                  aria-label="Filter by registration status"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending Approval</option>
                  <option value="registered">Accepted / Registered</option>
                  <option value="rejected">Rejected</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div className="table-responsive">
              <table className="ov-activity-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Student ID</th>
                    <th>College / Program</th>
                    <th style={{ whiteSpace: 'nowrap' }}>Registered Date</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {regLoading || initialLoading ? (
                    <tr>
                      <td
                        colSpan="6"
                        style={{ padding: '2.75rem 1rem', textAlign: 'center', color: '#64748b' }}
                      >
                        <i
                          className="fa-solid fa-circle-notch fa-spin"
                          style={{ color: '#881337', marginRight: '0.5rem' }}
                        ></i>
                        Loading registration records...
                      </td>
                    </tr>
                  ) : registrations.length === 0 ? (
                    <tr>
                      <td colSpan="6" style={{ padding: '3rem 1rem', textAlign: 'center' }}>
                        <div
                          style={{
                            display: 'inline-flex',
                            width: '2.75rem',
                            height: '2.75rem',
                            borderRadius: '9999px',
                            backgroundColor: '#fff1f2',
                            border: '1px solid #fecdd3',
                            color: '#881337',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '1.1rem',
                            marginBottom: '0.6rem',
                          }}
                        >
                          <i className="fa-solid fa-users"></i>
                        </div>
                        <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0f172a' }}>
                          No student registrations found
                        </div>
                        <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.2rem' }}>
                          Registered students for the selected event and filter will appear here.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    registrations.map((reg) => {
                      const badge = getRegistrationStatusBadge(reg.status);
                      return (
                        <tr key={reg.id}>
                          <td>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>
                              {reg.student_name}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '1px' }}>
                              {reg.email}
                            </div>
                          </td>
                          <td style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                            {reg.student_id || 'N/A'}
                          </td>
                          <td>
                            <div style={{ color: '#0f172a', fontWeight: 600 }}>
                              {reg.program || 'N/A'}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '1px' }}>
                              {reg.college || ''}
                            </div>
                          </td>
                          <td style={{ color: '#475569', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                            {reg.registered_at
                              ? new Date(reg.registered_at).toLocaleDateString()
                              : 'N/A'}
                          </td>
                          <td>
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
                                fontWeight: 700,
                              }}
                            >
                              <i className={`fa-solid ${badge.icon}`} style={{ fontSize: '9px' }}></i>
                              {badge.label}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="ov-btn ov-btn-secondary ov-btn-sm"
                              onClick={() => handleViewDetails(reg.id)}
                              title="View registration details"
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

            <Pagination
              currentPage={regPage}
              totalPages={Math.max(1, regPagination.totalPages || 1)}
              totalRecords={regPagination.totalRecords ?? registrations.length}
              pageSize={10}
              onPageChange={(page) => setRegPage(page)}
              loading={regLoading}
              itemLabel="registrations"
            />
          </div>
        ) : (
          <div className="ov-card ov-activity-card">
            <div className="ov-activity-header">
              <div className="ov-card-heading-group">
                <h3 className="ov-card-title">Student Attendance Records</h3>
                <p className="ov-card-desc">
                  {attTotalRecords} {attTotalRecords === 1 ? 'student' : 'students'} matching
                  current filters
                </p>
              </div>

              <div className="att-records-controls">
                <div className="ov-search-input-wrap att-records-search">
                  <i
                    className="fa-solid fa-magnifying-glass ov-search-leading-icon"
                    aria-hidden="true"
                  ></i>
                  <input
                    type="text"
                    className="ov-search-input"
                    placeholder="Search by student name or ID..."
                    value={attSearch}
                    onChange={(e) => {
                      setAttSearch(e.target.value);
                      setAttPage(1);
                    }}
                  />
                  {attSearch && (
                    <button
                      type="button"
                      className="ov-search-clear-btn"
                      onClick={() => {
                        setAttSearch('');
                        setAttPage(1);
                      }}
                      aria-label="Clear search"
                    >
                      <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                    </button>
                  )}
                </div>

                <select
                  className="ov-filter-select"
                  value={attStatusFilter}
                  onChange={(e) => {
                    setAttStatusFilter(e.target.value);
                    setAttPage(1);
                  }}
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
                  {attLoading || initialLoading ? (
                    <tr>
                      <td
                        colSpan="5"
                        style={{ padding: '2.75rem 1rem', textAlign: 'center', color: '#64748b' }}
                      >
                        <i
                          className="fa-solid fa-circle-notch fa-spin"
                          style={{ color: '#881337', marginRight: '0.5rem' }}
                        ></i>
                        Loading attendance records...
                      </td>
                    </tr>
                  ) : paginatedAttRecords.length === 0 ? (
                    <tr>
                      <td colSpan="5" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
                        <div
                          style={{
                            display: 'inline-flex',
                            width: '2.75rem',
                            height: '2.75rem',
                            borderRadius: '9999px',
                            backgroundColor: '#f1f5f9',
                            color: '#94a3b8',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '1.1rem',
                            marginBottom: '0.5rem',
                          }}
                        >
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
                    paginatedAttRecords.map((r) => (
                      <tr key={r.id}>
                        <td style={{ fontWeight: 600 }}>{r.student_id || 'N/A'}</td>
                        <td style={{ fontWeight: 600, color: '#0f172a' }}>{r.student_name}</td>
                        <td>
                          <span className={`status-badge ${String(r.status || '').toLowerCase()}`}>
                            {r.status}
                          </span>
                        </td>
                        <td>
                          {r.checkin_time
                            ? new Date(r.checkin_time).toLocaleTimeString()
                            : '—'}
                        </td>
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
              currentPage={attSafePage}
              totalPages={attTotalPages}
              totalRecords={attTotalRecords}
              pageSize={ATT_PAGE_SIZE}
              onPageChange={(page) => setAttPage(page)}
              loading={attLoading}
              itemLabel="students"
            />
          </div>
        )}

        {/* REGISTRATION DETAILS MODAL */}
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
                boxShadow: '0 20px 40px -8px rgba(15, 23, 42, 0.22)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  padding: '1rem 1.35rem',
                  borderBottom: '1px solid #e2e8f0',
                  background: 'linear-gradient(180deg, #fff1f2 0%, #ffffff 100%)',
                  flexShrink: 0,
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
                      flexShrink: 0,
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
                      style={{
                        margin: 0,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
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

              <div
                style={{
                  padding: '1.25rem 1.35rem',
                  overflowY: 'auto',
                  backgroundColor: '#f8fafc',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  fontSize: '0.8125rem',
                }}
              >
                {detailLoading ? (
                  <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                    Loading registration details...
                  </div>
                ) : (
                  <>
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
                        boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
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
                            flexShrink: 0,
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
                          <div
                            style={{
                              color: '#64748b',
                              fontSize: '0.75rem',
                              marginTop: '2px',
                              wordBreak: 'break-word',
                            }}
                          >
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
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {selectedRegistrant.status}
                          </span>
                        );
                      })()}
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                        gap: '0.75rem',
                      }}
                    >
                      <div
                        style={{
                          padding: '0.8rem 0.95rem',
                          backgroundColor: '#ffffff',
                          borderRadius: '10px',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        <span
                          className="ov-filter-label"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            color: '#64748b',
                            marginBottom: '0.25rem',
                          }}
                        >
                          <i className="fa-solid fa-building-columns" style={{ color: '#881337' }} aria-hidden="true"></i>
                          <span>COLLEGE</span>
                        </span>
                        <div style={{ fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>
                          {selectedRegistrant.college || 'N/A'}
                        </div>
                      </div>

                      <div
                        style={{
                          padding: '0.8rem 0.95rem',
                          backgroundColor: '#ffffff',
                          borderRadius: '10px',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        <span
                          className="ov-filter-label"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            color: '#64748b',
                            marginBottom: '0.25rem',
                          }}
                        >
                          <i className="fa-solid fa-graduation-cap" style={{ color: '#881337' }} aria-hidden="true"></i>
                          <span>PROGRAM &amp; YEAR</span>
                        </span>
                        <div style={{ fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>
                          {selectedRegistrant.program || 'N/A'}{' '}
                          {selectedRegistrant.year_level ? `(${selectedRegistrant.year_level})` : ''}
                        </div>
                      </div>

                      <div
                        style={{
                          padding: '0.8rem 0.95rem',
                          backgroundColor: '#ffffff',
                          borderRadius: '10px',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        <span
                          className="ov-filter-label"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            color: '#64748b',
                            marginBottom: '0.25rem',
                          }}
                        >
                          <i className="fa-solid fa-calendar-days" style={{ color: '#881337' }} aria-hidden="true"></i>
                          <span>EVENT</span>
                        </span>
                        <div style={{ fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>
                          {selectedRegistrant.event_title}
                        </div>
                      </div>

                      <div
                        style={{
                          padding: '0.8rem 0.95rem',
                          backgroundColor: '#ffffff',
                          borderRadius: '10px',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        <span
                          className="ov-filter-label"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            color: '#64748b',
                            marginBottom: '0.25rem',
                          }}
                        >
                          <i className="fa-regular fa-clock" style={{ color: '#881337' }} aria-hidden="true"></i>
                          <span>REGISTRATION DATE</span>
                        </span>
                        <div style={{ fontWeight: 600, color: '#0f172a', lineHeight: 1.4 }}>
                          {selectedRegistrant.registered_at
                            ? new Date(selectedRegistrant.registered_at).toLocaleString()
                            : 'N/A'}
                        </div>
                      </div>
                    </div>

                    {selectedRegistrant.rejection_reason && (
                      <div
                        style={{
                          padding: '0.75rem 0.95rem',
                          borderRadius: '10px',
                          backgroundColor: '#fff1f2',
                          border: '1px solid #fecdd3',
                          color: '#9f1239',
                        }}
                      >
                        <strong>Decline / Removal Reason:</strong> {selectedRegistrant.rejection_reason}
                      </div>
                    )}

                    <div
                      style={{
                        padding: '0.95rem 1.05rem',
                        backgroundColor: '#ffffff',
                        borderRadius: '12px',
                        border: '1px solid #e2e8f0',
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                          color: '#475569',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          letterSpacing: '0.04em',
                          marginBottom: '0.65rem',
                        }}
                      >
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
                  flexShrink: 0,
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
                          onClick={() => {
                            setReasonPrompt({ reg: selectedRegistrant, action: 'reject' });
                            setReasonText('');
                          }}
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
                        onClick={() => {
                          setReasonPrompt({ reg: selectedRegistrant, action: 'remove' });
                          setReasonText('');
                        }}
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

        {/* REASON PROMPT MODAL */}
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
              padding: '1rem',
            }}
            onClick={() => !reviewSaving && setReasonPrompt(null)}
          >
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '1rem',
                maxWidth: '420px',
                width: '100%',
                padding: '1.25rem',
                boxShadow: '0 20px 40px rgba(15,23,42,0.25)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <h4 style={{ margin: '0 0 0.4rem 0', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                {reasonPrompt.action === 'remove' ? 'Remove Registration' : 'Reject Registration'}
              </h4>
              <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.8125rem', color: '#475569' }}>
                Enter the reason for <strong>{reasonPrompt.reg.student_name}</strong>. It will be
                sent to their notifications.
              </p>
              <textarea
                rows="3"
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder="Reason..."
                style={{
                  width: '100%',
                  padding: '0.6rem 0.75rem',
                  borderRadius: '0.5rem',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.875rem',
                  boxSizing: 'border-box',
                }}
                autoFocus
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.875rem' }}>
                <button
                  type="button"
                  disabled={reviewSaving}
                  onClick={() => setReasonPrompt(null)}
                  style={{
                    padding: '0.45rem 0.9rem',
                    borderRadius: '0.5rem',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#334155',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={reviewSaving || !reasonText.trim()}
                  onClick={() => handleReviewStatus(reasonPrompt.reg, reasonPrompt.action, reasonText)}
                  style={{
                    padding: '0.45rem 1rem',
                    borderRadius: '0.5rem',
                    border: 'none',
                    backgroundColor: '#e11d48',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    opacity: !reasonText.trim() ? 0.6 : 1,
                  }}
                >
                  {reviewSaving ? 'Sending...' : 'Confirm & Notify'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ATTENDANCE QR MODAL */}
        {showQrModal && eventData && (
          <div
            className="modal-overlay"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowQrModal(false);
            }}
          >
            <div
              className="modal-content att-qr-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="att-qr-modal-title"
            >
              <div className="att-qr-modal-header">
                <div className="att-qr-modal-title-wrap">
                  <span className="att-qr-modal-icon" aria-hidden="true">
                    <i className="fa-solid fa-qrcode"></i>
                  </span>
                  <div className="ov-card-heading-group" style={{ minWidth: 0 }}>
                    <h3 id="att-qr-modal-title" className="ov-card-title">
                      Event Attendance QR
                    </h3>
                    <p
                      className="ov-card-desc"
                      style={{
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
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
                    {effectiveStatus === 'ACTIVE' && (
                      <span className="att-live-dot" aria-hidden="true" />
                    )}
                    <span>Window: {effectiveStatus}</span>
                  </span>
                  <span className="ov-scope-pill">
                    <i className="fa-solid fa-rotate" aria-hidden="true"></i>
                    <span>Auto-refresh in {qrSecondsLeft}s</span>
                  </span>
                </div>

                <div className="qr-box">
                  {qrLoading ? (
                    <p style={{ padding: '3rem 2rem', color: '#64748b', margin: 0 }}>
                      Generating QR Code...
                    </p>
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
                    onClick={() => {
                      if (!selectedEventId || regeneratingQr) return;
                      setConfirmModal({
                        isOpen: true,
                        type: 'regenerate_qr',
                        payload: null,
                        loading: false,
                      });
                    }}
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

        {/* ATTENDANCE CORRECTION MODAL */}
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

        {/* CONFIRMATION MODAL */}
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
              : `Are you sure you want to ${
                  confirmModal.payload === 'OPEN' ? 'activate' : 'deactivate'
                } the attendance window for this event?`
          }
          onConfirm={() => {
            if (confirmModal.type === 'regenerate_qr') {
              regenerateQrCredential(selectedEventId, { silent: false });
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
