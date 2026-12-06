import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import MyPageManagementLayout from '../../../assets/components/MyPageManagementLayout';
import '../../styles/MyPageActivities.css';

const SECTIONS = [
  {
    key: 'pending',
    label: 'Pending',
    description: 'Posts waiting for admin approval.',
    icon: 'fa-solid fa-hourglass-half',
    tone: 'pending',
    emptyText: 'No posts currently waiting for admin approval.',
  },
  {
    key: 'published',
    label: 'Published',
    description: 'Approved posts currently visible on the campus feed.',
    icon: 'fa-solid fa-circle-check',
    tone: 'published',
    emptyText: 'No published posts match your current filters.',
  },
  {
    key: 'declined',
    label: 'Declined',
    description: 'Posts rejected or returned by the admin with feedback.',
    icon: 'fa-solid fa-circle-xmark',
    tone: 'declined',
    emptyText: 'No declined posts.',
  },
  {
    key: 'removed_archived',
    label: 'Removed / Archived',
    description: 'Previously published posts taken down or archived by the admin.',
    icon: 'fa-solid fa-box-archive',
    tone: 'removed',
    emptyText: 'No removed or archived posts.',
  },
];

const PREVIEW_LIMIT = 3;

function formatDateTime(value) {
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

function getStatusLabel(item) {
  const modLower = String(item?.moderation_status || '').toLowerCase();
  if (item.activity_status === 'removed_archived') return 'Removed / Archived';
  if (item.activity_status === 'declined') {
    return modLower === 'correction' || modLower === 'needs_correction'
      ? 'Needs Correction'
      : 'Declined';
  }
  if (item.activity_status === 'pending') return 'Pending';
  return 'Published';
}

export default function MyPageActivities({ onSwitchToStaffDashboard }) {
  const [searchParams, setSearchParams] = useSearchParams();

  const initialStatus = searchParams.get('status') || 'all';
  const [statusFilter, setStatusFilter] = useState(
    ['all', 'pending', 'published', 'declined', 'removed_archived'].includes(initialStatus)
      ? initialStatus
      : 'all'
  );
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'announcement' | 'event'
  const [sortOrder, setSortOrder] = useState('newest'); // 'newest' | 'oldest'
  const [searchQuery, setSearchQuery] = useState('');

  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({
    all: 0,
    pending: 0,
    published: 0,
    declined: 0,
    removed_archived: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedPost, setSelectedPost] = useState(null);

  const fetchActivities = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('token') || sessionStorage.getItem('token');
      const res = await fetch('/api/mypage/activities', {
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Failed to load your submitted posts.');
      }
      setItems(Array.isArray(data.items) ? data.items : []);
      if (data.counts) {
        setCounts(data.counts);
      }
    } catch (err) {
      setError(err.message || 'Unable to load activities right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  // Close details modal on Escape
  useEffect(() => {
    if (!selectedPost) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedPost(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPost]);

  const handleSelectStatus = (nextStatus) => {
    setStatusFilter(nextStatus);
    if (nextStatus === 'all') {
      setSearchParams({});
    } else {
      setSearchParams({ status: nextStatus });
    }
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setTypeFilter('all');
    setSortOrder('newest');
    handleSelectStatus('all');
  };

  // Apply search, type, and sort filters (status grouping happens below)
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter((item) => {
      if (typeFilter !== 'all' && String(item.post_type || '').toLowerCase() !== typeFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          item.title,
          item.content,
          item.category_name,
          item.page_name,
          item.admin_reason,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const ta = new Date(a.created_at || 0).getTime();
      const tb = new Date(b.created_at || 0).getTime();
      return sortOrder === 'oldest' ? ta - tb : tb - ta;
    });

    return list;
  }, [items, typeFilter, searchQuery, sortOrder]);

  const grouped = useMemo(() => {
    const map = {
      pending: [],
      published: [],
      declined: [],
      removed_archived: [],
    };
    for (const item of filteredItems) {
      if (map[item.activity_status]) {
        map[item.activity_status].push(item);
      }
    }
    return map;
  }, [filteredItems]);

  const activeSectionMeta = SECTIONS.find((s) => s.key === statusFilter) || null;

  const renderActivityRow = (item) => {
    const isEvent = String(item.post_type || '').toLowerCase() === 'event';
    const statusLabel = getStatusLabel(item);
    const showReason =
      item.activity_status === 'declined' || item.activity_status === 'removed_archived';

    return (
      <div key={item.post_id} className="mpa-item-row">
        <div className="mpa-item-left">
          {item.image_url ? (
            <img src={item.image_url} alt={item.title} className="mpa-thumb" />
          ) : (
            <div className="mpa-thumb-placeholder" aria-hidden="true">
              <i className={`fa-solid ${isEvent ? 'fa-calendar-days' : 'fa-bullhorn'}`}></i>
            </div>
          )}

          <div className="mpa-item-body">
            <div className="mpa-item-badges">
              <span className={`mpa-status-badge mpa-status-${item.activity_status}`}>
                {statusLabel}
              </span>
              <span className={`mpa-type-badge ${isEvent ? 'is-event' : 'is-announcement'}`}>
                <i className={`fa-solid ${isEvent ? 'fa-calendar-days' : 'fa-bullhorn'}`} aria-hidden="true"></i>
                {isEvent ? 'Event' : 'Announcement'}
              </span>
              {item.category_name && (
                <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>
                  {item.category_name}
                </span>
              )}
            </div>

            <h3 className="mpa-item-title">{item.title}</h3>
            {item.content && <p className="mpa-item-snippet">{item.content}</p>}

            <div className="mpa-item-meta">
              <span>
                <i className="fa-regular fa-clock" aria-hidden="true"></i>
                Submitted: {formatDateTime(item.created_at)}
              </span>
              {isEvent && item.event_date && (
                <span>
                  <i className="fa-regular fa-calendar" aria-hidden="true"></i>
                  Event: {formatDateTime(item.event_date)}
                </span>
              )}
              {item.activity_status === 'removed_archived' && item.archived_at && (
                <span>
                  <i className="fa-solid fa-box-archive" aria-hidden="true"></i>
                  Archived: {formatDateTime(item.archived_at)}
                </span>
              )}
              {item.activity_status === 'declined' && item.latest_moderation_at && (
                <span>
                  <i className="fa-solid fa-user-shield" aria-hidden="true"></i>
                  Reviewed: {formatDateTime(item.latest_moderation_at)}
                </span>
              )}
            </div>

            {showReason && (
              <div className="mpa-reason-box">
                <strong>Admin Feedback / Reason:</strong>{' '}
                {item.admin_reason || 'No specific reason was provided by the administrator.'}
              </div>
            )}
          </div>
        </div>

        <div className="mpa-item-actions">
          <button
            type="button"
            className="mpa-detail-btn"
            onClick={() => setSelectedPost(item)}
            title="View details"
            aria-label="View details"
          >
            <i className="fa-solid fa-eye" aria-hidden="true"></i>
          </button>
        </div>
      </div>
    );
  };

  return (
    <MyPageManagementLayout
      activeTab="activities"
      onSwitchToStaffDashboard={onSwitchToStaffDashboard}
    >
      <div className="mpa-container">
        {/* Page Header */}
        <header className="mpa-header">
          <div className="mpa-header-text">
            <nav className="mpa-breadcrumb" aria-label="Breadcrumb">
              <i className="fa-solid fa-house" aria-hidden="true"></i>
              <span>My Page</span>
              <span aria-hidden="true">/</span>
              {activeSectionMeta ? (
                <>
                  <button
                    type="button"
                    className="mpa-breadcrumb-btn"
                    onClick={() => handleSelectStatus('all')}
                  >
                    Activities
                  </button>
                  <span aria-hidden="true">/</span>
                  <span className="is-current">{activeSectionMeta.label}</span>
                </>
              ) : (
                <span className="is-current">Activities</span>
              )}
            </nav>
            <h1 className="mpa-title">
              {activeSectionMeta ? `Activities — ${activeSectionMeta.label}` : 'Activities'}
            </h1>
            <p className="mpa-subtitle">
              Track your submitted announcements and events, review status updates, and read admin feedback.
            </p>
          </div>

          <div className="mpa-header-actions">
            {activeSectionMeta && (
              <button
                type="button"
                className="mpa-btn"
                onClick={() => handleSelectStatus('all')}
              >
                <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
                <span>All Categories</span>
              </button>
            )}
            <button
              type="button"
              className="mpa-btn"
              onClick={fetchActivities}
              disabled={loading}
            >
              <i className={`fa-solid fa-rotate-right ${loading ? 'fa-spin' : ''}`} aria-hidden="true"></i>
              <span>Refresh</span>
            </button>
          </div>
        </header>

        {/* Summary KPI Strip */}
        <section className="mpa-kpi-strip" aria-label="Submission status summary">
          {SECTIONS.map((sec) => (
            <button
              key={sec.key}
              type="button"
              className={`mpa-kpi-tile ${statusFilter === sec.key ? 'is-active' : ''}`}
              onClick={() => handleSelectStatus(statusFilter === sec.key ? 'all' : sec.key)}
            >
              <div className="mpa-kpi-meta">
                <span className="mpa-kpi-label">{sec.label}</span>
                <span className={`mpa-kpi-value tone-${sec.tone}`}>
                  {loading ? '...' : counts[sec.key] ?? 0}
                </span>
              </div>
              <span className={`mpa-kpi-icon tone-${sec.tone}`} aria-hidden="true">
                <i className={sec.icon}></i>
              </span>
            </button>
          ))}
        </section>

        {/* Filter Bar */}
        <div className="mpa-filter-card">
          <div className="mpa-filter-row">
            <div className="mpa-search-box">
              <i className="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
              <input
                type="text"
                className="mpa-search-input"
                placeholder="Search title, content, category, or reason..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search activities"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="mpa-search-clear"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              )}
            </div>

            <select
              className="mpa-select"
              value={statusFilter}
              onChange={(e) => handleSelectStatus(e.target.value)}
              aria-label="Filter by status"
            >
              <option value="all">All Statuses ({counts.all})</option>
              <option value="pending">Pending ({counts.pending})</option>
              <option value="published">Published ({counts.published})</option>
              <option value="declined">Declined ({counts.declined})</option>
              <option value="removed_archived">Removed / Archived ({counts.removed_archived})</option>
            </select>

            <select
              className="mpa-select"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by content type"
            >
              <option value="all">All Types</option>
              <option value="announcement">Announcements Only</option>
              <option value="event">Events Only</option>
            </select>

            <select
              className="mpa-select"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              aria-label="Sort posts"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>

            <button
              type="button"
              className="mpa-reset-btn"
              onClick={handleResetFilters}
              title="Reset filters"
              aria-label="Reset filters"
            >
              <i className="fa-solid fa-rotate-left" aria-hidden="true"></i>
            </button>
          </div>
        </div>

        {/* Main Content */}
        {loading ? (
          <div className="mpa-state-card">
            <i className="fa-solid fa-circle-notch fa-spin" style={{ color: '#881337' }}></i>
            <h3>Loading your activities...</h3>
          </div>
        ) : error ? (
          <div className="mpa-state-card">
            <i className="fa-solid fa-triangle-exclamation" style={{ color: '#dc2626' }}></i>
            <h3>Could not load activities</h3>
            <p>{error}</p>
            <button type="button" className="mpa-btn mpa-btn-primary" onClick={fetchActivities}>
              Retry
            </button>
          </div>
        ) : activeSectionMeta ? (
          /* Single Category Full View (triggered by "See All" or status filter) */
          <section className="mpa-section-card" aria-label={activeSectionMeta.label}>
            <div className="mpa-section-header">
              <div className="mpa-section-title-group">
                <span className={`mpa-section-icon tone-${activeSectionMeta.tone}`} aria-hidden="true">
                  <i className={activeSectionMeta.icon}></i>
                </span>
                <div>
                  <h2 className="mpa-section-title">
                    {activeSectionMeta.label}
                    <span className="mpa-count-pill">{grouped[activeSectionMeta.key].length}</span>
                  </h2>
                  <p className="mpa-section-desc">{activeSectionMeta.description}</p>
                </div>
              </div>
              <button
                type="button"
                className="mpa-see-all-btn"
                onClick={() => handleSelectStatus('all')}
              >
                <i className="fa-solid fa-layer-group" aria-hidden="true"></i>
                <span>Show All Sections</span>
              </button>
            </div>

            {grouped[activeSectionMeta.key].length === 0 ? (
              <div className="mpa-section-empty">{activeSectionMeta.emptyText}</div>
            ) : (
              <div className="mpa-item-list">
                {grouped[activeSectionMeta.key].map(renderActivityRow)}
              </div>
            )}
          </section>
        ) : (
          /* Grouped Overview ("All" — divided into the 4 categories with "See All" each) */
          SECTIONS.map((sec) => {
            const list = grouped[sec.key];
            const preview = list.slice(0, PREVIEW_LIMIT);
            const hasMore = list.length > PREVIEW_LIMIT;

            return (
              <section key={sec.key} className="mpa-section-card" aria-label={sec.label}>
                <div className="mpa-section-header">
                  <div className="mpa-section-title-group">
                    <span className={`mpa-section-icon tone-${sec.tone}`} aria-hidden="true">
                      <i className={sec.icon}></i>
                    </span>
                    <div>
                      <h2 className="mpa-section-title">
                        {sec.label}
                        <span className="mpa-count-pill">{list.length}</span>
                      </h2>
                      <p className="mpa-section-desc">{sec.description}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="mpa-see-all-btn"
                    onClick={() => handleSelectStatus(sec.key)}
                  >
                    <span>See All</span>
                    <i className="fa-solid fa-chevron-right" aria-hidden="true"></i>
                  </button>
                </div>

                {list.length === 0 ? (
                  <div className="mpa-section-empty">{sec.emptyText}</div>
                ) : (
                  <>
                    <div className="mpa-item-list">{preview.map(renderActivityRow)}</div>
                    {hasMore && (
                      <div className="mpa-section-footer">
                        <button
                          type="button"
                          className="mpa-see-all-btn"
                          onClick={() => handleSelectStatus(sec.key)}
                        >
                          <span>See All {list.length} {sec.label} Posts</span>
                          <i className="fa-solid fa-arrow-right" aria-hidden="true"></i>
                        </button>
                      </div>
                    )}
                  </>
                )}
              </section>
            );
          })
        )}

        {/* Post Details & Status Tracking Modal */}
        {selectedPost && (
          <div className="mpa-modal-backdrop" onClick={() => setSelectedPost(null)}>
            <div
              className="mpa-modal-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="mpa-detail-modal-title"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="mpa-modal-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className={`mpa-status-badge mpa-status-${selectedPost.activity_status}`}>
                    {getStatusLabel(selectedPost)}
                  </span>
                  <h3 id="mpa-detail-modal-title" className="mpa-modal-title">
                    {selectedPost.title}
                  </h3>
                </div>
                <button
                  type="button"
                  className="mpa-modal-close"
                  onClick={() => setSelectedPost(null)}
                  aria-label="Close details modal"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </header>

              <div className="mpa-modal-body">
                {(selectedPost.activity_status === 'declined' ||
                  selectedPost.activity_status === 'removed_archived') && (
                  <div className="mpa-reason-box" style={{ marginTop: 0 }}>
                    <strong>Admin Feedback / Reason:</strong>{' '}
                    {selectedPost.admin_reason || 'No specific reason was provided by the administrator.'}
                  </div>
                )}

                {selectedPost.image_url && (
                  <img
                    src={selectedPost.image_url}
                    alt={selectedPost.title}
                    className="mpa-modal-image"
                  />
                )}

                <div className="mpa-detail-grid">
                  <div className="mpa-detail-kv">
                    <label>Type</label>
                    <span>
                      {String(selectedPost.post_type).toLowerCase() === 'event'
                        ? 'Event'
                        : 'Announcement'}
                    </span>
                  </div>
                  <div className="mpa-detail-kv">
                    <label>Page</label>
                    <span>{selectedPost.page_name || 'Campus Page'}</span>
                  </div>
                  <div className="mpa-detail-kv">
                    <label>Submitted On</label>
                    <span>{formatDateTime(selectedPost.created_at)}</span>
                  </div>
                  <div className="mpa-detail-kv">
                    <label>Audience</label>
                    <span>{selectedPost.audience || 'All Campus'}</span>
                  </div>
                  {selectedPost.published_at && (
                    <div className="mpa-detail-kv">
                      <label>Published On</label>
                      <span>{formatDateTime(selectedPost.published_at)}</span>
                    </div>
                  )}
                  {selectedPost.archived_at && (
                    <div className="mpa-detail-kv">
                      <label>Archived / Removed On</label>
                      <span>{formatDateTime(selectedPost.archived_at)}</span>
                    </div>
                  )}
                  {String(selectedPost.post_type).toLowerCase() === 'event' && (
                    <>
                      <div className="mpa-detail-kv">
                        <label>Event Schedule</label>
                        <span>{formatDateTime(selectedPost.event_date)}</span>
                      </div>
                      <div className="mpa-detail-kv">
                        <label>Venue</label>
                        <span>{selectedPost.location || 'University Campus'}</span>
                      </div>
                    </>
                  )}
                </div>

                <div>
                  <h4 className="mpa-timeline-heading">Post Content</h4>
                  <div className="mpa-modal-content-box">
                    {selectedPost.content || 'No text content provided.'}
                  </div>
                </div>

                <div>
                  <h4 className="mpa-timeline-heading">Status Updates & History</h4>
                  <div className="mpa-timeline">
                    {(selectedPost.history || []).map((entry) => (
                      <div key={entry.id} className="mpa-timeline-item">
                        <span className="mpa-timeline-dot" aria-hidden="true"></span>
                        <div className="mpa-timeline-top">
                          <span className="mpa-timeline-label">{entry.label}</span>
                          <span className="mpa-timeline-time">{formatDateTime(entry.timestamp)}</span>
                        </div>
                        {entry.actor && (
                          <div className="mpa-timeline-actor">By {entry.actor}</div>
                        )}
                        {entry.reason && (
                          <p className="mpa-timeline-reason">
                            <strong>Reason:</strong> {entry.reason}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <footer className="mpa-modal-footer">
                <button
                  type="button"
                  className="mpa-btn mpa-btn-primary"
                  onClick={() => setSelectedPost(null)}
                >
                  Close
                </button>
              </footer>
            </div>
          </div>
        )}
      </div>
    </MyPageManagementLayout>
  );
}
