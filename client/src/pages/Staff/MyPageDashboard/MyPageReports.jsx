import { useState, useEffect, useCallback, useMemo } from 'react';
import MyPageManagementLayout from '../../../assets/components/MyPageManagementLayout';
import Pagination from '../../../assets/components/Pagination';
import '../../styles/Reports.css';

const REPORT_CATEGORIES = [
  {
    id: 'events',
    label: 'Event Report',
    icon: 'fa-calendar-days',
    tone: 'rose',
    description:
      'Complete schedule of your page events, venues, capacity, accepted registrations, and pending approvals.',
  },
  {
    id: 'registrations',
    label: 'Event Registration Report',
    icon: 'fa-users-rectangle',
    tone: 'emerald',
    description:
      'Student registration directory for each event with student ID, college, program, registration date, and status.',
  },
  {
    id: 'attendance',
    label: 'Event Attendance Report',
    icon: 'fa-qrcode',
    tone: 'blue',
    description:
      'Student event attendance verification log with check-in method, timestamps, and attendance status.',
  },
];

const REPORT_SCHEMAS = {
  events: [
    { label: 'Event ID', key: 'id' },
    { label: 'Event Title', key: 'title' },
    { label: 'Event Date', key: 'date', isDate: true },
    { label: 'Location', key: 'location' },
    { label: 'Accepted', key: 'registration_count' },
    { label: 'Pending', key: 'pending_count' },
    { label: 'Capacity', key: 'capacity' },
  ],
  registrations: [
    { label: 'Reg ID', key: 'id' },
    { label: 'Student Name', key: 'student_name' },
    { label: 'WMSU Email', key: 'email' },
    { label: 'Student ID', key: 'student_id' },
    { label: 'College', key: 'college' },
    { label: 'Program', key: 'program' },
    { label: 'Registered Date', key: 'registered_at', isDate: true },
    { label: 'Status', key: 'status' },
  ],
  attendance: [
    { label: 'Record ID', key: 'id' },
    { label: 'Student Name', key: 'student_name' },
    { label: 'WMSU Email', key: 'email' },
    { label: 'Student ID', key: 'student_id' },
    { label: 'College', key: 'college' },
    { label: 'Program', key: 'program' },
    { label: 'Check-In Method', key: 'check_in_method' },
    { label: 'Marked At', key: 'marked_at', isDate: true },
    { label: 'Status', key: 'status' },
  ],
};

const PAGE_SIZE = 10;

export default function MyPageReports({ onSwitchToStaffDashboard }) {
  const [activeReportView, setActiveReportView] = useState(null); // null | 'events' | 'registrations' | 'attendance'
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');

  const [regRecords, setRegRecords] = useState([]);
  const [attRecords, setAttRecords] = useState([]);

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortColumn, setSortColumn] = useState('');
  const [sortOrder, setSortOrder] = useState('asc');
  const [currentPage, setCurrentPage] = useState(1);

  const getAuthHeaders = () => {
    const token = localStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    };
  };

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const res = await fetch('http://localhost:5000/api/mypage/registrations/events', {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('Failed to load page events.');
      const data = await res.json();
      const evList = data.events || [];
      setEvents(evList);
      setSelectedEventId((prev) => {
        if (prev && evList.some((e) => String(e.id) === String(prev))) return prev;
        return evList.length > 0 ? String(evList[0].id) : '';
      });
    } catch (err) {
      console.error('Error loading MyPage reports:', err);
      setErrorMessage(err.message || 'Failed to load reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchEventDetails = useCallback(async (eventId) => {
    if (!eventId) {
      setRegRecords([]);
      setAttRecords([]);
      return;
    }

    setDetailLoading(true);
    try {
      const [regRes, attRes] = await Promise.all([
        fetch(
          `http://localhost:5000/api/mypage/registrations/events/${eventId}/students?page=1&limit=500`,
          { headers: getAuthHeaders() }
        ),
        fetch(`http://localhost:5000/api/mypage/attendance/events/${eventId}`, {
          headers: getAuthHeaders(),
        }),
      ]);

      if (regRes.ok) {
        const regData = await regRes.json();
        setRegRecords(regData.registrations || []);
      } else {
        setRegRecords([]);
      }

      if (attRes.ok) {
        const attData = await attRes.json();
        setAttRecords(attData.records || []);
      } else {
        setAttRecords([]);
      }
    } catch (err) {
      console.error('Failed to load event report details:', err);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  useEffect(() => {
    if (selectedEventId) {
      fetchEventDetails(selectedEventId);
    }
  }, [selectedEventId, fetchEventDetails]);

  const rawRows = useMemo(() => {
    if (activeReportView === 'events') return events;
    if (activeReportView === 'registrations') return regRecords;
    if (activeReportView === 'attendance') return attRecords;
    return [];
  }, [activeReportView, events, regRecords, attRecords]);

  const filteredAndSortedRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();

    const filtered = rawRows.filter((row) => {
      if (statusFilter) {
        const rowStatus = String(row.status || '').toLowerCase();
        if (rowStatus !== statusFilter.toLowerCase()) return false;
      }
      if (!q) return true;
      return Object.values(row).some((val) =>
        String(val ?? '').toLowerCase().includes(q)
      );
    });

    if (!sortColumn) return filtered;

    return [...filtered].sort((a, b) => {
      const va = a[sortColumn] ?? '';
      const vb = b[sortColumn] ?? '';
      const numA = Number(va);
      const numB = Number(vb);
      if (!Number.isNaN(numA) && !Number.isNaN(numB) && va !== '' && vb !== '') {
        return sortOrder === 'asc' ? numA - numB : numB - numA;
      }
      return sortOrder === 'asc'
        ? String(va).localeCompare(String(vb))
        : String(vb).localeCompare(String(va));
    });
  }, [rawRows, searchTerm, statusFilter, sortColumn, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedRows.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredAndSortedRows.slice(start, start + PAGE_SIZE);
  }, [filteredAndSortedRows, safePage]);

  const handleSort = (key) => {
    if (sortColumn === key) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortColumn(key);
      setSortOrder('asc');
    }
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('');
    setSortColumn('');
    setSortOrder('asc');
    setCurrentPage(1);
  };

  const formatCellValue = (val, isDate) => {
    if (val === null || val === undefined || val === '') return '—';
    if (isDate) {
      const d = new Date(val);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      }
    }
    return String(val);
  };

  const downloadCsvFromRows = (reportId, rowsToExport, eventTitleSuffix = '') => {
    const schema = REPORT_SCHEMAS[reportId] || [];
    if (schema.length === 0) return;

    const escapeCsv = (val) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headerRow = schema.map((c) => escapeCsv(c.label)).join(',');
    const bodyRows = rowsToExport.map((row) =>
      schema.map((c) => escapeCsv(formatCellValue(row[c.key], c.isDate))).join(',')
    );
    const csvContent = [headerRow, ...bodyRows].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const slug = eventTitleSuffix
      ? `_${eventTitleSuffix.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`
      : '';
    link.setAttribute('download', `mypage_${reportId}_report${slug}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportCSV = async (reportId, eventIdOverride = null) => {
    setExporting(true);
    try {
      if (reportId === 'events') {
        const rows = activeReportView === 'events' ? filteredAndSortedRows : events;
        downloadCsvFromRows('events', rows);
        return;
      }

      const targetEventId = eventIdOverride || selectedEventId;
      if (!targetEventId) return;
      const ev = events.find((e) => String(e.id) === String(targetEventId));

      if (activeReportView === reportId && !eventIdOverride) {
        downloadCsvFromRows(reportId, filteredAndSortedRows, ev?.title || '');
        return;
      }

      if (reportId === 'registrations') {
        const res = await fetch(
          `http://localhost:5000/api/mypage/registrations/events/${targetEventId}/students?page=1&limit=500`,
          { headers: getAuthHeaders() }
        );
        const data = res.ok ? await res.json() : { registrations: [] };
        downloadCsvFromRows('registrations', data.registrations || [], ev?.title || '');
      } else {
        const res = await fetch(
          `http://localhost:5000/api/mypage/attendance/events/${targetEventId}`,
          { headers: getAuthHeaders() }
        );
        const data = res.ok ? await res.json() : { records: [] };
        downloadCsvFromRows('attendance', data.records || [], ev?.title || '');
      }
    } finally {
      setExporting(false);
    }
  };

  const openReport = (reportId, eventIdOverride = null) => {
    if (eventIdOverride) {
      setSelectedEventId(String(eventIdOverride));
    }
    setActiveReportView(reportId);
    setSearchTerm('');
    setStatusFilter('');
    setSortColumn('');
    setCurrentPage(1);
  };

  const currentSchema = REPORT_SCHEMAS[activeReportView] || [];
  const activeCategory = REPORT_CATEGORIES.find((c) => c.id === activeReportView);
  const selectedEvent = events.find((e) => String(e.id) === String(selectedEventId));

  return (
    <MyPageManagementLayout activeTab="reports" onSwitchToStaffDashboard={onSwitchToStaffDashboard}>
      <div
        className="reports-page"
        style={{
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
        }}
      >
        {/* HEADER */}
        <header className="reports-header">
          <div className="header-title-group">
            <div className="admin-page-breadcrumb">
              <i className="fa-solid fa-house" aria-hidden="true"></i>
              <span>Event Management</span>
              <span aria-hidden="true">/</span>
              {activeReportView ? (
                <>
                  <button
                    type="button"
                    className="reports-breadcrumb-link"
                    onClick={() => setActiveReportView(null)}
                  >
                    Reports
                  </button>
                  <span aria-hidden="true">/</span>
                  <span className="is-current">{activeCategory?.label || 'Report'}</span>
                </>
              ) : (
                <span className="is-current">Reports</span>
              )}
            </div>
            <h1 className="header-title">
              {activeReportView
                ? activeCategory?.label || 'Report'
                : 'Page & Event Reports'}
            </h1>
          </div>

          {activeReportView && (
            <div
              className="header-meta-group"
              style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}
            >
              <button
                type="button"
                className="reports-report-action reports-report-action-secondary"
                onClick={() => window.print()}
              >
                <i className="fa-solid fa-print" aria-hidden="true"></i>
                <span>Print Report</span>
              </button>
              <button
                type="button"
                className="reports-report-action reports-report-action-primary"
                onClick={() => handleExportCSV(activeReportView)}
                disabled={exporting || loading || detailLoading}
              >
                <i
                  className={`fa-solid ${exporting ? 'fa-spinner fa-spin' : 'fa-file-csv'}`}
                  aria-hidden="true"
                ></i>
                <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
              </button>
            </div>
          )}
        </header>

        {/* HUB VIEW (CATEGORY CARDS + PER-EVENT CARDS) */}
        {!activeReportView ? (
          <>
            <section className="reports-hub-grid" aria-label="Page Report Categories">
              {REPORT_CATEGORIES.map((category) => (
                <article key={category.id} className="reports-hub-card">
                  <div>
                    <div className="reports-hub-card-head">
                      <span className={`reports-hub-icon tone-${category.tone}`} aria-hidden="true">
                        <i className={`fa-solid ${category.icon}`}></i>
                      </span>
                      <h2 className="reports-hub-title">{category.label}</h2>
                    </div>
                    <p className="reports-hub-desc" style={{ marginTop: '0.7rem' }}>
                      {category.description}
                    </p>
                  </div>

                  <div className="reports-hub-actions">
                    <button
                      type="button"
                      className="reports-open-btn"
                      onClick={() => openReport(category.id)}
                    >
                      <i className="fa-solid fa-table-list" aria-hidden="true"></i>
                      <span>Open Report</span>
                    </button>
                    <button
                      type="button"
                      className="reports-csv-btn"
                      onClick={() => handleExportCSV(category.id)}
                      disabled={exporting}
                      title={`Export ${category.label} to CSV`}
                    >
                      <i className="fa-solid fa-file-csv" aria-hidden="true"></i>
                      <span>CSV</span>
                    </button>
                  </div>
                </article>
              ))}
            </section>

            {/* PER-EVENT REPORTS */}
            <div
              style={{
                marginTop: '0.75rem',
                paddingTop: '1.75rem',
                borderTop: '2px solid #cbd5e1',
              }}
            >
              <div style={{ marginBottom: '1rem' }}>
                <h2
                  style={{
                    fontFamily: "'Unbounded', sans-serif",
                    fontSize: '1.15rem',
                    fontWeight: 800,
                    color: '#881337',
                    letterSpacing: '-0.01em',
                    margin: 0,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.55rem',
                  }}
                >
                  <span>Reports by Event</span>
                </h2>
              </div>

              {loading ? (
                <div className="reports-unified-card" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                  <i className="fa-solid fa-circle-notch fa-spin" style={{ color: '#7B0D1E', marginRight: '0.5rem' }}></i>
                  Loading events...
                </div>
              ) : events.length === 0 ? (
                <div className="reports-unified-card" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                  No events found for this page yet.
                </div>
              ) : (
                <section className="reports-hub-grid" aria-label="Reports by Event">
                  {events.map((ev) => (
                    <article key={ev.id} className="reports-hub-card">
                      <div>
                        <div className="reports-hub-card-head">
                          <span className="reports-hub-icon tone-crimson" aria-hidden="true">
                            <i className="fa-solid fa-calendar-check"></i>
                          </span>
                          <h2 className="reports-hub-title">{ev.title}</h2>
                        </div>
                        <p className="reports-hub-desc" style={{ marginTop: '0.7rem' }}>
                          {ev.date ? formatCellValue(ev.date, true) : 'Date TBA'} •{' '}
                          {ev.location || 'Location TBA'} •{' '}
                          <strong>{ev.registration_count ?? 0}</strong> accepted,{' '}
                          <strong>{ev.pending_count ?? 0}</strong> pending
                        </p>
                      </div>

                      <div className="reports-hub-actions">
                        <button
                          type="button"
                          className="reports-open-btn"
                          onClick={() => openReport('registrations', ev.id)}
                        >
                          <i className="fa-solid fa-users-rectangle" aria-hidden="true"></i>
                          <span>Registrations</span>
                        </button>
                        <button
                          type="button"
                          className="reports-csv-btn"
                          onClick={() => openReport('attendance', ev.id)}
                        >
                          <i className="fa-solid fa-qrcode" aria-hidden="true"></i>
                          <span>Attendance</span>
                        </button>
                      </div>
                    </article>
                  ))}
                </section>
              )}
            </div>
          </>
        ) : (
          <>
            {/* FILTER BAR CARD */}
            <section className="admin-inline-filter-card" aria-label="Report filters">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setCurrentPage(1);
                }}
                className="admin-ref-toolbar"
              >
                <div className="admin-ref-field admin-ref-search">
                  <label htmlFor="report-search-input" className="admin-ref-label">
                    <i
                      className="fa-solid fa-magnifying-glass"
                      style={{ color: '#881337', marginRight: '0.35rem' }}
                      aria-hidden="true"
                    ></i>
                    Search Report:
                  </label>
                  <div className="admin-inline-search" style={{ minWidth: 0 }}>
                    <i className="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                    <input
                      id="report-search-input"
                      type="text"
                      placeholder={`Search ${activeCategory?.label || 'report'}...`}
                      value={searchTerm}
                      onChange={(e) => {
                        setSearchTerm(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="admin-inline-search-input"
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        className="admin-inline-clear-btn"
                        aria-label="Clear search"
                        onClick={() => {
                          setSearchTerm('');
                          setCurrentPage(1);
                        }}
                      >
                        <i className="fa-solid fa-xmark"></i>
                      </button>
                    )}
                  </div>
                </div>

                {activeReportView !== 'events' && (
                  <div className="admin-ref-field">
                    <label htmlFor="filter-event" className="admin-ref-label">
                      <i
                        className="fa-solid fa-calendar-days"
                        style={{ color: '#881337', marginRight: '0.35rem' }}
                        aria-hidden="true"
                      ></i>
                      Event:
                    </label>
                    <select
                      id="filter-event"
                      value={selectedEventId}
                      onChange={(e) => {
                        setSelectedEventId(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="admin-inline-select"
                    >
                      {events.length === 0 ? (
                        <option value="">No events</option>
                      ) : (
                        events.map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.title}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                )}

                {activeReportView !== 'events' && (
                  <div className="admin-ref-field">
                    <label htmlFor="filter-status" className="admin-ref-label">
                      <i
                        className="fa-solid fa-circle-dot"
                        style={{ color: '#881337', marginRight: '0.35rem' }}
                        aria-hidden="true"
                      ></i>
                      Status:
                    </label>
                    <select
                      id="filter-status"
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="admin-inline-select"
                    >
                      <option value="">All Statuses</option>
                      {activeReportView === 'registrations' ? (
                        <>
                          <option value="registered">Accepted</option>
                          <option value="pending">Pending</option>
                          <option value="rejected">Rejected</option>
                          <option value="cancelled">Cancelled</option>
                        </>
                      ) : (
                        <>
                          <option value="PRESENT">Present</option>
                          <option value="ABSENT">Absent</option>
                          <option value="NOT_MARKED">Not Marked</option>
                        </>
                      )}
                    </select>
                  </div>
                )}

                <button
                  type="button"
                  className="admin-inline-reset-btn"
                  onClick={handleResetFilters}
                  disabled={loading || detailLoading}
                  title="Reset filters"
                  aria-label="Reset filters"
                >
                  <i className="fa-solid fa-rotate-left" aria-hidden="true"></i>
                </button>
              </form>
            </section>

            {/* REPORT TABLE CARD */}
            <section className="reports-unified-card" aria-label="Report Data">
              {errorMessage && (
                <div className="report-alert-banner error" role="alert" style={{ margin: '1rem' }}>
                  <i className="fa-solid fa-circle-exclamation"></i>
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="table-scroll-wrap">
                <table className="reports-data-table">
                  <thead>
                    <tr>
                      {currentSchema.map((col) => (
                        <th
                          key={col.key}
                          onClick={() => handleSort(col.key)}
                          className="sortable-th"
                          title={`Click to sort by ${col.label}`}
                        >
                          <div className="th-content">
                            <span>{col.label}</span>
                            <span className="sort-icon">
                              {sortColumn === col.key ? (
                                sortOrder === 'asc' ? (
                                  <i className="fa-solid fa-arrow-up-short-wide"></i>
                                ) : (
                                  <i className="fa-solid fa-arrow-down-wide-short"></i>
                                )
                              ) : (
                                <i className="fa-solid fa-sort"></i>
                              )}
                            </span>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {loading || (activeReportView !== 'events' && detailLoading) ? (
                      <tr>
                        <td colSpan={currentSchema.length} style={{ padding: '2.5rem 1rem', textAlign: 'center', color: '#64748b' }}>
                          <i className="fa-solid fa-circle-notch fa-spin" style={{ color: '#7B0D1E', marginRight: '0.5rem' }}></i>
                          Loading database records...
                        </td>
                      </tr>
                    ) : paginatedRows.length > 0 ? (
                      paginatedRows.map((row, rIdx) => (
                        <tr key={row.id || row.registration_id || rIdx}>
                          {currentSchema.map((col) => (
                            <td key={col.key} className={col.key === 'status' ? 'status-td' : ''}>
                              {col.key === 'status' ? (
                                <span
                                  className={`status-pill ${String(row[col.key] || '')
                                    .toLowerCase()
                                    .replace(/[_\s]+/g, '-')}`}
                                >
                                  {row[col.key] === 'registered'
                                    ? 'Accepted'
                                    : formatCellValue(row[col.key])}
                                </span>
                              ) : col.key === 'id' && row[col.key] != null ? (
                                <span
                                  style={{
                                    fontSize: '0.78rem',
                                    fontWeight: 600,
                                    color: '#64748b',
                                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                                  }}
                                >
                                  #{row[col.key]}
                                </span>
                              ) : col.key === 'email' && row[col.key] ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                                  <i className="fa-regular fa-envelope" style={{ color: '#64748b' }} aria-hidden="true"></i>
                                  <span>{formatCellValue(row[col.key])}</span>
                                </span>
                              ) : (
                                formatCellValue(row[col.key], col.isDate)
                              )}
                            </td>
                          ))}
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={currentSchema.length} style={{ padding: 0, borderBottom: 'none' }}>
                          <div className="table-empty-state">
                            <i className="fa-solid fa-inbox empty-icon"></i>
                            <h4>No Records Match Filters</h4>
                            <p>Try modifying your search or selecting a different event or status.</p>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <Pagination
                currentPage={safePage}
                totalPages={totalPages}
                totalRecords={filteredAndSortedRows.length}
                pageSize={PAGE_SIZE}
                onPageChange={(page) => setCurrentPage(page)}
                loading={loading || detailLoading}
                itemLabel="records"
              />
            </section>
          </>
        )}
      </div>
    </MyPageManagementLayout>
  );
}
