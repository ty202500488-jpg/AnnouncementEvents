import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AdminLayout from '../../assets/components/AdminLayout';
import AdminAccountActions from '../../assets/components/AdminAccountActions';
import Pagination from '../../assets/components/Pagination';
import ConfirmationModal from '../../assets/components/ConfirmationModal';
import { PostAudienceBadge, PostPageAvatar } from '../../assets/components/PortalShellElements';
import { resolveAdminMediaUrl } from '../../assets/components/AdminPostCard';
import SpotlightExpirationPicker from '../../assets/components/SpotlightExpirationPicker';
import {
  formatSpotlightDateTime,
  hasSpotlightExpirationChanged,
  validateSpotlightExpirationAdjustment,
} from '../../utils/spotlightExpirationUtils';
import '../styles/PostApproval.css';

function formatCleanDateTime(value) {
  if (!value) return 'N/A';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'N/A';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function toLocalIsoDate(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getReviewImageUrls(item) {
  if (!item) return [];
  const rawList = Array.isArray(item.images) && item.images.length > 0
    ? item.images
    : Array.isArray(item.image_urls) && item.image_urls.length > 0
      ? item.image_urls
      : item.image_url
        ? [item.image_url]
        : [];
  const resolved = [];
  for (const raw of rawList) {
    const url = resolveAdminMediaUrl(raw);
    if (url && !resolved.includes(url)) {
      resolved.push(url);
    }
  }
  return resolved;
}

const PostApproval = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Navigation & Filter States
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'pending');
  const [contentTypeFilter, setContentTypeFilter] = useState('all'); // 'all', 'announcement', 'event'
  const [statusFilter, setStatusFilter] = useState('all');
  const [datePreset, setDatePreset] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortOrder, setSortOrder] = useState('oldest');

  const handleDatePresetChange = (preset) => {
    setDatePreset(preset);
    setPagination(prev => ({ ...prev, page: 1 }));
    if (preset === 'custom') return;
    if (preset === 'ALL') {
      setDateFrom('');
      setDateTo('');
      return;
    }
    const now = new Date();
    const todayStr = toLocalIsoDate(now);
    if (preset === 'today') {
      setDateFrom(todayStr);
      setDateTo(todayStr);
    } else if (preset === '7d') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      setDateFrom(toLocalIsoDate(start));
      setDateTo(todayStr);
    } else if (preset === '30d') {
      const start = new Date(now);
      start.setDate(now.getDate() - 29);
      setDateFrom(toLocalIsoDate(start));
      setDateTo(todayStr);
    } else if (preset === 'this_month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setDateFrom(toLocalIsoDate(start));
      setDateTo(todayStr);
    } else if (preset === 'last_month') {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      setDateFrom(toLocalIsoDate(start));
      setDateTo(toLocalIsoDate(end));
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Async Data States
  const [items, setItems] = useState([]);
  const [summaryCounts, setSummaryCounts] = useState({ pendingAnnouncements: 0, pendingEvents: 0, totalPending: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });

  // Modal Control States
  const [activeModal, setActiveModal] = useState(null); // 'review', 'decision'
  const [selectedItem, setSelectedItem] = useState(null);
  const [decisionType, setDecisionType] = useState(''); // 'approve', 'reject', 'correction'
  const [decisionReason, setDecisionReason] = useState('');
  const [adjustedExpiresAt, setAdjustedExpiresAt] = useState('');
  const [expirationReason, setExpirationReason] = useState('');
  const [expirationError, setExpirationError] = useState('');
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const openReviewModal = (item) => {
    setSelectedItem(item);
    setAdjustedExpiresAt(item?.expires_at || '');
    setExpirationReason('');
    setExpirationError('');
    setActiveImageIndex(0);
    setIsLightboxOpen(false);
    setActiveModal('review');
  };

  useEffect(() => {
    if (!isLightboxOpen && activeModal !== 'review') return undefined;
    const previewList = getReviewImageUrls(selectedItem);
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && isLightboxOpen) {
        setIsLightboxOpen(false);
      } else if (previewList.length > 1 && e.key === 'ArrowRight' && isLightboxOpen) {
        setActiveImageIndex((prev) => (prev + 1) % previewList.length);
      } else if (previewList.length > 1 && e.key === 'ArrowLeft' && isLightboxOpen) {
        setActiveImageIndex((prev) => (prev - 1 + previewList.length) % previewList.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLightboxOpen, activeModal, selectedItem]);

  // Handle Tab Switch
  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setStatusFilter('all');
    setPagination(prev => ({ ...prev, page: 1 }));
    setSearchParams({ tab: tabId });
  };

  // Fetch Post Approval Queue Data
  const fetchApprovalData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');

    const queryParams = new URLSearchParams({
      tab: activeTab,
      type: contentTypeFilter,
      status: statusFilter,
      dateFrom,
      dateTo,
      search: debouncedSearch,
      sort: sortOrder,
      page: pagination.page,
      limit: pagination.limit
    });

    try {
      const response = await fetch(`/api/admin/post-approval?${queryParams.toString()}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` })
        }
      });

      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        navigate('/auth');
        return;
      }

      const data = await response.json();

      if (response.ok) {
        setItems(data.items || []);
        if (data.counts) {
          setSummaryCounts(data.counts);
        }
        setPagination(prev => ({
          ...prev,
          total: data.pagination?.total || 0,
          totalPages: data.pagination?.totalPages || 1
        }));
      } else {
        throw new Error(data.message || 'Failed to fetch pending submission queue.');
      }
    } catch (err) {
      console.error('Fetch Approval Queue Error:', err);
      setError(err.message || 'Unable to connect to post approval service.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, contentTypeFilter, statusFilter, dateFrom, dateTo, debouncedSearch, sortOrder, pagination.page, pagination.limit, navigate]);

  useEffect(() => {
    fetchApprovalData();
  }, [fetchApprovalData]);

  // Execute Review Decision (Approve / Reject / Correction)
  const handleExecuteDecision = async (reasonFromModal) => {
    if (!selectedItem || !decisionType) return;
    const finalReason = reasonFromModal !== undefined ? reasonFromModal : decisionReason;
    if ((decisionType === 'reject' || decisionType === 'correction') && !String(finalReason || '').trim()) {
      setFeedback({ type: 'error', message: 'A valid explanation is required for rejection or requesting corrections.' });
      return;
    }

    const isSpotlightApprove = decisionType === 'approve' && Boolean(selectedItem.is_university_wide);
    const expiryAdjusted = isSpotlightApprove && hasSpotlightExpirationChanged(selectedItem.expires_at, adjustedExpiresAt);

    if (isSpotlightApprove) {
      const check = validateSpotlightExpirationAdjustment({
        originalExpiresAt: selectedItem.expires_at,
        nextExpiresAt: adjustedExpiresAt,
        reason: expirationReason,
        isPendingApproval: true,
      });
      if (!check.valid) {
        setExpirationError(check.error);
        setActiveModal('review');
        return;
      }
    }

    setSubmitting(true);
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');

    try {
      const payload = {
        type: selectedItem.type,
        decision: decisionType,
        reason: finalReason,
      };
      if (expiryAdjusted) {
        payload.expires_at = adjustedExpiresAt;
        payload.expires_at_reason = expirationReason.trim();
      }

      const response = await fetch(`/api/admin/post-approval/${selectedItem.id}/decision`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` })
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (response.ok) {
        setFeedback({ type: 'success', message: data.message || 'Review decision submitted successfully.' });
        setActiveModal(null);
        setSelectedItem(null);
        setDecisionType('');
        setDecisionReason('');
        setAdjustedExpiresAt('');
        setExpirationReason('');
        setExpirationError('');
        fetchApprovalData();
        window.dispatchEvent(new CustomEvent('admin-counts-updated'));
        window.dispatchEvent(new Event('spotlight:refresh'));
      } else {
        throw new Error(data.message || 'Failed to process decision.');
      }
    } catch (err) {
      console.error('Decision Submission Error:', err);
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminLayout>
      <div className="post-approval-container">
        
        {/* ================= PAGE HEADER ================= */}
        <div className="pa-header">
          <div className="pa-header-text">
            <div className="pa-breadcrumb">
              <i className="fa-solid fa-house" aria-hidden="true"></i>
              <span>Home</span>
              <span aria-hidden="true">/</span>
              <span className="is-current">Post Approvals</span>
            </div>
            <h1 className="pa-title">Post Approvals</h1>
          </div>

          <div className="pa-header-actions">
            <AdminAccountActions showDivider={false} />
          </div>
        </div>

        {/* FEEDBACK ALERT BANNER */}
        {feedback && (
          <div className={`pa-alert-banner pa-alert-${feedback.type}`}>
            <div className="pa-alert-content">
              <i className={`fa-solid ${feedback.type === 'success' ? 'fa-circle-check' : 'fa-triangle-exclamation'}`}></i>
              <span>{feedback.message}</span>
            </div>
            <button type="button" className="pa-close-alert-btn" onClick={() => setFeedback(null)}>
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        )}

        {/* ================= CLICKABLE KPI STRIP ================= */}
        <div className="admin-kpi-strip" role="tablist" aria-label="Approval queue filters">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pending' && contentTypeFilter === 'all'}
            className={`admin-kpi-tile ${activeTab === 'pending' && contentTypeFilter === 'all' ? 'is-active' : ''}`}
            onClick={() => {
              handleTabChange('pending');
              setContentTypeFilter('all');
            }}
          >
            <div className="admin-kpi-meta">
              <span className="admin-kpi-label">Pending Queue</span>
              <span className="admin-kpi-value tone-amber">{loading ? '...' : summaryCounts.totalPending}</span>
            </div>
            <span className="admin-kpi-icon tone-amber" aria-hidden="true">
              <i className="fa-solid fa-hourglass-half"></i>
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pending' && contentTypeFilter === 'announcement'}
            className={`admin-kpi-tile ${activeTab === 'pending' && contentTypeFilter === 'announcement' ? 'is-active' : ''}`}
            onClick={() => {
              handleTabChange('pending');
              setContentTypeFilter('announcement');
            }}
          >
            <div className="admin-kpi-meta">
              <span className="admin-kpi-label">Announcements</span>
              <span className="admin-kpi-value tone-crimson">{loading ? '...' : summaryCounts.pendingAnnouncements}</span>
            </div>
            <span className="admin-kpi-icon tone-crimson" aria-hidden="true">
              <i className="fa-solid fa-bullhorn"></i>
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pending' && contentTypeFilter === 'event'}
            className={`admin-kpi-tile ${activeTab === 'pending' && contentTypeFilter === 'event' ? 'is-active' : ''}`}
            onClick={() => {
              handleTabChange('pending');
              setContentTypeFilter('event');
            }}
          >
            <div className="admin-kpi-meta">
              <span className="admin-kpi-label">Pending Events</span>
              <span className="admin-kpi-value">{loading ? '...' : summaryCounts.pendingEvents}</span>
            </div>
            <span className="admin-kpi-icon tone-blue" aria-hidden="true">
              <i className="fa-solid fa-calendar-days"></i>
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'reviewed'}
            className={`admin-kpi-tile ${activeTab === 'reviewed' ? 'is-active' : ''}`}
            onClick={() => handleTabChange('reviewed')}
          >
            <div className="admin-kpi-meta">
              <span className="admin-kpi-label">Reviewed</span>
              <span className="admin-kpi-value tone-emerald">{loading ? '...' : (summaryCounts.totalReviewed ?? 0)}</span>
            </div>
            <span className="admin-kpi-icon tone-emerald" aria-hidden="true">
              <i className="fa-solid fa-circle-check"></i>
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'correction'}
            className={`admin-kpi-tile ${activeTab === 'correction' ? 'is-active' : ''}`}
            onClick={() => handleTabChange('correction')}
          >
            <div className="admin-kpi-meta">
              <span className="admin-kpi-label">Corrections</span>
              <span className="admin-kpi-value tone-rose">{loading ? '...' : (summaryCounts.totalCorrection ?? 0)}</span>
            </div>
            <span className="admin-kpi-icon tone-rose" aria-hidden="true">
              <i className="fa-solid fa-triangle-exclamation"></i>
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'all'}
            className={`admin-kpi-tile ${activeTab === 'all' ? 'is-active' : ''}`}
            onClick={() => handleTabChange('all')}
          >
            <div className="admin-kpi-meta">
              <span className="admin-kpi-label">All Submissions</span>
              <span className="admin-kpi-value tone-slate">{loading ? '...' : (summaryCounts.totalAll ?? 0)}</span>
            </div>
            <span className="admin-kpi-icon tone-slate" aria-hidden="true">
              <i className="fa-solid fa-layer-group"></i>
            </span>
          </button>
        </div>

        {/* ================= SINGLE-ROW INLINE FILTER BAR ================= */}
        <div className="admin-inline-filter-card">
          <div className="admin-inline-filter-row">
            <div className="admin-inline-search">
              <i className="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
              <input 
                type="text" 
                placeholder="Search title, author, or page name..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPagination(prev => ({ ...prev, page: 1 }));
                }}
                className="admin-inline-search-input"
                aria-label="Search submissions"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="admin-inline-clear-btn"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchQuery('');
                    setPagination(prev => ({ ...prev, page: 1 }));
                  }}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              )}
            </div>

            <select 
              className="admin-inline-select"
              value={contentTypeFilter}
              aria-label="Filter by content type"
              onChange={(e) => {
                setContentTypeFilter(e.target.value);
                setPagination(prev => ({ ...prev, page: 1 }));
              }}
            >
              <option value="all">All Content Types</option>
              <option value="announcement">Announcements Only</option>
              <option value="event">Events Only</option>
            </select>

            {(activeTab === 'reviewed' || activeTab === 'all') && (
              <select 
                className="admin-inline-select"
                value={statusFilter}
                aria-label="Filter by approval status"
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPagination(prev => ({ ...prev, page: 1 }));
                }}
              >
                <option value="all">All Statuses</option>
                {activeTab === 'all' && <option value="pending">Pending</option>}
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            )}

            <select
              id="pa-date-range-filter"
              className="admin-inline-select"
              value={datePreset}
              onChange={(e) => handleDatePresetChange(e.target.value)}
              aria-label="Filter by date range"
            >
              <option value="ALL">All Dates</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="this_month">This Month</option>
              <option value="last_month">Last Month</option>
              <option value="custom">Custom Range</option>
            </select>

            {datePreset === 'custom' && (
              <>
                <input
                  id="pa-date-from"
                  type="date"
                  className="admin-inline-select"
                  value={dateFrom}
                  max={dateTo || undefined}
                  aria-label="Start date"
                  title="Start date"
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setPagination(prev => ({ ...prev, page: 1 }));
                  }}
                />
                <input
                  id="pa-date-to"
                  type="date"
                  className="admin-inline-select"
                  value={dateTo}
                  min={dateFrom || undefined}
                  aria-label="End date"
                  title="End date"
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setPagination(prev => ({ ...prev, page: 1 }));
                  }}
                />
              </>
            )}

            <select 
              className="admin-inline-select"
              value={sortOrder}
              aria-label="Sort submissions"
              onChange={(e) => {
                setSortOrder(e.target.value);
                setPagination(prev => ({ ...prev, page: 1 }));
              }}
            >
              <option value="oldest">Queue: Oldest First</option>
              <option value="newest">Queue: Newest First</option>
            </select>

            <button 
              type="button" 
              className="admin-inline-reset-btn"
              title="Reset filters"
              aria-label="Reset filters"
              onClick={() => {
                setSearchQuery('');
                setContentTypeFilter('all');
                setStatusFilter('all');
                setDatePreset('ALL');
                setDateFrom('');
                setDateTo('');
                setSortOrder('oldest');
                setPagination(prev => ({ ...prev, page: 1 }));
              }}
            >
              <i className="fa-solid fa-rotate-left" aria-hidden="true"></i>
            </button>
          </div>
        </div>

        {/* ================= DATA TABLE DISPLAY ================= */}
        <div className="pa-table-card">
          <div className="admin-table-head">
            <div className="admin-table-title">
              <i className="fa-solid fa-file-circle-check" aria-hidden="true"></i>
              <span>Submission Review Queue</span>
            </div>
            <span className="admin-table-matching">{pagination.total} Matching</span>
          </div>

          {loading ? (
            <div className="pa-table-skeleton-container">
              <div className="pa-skeleton-row"></div>
              <div className="pa-skeleton-row"></div>
              <div className="pa-skeleton-row"></div>
            </div>
          ) : error ? (
            <div className="pa-empty-state">
              <i className="fa-solid fa-triangle-exclamation pa-empty-icon pa-text-rose"></i>
              <h3>Failed to load review queue</h3>
              <p>{error}</p>
              <button type="button" className="btn-pa-primary" onClick={fetchApprovalData}>Retry</button>
            </div>
          ) : (
            <div className="pa-table-responsive">
              <table className="pa-data-table">
                <thead>
                  <tr>
                    <th>Post ID</th>
                    <th>Submission Title</th>
                    <th>Type</th>
                    <th>Submitted By</th>
                    <th>Audience / Scope</th>
                    <th>Submission Date</th>
                    <th>Status</th>
                    <th className="pa-text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ padding: 0, borderBottom: 'none' }}>
                        <div className="pa-empty-state">
                          <i className="fa-solid fa-circle-check pa-empty-icon pa-text-emerald"></i>
                          <h3>Review Queue Clear</h3>
                          <p>No pending submissions require administrative review at this time.</p>
                        </div>
                      </td>
                    </tr>
                  ) : items.map(item => (
                    <tr key={`${item.type}-${item.id}`}>
                      <td>
                        <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>
                          #{item.id}
                        </span>
                      </td>
                      <td>
                        <div className="pa-item-title-cell">
                          <span className="pa-item-title-text">{item.title}</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                            {item.category && <span className="pa-item-category-sub">{item.category}</span>}
                            {item.is_university_wide && (
                              <span className="pa-spotlight-badge">
                                <i className="fa-solid fa-bullhorn"></i> University-Wide Spotlight
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`pa-type-tag pa-type-${item.type}`}>
                          <i className={`fa-solid ${item.type === 'event' ? 'fa-calendar-days' : 'fa-bullhorn'} pa-mr-4`}></i>
                          {item.type}
                        </span>
                      </td>
                      <td>
                        <div className="pa-author-cell">
                          <span className="pa-author-name">{item.submitted_by || item.author_name || 'Staff User'}</span>
                          <span className="pa-page-sub">{item.page_name || 'Main Campus'}</span>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.25rem' }}>
                          <span className="pa-audience-pill">
                            <PostAudienceBadge audience={item.audience} showLabel />
                          </span>
                          {item.is_university_wide && item.expires_at && (
                            <span className="pa-spotlight-expiry">
                              Until {new Date(item.expires_at).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="pa-text-muted-cell">{new Date(item.created_at).toLocaleDateString()}</td>
                      <td>
                        <span className={`pa-status-badge pa-status-${String(item.status).toLowerCase().replace(/\s+/g, '_')}`}>
                          {item.status}
                        </span>
                      </td>
                      <td className="pa-text-right">
                        <div className="admin-action-pill-group">
                          <button 
                            type="button" 
                            className="admin-action-icon is-view"
                            title="View submission details"
                            aria-label="View submission details"
                            onClick={() => openReviewModal(item)}
                          >
                            <i className="fa-solid fa-eye"></i>
                          </button>
                          {String(item.status || '').toLowerCase() === 'pending' && (
                            <>
                              <button
                                type="button"
                                className="admin-action-icon is-approve"
                                title="Approve submission"
                                aria-label="Approve submission"
                                onClick={() => {
                                  const isExpiredSpotlight = Boolean(
                                    item.is_university_wide &&
                                    item.expires_at &&
                                    new Date(item.expires_at).getTime() <= Date.now()
                                  );
                                  if (isExpiredSpotlight) {
                                    openReviewModal(item);
                                    setExpirationError('This spotlight submission has already expired. Pick a future expiration date and explain the adjustment before approving.');
                                    return;
                                  }
                                  setSelectedItem(item);
                                  setAdjustedExpiresAt(item.expires_at || '');
                                  setExpirationReason('');
                                  setExpirationError('');
                                  setDecisionType('approve');
                                  setActiveModal('decision');
                                }}
                              >
                                <i className="fa-solid fa-check"></i>
                              </button>
                              <button
                                type="button"
                                className="admin-action-icon is-danger"
                                title="Reject submission"
                                aria-label="Reject submission"
                                onClick={() => {
                                  setSelectedItem(item);
                                  setAdjustedExpiresAt(item.expires_at || '');
                                  setExpirationReason('');
                                  setExpirationError('');
                                  setDecisionType('reject');
                                  setActiveModal('decision');
                                }}
                              >
                                <i className="fa-solid fa-xmark"></i>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ================= PAGINATION BAR ================= */}
          {!loading && (
            <Pagination
              currentPage={pagination.page}
              totalPages={pagination.totalPages}
              totalRecords={pagination.total}
              pageSize={pagination.limit}
              onPageChange={(page) => setPagination(prev => ({ ...prev, page }))}
              onPageSizeChange={(limit) => setPagination(prev => ({ ...prev, limit, page: 1 }))}
              loading={loading}
              itemLabel="submissions"
            />
          )}
        </div>

        {/* ================= MODALS & DRAWERS ================= */}

        {/* 1. DETAILED REVIEW MODAL (OPTION A: TWO-COLUMN WORKSPACE) */}
        {activeModal === 'review' && selectedItem && (() => {
          const isPending = String(selectedItem.status || '').toLowerCase() === 'pending';
          const previewImages = getReviewImageUrls(selectedItem);
          const safeImageIndex = previewImages.length > 0 ? Math.min(activeImageIndex, previewImages.length - 1) : 0;
          const previewImageUrl = previewImages[safeImageIndex] || null;
          const hasMultipleImages = previewImages.length > 1;
          const handlePrevImage = (e) => {
            e?.stopPropagation();
            if (!hasMultipleImages) return;
            setActiveImageIndex((prev) => (prev - 1 + previewImages.length) % previewImages.length);
          };
          const handleNextImage = (e) => {
            e?.stopPropagation();
            if (!hasMultipleImages) return;
            setActiveImageIndex((prev) => (prev + 1) % previewImages.length);
          };
          const pageAvatarUrl = resolveAdminMediaUrl(selectedItem.page_avatar_url);
          const pageName = selectedItem.page_name || 'University Office';
          const pageCode = selectedItem.page_code || pageName.split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase();
          const hasEndDate = Boolean(selectedItem.event_end);

          return (
            <div className="pa-modal-backdrop" onClick={() => setActiveModal(null)}>
              <div
                className="pa-modal-card pa-modal-workspace"
                role="dialog"
                aria-modal="true"
                aria-labelledby="pa-review-modal-title"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Clean Topbar */}
                <div className="pa-review-topbar">
                  <div className="pa-review-topbar-meta">
                    <span className={`pa-type-tag pa-type-${selectedItem.type}`}>
                      <i className={`fa-solid ${selectedItem.type === 'event' ? 'fa-calendar-days' : 'fa-bullhorn'} pa-mr-4`} aria-hidden="true"></i>
                      {selectedItem.type}
                    </span>
                    {selectedItem.is_university_wide && (
                      <span className="pa-spotlight-badge-solid">
                        <span className="pa-spotlight-dot" aria-hidden="true"></span>
                        University-Wide Spotlight
                      </span>
                    )}
                    <span className="pa-review-id-meta">
                      Post #{selectedItem.id} · Submitted {formatCleanDateTime(selectedItem.created_at)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="pa-close-btn"
                    onClick={() => setActiveModal(null)}
                    aria-label="Close review modal"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>

                {/* Two-Column Workspace Body */}
                <div className="pa-review-split">
                  {/* Left: Live Post Preview */}
                  <div className="pa-review-preview-col">
                    <h3 className="pa-col-heading">Post Preview</h3>
                    <article className="pa-preview-post-card">
                      <div className="pa-preview-author-row">
                        <PostPageAvatar
                          avatarUrl={pageAvatarUrl}
                          label={pageName}
                          fallbackCode={pageCode}
                        />
                        <div className="pa-preview-author-info">
                          <div className="pa-preview-page-name">{pageName}</div>
                          <div className="pa-preview-submeta">
                            <span>{selectedItem.category || 'General'}</span>
                            <span aria-hidden="true">·</span>
                            <PostAudienceBadge audience={selectedItem.audience} showLabel />
                          </div>
                        </div>
                      </div>

                      <div className="pa-preview-copy">
                        <h2 id="pa-review-modal-title" className="pa-preview-post-title">
                          {selectedItem.title}
                        </h2>
                        <p className="pa-preview-post-body">
                          {selectedItem.description || selectedItem.body || 'No text content submitted.'}
                        </p>
                      </div>

                      {previewImageUrl ? (
                        <div className="pa-preview-media-wrapper">
                          <div className="pa-preview-media-frame">
                            <img
                              src={previewImageUrl}
                              alt={`${selectedItem.title}${hasMultipleImages ? ` (${safeImageIndex + 1} of ${previewImages.length})` : ''}`}
                              className="pa-preview-media-img"
                              onClick={() => setIsLightboxOpen(true)}
                            />
                            {hasMultipleImages && (
                              <>
                                <span className="pa-preview-image-counter">
                                  {safeImageIndex + 1} / {previewImages.length}
                                </span>
                                <button
                                  type="button"
                                  className="pa-preview-nav-btn is-prev"
                                  onClick={handlePrevImage}
                                  aria-label="Previous image"
                                  title="Previous image"
                                >
                                  <i className="fa-solid fa-chevron-left" aria-hidden="true"></i>
                                </button>
                                <button
                                  type="button"
                                  className="pa-preview-nav-btn is-next"
                                  onClick={handleNextImage}
                                  aria-label="Next image"
                                  title="Next image"
                                >
                                  <i className="fa-solid fa-chevron-right" aria-hidden="true"></i>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className="pa-preview-zoom-btn"
                              onClick={() => setIsLightboxOpen(true)}
                            >
                              <i className="fa-solid fa-up-right-and-down-left-from-center" aria-hidden="true"></i>
                              <span>Expand</span>
                            </button>
                          </div>
                          {hasMultipleImages && (
                            <div className="pa-preview-thumbs" role="tablist" aria-label="Post image gallery">
                              {previewImages.map((imgUrl, idx) => (
                                <button
                                  key={`${idx}-${imgUrl.slice(0, 32)}`}
                                  type="button"
                                  role="tab"
                                  aria-selected={idx === safeImageIndex}
                                  aria-label={`View image ${idx + 1} of ${previewImages.length}`}
                                  className={`pa-preview-thumb-btn ${idx === safeImageIndex ? 'is-active' : ''}`}
                                  onClick={() => setActiveImageIndex(idx)}
                                >
                                  <img src={imgUrl} alt={`Thumbnail ${idx + 1}`} />
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : selectedItem.is_university_wide ? (
                        <div className="pa-spotlight-logo-note pa-mx-14">
                          <i className="fa-solid fa-image" aria-hidden="true"></i>
                          <span>No image attached — WMSU logo will display in the Spotlight.</span>
                        </div>
                      ) : null}

                      {selectedItem.type === 'event' && (
                        <div className="pa-preview-event-strip">
                          <div className="pa-event-chip">
                            <i className="fa-solid fa-calendar-day" aria-hidden="true"></i>
                            <div>
                              <span className="pa-event-chip-k">Starts</span>
                              <span className="pa-event-chip-v">
                                {selectedItem.event_start ? formatCleanDateTime(selectedItem.event_start) : 'TBD'}
                              </span>
                            </div>
                          </div>
                          {hasEndDate && (
                            <div className="pa-event-chip">
                              <i className="fa-solid fa-clock" aria-hidden="true"></i>
                              <div>
                                <span className="pa-event-chip-k">Ends</span>
                                <span className="pa-event-chip-v">{formatCleanDateTime(selectedItem.event_end)}</span>
                              </div>
                            </div>
                          )}
                          <div className="pa-event-chip">
                            <i className="fa-solid fa-location-dot" aria-hidden="true"></i>
                            <div>
                              <span className="pa-event-chip-k">Venue</span>
                              <span className="pa-event-chip-v">{selectedItem.venue || 'Main Campus'}</span>
                            </div>
                          </div>
                          {selectedItem.capacity && (
                            <div className="pa-event-chip">
                              <i className="fa-solid fa-users" aria-hidden="true"></i>
                              <div>
                                <span className="pa-event-chip-k">Capacity</span>
                                <span className="pa-event-chip-v">{selectedItem.capacity}</span>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  </div>

                  {/* Right: Submission Details + Spotlight Schedule Controls */}
                  <aside className="pa-review-inspector-col">
                    <div className="pa-inspector-block">
                      <h3 className="pa-col-heading">Submission Details</h3>
                      <dl className="pa-meta-dl">
                        <div className="pa-meta-pair">
                          <dt>Submitted By</dt>
                          <dd>{selectedItem.submitted_by || selectedItem.author_name || 'Staff Member'}</dd>
                        </div>
                        <div className="pa-meta-pair">
                          <dt>Page / Office</dt>
                          <dd>{pageName}</dd>
                        </div>
                        <div className="pa-meta-pair">
                          <dt>Category</dt>
                          <dd>{selectedItem.category || 'General'}</dd>
                        </div>
                        <div className="pa-meta-pair">
                          <dt>Status</dt>
                          <dd>
                            <span className={`pa-status-badge pa-status-${String(selectedItem.status).toLowerCase().replace(/\s+/g, '_')}`}>
                              {selectedItem.status}
                            </span>
                          </dd>
                        </div>
                        {selectedItem.scheduled_at && (
                          <div className="pa-meta-pair pa-meta-pair-full">
                            <dt>Scheduled Publication</dt>
                            <dd>{formatCleanDateTime(selectedItem.scheduled_at)}</dd>
                          </div>
                        )}
                      </dl>
                    </div>

                    {selectedItem.is_university_wide && (
                      <div className="pa-inspector-block">
                        <SpotlightExpirationPicker
                          idPrefix="pa-review-exp"
                          originalExpiresAt={selectedItem.expires_at}
                          value={adjustedExpiresAt}
                          onChange={(nextIso) => {
                            setAdjustedExpiresAt(nextIso);
                            if (expirationError) setExpirationError('');
                          }}
                          reason={expirationReason}
                          onReasonChange={(val) => {
                            setExpirationReason(val);
                            if (expirationError) setExpirationError('');
                          }}
                          readOnly={!isPending}
                          disabled={submitting}
                          error={expirationError}
                        />
                      </div>
                    )}
                  </aside>
                </div>

                {/* Unified Action Footer */}
                <div className="pa-modal-footer pa-flex-between">
                  <button type="button" className="btn-pa-ghost" onClick={() => setActiveModal(null)}>
                    Close
                  </button>

                  {isPending && (
                    <div className="pa-action-button-group">
                      <button
                        type="button"
                        className="btn-pa-amber"
                        onClick={() => {
                          setDecisionType('correction');
                          setActiveModal('decision');
                        }}
                      >
                        <i className="fa-solid fa-rotate-left" aria-hidden="true"></i>
                        <span>Request Corrections</span>
                      </button>
                      <button
                        type="button"
                        className="btn-pa-rose"
                        onClick={() => {
                          setDecisionType('reject');
                          setActiveModal('decision');
                        }}
                      >
                        <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        className="btn-pa-emerald"
                        onClick={() => {
                          if (selectedItem.is_university_wide) {
                            const check = validateSpotlightExpirationAdjustment({
                              originalExpiresAt: selectedItem.expires_at,
                              nextExpiresAt: adjustedExpiresAt,
                              reason: expirationReason,
                              isPendingApproval: true,
                            });
                            if (!check.valid) {
                              setExpirationError(check.error);
                              return;
                            }
                          }
                          setExpirationError('');
                          setDecisionType('approve');
                          setActiveModal('decision');
                        }}
                      >
                        <i className="fa-solid fa-check" aria-hidden="true"></i>
                        <span>Approve &amp; Publish</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* FULL-SIZE POSTER LIGHTBOX */}
        {isLightboxOpen && selectedItem && (() => {
          const lightboxImages = getReviewImageUrls(selectedItem);
          if (lightboxImages.length === 0) return null;
          const safeIdx = Math.min(activeImageIndex, lightboxImages.length - 1);
          const currentUrl = lightboxImages[safeIdx];
          const hasMultiple = lightboxImages.length > 1;
          return (
            <div
              className="pa-lightbox-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Full size post image"
              onClick={() => setIsLightboxOpen(false)}
            >
              {hasMultiple && (
                <span className="pa-lightbox-counter" onClick={(e) => e.stopPropagation()}>
                  {safeIdx + 1} / {lightboxImages.length}
                </span>
              )}
              <button
                type="button"
                className="pa-lightbox-close"
                onClick={() => setIsLightboxOpen(false)}
                aria-label="Close full image preview"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
              {hasMultiple && (
                <button
                  type="button"
                  className="pa-lightbox-nav-btn is-prev"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveImageIndex((prev) => (prev - 1 + lightboxImages.length) % lightboxImages.length);
                  }}
                  aria-label="Previous image"
                  title="Previous image"
                >
                  <i className="fa-solid fa-chevron-left" aria-hidden="true"></i>
                </button>
              )}
              <img
                src={currentUrl}
                alt={`${selectedItem?.title || 'Post attachment'}${hasMultiple ? ` (${safeIdx + 1} of ${lightboxImages.length})` : ''}`}
                className="pa-lightbox-img"
                onClick={(e) => e.stopPropagation()}
              />
              {hasMultiple && (
                <button
                  type="button"
                  className="pa-lightbox-nav-btn is-next"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveImageIndex((prev) => (prev + 1) % lightboxImages.length);
                  }}
                  aria-label="Next image"
                  title="Next image"
                >
                  <i className="fa-solid fa-chevron-right" aria-hidden="true"></i>
                </button>
              )}
            </div>
          );
        })()}

        {/* 2. DECISION REASON CONFIRMATION MODAL */}
        {(() => {
          const approvalAdjusted = Boolean(
            decisionType === 'approve' &&
            selectedItem?.is_university_wide &&
            hasSpotlightExpirationChanged(selectedItem.expires_at, adjustedExpiresAt)
          );
          return (
            <ConfirmationModal
              isOpen={activeModal === 'decision' && Boolean(selectedItem)}
              title={
                decisionType === 'approve'
                  ? approvalAdjusted
                    ? 'Approve with Adjusted Expiration?'
                    : 'Approve & Publish Submission?'
                  : decisionType === 'reject'
                  ? 'Reject Submission?'
                  : 'Request Submission Corrections?'
              }
              message={
                selectedItem
                  ? `Are you sure you want to ${
                      decisionType === 'approve'
                        ? 'approve and publish'
                        : decisionType === 'reject'
                        ? 'reject'
                        : 'request corrections for'
                    } "${selectedItem.title}" submitted by ${selectedItem.submitted_by || selectedItem.author_name || 'Staff'}?`
                  : ''
              }
              variant={decisionType === 'reject' ? 'danger' : decisionType === 'approve' ? 'success' : 'warning'}
              confirmText={
                decisionType === 'approve'
                  ? approvalAdjusted
                    ? 'Approve & Notify Staff'
                    : 'Confirm & Publish'
                  : decisionType === 'reject'
                  ? 'Confirm Rejection'
                  : 'Send Correction Request'
              }
              cancelText="Back to Review"
              requireReason={decisionType === 'reject' || decisionType === 'correction'}
              reasonLabel="Administrative Note / Instructions"
              reasonPlaceholder={`State why this submission is being ${decisionType === 'reject' ? 'rejected' : 'returned for corrections'}...`}
              loading={submitting}
              onCancel={() => setActiveModal('review')}
              onConfirm={(reasonText) => handleExecuteDecision(reasonText)}
            >
              {approvalAdjusted && (
                <div className="pa-confirm-expiry-summary">
                  <div className="pa-confirm-expiry-row">
                    <i className="fa-solid fa-clock" aria-hidden="true"></i>
                    <span>
                      <strong>Expiration updated:</strong> {formatSpotlightDateTime(selectedItem.expires_at)} to{' '}
                      <strong>{formatSpotlightDateTime(adjustedExpiresAt)}</strong>
                    </span>
                  </div>
                  <div className="pa-confirm-expiry-note">
                    <strong>Message sent to staff:</strong> “{expirationReason.trim()}”
                  </div>
                </div>
              )}
            </ConfirmationModal>
          );
        })()}

      </div>
    </AdminLayout>
  );
};

export default PostApproval;