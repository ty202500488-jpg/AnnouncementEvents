import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AdminLayout from '../../assets/components/AdminLayout'; // Import existing AdminLayout
import Pagination from '../../assets/components/Pagination';
import ConfirmationModal from '../../assets/components/ConfirmationModal';
import '../styles/Archives.css';

const toLocalIsoDate = (d) => {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const Archives = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  // State Management
  const [loading, setLoading] = useState(true);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [summaryError, setSummaryError] = useState(false);

  // Summary counts & School Years state
  const [academicYears, setAcademicYears] = useState([]);
  const [pageOptions, setPageOptions] = useState([]);
  const [categoryOptions, setCategoryOptions] = useState([]);
  const [selectedAcademicYear, setSelectedAcademicYear] = useState(
    searchParams.get('academicYearId') || 'ALL'
  );
  const [summary, setSummary] = useState({
    totalArchived: 0,
    announcements: 0,
    events: 0,
    registrations: 0,
    attendance: 0,
    other: 0,
    thisMonth: 0,
  });

  // Records list & pagination
  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 1,
    totalRecords: 0,
    limit: 10,
  });

  // Filter States
  const [activeCategory, setActiveCategory] = useState(
    (searchParams.get('category') || 'ALL').toUpperCase()
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [recordTypeFilter, setRecordTypeFilter] = useState('ALL');
  const [pageFilter, setPageFilter] = useState('ALL');
  const [postCategoryFilter, setPostCategoryFilter] = useState('ALL');
  const [reasonFilter, setReasonFilter] = useState('ALL');
  const [datePreset, setDatePreset] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('newest');

  // Modal States
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [recordToRestore, setRecordToRestore] = useState(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [actionFeedback, setActionFeedback] = useState({ type: '', message: '' });

  // Debounce search input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 400);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Shared Auth Header Generator
  const getAuthHeaders = () => {
    const token = localStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : '',
    };
  };

  // Fetch Summary Metrics
  const fetchArchiveSummary = useCallback(async () => {
    setSummaryError(false);
    try {
      const qs = selectedAcademicYear && selectedAcademicYear !== 'ALL'
        ? `?academicYearId=${encodeURIComponent(selectedAcademicYear)}`
        : '';
      const res = await fetch(`/api/admin/archives/summary${qs}`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('Failed to fetch summary counts');
      const data = await res.json();
      if (data.academicYears) {
        setAcademicYears(data.academicYears);
      }
      if (Array.isArray(data.pages)) {
        setPageOptions(data.pages);
      }
      if (Array.isArray(data.categories)) {
        setCategoryOptions(data.categories);
      }
      setSummary({
        totalArchived: data.totalArchived || 0,
        announcements: data.announcements || 0,
        events: data.events || 0,
        registrations: data.registrations || 0,
        attendance: data.attendance || 0,
        other: data.other || 0,
        thisMonth: data.thisMonth || 0,
      });
    } catch (err) {
      console.error('Summary fetch error:', err);
      setSummaryError(true);
    }
  }, [selectedAcademicYear]);

  // Fetch Paginated & Filtered Archive Records
  const fetchArchivedRecords = useCallback(
    async (page = 1, customLimit) => {
      setRecordsLoading(true);
      setError(null);
      const effectiveLimit = customLimit || pagination.limit;
      try {
        const queryParams = new URLSearchParams({
          page: page.toString(),
          limit: effectiveLimit.toString(),
          search: debouncedSearch,
          category: activeCategory,
          type: recordTypeFilter,
          reason: reasonFilter,
          academicYearId: selectedAcademicYear,
          pageId: pageFilter,
          postCategoryId: postCategoryFilter,
          dateFrom,
          dateTo,
          sort: sortBy,
        });

        const res = await fetch(`/api/admin/archives?${queryParams.toString()}`, {
          headers: getAuthHeaders(),
        });

        if (!res.ok) {
          throw new Error(`Error ${res.status}: Unable to retrieve archives.`);
        }

        const data = await res.json();
        const incoming = Array.isArray(data.records) ? data.records : [];
        const seenKeys = new Set();
        const uniqueRecords = incoming.filter((r) => {
          const k = r.uid || `${r.type || 'POST'}-${r.id}`;
          if (seenKeys.has(k)) return false;
          seenKeys.add(k);
          return true;
        });
        setRecords(uniqueRecords);
        setPagination({
          currentPage: data.currentPage || 1,
          totalPages: data.totalPages || 1,
          totalRecords: data.totalRecords || 0,
          limit: data.limit || effectiveLimit,
        });
      } catch (err) {
        console.error('Records fetch error:', err);
        setError(err.message || 'An error occurred while loading archived records.');
      } finally {
        setRecordsLoading(false);
        setLoading(false);
      }
    },
    [debouncedSearch, activeCategory, recordTypeFilter, pageFilter, postCategoryFilter, reasonFilter, selectedAcademicYear, dateFrom, dateTo, sortBy, pagination.limit]
  );

  // Trigger Data Loads
  useEffect(() => {
    fetchArchiveSummary();
  }, [fetchArchiveSummary]);

  useEffect(() => {
    fetchArchivedRecords(1);
  }, [debouncedSearch, activeCategory, recordTypeFilter, pageFilter, postCategoryFilter, reasonFilter, selectedAcademicYear, dateFrom, dateTo, sortBy]);

  const handleRefresh = () => {
    fetchArchiveSummary();
    fetchArchivedRecords(pagination.currentPage);
  };

  const handleDatePresetChange = (preset) => {
    setDatePreset(preset);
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

  const handleClearFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setActiveCategory('ALL');
    setRecordTypeFilter('ALL');
    setPageFilter('ALL');
    setPostCategoryFilter('ALL');
    setReasonFilter('ALL');
    setSelectedAcademicYear('ALL');
    setSearchParams({});
    setDatePreset('ALL');
    setDateFrom('');
    setDateTo('');
    setSortBy('newest');
  };

  // CSV Export Handler
  const handleExportCSV = async () => {
    try {
      const queryParams = new URLSearchParams({
        search: debouncedSearch,
        category: activeCategory,
        type: recordTypeFilter,
        reason: reasonFilter,
        academicYearId: selectedAcademicYear,
        pageId: pageFilter,
        postCategoryId: postCategoryFilter,
        startDate: dateFrom,
        endDate: dateTo,
        dateFrom,
        dateTo,
        export: 'true',
      });

      const response = await fetch(`/api/admin/archives/export?${queryParams.toString()}`, {
        headers: getAuthHeaders(),
      });

      if (!response.ok) throw new Error('Failed to generate export file.');

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      const today = new Date().toISOString().split('T')[0];
      a.href = url;
      a.download = `wmsu-archive-records-${today}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setActionFeedback({ type: 'error', message: `Export failed: ${err.message}` });
    }
  };

  // Restore Handler
  const confirmRestore = async () => {
    if (!recordToRestore) return;
    setIsRestoring(true);
    setActionFeedback({ type: '', message: '' });

    try {
      const res = await fetch(`/api/admin/archives/${recordToRestore.id}/restore`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ recordType: recordToRestore.type, type: recordToRestore.type }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Restoration failed.');

      setActionFeedback({
        type: 'success',
        message: data.message || `"${recordToRestore.title}" restored to Pending Approval without changing its original school year or auto-publishing.`,
      });
      setIsRestoreModalOpen(false);
      setRecordToRestore(null);
      handleRefresh();
    } catch (err) {
      setActionFeedback({ type: 'error', message: err.message });
    } finally {
      setIsRestoring(false);
    }
  };

  // Date Formatter helper
  const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    const date = new Date(dateStr);
    return isNaN(date.getTime())
      ? 'N/A'
      : date.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });
  };

  return (
    <AdminLayout>
      <div className="archives-page">
        {/* Top Feedback Banner */}
        {actionFeedback.message && (
          <div className={`archives-alert archives-alert-${actionFeedback.type}`} role="alert">
            <span>{actionFeedback.message}</span>
            <button
              onClick={() => setActionFeedback({ type: '', message: '' })}
              className="archives-alert-close"
              aria-label="Close notification"
            >
              &times;
            </button>
          </div>
        )}

        {/* Page Header */}
        <header className="archives-header">
          <div className="archives-header-left">
            <nav className="archives-breadcrumb" aria-label="Breadcrumb">
              <i className="fa-solid fa-house" aria-hidden="true"></i>
              <Link to="/admin">Home</Link>
              <span className="archives-breadcrumb-separator">/</span>
              <span className="archives-breadcrumb-current">Archived Records</span>
            </nav>
            <div>
              <h1 className="archives-title">Archived Records</h1>
            </div>
          </div>

          <div className="archives-header-actions">
            <button
              type="button"
              className="archives-btn archives-btn-secondary"
              onClick={handleRefresh}
              disabled={recordsLoading}
              title="Refresh archive data"
            >
              <i className={`fa-solid fa-rotate-right ${recordsLoading ? 'fa-spin' : ''}`}></i>
              <span>Refresh</span>
            </button>
            <button
              type="button"
              className="archives-btn archives-btn-primary"
              onClick={handleExportCSV}
              disabled={pagination.totalRecords === 0}
              title="Export current filtered selection to CSV"
            >
              <i className="fa-solid fa-file-export"></i>
              <span>Export CSV</span>
            </button>
          </div>
        </header>

        {/* Clickable Summary KPI Strip */}
        <section className="admin-kpi-strip" aria-label="Archive summary statistics">
          {[
            { id: 'ANNOUNCEMENT', label: 'Archived Announcements', value: summary.announcements, icon: 'fa-bullhorn', tone: 'amber', valTone: 'tone-amber' },
            { id: 'EVENT', label: 'Archived Events', value: summary.events, icon: 'fa-calendar-check', tone: 'emerald', valTone: 'tone-emerald' },
            { id: 'REGISTRATION', label: 'Historical Registrations', value: summary.registrations, icon: 'fa-user-check', tone: 'blue', valTone: '' },
            { id: 'ATTENDANCE', label: 'Historical Attendance', value: summary.attendance, icon: 'fa-qrcode', tone: 'slate', valTone: 'tone-slate' }
          ].map(card => (
            <button
              key={card.id}
              type="button"
              className={`admin-kpi-tile ${activeCategory === card.id ? 'is-active' : ''}`}
              onClick={() => setActiveCategory(activeCategory === card.id ? 'ALL' : card.id)}
            >
              <div className="admin-kpi-meta">
                <span className="admin-kpi-label">{card.label}</span>
                <span className={`admin-kpi-value ${card.valTone}`}>
                  {summaryError ? '—' : card.value.toLocaleString()}
                </span>
              </div>
              <span className={`admin-kpi-icon tone-${card.tone}`} aria-hidden="true">
                <i className={`fa-solid ${card.icon}`}></i>
              </span>
            </button>
          ))}
        </section>

        {/* Single-Row Inline Filter Bar */}
        <div className="admin-inline-filter-card">
          <div className="admin-inline-filter-row">
            <select
              value={activeCategory}
              onChange={(e) => setActiveCategory(e.target.value)}
              className="admin-inline-select"
              aria-label="Filter by archive category"
            >
              <option value="ALL">All Categories</option>
              <option value="ANNOUNCEMENT">Announcements</option>
              <option value="EVENT">Events</option>
              <option value="REGISTRATION">Event Registrations</option>
              <option value="ATTENDANCE">Attendance Records</option>
              <option value="PAGE">Pages</option>
              <option value="MODERATION">Moderation Records</option>
            </select>

            <div className="admin-inline-search">
              <i className="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
              <input
                type="text"
                placeholder="Search title, keywords, student, or author..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="admin-inline-search-input"
                aria-label="Search records"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="admin-inline-clear-btn"
                  aria-label="Clear search query"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              )}
            </div>

            <select
              id="school-year-filter"
              value={selectedAcademicYear}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedAcademicYear(val);
                if (val && val !== 'ALL') {
                  setSearchParams({ academicYearId: val });
                } else {
                  setSearchParams({});
                }
              }}
              className="admin-inline-select"
              aria-label="Filter by School Year"
            >
              <option value="ALL">All School Years</option>
              {academicYears.map((yr) => (
                <option key={yr.id} value={String(yr.id)}>
                  {yr.label || `${yr.start_year}–${yr.end_year} (${yr.semester}) — ${yr.status || (yr.is_active ? 'Active' : 'Archived')}`}
                </option>
              ))}
            </select>

            <select
              id="page-filter"
              value={pageFilter}
              onChange={(e) => setPageFilter(e.target.value)}
              className="admin-inline-select"
              aria-label="Filter by Author or Page"
            >
              <option value="ALL">All Authors / Pages</option>
              {pageOptions.map((pg) => (
                <option key={pg.id} value={String(pg.id)}>
                  {pg.name}
                </option>
              ))}
            </select>

            <select
              id="post-category-filter"
              value={postCategoryFilter}
              onChange={(e) => setPostCategoryFilter(e.target.value)}
              className="admin-inline-select"
              aria-label="Filter by Post Category"
            >
              <option value="ALL">All Post Categories</option>
              {categoryOptions.map((cat) => (
                <option key={cat.id} value={String(cat.id)}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              id="reason-filter"
              value={reasonFilter}
              onChange={(e) => setReasonFilter(e.target.value)}
              className="admin-inline-select"
              aria-label="Filter by archive reason"
            >
              <option value="ALL">All Archive Reasons</option>
              <option value="EXPIRED">Expired</option>
              <option value="MANUAL">Manually Archived</option>
              <option value="TAKEN_DOWN">Taken Down / Removed</option>
              <option value="COMPLETED">Completed Event</option>
            </select>

            <select
              id="date-range-filter"
              value={datePreset}
              onChange={(e) => handleDatePresetChange(e.target.value)}
              className="admin-inline-select"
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
                  id="archive-date-from"
                  type="date"
                  className="admin-inline-select"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(e) => setDateFrom(e.target.value)}
                  aria-label="Start date"
                  title="Start date"
                />
                <input
                  id="archive-date-to"
                  type="date"
                  className="admin-inline-select"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(e) => setDateTo(e.target.value)}
                  aria-label="End date"
                  title="End date"
                />
              </>
            )}

            <select
              id="sort-filter"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="admin-inline-select"
              aria-label="Sort archived records"
            >
              <option value="newest">Sort: Newest First</option>
              <option value="oldest">Sort: Oldest First</option>
              <option value="alphabetical">Sort: A–Z</option>
            </select>

            <button
              type="button"
              onClick={handleClearFilters}
              className="admin-inline-reset-btn"
              title="Reset filters"
              aria-label="Reset filters"
            >
              <i className="fa-solid fa-rotate-left" aria-hidden="true"></i>
            </button>
          </div>
        </div>

        {/* Data Table / Cards Container */}
        <section className="archives-table-card" aria-label="Archived records table">
          <div className="admin-table-head">
            <div className="admin-table-title">
              <i className="fa-solid fa-box-archive" aria-hidden="true"></i>
              <span>Archived Records</span>
            </div>
            <span className="admin-table-matching">{pagination.totalRecords ?? 0} Matching</span>
          </div>

          {recordsLoading ? (
            <div className="archives-loading-state">
              <i className="fa-solid fa-spinner fa-spin archives-spinner"></i>
              <p>Loading archived records...</p>
            </div>
          ) : error ? (
            <div className="archives-error-state">
              <i className="fa-solid fa-triangle-exclamation"></i>
              <h3>Failed to Load Archives</h3>
              <p>{error}</p>
              <button onClick={handleRefresh} className="archives-btn archives-btn-secondary">
                <i className="fa-solid fa-rotate-right"></i> Retry
              </button>
            </div>
          ) : (
            <>
              {/* Administrative Archives Data Table */}
              <div className="archives-table-responsive">
                <table className="archives-table">
                  <thead>
                    <tr>
                      <th scope="col">Title</th>
                      <th scope="col">Type</th>
                      <th scope="col">Author / Page</th>
                      <th scope="col">School Year</th>
                      <th scope="col">Published Date</th>
                      <th scope="col">Archived Date</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ padding: 0, borderBottom: 'none' }}>
                          <div className="archives-empty-state">
                            <i className="fa-solid fa-box-open"></i>
                            <h3>
                              {searchQuery || activeCategory !== 'ALL' || selectedAcademicYear !== 'ALL' || pageFilter !== 'ALL' || postCategoryFilter !== 'ALL' || reasonFilter !== 'ALL' || dateFrom || dateTo
                                ? 'No records match your filters'
                                : 'No archived records yet'}
                            </h3>
                            <p>
                              {searchQuery || activeCategory !== 'ALL' || selectedAcademicYear !== 'ALL' || pageFilter !== 'ALL' || postCategoryFilter !== 'ALL' || reasonFilter !== 'ALL' || dateFrom || dateTo
                                ? 'Try adjusting your search criteria or clear active filters.'
                                : 'Records will appear here when announcements, events, or pages are archived.'}
                            </p>
                            {(searchQuery || activeCategory !== 'ALL' || selectedAcademicYear !== 'ALL' || pageFilter !== 'ALL' || postCategoryFilter !== 'ALL' || reasonFilter !== 'ALL' || dateFrom || dateTo) && (
                              <button onClick={handleClearFilters} className="archives-btn archives-btn-primary">
                                Clear Filters
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : records.map((record) => {
                      const recordTypeUpper = String(record.type || '').toUpperCase();
                      const isRestorable = ['ANNOUNCEMENT', 'EVENT', 'PAGE'].includes(recordTypeUpper);
                      const ownerLabel =
                        record.source_department ||
                        record.office ||
                        record.author ||
                        'University Page';

                      return (
                        <tr key={record.uid || `${record.type}-${record.id}`}>
                          <td className="archives-td-title">
                            <button
                              type="button"
                              className="archives-title-btn"
                              onClick={() => {
                                setSelectedRecord(record);
                                setIsDetailsModalOpen(true);
                              }}
                              title="Click to view full record details"
                            >
                              {record.title}
                            </button>
                          </td>
                          <td>
                            <span className={`archives-badge archives-badge-${record.type?.toLowerCase()}`}>
                              {record.type}
                            </span>
                          </td>
                          <td className="archives-td-muted">{ownerLabel}</td>
                          <td className="archives-td-muted" style={{ whiteSpace: 'nowrap' }}>
                            {record.academic_year_label || 'N/A'}
                          </td>
                          <td className="archives-td-muted" style={{ whiteSpace: 'nowrap' }}>
                            {formatDate(record.publishedAt)}
                          </td>
                          <td className="archives-td-muted" style={{ whiteSpace: 'nowrap' }}>
                            {formatDate(record.archivedAt)}
                          </td>
                          <td>
                            <span className="archives-reason-tag">Archived</span>
                          </td>
                          <td className="text-right">
                            <div className="admin-action-pill-group">
                              <button
                                type="button"
                                className="admin-action-icon is-view"
                                title="View Details"
                                aria-label="View Details"
                                onClick={() => {
                                  setSelectedRecord(record);
                                  setIsDetailsModalOpen(true);
                                }}
                              >
                                <i className="fa-solid fa-eye"></i>
                              </button>
                              <button
                                type="button"
                                className="admin-action-icon is-approve"
                                disabled={!isRestorable}
                                title={isRestorable ? 'Restore Record' : 'Historical records of this type are read-only'}
                                aria-label={isRestorable ? 'Restore Record' : 'Restore unavailable for this record'}
                                onClick={() => {
                                  if (!isRestorable) return;
                                  setRecordToRestore(record);
                                  setIsRestoreModalOpen(true);
                                }}
                              >
                                <i className="fa-solid fa-rotate-left"></i>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Pagination Controls */}
          {!recordsLoading && !error && (
            <Pagination
              currentPage={pagination.currentPage}
              totalPages={pagination.totalPages}
              totalRecords={pagination.totalRecords}
              rowsPerPage={pagination.limit}
              loading={recordsLoading}
              onPageChange={(page) => fetchArchivedRecords(page)}
              onRowsPerPageChange={(limit) => {
                setPagination((prev) => ({ ...prev, limit, currentPage: 1 }));
                fetchArchivedRecords(1, limit);
              }}
            />
          )}
        </section>

        {/* Record Details Modal */}
        {isDetailsModalOpen && selectedRecord && (
          <div className="archives-modal-overlay" onClick={() => setIsDetailsModalOpen(false)}>
            <div
              className="archives-modal-container"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-labelledby="record-details-title"
              aria-modal="true"
            >
              <header className="archives-modal-header">
                <div className="archives-modal-title-wrap">
                  <span className={`archives-badge archives-badge-${selectedRecord.type?.toLowerCase()}`}>
                    {selectedRecord.type}
                  </span>
                  <h3 id="record-details-title" className="archives-modal-title">
                    {selectedRecord.title}
                  </h3>
                </div>
                <button
                  onClick={() => setIsDetailsModalOpen(false)}
                  className="archives-modal-close"
                  aria-label="Close modal"
                >
                  &times;
                </button>
              </header>

              <div className="archives-modal-body">
                <div className="archives-detail-grid">
                  <div>
                    <label>Author / Responsible Page</label>
                    <p>{selectedRecord.source_department || selectedRecord.office || selectedRecord.author || 'N/A'}</p>
                  </div>
                  <div>
                    <label>Original School Year</label>
                    <p>{selectedRecord.academic_year_label || 'N/A'}</p>
                  </div>
                  <div>
                    <label>Original Publication Date</label>
                    <p>{formatDate(selectedRecord.publishedAt)}</p>
                  </div>
                  <div>
                    <label>Archived Date</label>
                    <p>{formatDate(selectedRecord.archivedAt)}</p>
                  </div>
                  <div>
                    <label>Archived By</label>
                    <p>{selectedRecord.archivedBy || 'Automated System'}</p>
                  </div>
                  <div>
                    <label>Archive Reason</label>
                    <p>{selectedRecord.archiveReason || 'School Year Transition'}</p>
                  </div>
                  <div>
                    <label>Status Before Archival</label>
                    <p>{selectedRecord.previousStatus || 'Published'}</p>
                  </div>
                  {String(selectedRecord.type || '').toUpperCase() === 'EVENT' && (
                    <div>
                      <label>Preserved Event Records</label>
                      <p>
                        {selectedRecord.registered_count || 0} Registrations &bull; {selectedRecord.attended_count || 0} Attended
                      </p>
                    </div>
                  )}
                </div>

                <div className="archives-detail-section">
                  <label>Original Content Preview</label>
                  <div className="archives-content-preview">
                    {selectedRecord.content || 'No content payload recorded for this record.'}
                  </div>
                </div>

                {selectedRecord.attachments && selectedRecord.attachments.length > 0 && (
                  <div className="archives-detail-section">
                    <label>Associated Attachments</label>
                    <ul className="archives-attachment-list">
                      {selectedRecord.attachments.map((file, idx) => (
                        <li key={idx}>
                          <i className="fa-solid fa-paperclip"></i>
                          <a href={file.url} target="_blank" rel="noopener noreferrer">
                            {file.name || `Attachment ${idx + 1}`}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <footer className="archives-modal-footer">
                <button
                  type="button"
                  className="archives-btn archives-btn-secondary"
                  onClick={() => setIsDetailsModalOpen(false)}
                >
                  Close
                </button>
                {['ANNOUNCEMENT', 'EVENT', 'PAGE'].includes(String(selectedRecord?.type || '').toUpperCase()) && (
                  <button
                    type="button"
                    className="archives-btn archives-btn-primary"
                    onClick={() => {
                      setIsDetailsModalOpen(false);
                      setRecordToRestore(selectedRecord);
                      setIsRestoreModalOpen(true);
                    }}
                  >
                    <i className="fa-solid fa-rotate-left"></i> Restore Record
                  </button>
                )}
              </footer>
            </div>
          </div>
        )}

        {/* Restore Safe Confirmation Dialog */}
        <ConfirmationModal
          isOpen={isRestoreModalOpen && Boolean(recordToRestore)}
          title="Confirm Controlled Restoration"
          itemName={recordToRestore?.title || ''}
          itemSubtitle={recordToRestore?.academic_year_label ? `Original School Year: ${recordToRestore.academic_year_label}` : undefined}
          message={
            recordToRestore
              ? `Are you sure you want to restore "${recordToRestore.title}"? Its original school-year association (${recordToRestore.academic_year_label || 'preserved'}) will remain unchanged, and it will be returned to Pending Approval without being auto-published to active student feeds.`
              : ''
          }
          variant="primary"
          confirmText="Confirm Restore"
          cancelText="Cancel"
          loading={isRestoring}
          onCancel={() => !isRestoring && setIsRestoreModalOpen(false)}
          onConfirm={confirmRestore}
        />
      </div>
    </AdminLayout>
  );
};

export default Archives;