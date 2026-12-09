import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import AdminLayout from '../../assets/components/AdminLayout';
import AdminAccountActions from '../../assets/components/AdminAccountActions';
import Pagination from '../../assets/components/Pagination';
import { ReferenceBarChartCard, ReferenceAreaLineChartCard } from '../../assets/components/OverviewCharts';
import '../styles/Overview.css';
import revealStyles from '../../styles/DashboardReveal.module.css';

const ADMIN_SEARCH_TARGETS = [
  { label: 'Total Announcements', category: 'Content', keywords: 'announcements posts published feed', path: '/admin/content-feed?tab=announcements', icon: 'fa-bullhorn' },
  { label: 'Total Events', category: 'Content', keywords: 'events upcoming calendar schedule', path: '/admin/content-feed?tab=events', icon: 'fa-calendar-days' },
  { label: 'Pending Approvals', category: 'Moderation', keywords: 'pending approvals posts pages review', path: '/admin/post-approval?tab=pending', icon: 'fa-clock' },
  { label: 'Approved Pages', category: 'Directory', keywords: 'approved pages departments organizations', path: '/admin/pages?tab=active', icon: 'fa-building-columns' },
  { label: 'User Management', category: 'Users', keywords: 'users students staff accounts verification', path: '/admin/users', icon: 'fa-users' },
  { label: 'Page Management', category: 'Directory', keywords: 'page management colleges departments', path: '/admin/pages', icon: 'fa-layer-group' },
  { label: 'Content Feed', category: 'Content', keywords: 'content feed announcements events', path: '/admin/content-feed', icon: 'fa-newspaper' },
  { label: 'Archives', category: 'Content', keywords: 'archives deleted old posts', path: '/admin/archives', icon: 'fa-box-archive' },
  { label: 'Reports & Statistics', category: 'Analytics', keywords: 'reports statistics charts metrics', path: '/admin/reports', icon: 'fa-chart-line' },
  { label: 'Audit Logs', category: 'Security', keywords: 'audit logs activity history trail', path: '/admin/audit-logs', icon: 'fa-clipboard-list' },
  { label: 'System Settings', category: 'System', keywords: 'system settings academic school year config', path: '/admin/settings', icon: 'fa-gear' },
  { label: 'Active School Year', category: 'System', keywords: 'school year academic term sy', path: '/admin/settings?tab=academic-year', icon: 'fa-graduation-cap' },
];

const DATE_PRESET_OPTIONS = [
  { value: 'school_year', label: 'School Year' },
  { value: 'today', label: 'Today' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_year', label: 'This Year' },
  { value: 'custom', label: 'Custom Range' }
];

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

function formatShortDate(value) {
  if (!value) return '—';
  const str = String(value).trim();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(str)
    ? new Date(`${str}T00:00:00`)
    : new Date(str);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

function toLocalIsoDate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function computePresetDates(presetKey) {
  const now = new Date();
  const todayStr = toLocalIsoDate(now);

  switch (presetKey) {
    case 'school_year':
      return { startDate: '', endDate: '' };
    case 'today':
      return { startDate: todayStr, endDate: todayStr };
    case 'last_7_days': {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      return { startDate: toLocalIsoDate(start), endDate: todayStr };
    }
    case 'last_30_days': {
      const start = new Date(now);
      start.setDate(start.getDate() - 29);
      return { startDate: toLocalIsoDate(start), endDate: todayStr };
    }
    case 'this_month': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return { startDate: toLocalIsoDate(start), endDate: toLocalIsoDate(end) };
    }
    case 'last_month': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return { startDate: toLocalIsoDate(start), endDate: toLocalIsoDate(end) };
    }
    case 'this_year': {
      const start = new Date(now.getFullYear(), 0, 1);
      const end = new Date(now.getFullYear(), 11, 31);
      return { startDate: toLocalIsoDate(start), endDate: toLocalIsoDate(end) };
    }
    default:
      return { startDate: '', endDate: '' };
  }
}

const OverviewStatCard = ({ label, kpi, subtext, icon, tone = 'maroon', loading, onClick, revealIndex = null }) => {
  const current = Number(kpi?.current) || 0;
  const shouldStagger = revealIndex !== null && revealIndex !== undefined;

  return (
    <div
      className={`ov-kpi-card ov-kpi-${tone} ${shouldStagger ? revealStyles.staggerStatCard : ''}`}
      style={shouldStagger ? { '--dr-stagger-index': revealIndex } : undefined}
      onClick={onClick}
      role="button"
      tabIndex={0}
      aria-label={`${label}: ${current.toLocaleString()}. Click to view details.`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick?.();
        }
      }}
    >
      <div className="ov-kpi-top">
        <span className="ov-kpi-label">{label}</span>
        <div className={`ov-kpi-icon ov-icon-${tone}`} aria-hidden="true">
          <i className={`fa-solid ${icon}`}></i>
        </div>
      </div>

      <div className={`ov-kpi-value ov-val-${tone}`}>
        {loading ? (
          <div className="ov-skeleton ov-skeleton-val"></div>
        ) : (
          current.toLocaleString()
        )}
      </div>

      <div className="ov-kpi-subtext-line">
        {loading ? <div className="ov-skeleton ov-skeleton-meta"></div> : <span>{subtext}</span>}
      </div>
    </div>
  );
};

const AdminDashboard = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [shouldReveal] = useState(() => Boolean(location.state?.dashboardReveal));

  // Reference-Matched UI State
  const [showWelcomeBanner, setShowWelcomeBanner] = useState(true);
  const [dashboardSearch, setDashboardSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchContainerRef = useRef(null);
  const activitySectionRef = useRef(null);
  const [showQuickActions, setShowQuickActions] = useState(false);
  const quickActionsRef = useRef(null);

  // School Year & Live Date-Range Filter State
  const [selectedAcademicYear, setSelectedAcademicYear] = useState('active');
  const [activePreset, setActivePreset] = useState('school_year');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [appliedStartDate, setAppliedStartDate] = useState('');
  const [appliedEndDate, setAppliedEndDate] = useState('');
  const [filterError, setFilterError] = useState('');

  // Overview Data State
  const [overviewData, setOverviewData] = useState({
    kpis: {
      totalAnnouncements: { current: 0, previous: 0, delta: 0, percentageChange: null, trend: 'neutral', publishedCount: 0 },
      totalEvents: { current: 0, previous: 0, delta: 0, percentageChange: null, trend: 'neutral', upcomingCount: 0 },
      pendingApprovals: { current: 0, previous: 0, delta: 0, percentageChange: null, trend: 'neutral', pendingPosts: 0, pendingPages: 0 },
      approvedPages: { current: 0, previous: 0, delta: 0, percentageChange: null, trend: 'neutral', totalActivePages: 0 }
    },
    publishingActivity: { grouping: 'monthly', series: [] },
    userAndPageActivity: { grouping: 'monthly', series: [] },
    announcementStatusDistribution: [],
    academicYears: [],
    activeAcademicYear: null,
    selectedAcademicYear: null,
    reportingPeriod: null
  });
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState(null);

  // Recent Administrative Activity Table State
  const [activityItems, setActivityItems] = useState([]);
  const [activityPage, setActivityPage] = useState(1);
  const [activityLimit, setActivityLimit] = useState(10);
  const [activityDateSort, setActivityDateSort] = useState('desc');
  const [analyticsDateOrder, setAnalyticsDateOrder] = useState('asc');
  const [activityPagination, setActivityPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1
  });

  // Request cancellation ref to prevent duplicate/stale concurrent requests
  const abortControllerRef = useRef(null);

  // Live Custom Range Validation & Debounced Application
  useEffect(() => {
    if (activePreset !== 'custom') return;

    if (!customStartDate || !customEndDate) {
      setFilterError('');
      return;
    }

    if (customEndDate < customStartDate) {
      setFilterError('End Date cannot be earlier than Start Date.');
      return;
    }

    setFilterError('');
    if (customStartDate === appliedStartDate && customEndDate === appliedEndDate) {
      return;
    }

    const timer = setTimeout(() => {
      setAppliedStartDate(customStartDate);
      setAppliedEndDate(customEndDate);
      setActivityPage(1);
    }, 250);

    return () => clearTimeout(timer);
  }, [activePreset, customStartDate, customEndDate, appliedStartDate, appliedEndDate]);

  // Fetch Overview Data (KPIs, 2 Charts, Activity Table, School Years)
  const fetchOverview = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setOverviewLoading(true);
    setOverviewError(null);
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');

    try {
      const params = new URLSearchParams({
        academicYearId: selectedAcademicYear,
        activityPage: String(activityPage),
        activityLimit: String(activityLimit),
        activitySort: activityDateSort
      });
      if (appliedStartDate && appliedEndDate) {
        params.append('startDate', appliedStartDate);
        params.append('endDate', appliedEndDate);
      }

      const response = await fetch(`/api/admin/overview?${params.toString()}`, {
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });

      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        navigate('/auth');
        return;
      }

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Failed to load administrator overview.');
      }

      setOverviewData({
        kpis: data.kpis || {},
        publishingActivity: data.publishingActivity || { grouping: 'monthly', series: [] },
        userAndPageActivity: data.userAndPageActivity || { grouping: 'monthly', series: [] },
        announcementStatusDistribution: data.announcementStatusDistribution || [],
        academicYears: data.academicYears || [],
        activeAcademicYear: data.activeAcademicYear || null,
        selectedAcademicYear: data.selectedAcademicYear || null,
        reportingPeriod: data.reportingPeriod || null
      });
      setActivityItems(data.recentActivity?.items || []);
      const nextPag = data.recentActivity?.pagination || {
        page: 1,
        limit: activityLimit,
        total: 0,
        totalPages: 1
      };
      setActivityPagination(nextPag);
      if (nextPag.page && nextPag.page !== activityPage) {
        setActivityPage(nextPag.page);
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Overview fetch error:', err);
      setOverviewError(err.message || 'Unable to connect to administrative overview service.');
    } finally {
      if (abortControllerRef.current === controller) {
        setOverviewLoading(false);
      }
    }
  }, [navigate, selectedAcademicYear, appliedStartDate, appliedEndDate, activityPage, activityLimit, activityDateSort]);

  useEffect(() => {
    fetchOverview();
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchOverview]);

  const handlePresetChange = (e) => {
    const nextPreset = e.target.value;
    setFilterError('');
    setActivePreset(nextPreset);

    if (nextPreset === 'custom') {
      const fallbackStart = appliedStartDate || overviewData.reportingPeriod?.startDate || toLocalIsoDate(new Date());
      const fallbackEnd = appliedEndDate || overviewData.reportingPeriod?.endDate || toLocalIsoDate(new Date());
      setCustomStartDate(fallbackStart);
      setCustomEndDate(fallbackEnd);
      return;
    }

    const { startDate, endDate } = computePresetDates(nextPreset);
    setCustomStartDate(startDate);
    setCustomEndDate(endDate);
    setAppliedStartDate(startDate);
    setAppliedEndDate(endDate);
    setActivityPage(1);
  };

  const handleAcademicYearChange = (e) => {
    const nextYear = e.target.value;
    setSelectedAcademicYear(nextYear);
    setFilterError('');
    if (activePreset !== 'school_year') {
      setActivePreset('school_year');
      setCustomStartDate('');
      setCustomEndDate('');
      setAppliedStartDate('');
      setAppliedEndDate('');
    }
    setActivityPage(1);
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (quickActionsRef.current && !quickActionsRef.current.contains(e.target)) {
        setShowQuickActions(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleResetFilters = () => {
    setDashboardSearch('');
    setSelectedAcademicYear('active');
    setActivePreset('school_year');
    setCustomStartDate('');
    setCustomEndDate('');
    setAppliedStartDate('');
    setAppliedEndDate('');
    setFilterError('');
    setAnalyticsDateOrder('asc');
    setActivityDateSort('desc');
    setActivityPage(1);
  };

  const handleToggleActivityDateSort = () => {
    setActivityDateSort((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    setActivityPage(1);
  };

  const displayedYear = overviewData.selectedAcademicYear || overviewData.activeAcademicYear;
  const periodStartStr = overviewData.reportingPeriod?.startDate;
  const periodEndStr = overviewData.reportingPeriod?.endDate;
  const formattedPeriodLabel =
    periodStartStr && periodEndStr
      ? periodStartStr === periodEndStr
        ? formatShortDate(periodStartStr)
        : `${formatShortDate(periodStartStr)} – ${formatShortDate(periodEndStr)}`
      : '';

  const trimmedSearch = dashboardSearch.trim().toLowerCase();

  const filteredQuickTargets = trimmedSearch
    ? ADMIN_SEARCH_TARGETS.filter(
        (t) =>
          t.label.toLowerCase().includes(trimmedSearch) ||
          t.category.toLowerCase().includes(trimmedSearch) ||
          t.keywords.toLowerCase().includes(trimmedSearch)
      )
    : [];

  const filteredActivityItems = trimmedSearch
    ? activityItems.filter((act) => {
        return (
          String(act.activity || '').toLowerCase().includes(trimmedSearch) ||
          String(act.actor || act.performedBy || '').toLowerCase().includes(trimmedSearch) ||
          String(act.category || act.recordType || '').toLowerCase().includes(trimmedSearch) ||
          String(act.affectedResource || '').toLowerCase().includes(trimmedSearch)
        );
      })
    : activityItems;

  const scrollToActivitySection = () => {
    setSearchFocused(false);
    activitySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <AdminLayout>
      <div className="admin-overview-wrapper">
        {/* ================= 1. TOP PAGE HEADER & PRIMARY CTAs ================= */}
        <div className="ov-page-header">
          <div className="ov-page-title-block">
            <div className="ov-breadcrumb">
              <i className="fa-solid fa-house" aria-hidden="true"></i>
              <span>Home</span>
              <span aria-hidden="true">/</span>
              <span className="is-current">Admin Dashboard</span>
            </div>
            <h1 className="overview-title">Admin Dashboard</h1>
          </div>

          <div className="ov-page-actions">
            <button
              type="button"
              className="ov-btn ov-btn-primary"
              onClick={() => navigate('/admin/content-feed')}
            >
              <i className="fa-solid fa-plus" aria-hidden="true"></i>
              <span>Create Post</span>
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
                  <button type="button" role="menuitem" onClick={() => { setShowQuickActions(false); navigate('/admin/pages'); }}>
                    <i className="fa-solid fa-layer-group"></i> Page Management
                  </button>
                  <button type="button" role="menuitem" onClick={() => { setShowQuickActions(false); navigate('/admin/users'); }}>
                    <i className="fa-solid fa-users"></i> User Management
                  </button>
                  <button type="button" role="menuitem" onClick={() => { setShowQuickActions(false); navigate('/admin/reports'); }}>
                    <i className="fa-solid fa-chart-line"></i> Reports &amp; Statistics
                  </button>
                  <button type="button" role="menuitem" onClick={() => { setShowQuickActions(false); navigate('/admin/audit-logs'); }}>
                    <i className="fa-solid fa-clipboard-list"></i> Audit Logs
                  </button>
                  <button type="button" role="menuitem" onClick={() => { setShowQuickActions(false); navigate('/admin/settings'); }}>
                    <i className="fa-solid fa-gear"></i> System Settings
                  </button>
                </div>
              )}
            </div>

            <AdminAccountActions showDivider />
          </div>
        </div>

        {/* ================= 2. DISMISSIBLE WELCOME BANNER ================= */}
        {showWelcomeBanner && (
          <div className="ov-welcome-banner" role="status">
            <div className="ov-welcome-left">
              <i className="fa-solid fa-circle-check" aria-hidden="true"></i>
              <span>Welcome back, System Administrator!</span>
            </div>
            <button
              type="button"
              className="ov-welcome-close"
              onClick={() => setShowWelcomeBanner(false)}
              aria-label="Dismiss welcome banner"
            >
              <i className="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>
          </div>
        )}

        {/* ================= 3. SINGLE-ROW LIVE SEARCH & FILTER BAR ================= */}
        <section className="ov-filter-bar-card" aria-label="Dashboard Search and Filters">
          <div className="ov-filter-bar-row">
            <div className="ov-filter-field ov-filter-search" ref={searchContainerRef}>
              <label htmlFor="ov-live-search" className="ov-filter-label">
                <i className="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                <span>Live Dashboard Search:</span>
              </label>
              <div className="ov-search-input-wrap">
                <i className="fa-solid fa-magnifying-glass ov-search-leading-icon" aria-hidden="true"></i>
                <input
                  id="ov-live-search"
                  type="text"
                  className="ov-search-input"
                  placeholder="Search activity, actor, category, or resource..."
                  value={dashboardSearch}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setDashboardSearch(e.target.value);
                    setSearchFocused(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchFocused(false);
                    } else if (e.key === 'Enter' && trimmedSearch) {
                      e.preventDefault();
                      if (filteredActivityItems.length > 0) {
                        scrollToActivitySection();
                      } else if (filteredQuickTargets.length > 0) {
                        setSearchFocused(false);
                        navigate(filteredQuickTargets[0].path);
                      }
                    }
                  }}
                />
                {dashboardSearch && (
                  <button
                    type="button"
                    className="ov-search-clear-btn"
                    onClick={() => {
                      setDashboardSearch('');
                      setSearchFocused(false);
                    }}
                    aria-label="Clear search"
                  >
                    <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                  </button>
                )}

                {searchFocused && trimmedSearch && (
                  <div className="ov-search-dropdown" role="listbox" aria-label="Live search results">
                    {filteredQuickTargets.length > 0 && (
                      <div className="ov-search-group">
                        <div className="ov-search-group-title">Sections &amp; Resources</div>
                        {filteredQuickTargets.slice(0, 5).map((item) => (
                          <button
                            key={item.path + item.label}
                            type="button"
                            className="ov-search-result-item"
                            onClick={() => {
                              setSearchFocused(false);
                              navigate(item.path);
                            }}
                          >
                            <span className="ov-search-result-icon" aria-hidden="true">
                              <i className={`fa-solid ${item.icon}`}></i>
                            </span>
                            <span className="ov-search-result-copy">
                              <strong>{item.label}</strong>
                              <small>{item.category}</small>
                            </span>
                            <i className="fa-solid fa-arrow-right ov-search-result-arrow" aria-hidden="true"></i>
                          </button>
                        ))}
                      </div>
                    )}

                    {filteredActivityItems.length > 0 && (
                      <div className="ov-search-group">
                        <div className="ov-search-group-title">
                          Recent Activity ({filteredActivityItems.length})
                        </div>
                        {filteredActivityItems.slice(0, 4).map((act, idx) => (
                          <button
                            key={act.id || idx}
                            type="button"
                            className="ov-search-result-item"
                            onClick={scrollToActivitySection}
                          >
                            <span className="ov-search-result-icon" aria-hidden="true">
                              <i className="fa-solid fa-clock-rotate-left"></i>
                            </span>
                            <span className="ov-search-result-copy">
                              <strong>{act.activity || act.affectedResource || 'Administrative Action'}</strong>
                              <small>
                                {[act.actor || act.performedBy, act.category || act.recordType]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </small>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {filteredQuickTargets.length === 0 && filteredActivityItems.length === 0 && (
                      <div className="ov-search-empty">
                        No sections or activity matched &ldquo;{dashboardSearch.trim()}&rdquo;.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="ov-filter-field">
              <label htmlFor="ov-sy-select" className="ov-filter-label">
                <i className="fa-solid fa-graduation-cap" aria-hidden="true"></i>
                <span>School Year:</span>
              </label>
              <select
                id="ov-sy-select"
                className="ov-filter-select"
                value={selectedAcademicYear}
                onChange={handleAcademicYearChange}
                aria-label="Select School Year"
              >
                <option value="active">
                  Active SY
                  {overviewData.activeAcademicYear
                    ? ` (${overviewData.activeAcademicYear.start_year}–${overviewData.activeAcademicYear.end_year})`
                    : ''}
                </option>
                {overviewData.academicYears.map((ay) => (
                  <option key={ay.id} value={String(ay.id)}>
                    SY {ay.start_year}–{ay.end_year} ({ay.semester})
                  </option>
                ))}
              </select>
            </div>

            <div className="ov-filter-field">
              <label htmlFor="ov-date-preset-select" className="ov-filter-label">
                <i className="fa-regular fa-calendar" aria-hidden="true"></i>
                <span>Date Filter Period:</span>
              </label>
              <select
                id="ov-date-preset-select"
                className="ov-filter-select"
                value={activePreset}
                onChange={handlePresetChange}
                aria-label="Select Reporting Date Range"
              >
                {DATE_PRESET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {activePreset === 'custom' && (
              <>
                <div className="ov-filter-field ov-filter-date-field">
                  <label htmlFor="ov-custom-start" className="ov-filter-label">
                    <span>Start Date:</span>
                  </label>
                  <input
                    id="ov-custom-start"
                    type="date"
                    className="ov-filter-date-input"
                    value={customStartDate}
                    max={customEndDate || undefined}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                  />
                </div>

                <div className="ov-filter-field ov-filter-date-field">
                  <label htmlFor="ov-custom-end" className="ov-filter-label">
                    <span>End Date:</span>
                  </label>
                  <input
                    id="ov-custom-end"
                    type="date"
                    className="ov-filter-date-input"
                    value={customEndDate}
                    min={customStartDate || undefined}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                  />
                </div>
              </>
            )}

            <div className="ov-filter-reset-wrap">
              <button
                type="button"
                className="ov-btn ov-btn-secondary ov-reset-btn"
                onClick={handleResetFilters}
                title="Reset all filters"
                aria-label="Reset all filters"
              >
                <i className="fa-solid fa-rotate-left" aria-hidden="true"></i>
              </button>
            </div>
          </div>

          {filterError && (
            <div className="ov-inline-error" role="alert" style={{ marginTop: '0.5rem' }}>
              <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
              <span>{filterError}</span>
            </div>
          )}
        </section>

        {/* OVERVIEW API ERROR BANNER */}
        {overviewError && (
          <div className="overview-alert-banner" role="alert">
            <div className="alert-content">
              <i className="fa-solid fa-triangle-exclamation alert-icon" aria-hidden="true"></i>
              <span>{overviewError}</span>
            </div>
            <button type="button" className="ov-btn ov-btn-primary ov-btn-sm" onClick={fetchOverview}>
              <i className="fa-solid fa-rotate-right" aria-hidden="true"></i>
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* ================= 4. UNIFIED SINGLE-ROW KPI CARDS ================= */}
        <section className="ov-kpi-grid" aria-label="Key Performance Indicators">
          <div
            className={`ov-kpi-card ov-kpi-sy ${shouldReveal ? revealStyles.staggerStatCard : ''}`}
            style={shouldReveal ? { '--dr-stagger-index': 0 } : undefined}
            role="button"
            tabIndex={0}
            onClick={() => navigate('/admin/settings?tab=academic-year')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navigate('/admin/settings?tab=academic-year');
              }
            }}
            aria-label={`Active School Year: ${displayedYear ? `SY ${displayedYear.start_year}–${displayedYear.end_year}` : 'Active SY'}. Click to manage academic years.`}
          >
            <div className="ov-kpi-top">
              <div className="ov-mini-label-row">
                <span className="ov-sy-live-dot" aria-hidden="true"></span>
                <span className="ov-kpi-label">Active School Year</span>
              </div>
              <div className="ov-kpi-icon ov-icon-sy" aria-hidden="true">
                <i className="fa-solid fa-graduation-cap"></i>
              </div>
            </div>
            <div className="ov-kpi-value ov-val-sy">
              {displayedYear ? `SY ${displayedYear.start_year}–${displayedYear.end_year}` : 'Active SY'}
            </div>
            <div className="ov-kpi-subtext-line">
              <span>Current Academic Term</span>
            </div>
          </div>

          <OverviewStatCard
            label="Total Announcements"
            kpi={overviewData.kpis?.totalAnnouncements}
            subtext={`${overviewData.kpis?.totalAnnouncements?.publishedCount ?? 0} Published`}
            icon="fa-bullhorn"
            tone="maroon"
            loading={overviewLoading}
            revealIndex={shouldReveal ? 1 : null}
            onClick={() => navigate('/admin/content-feed?tab=announcements')}
          />

          <OverviewStatCard
            label="Total Events"
            kpi={overviewData.kpis?.totalEvents}
            subtext={`${overviewData.kpis?.totalEvents?.upcomingCount ?? 0} Upcoming`}
            icon="fa-calendar-days"
            tone="maroon"
            loading={overviewLoading}
            revealIndex={shouldReveal ? 2 : null}
            onClick={() => navigate('/admin/content-feed?tab=events')}
          />

          <OverviewStatCard
            label="Pending Approvals"
            kpi={overviewData.kpis?.pendingApprovals}
            subtext={`${overviewData.kpis?.pendingApprovals?.pendingPosts ?? 0} Posts · ${overviewData.kpis?.pendingApprovals?.pendingPages ?? 0} Pages`}
            icon="fa-clock"
            tone="maroon"
            loading={overviewLoading}
            revealIndex={shouldReveal ? 3 : null}
            onClick={() => navigate('/admin/post-approval?tab=pending')}
          />

          <OverviewStatCard
            label="Approved Pages"
            kpi={overviewData.kpis?.approvedPages}
            subtext={`${overviewData.kpis?.approvedPages?.totalActivePages ?? 0} Active`}
            icon="fa-building-columns"
            tone="maroon"
            loading={overviewLoading}
            revealIndex={shouldReveal ? 4 : null}
            onClick={() => navigate('/admin/pages?tab=active')}
          />
        </section>

        {/* ================= 6. ANALYTICAL REPORTS SECTION HEADER ================= */}
        <div className="ov-section-bar">
          <div className="ov-section-heading">
            <h2>Analytical Reports &amp; Activity Trends</h2>
          </div>

          <div className="ov-section-connector" aria-hidden="true">
            <span className="ov-connector-dot" />
            <span className="ov-connector-line" />
            <span className="ov-connector-pill" />
            <span className="ov-connector-line" />
            <span className="ov-connector-dot" />
          </div>

          <div className="ov-section-controls">
            <div className="ov-analytics-date-control">
              <i className="fa-regular fa-calendar" aria-hidden="true"></i>
              <select
                className="ov-analytics-date-select"
                value={activePreset}
                onChange={handlePresetChange}
                aria-label="Filter analytics by date period"
              >
                {DATE_PRESET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {activePreset === 'custom' && (
              <div className="ov-analytics-custom-dates">
                <input
                  type="date"
                  className="ov-analytics-date-input"
                  value={customStartDate}
                  max={customEndDate || undefined}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  aria-label="Analytics start date"
                />
                <span className="ov-analytics-date-sep" aria-hidden="true">–</span>
                <input
                  type="date"
                  className="ov-analytics-date-input"
                  value={customEndDate}
                  min={customStartDate || undefined}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  aria-label="Analytics end date"
                />
              </div>
            )}

            <button
              type="button"
              className="ov-analytics-sort-btn"
              onClick={() => setAnalyticsDateOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
              title={analyticsDateOrder === 'asc' ? 'Sorted Oldest to Newest — click to sort Newest to Oldest' : 'Sorted Newest to Oldest — click to sort Oldest to Newest'}
              aria-label={`Sort trend charts by date: currently ${analyticsDateOrder === 'asc' ? 'Oldest to Newest' : 'Newest to Oldest'}`}
            >
              <i
                className={`fa-solid ${analyticsDateOrder === 'asc' ? 'fa-arrow-up-short-wide' : 'fa-arrow-down-wide-short'}`}
                aria-hidden="true"
              ></i>
              <span>{analyticsDateOrder === 'asc' ? 'Oldest → Newest' : 'Newest → Oldest'}</span>
            </button>

            <div className="ov-scope-pill">
              <i className="fa-solid fa-clock" aria-hidden="true"></i>
              <span>Scope: {formattedPeriodLabel || 'Active School Year'}</span>
            </div>
          </div>
        </div>

        {/* ================= 7. REFERENCE-MATCHED ANALYTICS GRAPHS ================= */}
        <div className="ov-charts-top-grid">
          <ReferenceBarChartCard
            number="1"
            title="Published Content Volume"
            badgeText="Top Volume"
            badgeTone="emerald"
            bars={[
              { label: 'Announcements', value: Number(overviewData.kpis?.totalAnnouncements?.current) || 0, color: '#479973' },
              { label: 'Events', value: Number(overviewData.kpis?.totalEvents?.current) || 0, color: '#881337' },
            ]}
            loading={overviewLoading}
            error={overviewError}
            onRetry={fetchOverview}
          />

          <ReferenceBarChartCard
            number="2"
            title="Pending & Active Governance"
            badgeText="Moderation Queue"
            badgeTone="rose"
            bars={[
              { label: 'Pending Posts', value: Number(overviewData.kpis?.pendingApprovals?.pendingPosts) || 0, color: '#df5c6e' },
              { label: 'Pending Pages', value: Number(overviewData.kpis?.pendingApprovals?.pendingPages) || 0, color: '#f59e0b' },
              { label: 'Approved Pages', value: Number(overviewData.kpis?.approvedPages?.totalActivePages) || 0, color: '#2563eb' },
            ]}
            loading={overviewLoading}
            error={overviewError}
            onRetry={fetchOverview}
          />
        </div>

        <div className="ov-charts-bottom-grid">
          {(() => {
            const rawPubSeries = overviewData.publishingActivity?.series || [];
            const orderedPubSeries = analyticsDateOrder === 'desc' ? [...rawPubSeries].reverse() : rawPubSeries;
            const rawGrowthSeries = overviewData.userAndPageActivity?.series || [];
            const orderedGrowthSeries = analyticsDateOrder === 'desc' ? [...rawGrowthSeries].reverse() : rawGrowthSeries;

            return (
              <>
                <ReferenceAreaLineChartCard
                  number="3"
                  title="Announcements Over Time"
                  color="#1d6ff2"
                  gradId="ovGradAnn"
                  valueLabel="Announcements"
                  series={orderedPubSeries.map((s) => ({ label: s.label, value: s.announcements }))}
                  loading={overviewLoading}
                  error={overviewError}
                  onRetry={fetchOverview}
                />

                <ReferenceAreaLineChartCard
                  number="4"
                  title="Events Publishing Trends"
                  color="#15804b"
                  gradId="ovGradEvt"
                  valueLabel="Events"
                  series={orderedPubSeries.map((s) => ({ label: s.label, value: s.events }))}
                  loading={overviewLoading}
                  error={overviewError}
                  onRetry={fetchOverview}
                />

                <ReferenceAreaLineChartCard
                  number="5"
                  title="User & Page Growth Trends"
                  color="#ea6a08"
                  gradId="ovGradGrowth"
                  valueLabel="Registrations"
                  series={orderedGrowthSeries.map((s) => ({
                    label: s.label,
                    value: (Number(s.students) || 0) + (Number(s.staff) || 0) + (Number(s.pages) || 0),
                  }))}
                  loading={overviewLoading}
                  error={overviewError}
                  onRetry={fetchOverview}
                />
              </>
            );
          })()}
        </div>

        {/* ================= 8. RECENT ADMINISTRATIVE ACTIVITY TABLE ================= */}
        <section ref={activitySectionRef} className="ov-card ov-activity-card" aria-label="Recent Administrative Activity">
          <div className="admin-table-head">
            <div className="admin-table-title">
              <i className="fa-solid fa-clock-rotate-left" aria-hidden="true"></i>
              <span>Recent Administrative Activity</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="ov-btn ov-btn-secondary ov-btn-sm"
                onClick={handleToggleActivityDateSort}
                title={`Sort activity by date: currently ${activityDateSort === 'desc' ? 'Newest First' : 'Oldest First'}`}
              >
                <i
                  className={`fa-solid ${activityDateSort === 'desc' ? 'fa-arrow-down-wide-short' : 'fa-arrow-up-short-wide'}`}
                  aria-hidden="true"
                ></i>
                <span>{activityDateSort === 'desc' ? 'Newest First' : 'Oldest First'}</span>
              </button>
              <span className="admin-table-matching">
                {trimmedSearch ? filteredActivityItems.length : activityPagination.total} Matching
              </span>
              <button
                type="button"
                className="ov-btn ov-btn-secondary ov-btn-sm"
                onClick={() => navigate('/admin/audit-logs')}
              >
                <span>View All</span>
                <i className="fa-solid fa-arrow-right" aria-hidden="true"></i>
              </button>
            </div>
          </div>

          {overviewLoading ? (
            <div className="ov-table-skeleton">
              <div className="ov-skeleton ov-skeleton-row"></div>
              <div className="ov-skeleton ov-skeleton-row"></div>
              <div className="ov-skeleton ov-skeleton-row"></div>
              <div className="ov-skeleton ov-skeleton-row"></div>
            </div>
          ) : overviewError ? (
            <div className="ov-section-error" role="alert">
              <i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
              <span>{overviewError}</span>
              <button type="button" className="ov-btn ov-btn-secondary ov-btn-sm" onClick={fetchOverview}>
                <i className="fa-solid fa-rotate-right" aria-hidden="true"></i>
                <span>Retry</span>
              </button>
            </div>
          ) : filteredActivityItems.length === 0 ? (
            <div className="ov-empty-box compact">
              <div className="ov-empty-icon-wrap" aria-hidden="true">
                <i className="fa-solid fa-clipboard-list"></i>
              </div>
              <h3 className="ov-empty-title">No administrative activity found</h3>
              <p className="ov-empty-desc">
                No verified system or administrative actions matched {dashboardSearch.trim() ? `"${dashboardSearch.trim()}"` : (formattedPeriodLabel || 'this period')}.
              </p>
            </div>
          ) : (
            <>
              <div className="table-responsive">
                <table className="ov-activity-table">
                  <thead>
                    <tr>
                      <th className="col-activity">Activity</th>
                      <th className="col-actor">Actor</th>
                      <th className="col-category">Category</th>
                      <th className="col-resource">Affected Resource</th>
                      <th className="col-datetime">
                        <button
                          type="button"
                          className="ov-th-sort-btn"
                          onClick={handleToggleActivityDateSort}
                          aria-label={`Sort by Date & Time (${activityDateSort === 'desc' ? 'Newest First' : 'Oldest First'})`}
                        >
                          <span>Date &amp; Time</span>
                          <i
                            className={`fa-solid ${activityDateSort === 'desc' ? 'fa-sort-down' : 'fa-sort-up'}`}
                            aria-hidden="true"
                          ></i>
                        </button>
                      </th>
                      <th className="col-status">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredActivityItems.map((act) => {
                      const catSlug = String(act.category || act.recordType || 'system')
                        .toLowerCase()
                        .replace(/\s+/g, '-');
                      const roleLabel = String(act.actorRole || 'system').toUpperCase();
                      const outcomeSlug = String(act.outcome || 'SUCCESS').toLowerCase();

                      return (
                        <tr key={act.id}>
                          <td className="col-activity">
                            <span className="ov-act-name">{act.activity}</span>
                          </td>
                          <td className="col-actor">
                            <div className="ov-actor-cell">
                              <span className="ov-actor-name">{act.actor || act.performedBy}</span>
                              <span className="ov-actor-role">{roleLabel}</span>
                            </div>
                          </td>
                          <td className="col-category">
                            <span className={`ov-category-badge cat-${catSlug}`}>
                              {act.category || act.recordType}
                            </span>
                          </td>
                          <td className="col-resource">
                            <span className="ov-resource-text" title={act.affectedResource}>
                              {act.affectedResource || 'System Portal'}
                            </span>
                          </td>
                          <td className="col-datetime ov-nowrap">
                            {formatDateTime(act.createdAt)}
                          </td>
                          <td className="col-status">
                            <span className={`ov-act-status ov-act-${outcomeSlug}`}>
                              <i
                                className={`fa-solid ${
                                  outcomeSlug === 'success' ? 'fa-circle-check' : 'fa-circle-xmark'
                                }`}
                                aria-hidden="true"
                              ></i>
                              <span>{act.status}</span>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <Pagination
                currentPage={activityPagination.page}
                totalPages={activityPagination.totalPages}
                totalRecords={activityPagination.total}
                pageSize={activityPagination.limit}
                loading={overviewLoading}
                itemLabel="activities"
                onPageChange={(page) => setActivityPage(page)}
                onPageSizeChange={(limit) => {
                  setActivityLimit(limit);
                  setActivityPage(1);
                }}
              />
            </>
          )}
        </section>
      </div>
    </AdminLayout>
  );
};

export default AdminDashboard;
