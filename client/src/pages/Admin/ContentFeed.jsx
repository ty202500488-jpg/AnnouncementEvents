import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import AdminLayout from '../../assets/components/AdminLayout';
import AdminAccountActions from '../../assets/components/AdminAccountActions';
import AdminPostCard, { resolveAdminMediaUrl } from '../../assets/components/AdminPostCard';
import EventRegistrationsManagerModal from '../../assets/components/EventRegistrationsManagerModal';
import ConfirmationModal from '../../assets/components/ConfirmationModal';
import EventGeofenceField from '../../assets/components/EventGeofenceField';
import { normalizeEventGeofenceValue } from '../../utils/attendanceUtils';
import UniversityWideSpotlight from '../../assets/components/UniversityWideSpotlight';
import SpotlightExpirationPicker from '../../assets/components/SpotlightExpirationPicker';
import {
  formatSpotlightDateTime,
  hasSpotlightExpirationChanged,
  validateSpotlightExpirationAdjustment,
} from '../../utils/spotlightExpirationUtils';
import { DepartmentPagesSidebarList, PostPageAvatar, PostAudienceBadge, getInitials, formatEventScheduleShort } from '../../assets/components/PortalShellElements';
import { formatPostTimestamp } from '../../utils/dateUtils';
import '../styles/ContentFeed.css';

/** Normalize image URLs across base64 data URIs, relative /uploads paths, and remote URLs. */
const resolveMediaUrl = resolveAdminMediaUrl;

const ContentFeed = () => {
  const navigate = useNavigate();
  const location = useLocation();

  // Filter States
  const [activeTab, setActiveTab] = useState('all'); // 'all', 'announcements', 'events', 'archived', 'takedown'
  const viewTabsRef = useRef(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [collegeFilter, setCollegeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [academicYearFilter, setAcademicYearFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);

  // Filter Metadata & Department Pages Options
  const [collegesList, setCollegesList] = useState([]);
  const [categoriesList, setCategoriesList] = useState([]);
  const [academicYearsList, setAcademicYearsList] = useState([]);
  const [approvedPages, setApprovedPages] = useState([]);
  const [loadingPages, setLoadingPages] = useState(true);
  const [officialPage, setOfficialPage] = useState({
    page_name: 'Western Mindanao State University',
    page_code: 'WM',
    avatar_url: null,
  });

  // Data States
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, limit: 100, total: 0, totalPages: 1 });

  // UI Control States
  const [quickComposerText, setQuickComposerText] = useState('');
  const [activePostMenuKey, setActivePostMenuKey] = useState(null);
  const [modalPickerView, setModalPickerView] = useState(null); // null | 'postType' | 'category'
  const [activeModal, setActiveModal] = useState(null); // 'create_announcement', 'create_event', 'edit', 'preview', 'archive', 'takedown', 'restore', 'delete'
  const [selectedItem, setSelectedItem] = useState(null);
  const [viewingRegistrationsEvent, setViewingRegistrationsEvent] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [failedImages, setFailedImages] = useState({});
  const [expiresAtReason, setExpiresAtReason] = useState('');
  const [expiresAtError, setExpiresAtError] = useState('');
  const [modalError, setModalError] = useState('');

  const markImageFailed = useCallback((key) => {
    setFailedImages(prev => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

  // Event Engagement (Registrations & Attendance) in Preview Modal
  const [eventEngagement, setEventEngagement] = useState({
    loading: false,
    registrations: [],
    session: null,
    summary: { totalRegistered: 0, totalAttended: 0 }
  });

  // Form State for Create / Edit
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: 'General',
    audience: 'All Campus',
    is_university_wide: false,
    scheduled_at: '',
    expires_at: '',
    event_start: '',
    event_end: '',
    venue: '',
    organizer: '',
    reg_deadline: '',
    capacity: ''
  });

  const openCreateModal = (mode = 'create_announcement') => {
    const draft = quickComposerText.trim();
    if (draft) {
      setFormData(prev => ({ ...prev, description: draft }));
      setQuickComposerText('');
    }
    setActiveModal(mode);
  };

  const openSpotlightCreateModal = () => {
    setFormData(prev => ({
      ...prev,
      is_university_wide: true,
      expires_at: prev.expires_at || toLocalDateTimeInput(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
    }));
    setExpiresAtError('');
    setActiveModal('create_announcement');
  };

  const officialPageName = officialPage?.page_name || 'Western Mindanao State University';
  const adminInitials = getInitials(officialPageName, 'WM');
  const officialAvatarUrl = resolveMediaUrl(officialPage?.avatar_url);

  // Sync URL ?tab=...
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tabParam = params.get('tab');
    if (tabParam && ['all', 'announcements', 'events', 'archived', 'takedown'].includes(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [location.search]);

  // On mobile the view tabs scroll sideways; keep the active one (e.g. ?tab=takedown) fully in view.
  useEffect(() => {
    const strip = viewTabsRef.current;
    const activeTabEl = strip?.querySelector('.acf-view-tab.is-active');
    if (!strip || !activeTabEl || strip.scrollWidth <= strip.clientWidth) return;

    const stripRect = strip.getBoundingClientRect();
    const tabRect = activeTabEl.getBoundingClientRect();
    if (tabRect.left < stripRect.left) {
      strip.scrollBy({ left: tabRect.left - stripRect.left, behavior: 'smooth' });
    } else if (tabRect.right > stripRect.right) {
      strip.scrollBy({ left: tabRect.right - stripRect.right, behavior: 'smooth' });
    }
  }, [activeTab]);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Fetch filter metadata (colleges, categories, academic years) & approved department pages
  useEffect(() => {
    const token = localStorage.getItem('token');
    fetch('/api/admin/reports/metadata', {
      headers: { Authorization: token ? `Bearer ${token}` : '' }
    })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!data) return;
        if (Array.isArray(data.departments)) setCollegesList(data.departments);
        if (Array.isArray(data.categories)) setCategoriesList(data.categories);
        if (Array.isArray(data.academicYears)) setAcademicYearsList(data.academicYears);
      })
      .catch(() => {});

    fetch('/api/approved-pages', {
      headers: { Authorization: token ? `Bearer ${token}` : '' }
    })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data && Array.isArray(data.pages)) {
          setApprovedPages(data.pages);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingPages(false));

    if (token) {
      fetch('/api/admin/official-page', {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (data?.page) {
            setOfficialPage(data.page);
          }
        })
        .catch(() => {});
    }
  }, []);

  // Close Post 3-Dots Menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('.csf-post-menu-wrap')) {
        setActivePostMenuKey(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch Content Feed Data from Backend API
  const fetchFeedData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const token = localStorage.getItem('token');

    const effectiveTab = activeTab;
    const isActiveFeedTab = ['all', 'announcements', 'events'].includes(activeTab);
    const effectiveStatus =
      isActiveFeedTab && statusFilter === 'all'
        ? 'approved'
        : statusFilter;

    const params = new URLSearchParams({
      tab: effectiveTab,
      search: debouncedSearch,
      category: categoryFilter,
      college: collegeFilter,
      status: effectiveStatus,
      academicYearId: academicYearFilter,
      eventDate: dateFilter,
      sort: sortOrder,
      page: pagination.page,
      limit: pagination.limit
    });

    try {
      const response = await fetch(`/api/admin/content-feed?${params.toString()}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token ? `Bearer ${token}` : ''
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
        setPagination(prev => ({
          ...prev,
          total: data.pagination?.total || 0,
          totalPages: data.pagination?.totalPages || 1
        }));
      } else {
        throw new Error(data.message || 'Failed to fetch content feed.');
      }
    } catch (err) {
      console.error('Fetch Content Feed Error:', err);
      setError(err.message || 'Unable to connect to administration server.');
    } finally {
      setLoading(false);
    }
  }, [
    activeTab,
    debouncedSearch,
    categoryFilter,
    collegeFilter,
    statusFilter,
    academicYearFilter,
    dateFilter,
    sortOrder,
    pagination.page,
    pagination.limit,
    navigate
  ]);

  useEffect(() => {
    fetchFeedData();
  }, [fetchFeedData]);

  useEffect(() => {
    const openPostId = location.state?.openPostId;
    const openAction = location.state?.openAction;
    if (!openPostId || loading || items.length === 0) return;
    const matched = items.find((it) => String(it.id) === String(openPostId));
    if (matched) {
      if (openAction === 'edit') {
        handleOpenEdit(matched);
      } else {
        handleOpenPreview(matched);
      }
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, location.pathname, loading, items, navigate]);

  const handleOpenConfirm = (action, item) => {
    setSelectedItem(item);
    setActiveModal(action);
  };

  // Load Event Registrations & Attendance when previewing an event
  const handleOpenPreview = async (item) => {
    setSelectedItem(item);
    setActiveModal('preview');

    if (item.type === 'event') {
      setEventEngagement({ loading: true, registrations: [], session: null, summary: { totalRegistered: 0, totalAttended: 0 } });
      try {
        const token = localStorage.getItem('token');
        const res = await fetch(`/api/admin/content-feed/${item.id}/engagement`, {
          headers: { Authorization: token ? `Bearer ${token}` : '' }
        });
        if (res.ok) {
          const data = await res.json();
          setEventEngagement({
            loading: false,
            registrations: data.registrations || [],
            session: data.session || null,
            summary: data.summary || { totalRegistered: 0, totalAttended: 0 }
          });
        } else {
          setEventEngagement(prev => ({ ...prev, loading: false }));
        }
      } catch (_) {
        setEventEngagement(prev => ({ ...prev, loading: false }));
      }
    }
  };

  // Handle Form Input Changes
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const toLocalDateTimeInput = (value) => {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  // Open Edit Modal with Prepopulated Data
  const handleOpenEdit = (item) => {
    setSelectedItem(item);
    setExpiresAtReason('');
    setExpiresAtError('');
    setModalError('');
    setFormData({
      title: item.title || '',
      description: item.description || item.body || '',
      category: item.category || 'General',
      audience: item.audience || 'All Campus',
      is_university_wide: Boolean(item.is_university_wide),
      scheduled_at: toLocalDateTimeInput(item.scheduled_at),
      expires_at: item.is_university_wide ? (item.expires_at || '') : toLocalDateTimeInput(item.expires_at),
      event_start: toLocalDateTimeInput(item.event_start),
      event_end: toLocalDateTimeInput(item.event_end),
      venue: item.venue || '',
      organizer: item.organizer || '',
      reg_deadline: toLocalDateTimeInput(item.reg_deadline),
      capacity: item.capacity || '',
      ...normalizeEventGeofenceValue(item)
    });
    setActiveModal('edit');
  };

  // Reset Form Modal State
  const handleCloseModal = () => {
    setActiveModal(null);
    setSelectedItem(null);
    setModalPickerView(null);
    setExpiresAtReason('');
    setExpiresAtError('');
    setModalError('');
    setFormData({
      title: '',
      description: '',
      category: 'General',
      audience: 'All Campus',
      is_university_wide: false,
      scheduled_at: '',
      expires_at: '',
      event_start: '',
      event_end: '',
      venue: '',
      organizer: '',
      reg_deadline: '',
      capacity: '',
      ...normalizeEventGeofenceValue(null)
    });
  };

  // Handle Submission for Create / Edit
  const handleSubmitForm = async (e) => {
    e.preventDefault();

    const isSubmittingEvent =
      activeModal === 'create_event' ||
      (activeModal === 'edit' && String(selectedItem?.type || '').toLowerCase() === 'event');
    if (
      isSubmittingEvent &&
      (formData.geofence_mode === 'current_location' || formData.geofence_mode === 'custom_pin') &&
      (formData.geofence_lat === null || formData.geofence_lat === undefined || formData.geofence_lng === null || formData.geofence_lng === undefined)
    ) {
      setModalError('Please capture your current GPS location or drop a pin on the map before saving.');
      return;
    }

    const isCreateMode = activeModal === 'create_announcement' || activeModal === 'create_event';
    const isEditingSpotlight = Boolean(activeModal === 'edit' && selectedItem?.is_university_wide);
    const spotlightExpiryChanged = isEditingSpotlight && hasSpotlightExpirationChanged(selectedItem.expires_at, formData.expires_at);

    if (isCreateMode && formData.is_university_wide) {
      if (!formData.expires_at) {
        setExpiresAtError('Please select an expiration date/time ("Active Until") for University-Wide Spotlight.');
        return;
      }
      const parsedExp = new Date(formData.expires_at);
      if (Number.isNaN(parsedExp.getTime()) || parsedExp.getTime() <= Date.now()) {
        setExpiresAtError('University-Wide Spotlight expiration date must be in the future.');
        return;
      }
      setExpiresAtError('');
    }

    if (isEditingSpotlight) {
      const check = validateSpotlightExpirationAdjustment({
        originalExpiresAt: selectedItem.expires_at,
        nextExpiresAt: formData.expires_at,
        reason: expiresAtReason,
        isPendingApproval: false,
      });
      if (!check.valid) {
        setExpiresAtError(check.error);
        return;
      }
      setExpiresAtError('');
    }

    setSubmitting(true);
    setModalError('');
    const token = localStorage.getItem('token');

    let endpoint = '/api/admin/content-feed';
    let method = 'POST';
    const toIsoOrNull = (val) => {
      if (!val) return null;
      const d = new Date(val);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    };
    const payload = {
      ...formData,
      is_university_wide: Boolean(formData.is_university_wide),
      scheduled_at: toIsoOrNull(formData.scheduled_at),
      expires_at: toIsoOrNull(formData.expires_at),
      event_start: toIsoOrNull(formData.event_start),
      event_end: toIsoOrNull(formData.event_end),
      reg_deadline: toIsoOrNull(formData.reg_deadline),
      ...(spotlightExpiryChanged ? { expires_at_reason: expiresAtReason.trim() } : {}),
    };

    if (activeModal === 'create_announcement') {
      payload.type = 'announcement';
      payload.audience = 'All Campus';
    } else if (activeModal === 'create_event') {
      payload.type = 'event';
      payload.audience = 'All Campus';
    } else if (activeModal === 'edit' && selectedItem) {
      endpoint = `/api/admin/content-feed/${selectedItem.id}?type=${selectedItem.type}`;
      method = 'PUT';
    }

    try {
      const response = await fetch(endpoint, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token ? `Bearer ${token}` : ''
        },
        body: JSON.stringify(payload)
      });

      const contentType = response.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? await response.json()
        : { message: await response.text() };

      if (response.ok) {
        setFeedback({ type: 'success', message: data.message || 'Action executed successfully.' });
        handleCloseModal();
        fetchFeedData();
        window.dispatchEvent(new Event('spotlight:refresh'));
      } else {
        throw new Error(data.message || `Operation failed (HTTP ${response.status}).`);
      }
    } catch (err) {
      console.error('Submit Form Error:', err);
      setModalError(err.message || 'Failed to submit post.');
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Workflow Operations (Archive, Takedown, Restore, Delete)
  const handleExecuteWorkflow = async (reasonText) => {
    if (!selectedItem) return;

    setSubmitting(true);
    setModalError('');
    const token = localStorage.getItem('token');
    const actionType = activeModal; // 'archive', 'takedown', 'restore', 'delete'

    try {
      let response;
      if (actionType === 'delete') {
        response = await fetch(`/api/admin/content-feed/${selectedItem.id}`, {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': token ? `Bearer ${token}` : ''
          },
          body: JSON.stringify({ reason: reasonText })
        });
      } else {
        response = await fetch(`/api/admin/content-feed/${selectedItem.id}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': token ? `Bearer ${token}` : ''
          },
          body: JSON.stringify({
            type: selectedItem.type,
            action: actionType,
            reason: reasonText
          })
        });
      }

      const data = await response.json();

      if (response.ok) {
        setFeedback({ type: 'success', message: data.message || `Content successfully updated.` });
        handleCloseModal();
        fetchFeedData();
        window.dispatchEvent(new Event('spotlight:refresh'));
      } else {
        throw new Error(data.message || 'Failed to execute status update.');
      }
    } catch (err) {
      console.error('Workflow Action Error:', err);
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const hasActiveFilters =
    searchQuery ||
    categoryFilter !== 'all' ||
    collegeFilter !== 'all' ||
    statusFilter !== 'all' ||
    academicYearFilter !== 'all' ||
    dateFilter !== '' ||
    sortOrder !== 'newest';

  const activeFilterCount = [
    categoryFilter !== 'all',
    collegeFilter !== 'all',
    statusFilter !== 'all',
    academicYearFilter !== 'all',
    dateFilter !== '',
    sortOrder !== 'newest',
  ].filter(Boolean).length;

  const handleResetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setCollegeFilter('all');
    setStatusFilter('all');
    setAcademicYearFilter('all');
    setDateFilter('');
    setSortOrder('newest');
    setPagination(prev => ({ ...prev, page: 1 }));
  };

  const viewNavItems = [
    { id: 'all', label: 'All', icon: 'fa-solid fa-layer-group' },
    { id: 'announcements', label: 'Announcements', icon: 'fa-solid fa-bullhorn' },
    { id: 'events', label: 'Events', icon: 'fa-solid fa-calendar-days' },
    { id: 'archived', label: 'Archived', icon: 'fa-solid fa-box-archive' },
    { id: 'takedown', label: 'Taken Down', icon: 'fa-solid fa-shield-halved' },
  ];

  const headerSearchNode = (
    <div className="acf-header-search-wrap">
      <div className="acf-header-search-pill">
        <i className="fa-solid fa-magnifying-glass acf-header-search-icon" aria-hidden="true"></i>
        <input
          type="text"
          placeholder="Search title, organizer, or page..."
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setPagination(prev => ({ ...prev, page: 1 }));
          }}
          className="acf-header-search-input"
          aria-label="Search announcements and events"
        />
        {searchQuery && (
          <button
            type="button"
            className="acf-header-clear-btn"
            onClick={() => {
              setSearchQuery('');
              setPagination(prev => ({ ...prev, page: 1 }));
            }}
            aria-label="Clear search"
            title="Clear search"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true"></i>
          </button>
        )}
        {hasActiveFilters && (
          <button
            type="button"
            className="acf-header-reset-chip"
            onClick={handleResetFilters}
            title="Reset all filters"
            aria-label="Reset all filters"
          >
            <i className="fa-solid fa-rotate-left" aria-hidden="true"></i>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <AdminLayout fullBleed>
      <div className="content-feed-container acf-workspace is-feed-mode">

        {/* ================= RESPONSIVE MOBILE SEARCH BAR (< 768px) ================= */}
        <div className="acf-mobile-bar">
          <div className="acf-mobile-search-row">
            <div className="acf-header-search-pill">
              <i className="fa-solid fa-magnifying-glass acf-header-search-icon" aria-hidden="true"></i>
              <input
                type="text"
                placeholder="Search title, organizer, or page..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPagination(prev => ({ ...prev, page: 1 }));
                }}
                className="acf-header-search-input"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="acf-header-clear-btn"
                  onClick={() => {
                    setSearchQuery('');
                    setPagination(prev => ({ ...prev, page: 1 }));
                  }}
                  aria-label="Clear search"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ================= FULL-WIDTH TOP NAVBAR BAR (TABS + SEARCH + ACTIONS) ================= */}
        <header className="acf-top-navbar">
          <nav className="acf-views-tabs" aria-label="Content views" ref={viewTabsRef}>
            {viewNavItems.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`acf-view-tab ${isActive ? 'is-active' : ''}`}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setPagination(prev => ({ ...prev, page: 1 }));
                  }}
                >
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="acf-inline-search">
            {headerSearchNode}
          </div>

          <div className="acf-toolbar-actions">
            <button
              type="button"
              className={`acf-filters-toggle-btn ${showFiltersPanel || activeFilterCount > 0 ? 'is-active' : ''}`}
              onClick={() => setShowFiltersPanel(prev => !prev)}
              aria-expanded={showFiltersPanel}
            >
              <i className="fa-solid fa-sliders"></i>
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="acf-filter-count-pill">{activeFilterCount}</span>
              )}
              <i className={`fa-solid ${showFiltersPanel ? 'fa-chevron-up' : 'fa-chevron-down'}`} style={{ fontSize: '0.68rem' }}></i>
            </button>

            <button
              type="button"
              className="btn-feed-primary acf-create-post-btn"
              onClick={() => openCreateModal('create_announcement')}
            >
              <i className="fa-solid fa-plus" aria-hidden="true"></i>
              <span>Create Post</span>
            </button>

            <AdminAccountActions showDivider />
          </div>
        </header>

        {/* ================= 2-COLUMN WORKSPACE (CENTER STREAM + RIGHT RAIL) ================= */}
        <div className="acf-shell">

          {/* MAIN SCROLLABLE STREAM (FILTER DRAWER + FEED + PAGINATION) */}
          <section className="acf-center-track" aria-label="Campus Feed stream">
            <div className="acf-center-inner">

              {/* Collapsible Filters Panel */}
              {showFiltersPanel && (
                <div className="acf-top-controls">
                  <div className="acf-filters-drawer">
                    <div className="acf-filters-drawer-head">
                      <span className="acf-rail-section-label">Filter Content</span>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          className="btn-feed-link"
                          onClick={handleResetFilters}
                        >
                          Reset all
                        </button>
                      )}
                    </div>

                    <div className="acf-filters-grid">
                      <div className="acf-filter-field">
                        <label htmlFor="acf-year-select">School Year</label>
                        <select
                          id="acf-year-select"
                          className="feed-select acf-rail-select"
                          value={academicYearFilter}
                          onChange={(e) => {
                            setAcademicYearFilter(e.target.value);
                            setPagination(prev => ({ ...prev, page: 1 }));
                          }}
                        >
                          <option value="all">All School Years</option>
                          {academicYearsList.map(ay => (
                            <option key={ay.id} value={ay.id}>
                              SY {ay.label}{ay.is_active ? ' (Active)' : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="acf-filter-field">
                        <label htmlFor="category-select">Category</label>
                        <select
                          id="category-select"
                          className="feed-select acf-rail-select"
                          value={categoryFilter}
                          onChange={(e) => {
                            setCategoryFilter(e.target.value);
                            setPagination(prev => ({ ...prev, page: 1 }));
                          }}
                        >
                          <option value="all">All Categories</option>
                          {categoriesList.length > 0 ? (
                            categoriesList.map(c => (
                              <option key={c.id} value={c.name}>{c.name}</option>
                            ))
                          ) : (
                            <>
                              <option value="General">General</option>
                              <option value="Academic">Academic</option>
                              <option value="Urgent">Urgent</option>
                              <option value="Campus Life">Campus Life</option>
                              <option value="Sports">Sports</option>
                              <option value="Scholarship">Scholarship</option>
                            </>
                          )}
                        </select>
                      </div>

                      <div className="acf-filter-field">
                        <label htmlFor="acf-college-select">College / Office</label>
                        <select
                          id="acf-college-select"
                          className="feed-select acf-rail-select"
                          value={collegeFilter}
                          onChange={(e) => {
                            setCollegeFilter(e.target.value);
                            setPagination(prev => ({ ...prev, page: 1 }));
                          }}
                        >
                          <option value="all">All Colleges / Offices</option>
                          {collegesList.map(col => (
                            <option key={col.id} value={col.name}>
                              {col.code ? `${col.code} — ${col.name}` : col.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="acf-filter-field">
                        <label htmlFor="acf-status-select">Status</label>
                        <select
                          id="acf-status-select"
                          className="feed-select acf-rail-select"
                          value={statusFilter}
                          onChange={(e) => {
                            setStatusFilter(e.target.value);
                            setPagination(prev => ({ ...prev, page: 1 }));
                          }}
                        >
                          <option value="all">All Statuses</option>
                          <option value="Published">Published</option>
                          <option value="Upcoming">Upcoming</option>
                          <option value="Ongoing">Ongoing</option>
                          <option value="Completed">Completed</option>
                          <option value="Pending">Pending</option>
                          <option value="Archived">Archived</option>
                          <option value="Rejected">Rejected</option>
                        </select>
                      </div>

                      <div className="acf-filter-field">
                        <label htmlFor="acf-date-input">Date</label>
                        <input
                          id="acf-date-input"
                          type="date"
                          className="feed-select acf-rail-select"
                          value={dateFilter}
                          onChange={(e) => {
                            setDateFilter(e.target.value);
                            setPagination(prev => ({ ...prev, page: 1 }));
                          }}
                          title="Filter by Event or Publication Date"
                        />
                      </div>

                      <div className="acf-filter-field">
                        <label htmlFor="sort-select">Sort</label>
                        <select
                          id="sort-select"
                          className="feed-select acf-rail-select"
                          value={sortOrder}
                          onChange={(e) => {
                            setSortOrder(e.target.value);
                            setPagination(prev => ({ ...prev, page: 1 }));
                          }}
                        >
                          <option value="newest">Newest First</option>
                          <option value="oldest">Oldest First</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Mobile Spotlight slot (< 1080px) */}
              <div className="acf-mobile-spotlight-slot">
                <UniversityWideSpotlight role="admin" variant="mobile" />
              </div>

              {/* FEEDBACK ALERT BANNER */}
              {feedback && (
                <div className={`feed-alert-banner ${feedback.type}`}>
                  <div className="alert-content">
                    <i className={`fa-solid ${feedback.type === 'success' ? 'fa-circle-check' : 'fa-triangle-exclamation'}`}></i>
                    <span>{feedback.message}</span>
                  </div>
                  <button type="button" className="close-alert-btn" onClick={() => setFeedback(null)}>
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>
              )}

              {/* CONTENT LISTING */}
              {loading ? (
                <div className="csf-main">
                  {[1, 2, 3].map(n => (
                    <div key={n} className="skeleton-card">
                      <div className="skeleton-line width-40 height-20"></div>
                      <div className="skeleton-line width-80 height-24"></div>
                      <div className="skeleton-line width-100 height-60"></div>
                    </div>
                  ))}
                </div>
              ) : error ? (
                <div className="feed-empty-state">
                  <i className="fa-solid fa-triangle-exclamation empty-icon text-rose"></i>
                  <h3 className="empty-title">Error Loading Content</h3>
                  <p className="empty-desc">{error}</p>
                  <button type="button" className="btn-feed-primary" onClick={fetchFeedData}>Retry</button>
                </div>
              ) : items.length === 0 ? (
                <div className="feed-empty-state">
                  <i className="fa-solid fa-box-open empty-icon"></i>
                  <h3 className="empty-title">No Content Records Found</h3>
                  <p className="empty-desc">
                    {hasActiveFilters
                      ? 'No items match your active search or filter criteria.'
                      : 'There are no items currently listed in this view.'}
                  </p>
                </div>
              ) : (
                <div className="csf-main">
                  {items.map((item) => {
                    const postKey = `${item.type}-${item.id}`;
                    return (
                      <AdminPostCard
                        key={postKey}
                        item={item}
                        isMenuOpen={activePostMenuKey === postKey}
                        onToggleMenu={() => setActivePostMenuKey((prev) => (prev === postKey ? null : postKey))}
                        onCloseMenu={() => setActivePostMenuKey(null)}
                        onViewDetails={handleOpenPreview}
                        onViewRegistrations={setViewingRegistrationsEvent}
                        onEdit={handleOpenEdit}
                        onArchive={(target) => handleOpenConfirm('archive', target)}
                        onTakeDown={(target) => handleOpenConfirm('takedown', target)}
                        onRestore={(target) => handleOpenConfirm('restore', target)}
                        onDelete={(target) => handleOpenConfirm('delete', target)}
                        failedImages={failedImages}
                        onImageError={markImageFailed}
                        uniformGrid
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* RIGHT BORDERLESS RAIL: UNIVERSITY-WIDE SPOTLIGHT & DEPARTMENT PAGES */}
          <aside className="acf-right-rail">
            <UniversityWideSpotlight
              role="admin"
              variant="desktop"
              onCreateSpotlight={openSpotlightCreateModal}
            />

            <div className="acf-right-divider">
              <DepartmentPagesSidebarList
                departments={approvedPages}
                loadingDepts={loadingPages}
                pageBasePath="/page"
                seeMoreHref="/admin/pages"
              />
            </div>
          </aside>

        </div>

        {/* ================= MODALS & DRAWERS ================= */}

        {/* 1. CREATE / EDIT POST MODAL (MATCHED TO MYPAGE/STUDENT) */}
        {(activeModal === 'create_announcement' || activeModal === 'create_event' || activeModal === 'edit') && (() => {
          const isEditMode = activeModal === 'edit';
          const currentPostType = isEditMode
            ? (selectedItem?.type || 'announcement')
            : (activeModal === 'create_event' ? 'event' : 'announcement');
          const isEventForm = currentPostType === 'event';
          const adminName = officialPageName;

          const categoryOptions = categoriesList.length > 0
            ? categoriesList.map((c) => ({
                value: c.name,
                label: c.name,
                desc: 'Announcement category',
                icon: 'fa-solid fa-folder-open',
              }))
            : [
                { value: 'General', label: 'General', desc: 'General campus update', icon: 'fa-solid fa-tag' },
                { value: 'Academic', label: 'Academic', desc: 'Academic notices & schedules', icon: 'fa-solid fa-graduation-cap' },
                { value: 'Urgent', label: 'Urgent', desc: 'Time-sensitive advisories', icon: 'fa-solid fa-triangle-exclamation' },
                { value: 'Campus Life', label: 'Campus Life', desc: 'Student activities & organizations', icon: 'fa-solid fa-users' },
                { value: 'Sports', label: 'Sports', desc: 'Athletics & tournaments', icon: 'fa-solid fa-trophy' },
                { value: 'Scholarship', label: 'Scholarship', desc: 'Grants & financial aid', icon: 'fa-solid fa-award' },
              ];

          return (
            <div
              style={{
                position: 'fixed',
                inset: 0,
                backgroundColor: 'rgba(15, 23, 42, 0.65)',
                backdropFilter: 'blur(6px)',
                WebkitBackdropFilter: 'blur(6px)',
                zIndex: 1000,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '1rem'
              }}
              onClick={handleCloseModal}
            >
              <div
                className="no-scrollbar"
                style={{
                  backgroundColor: '#ffffff',
                  width: '100%',
                  maxWidth: '540px',
                  borderRadius: '1rem',
                  maxHeight: '90vh',
                  overflowY: 'auto',
                  boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)'
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative' }}>
                  {modalPickerView && (
                    <button
                      type="button"
                      onClick={() => setModalPickerView(null)}
                      aria-label="Back to Create Post"
                      style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#f1f5f9', border: 'none', color: '#334155', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <i className="fa-solid fa-arrow-left" style={{ fontSize: '0.9rem' }}></i>
                    </button>
                  )}
                  <h3 style={{ fontSize: '1.125rem', fontWeight: 700, color: '#0f172a', textAlign: 'center', width: '100%', margin: 0 }}>
                    {modalPickerView === 'postType'
                      ? 'Post Type'
                      : modalPickerView === 'audience'
                        ? 'Audience & Spotlight'
                        : modalPickerView === 'category'
                          ? 'Select Category'
                          : isEditMode
                            ? 'Edit Post'
                            : 'Create Post'}
                  </h3>
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    aria-label="Close modal"
                    style={{ position: 'absolute', right: '1rem', top: '50%', transform: 'translateY(-50%)', width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#f1f5f9', border: 'none', color: '#64748b', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <i className="fa-solid fa-xmark" style={{ fontSize: '1rem' }}></i>
                  </button>
                </div>

                {modalPickerView ? (
                  <div style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {(modalPickerView === 'postType'
                      ? [
                          { value: 'announcement', label: 'Announcement', desc: 'Share campus news, updates, or reminders.', icon: 'fa-solid fa-bullhorn' },
                          { value: 'event', label: 'Event', desc: 'Host an event with date, venue, and registration.', icon: 'fa-solid fa-calendar-days' },
                        ]
                      : modalPickerView === 'audience'
                        ? [
                            { value: 'campus_wide', label: 'Campus-Wide', desc: 'Published immediately to the regular campus feed for all students and staff.', icon: 'fa-solid fa-earth-americas' },
                            { value: 'spotlight', label: 'Spotlight', desc: 'Featured in the rotating Spotlight banner across Student & Staff portals until expiration.', icon: 'fa-solid fa-bullhorn' },
                          ]
                        : categoryOptions
                    ).map((opt) => {
                      const currentVal =
                        modalPickerView === 'postType'
                          ? currentPostType
                          : modalPickerView === 'audience'
                            ? (formData.is_university_wide ? 'spotlight' : 'campus_wide')
                            : formData.category;
                      const isSelected = currentVal === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            if (modalPickerView === 'postType') {
                              setActiveModal(opt.value === 'event' ? 'create_event' : 'create_announcement');
                            } else if (modalPickerView === 'audience') {
                              const enableSpotlight = opt.value === 'spotlight';
                              setFormData(prev => ({
                                ...prev,
                                is_university_wide: enableSpotlight,
                                expires_at: enableSpotlight
                                  ? (prev.expires_at || toLocalDateTimeInput(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)))
                                  : ''
                              }));
                              setExpiresAtError('');
                            } else {
                              setFormData(prev => ({ ...prev, category: opt.value }));
                            }
                            setModalPickerView(null);
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.75rem',
                            width: '100%',
                            padding: '0.75rem 0.875rem',
                            borderRadius: '0.75rem',
                            border: `1.5px solid ${isSelected ? '#881337' : '#e2e8f0'}`,
                            backgroundColor: isSelected ? '#fff1f2' : '#ffffff',
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                            <div
                              style={{
                                width: '2.25rem',
                                height: '2.25rem',
                                borderRadius: '50%',
                                backgroundColor: isSelected ? '#881337' : '#f1f5f9',
                                color: isSelected ? '#ffffff' : '#334155',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              <i className={opt.icon} style={{ fontSize: '0.9rem' }}></i>
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0f172a' }}>{opt.label}</div>
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{opt.desc}</div>
                            </div>
                          </div>
                          <span
                            style={{
                              width: '18px',
                              height: '18px',
                              borderRadius: '50%',
                              border: `2px solid ${isSelected ? '#881337' : '#cbd5e1'}`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {isSelected && (
                              <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#881337' }} />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <form onSubmit={handleSubmitForm} style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <PostPageAvatar
                        avatarUrl={resolveMediaUrl(selectedItem?.page_avatar_url) || officialAvatarUrl || null}
                        label={selectedItem?.page_name || adminName}
                        fallbackCode={adminInitials}
                      />

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.9375rem', color: '#0f172a', lineHeight: 1.2 }}>
                          {selectedItem?.page_name || adminName}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.4rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => !isEditMode && setModalPickerView('postType')}
                            disabled={isEditMode}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: '0.5rem', padding: '0.34rem 0.62rem', fontSize: '0.76rem', fontWeight: 700, color: '#881337', whiteSpace: 'nowrap', cursor: isEditMode ? 'default' : 'pointer', opacity: isEditMode ? 0.85 : 1 }}
                          >
                            <i className={isEventForm ? 'fa-solid fa-calendar-days' : 'fa-solid fa-bullhorn'} style={{ fontSize: '0.72rem' }}></i>
                            <span>{isEventForm ? 'Event' : 'Announcement'}</span>
                            {!isEditMode && <i className="fa-solid fa-caret-down" style={{ fontSize: '0.7rem' }}></i>}
                          </button>

                          {!isEventForm && (
                            <button
                              type="button"
                              onClick={() => setModalPickerView('category')}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: '0.5rem', padding: '0.34rem 0.62rem', fontSize: '0.76rem', fontWeight: 600, color: '#334155', whiteSpace: 'nowrap', cursor: 'pointer' }}
                            >
                              <i className="fa-solid fa-tag" style={{ fontSize: '0.7rem', color: '#64748b' }}></i>
                              <span>{formData.category || 'General'}</span>
                              <i className="fa-solid fa-caret-down" style={{ fontSize: '0.7rem' }}></i>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => !isEditMode && setModalPickerView('audience')}
                            disabled={isEditMode}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              backgroundColor: formData.is_university_wide ? '#fff1f2' : '#f1f5f9',
                              border: `1px solid ${formData.is_university_wide ? '#fecdd3' : '#e2e8f0'}`,
                              borderRadius: '0.5rem',
                              padding: '0.34rem 0.62rem',
                              fontSize: '0.76rem',
                              fontWeight: 700,
                              color: formData.is_university_wide ? '#881337' : '#334155',
                              whiteSpace: 'nowrap',
                              cursor: isEditMode ? 'default' : 'pointer',
                              opacity: isEditMode ? 0.85 : 1
                            }}
                            title={isEditMode ? 'Spotlight visibility cannot be changed when editing' : 'Choose Campus-Wide or University-Wide Spotlight'}
                          >
                            <i
                              className={formData.is_university_wide ? 'fa-solid fa-star' : 'fa-solid fa-earth-americas'}
                              style={{ fontSize: '0.72rem', color: formData.is_university_wide ? '#881337' : '#64748b' }}
                            ></i>
                            <span>{formData.is_university_wide ? 'Spotlight' : 'Campus-Wide'}</span>
                            {!isEditMode && <i className="fa-solid fa-caret-down" style={{ fontSize: '0.7rem' }}></i>}
                          </button>
                        </div>
                      </div>
                    </div>

                    <input
                      id="content-title"
                      type="text"
                      name="title"
                      required
                      value={formData.title}
                      onChange={handleInputChange}
                      placeholder={isEventForm ? 'Event Title...' : 'Announcement Title...'}
                      style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: '0.9375rem', fontWeight: 700, outline: 'none', color: '#0f172a', boxSizing: 'border-box' }}
                    />

                    {isEventForm && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.6rem', background: '#f8fafc', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1' }}>
                        <div>
                          <label htmlFor="event-start" style={{ fontSize: '10px', fontWeight: 700, color: '#881337', display: 'block', marginBottom: '2px' }}>START DATE &amp; TIME *</label>
                          <input id="event-start" type="datetime-local" name="event_start" required value={formData.event_start} onChange={handleInputChange} style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.75rem', backgroundColor: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }} />
                        </div>
                        <div>
                          <label htmlFor="event-end" style={{ fontSize: '10px', fontWeight: 700, color: '#881337', display: 'block', marginBottom: '2px' }}>END DATE &amp; TIME</label>
                          <input id="event-end" type="datetime-local" name="event_end" value={formData.event_end} onChange={handleInputChange} style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.75rem', backgroundColor: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }} />
                        </div>
                        <div>
                          <label htmlFor="event-venue" style={{ fontSize: '10px', fontWeight: 700, color: '#881337', display: 'block', marginBottom: '2px' }}>LOCATION / VENUE</label>
                          <input id="event-venue" type="text" name="venue" placeholder="e.g. WMSU Gymnasium" value={formData.venue} onChange={handleInputChange} style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.75rem', backgroundColor: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }} />
                        </div>
                        <div>
                          <label htmlFor="event-organizer" style={{ fontSize: '10px', fontWeight: 700, color: '#881337', display: 'block', marginBottom: '2px' }}>ORGANIZER</label>
                          <input id="event-organizer" type="text" name="organizer" placeholder="e.g. University Student Council" value={formData.organizer} onChange={handleInputChange} style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.75rem', backgroundColor: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }} />
                        </div>
                        <div>
                          <label htmlFor="event-capacity" style={{ fontSize: '10px', fontWeight: 700, color: '#881337', display: 'block', marginBottom: '2px' }}>CAPACITY</label>
                          <input
                            id="event-capacity"
                            type="number"
                            min="1"
                            step="1"
                            inputMode="numeric"
                            name="capacity"
                            placeholder="Max capacity"
                            value={formData.capacity}
                            onKeyDown={(e) => {
                              if (['-', '+', 'e', 'E', '.'].includes(e.key)) e.preventDefault();
                            }}
                            onChange={(e) => {
                              const digitsOnly = e.target.value.replace(/[^0-9]/g, '');
                              handleInputChange({ target: { name: 'capacity', value: digitsOnly } });
                            }}
                            style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.75rem', backgroundColor: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }}
                          />
                        </div>
                        <div>
                          <label htmlFor="event-deadline" style={{ fontSize: '10px', fontWeight: 700, color: '#881337', display: 'block', marginBottom: '2px' }}>REG. DEADLINE</label>
                          <input id="event-deadline" type="datetime-local" name="reg_deadline" value={formData.reg_deadline} onChange={handleInputChange} style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.75rem', backgroundColor: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }} />
                        </div>
                        <div style={{ gridColumn: '1 / -1' }}>
                          <label style={{ fontSize: '10px', fontWeight: 700, color: '#881337', display: 'block', marginBottom: '4px' }}>ATTENDANCE LOCATION CHECK</label>
                          <EventGeofenceField
                            value={formData}
                            venueName={formData.venue}
                            onChange={(nextGeo) => setFormData((prev) => ({ ...prev, ...nextGeo }))}
                            disabled={submitting}
                          />
                        </div>
                      </div>
                    )}

                    <textarea
                      id="content-description"
                      name="description"
                      required
                      rows="4"
                      value={formData.description}
                      onChange={handleInputChange}
                      placeholder="Write post description..."
                      style={{ width: '100%', border: '1px solid #cbd5e1', borderRadius: '0.5rem', padding: '0.75rem', fontSize: '0.9375rem', resize: 'none', outline: 'none', backgroundColor: '#ffffff', color: '#0f172a', fontFamily: 'inherit', minHeight: '110px', boxSizing: 'border-box' }}
                    ></textarea>

                    {!isEditMode && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', border: '1px solid #cbd5e1', borderRadius: '0.5rem', backgroundColor: '#f8fafc' }}>
                        <span style={{ fontWeight: 600, fontSize: '0.8125rem', color: '#0f172a' }}>Add to your post</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <button
                            type="button"
                            onClick={() => setActiveModal(isEventForm ? 'create_announcement' : 'create_event')}
                            title="Toggle Event"
                            aria-label="Toggle Event"
                            style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '0.4rem', padding: '0.4rem 0.55rem', cursor: 'pointer', color: '#b45309', fontSize: '1.05rem' }}
                          >
                            <i className="fa-solid fa-calendar-days"></i>
                          </button>
                          {activeModal === 'create_event' && (
                            <button
                              type="button"
                              onClick={() => {
                                const loc = prompt('Enter Location:', formData.venue);
                                if (loc !== null) setFormData(prev => ({ ...prev, venue: loc }));
                              }}
                              title="Set Location"
                              aria-label="Set Location"
                              style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '0.4rem', padding: '0.4rem 0.55rem', cursor: 'pointer', color: '#be123c', fontSize: '1.05rem' }}
                            >
                              <i className="fa-solid fa-location-dot"></i>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {!isEditMode && formData.is_university_wide && (
                      <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: '0.625rem', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                          <label htmlFor="cf-create-spotlight-exp" style={{ fontSize: '0.72rem', fontWeight: 700, color: '#881337', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                            Spotlight Active Until (Required) *
                          </label>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                            {[
                              { label: '24h', hours: 24 },
                              { label: '3 Days', hours: 72 },
                              { label: '7 Days', hours: 168 },
                              { label: '14 Days', hours: 336 },
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => {
                                  setFormData(prev => ({
                                    ...prev,
                                    expires_at: toLocalDateTimeInput(new Date(Date.now() + preset.hours * 60 * 60 * 1000))
                                  }));
                                  if (expiresAtError) setExpiresAtError('');
                                }}
                                style={{
                                  padding: '0.2rem 0.5rem',
                                  borderRadius: '999px',
                                  border: '1px solid #fda4af',
                                  backgroundColor: '#ffffff',
                                  color: '#881337',
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  cursor: 'pointer'
                                }}
                              >
                                +{preset.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <input
                          id="cf-create-spotlight-exp"
                          type="datetime-local"
                          name="expires_at"
                          value={formData.expires_at}
                          onChange={(e) => {
                            handleInputChange(e);
                            if (expiresAtError) setExpiresAtError('');
                            if (modalError) setModalError('');
                          }}
                          required
                          style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '0.4rem', border: '1px solid #fda4af', backgroundColor: '#ffffff', fontSize: '0.8125rem', color: '#0f172a', boxSizing: 'border-box' }}
                        />
                        {expiresAtError && (
                          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#be123c' }}>{expiresAtError}</div>
                        )}
                      </div>
                    )}

                    {isEditMode && selectedItem?.is_university_wide && (
                      <SpotlightExpirationPicker
                        idPrefix="cf-edit-exp"
                        originalExpiresAt={selectedItem.expires_at}
                        value={formData.expires_at}
                        onChange={(nextIso) => {
                          setFormData(prev => ({ ...prev, expires_at: nextIso }));
                          if (expiresAtError) setExpiresAtError('');
                        }}
                        reason={expiresAtReason}
                        onReasonChange={(val) => {
                          setExpiresAtReason(val);
                          if (expiresAtError) setExpiresAtError('');
                        }}
                        disabled={submitting}
                        error={expiresAtError}
                      />
                    )}

                    {modalError && (
                      <div
                        role="alert"
                        style={{
                          padding: '0.6rem 0.8rem',
                          borderRadius: '0.5rem',
                          backgroundColor: '#fef2f2',
                          border: '1px solid #fecaca',
                          color: '#991b1b',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.45rem'
                        }}
                      >
                        <i className="fa-solid fa-circle-exclamation"></i>
                        <span>{modalError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      style={{ width: '100%', padding: '0.625rem', borderRadius: '0.5rem', backgroundColor: '#881337', color: '#ffffff', fontWeight: 700, fontSize: '0.875rem', border: 'none', cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.75 : 1 }}
                    >
                      {submitting
                        ? (isEditMode ? 'Saving...' : 'Posting...')
                        : isEditMode
                          ? 'Save Changes'
                          : 'Post'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          );
        })()}

        {/* 2. POST-STYLE PREVIEW MODAL */}
        {activeModal === 'preview' && selectedItem && (() => {
          const isEvent = selectedItem.type === 'event';
          const deptName = selectedItem.page_name || selectedItem.department_name || 'University Notice';
          const deptCode = selectedItem.department_code || getInitials(deptName, 'WM');
          const previewMedia = resolveMediaUrl(selectedItem.image_url);
          const previewKey = `preview-${selectedItem.type}-${selectedItem.id}`;
          const hasMedia = Boolean(previewMedia && !failedImages[previewKey]);
          const postTimestamp = formatPostTimestamp(selectedItem.created_at);
          const descriptionText = selectedItem.description || selectedItem.body || '';
          const categoryName = selectedItem.category_name || selectedItem.category || null;
          const eventDateRaw = selectedItem.event_date || selectedItem.event_start || selectedItem.date || null;
          const eventSchedule = isEvent ? formatEventScheduleShort(eventDateRaw) : null;
          const eventLocation = isEvent ? (selectedItem.location || selectedItem.venue || null) : null;
          const currentRegistered = selectedItem.registered_count ?? selectedItem.current_registered ?? 0;
          const numericCapacity = Number(selectedItem.max_capacity || selectedItem.capacity);
          const hasNumericCapacity = Number.isFinite(numericCapacity) && numericCapacity > 0;
          const slotsLabel =
            selectedItem.requires_registration === false
              ? 'Open Event'
              : hasNumericCapacity
                ? `${currentRegistered} / ${numericCapacity} Slots`
                : `${currentRegistered} Registered`;

          return (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={selectedItem.title || 'Post Details'}
              onClick={handleCloseModal}
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 1200,
                backgroundColor: 'rgba(15, 23, 42, 0.6)',
                backdropFilter: 'blur(5px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '1rem',
              }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: '100%',
                  maxWidth: '680px',
                  maxHeight: '90vh',
                  backgroundColor: '#ffffff',
                  borderRadius: '1.125rem',
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 28px 60px rgba(15, 23, 42, 0.28)',
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                }}
              >
                {/* Header (matches EventDetailsModal & PortalFeedPostCard) */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    padding: '1rem 1.35rem',
                    borderBottom: '1px solid #e2e8f0',
                    backgroundColor: '#ffffff',
                    flexShrink: 0,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                    <PostPageAvatar
                      avatarUrl={selectedItem.page_avatar_url}
                      label={deptName}
                      fallbackCode={deptCode}
                      size="2.5rem"
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontWeight: 800,
                            fontSize: '0.92rem',
                            color: '#0f172a',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {deptName}
                        </span>
                        <span className={`pf-type-pill ${isEvent ? 'is-event' : 'is-announcement'}`}>
                          <i className={`fa-solid ${isEvent ? 'fa-calendar-days' : 'fa-bullhorn'}`} aria-hidden="true"></i>
                          <span>{isEvent ? 'Event' : 'Announcement'}</span>
                        </span>
                        {['pending', 'archived', 'rejected'].includes(String(selectedItem.status || '').toLowerCase()) && (
                          <span className={`workflow-status-badge status-${String(selectedItem.status).toLowerCase()}`}>
                            {selectedItem.status}
                          </span>
                        )}
                      </div>
                      <div
                        className="pf-post-submeta"
                        style={{ marginTop: '0.18rem', fontSize: '0.76rem' }}
                      >
                        <span>{postTimestamp}</span>
                        <span className="pf-meta-dot" aria-hidden="true">•</span>
                        <PostAudienceBadge audience={selectedItem.audience} />
                        {categoryName && (
                          <>
                            <span className="pf-meta-dot" aria-hidden="true">•</span>
                            <span className="pf-post-category">{categoryName}</span>
                          </>
                        )}
                        {selectedItem.is_university_wide && (
                          <>
                            <span className="pf-meta-dot" aria-hidden="true">•</span>
                            <span style={{ color: '#881337', fontWeight: 700 }}>
                              Spotlight until {formatSpotlightDateTime(selectedItem.expires_at)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCloseModal}
                    aria-label="Close post preview"
                    style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '9999px',
                      border: '1px solid #e2e8f0',
                      backgroundColor: '#ffffff',
                      color: '#475569',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0,
                      boxShadow: '0 1px 2px rgba(15, 23, 42, 0.06)',
                    }}
                  >
                    <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                  </button>
                </div>

                {/* Scrollable Content (exact feed post card layout) */}
                <div style={{ overflowY: 'auto', flex: 1, minHeight: 0, padding: '1rem 0 1.25rem' }}>
                  {/* Body: Title + Description */}
                  <div className="pf-post-body">
                    <h3 className="pf-post-title" style={{ wordBreak: 'break-word' }}>
                      {selectedItem.title}
                    </h3>
                    {descriptionText && (
                      <p className="pf-post-text" style={{ whiteSpace: 'pre-wrap' }}>
                        {descriptionText}
                      </p>
                    )}
                  </div>

                  {/* Media */}
                  {hasMedia && (
                    <div className="pf-post-media">
                      <img
                        src={previewMedia}
                        alt={selectedItem.title || 'Post attachment'}
                        onError={() => markImageFailed(previewKey)}
                      />
                    </div>
                  )}

                  {/* Event Info Strip */}
                  {isEvent && (
                    <div className="pf-event-strip">
                      <div
                        className="pf-event-strip-items"
                        style={{ width: '100%', justifyContent: 'space-between', gap: '0.65rem 1.25rem' }}
                      >
                        {eventSchedule && (
                          <span className="pf-event-meta-chip">
                            <i className="fa-regular fa-calendar" aria-hidden="true"></i>
                            <span>{eventSchedule}</span>
                          </span>
                        )}
                        {eventLocation && (
                          <span className="pf-event-meta-chip">
                            <i className="fa-solid fa-location-dot" aria-hidden="true"></i>
                            <span>{eventLocation}</span>
                          </span>
                        )}
                        <span className="pf-event-meta-chip is-slots">
                          <i className="fa-solid fa-users" aria-hidden="true"></i>
                          <span>{slotsLabel}</span>
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer Actions */}
                <div
                  style={{
                    padding: '0.9rem 1.35rem',
                    borderTop: '1px solid #e2e8f0',
                    backgroundColor: '#f8fafc',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    gap: '0.65rem',
                    flexWrap: 'wrap',
                    flexShrink: 0,
                  }}
                >
                  {isEvent && selectedItem.requires_registration !== false && (
                    <button
                      type="button"
                      className="btn-feed-primary"
                      onClick={() => {
                        const targetEvent = selectedItem;
                        handleCloseModal();
                        setViewingRegistrationsEvent(targetEvent);
                      }}
                    >
                      <i className="fa-solid fa-users" aria-hidden="true"></i>
                      <span>Manage Registrations</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    style={{
                      padding: '0.55rem 1.05rem',
                      borderRadius: '0.55rem',
                      border: '1px solid #cbd5e1',
                      backgroundColor: '#ffffff',
                      color: '#334155',
                      fontSize: '0.84rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 3. GLOBAL REUSABLE CONFIRMATION MODAL FOR ARCHIVE / TAKEDOWN / RESTORE / DELETE (PART 6) */}
        <ConfirmationModal
          isOpen={['archive', 'takedown', 'restore', 'delete'].includes(activeModal) && Boolean(selectedItem)}
          title={
            activeModal === 'archive'
              ? 'Archive Content?'
              : activeModal === 'takedown'
              ? 'Take Down Content?'
              : activeModal === 'delete'
              ? 'Permanently Delete Content?'
              : 'Restore Content?'
          }
          variant={
            activeModal === 'takedown' || activeModal === 'delete'
              ? 'danger'
              : activeModal === 'archive'
              ? 'warning'
              : 'success'
          }
          confirmText={
            activeModal === 'archive'
              ? 'Archive Post & Notify Creator'
              : activeModal === 'takedown'
              ? 'Archive Takedown & Notify Creator'
              : activeModal === 'delete'
              ? 'Permanently Delete & Notify Creator'
              : 'Confirm Restore'
          }
          requireReason={activeModal === 'archive' || activeModal === 'takedown' || activeModal === 'delete'}
          reasonLabel={
            activeModal === 'archive' || activeModal === 'takedown'
              ? 'Reason for Archiving (logged in Audit Logs & sent to creator)'
              : activeModal === 'delete'
              ? 'Reason for Permanent Deletion (logged & sent to creator)'
              : 'Reason for restoring'
          }
          reasonPlaceholder={`Provide a clear reason (e.g., rule violation details) for audit logs and creator notification...`}
          loading={submitting}
          message={
            activeModal === 'archive'
              ? `This will remove "${selectedItem?.title}" from student feeds, archive it in the database, record your reason in Audit Logs, and notify the post creator.`
              : activeModal === 'takedown'
              ? `This will immediately remove "${selectedItem?.title}" from student feeds, archive it as a rule-violation takedown, record your reason in Audit Logs, and notify the post creator.`
              : activeModal === 'delete'
              ? `This will permanently delete the already-archived post "${selectedItem?.title}" from the database, log the deletion in Audit Logs, and notify the post creator.`
              : `This will restore "${selectedItem?.title}" back to active campus visibility.`
          }
          onConfirm={handleExecuteWorkflow}
          onCancel={handleCloseModal}
        />

        {viewingRegistrationsEvent && (
          <EventRegistrationsManagerModal
            event={viewingRegistrationsEvent}
            onClose={() => setViewingRegistrationsEvent(null)}
            onUpdated={(eventId, counts) => {
              setItems((prev) =>
                prev.map((it) =>
                  it.type === 'event' && it.id === eventId
                    ? { ...it, ...counts }
                    : it
                )
              );
            }}
          />
        )}

      </div>
    </AdminLayout>
  );
};

export default ContentFeed;
