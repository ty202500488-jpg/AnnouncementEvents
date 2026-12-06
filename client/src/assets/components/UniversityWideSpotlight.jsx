import { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import logo from '../images/wmsu-logo.png';
import { PostPageAvatar } from './PortalShellElements';
import '../../pages/styles/UniversityWideSpotlight.css';
import { formatPostTimestamp } from '../../utils/dateUtils';

const API_BASE = import.meta.env.VITE_API_URL || '';
const ROTATION_INTERVAL_MS = 5000;
const REFRESH_INTERVAL_MS = 60000;

let cachedSpotlightPromise = null;
let lastSpotlightFetchAt = 0;

async function fetchSpotlightItemsShared(force = false) {
  const now = Date.now();
  if (!force && cachedSpotlightPromise && now - lastSpotlightFetchAt < 5000) {
    return cachedSpotlightPromise;
  }

  lastSpotlightFetchAt = now;
  const token = localStorage.getItem('token');
  cachedSpotlightPromise = fetch(`${API_BASE}/api/spotlight`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
    .then(async (res) => {
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data.items) ? data.items : [];
    })
    .catch((err) => {
      console.error('Failed to fetch university-wide spotlight:', err);
      return [];
    });

  return cachedSpotlightPromise;
}

function isItemCurrentlyActive(item, nowMs) {
  if (!item || !item.is_university_wide) return false;
  if (!item.expires_at) return true;
  const expiresMs = new Date(item.expires_at).getTime();
  return Number.isNaN(expiresMs) ? false : expiresMs > nowMs;
}

function formatReadableDate(dateStr, includeTime = false) {
  if (!dateStr) return 'N/A';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'N/A';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...(includeTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
}

function SpotlightDetailModal({ item, onClose, onNavigateToPage }) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!item) return null;

  const isEvent = item.post_type === 'event';
  const showPhoto = Boolean(item.image_url) && !heroImgFailed;
  const pageName = item.page_name || 'University Office';
  const categoryLabel = item.category_name || item.category || 'General';
  const bodyText = item.content || item.description;

  return createPortal(
    <div className="uw-modal-overlay" role="dialog" aria-modal="true" aria-label={item.title} onClick={onClose}>
      <div className="uw-modal-dialog" onClick={(e) => e.stopPropagation()}>
        {/* Header: Author Identity + Metadata + Type Pill + Close (matches Feed Post Card hierarchy) */}
        <div className="uw-modal-topbar">
          <div className="uw-modal-author">
            <PostPageAvatar
              avatarUrl={item.page_avatar_url}
              label={pageName}
              fallbackCode={item.code}
              size="2.65rem"
            />
            <div className="uw-modal-author-info">
              <div className="uw-modal-author-row">
                {item.page_id ? (
                  <button
                    type="button"
                    className="uw-modal-author-name is-clickable"
                    onClick={() => onNavigateToPage(item.page_id)}
                    title={`Visit ${pageName}`}
                  >
                    {pageName}
                  </button>
                ) : (
                  <span className="uw-modal-author-name">{pageName}</span>
                )}
              </div>
              <div className="uw-modal-submeta">
                <span>{formatPostTimestamp(item.published_at || item.created_at)}</span>
                <span className="uw-modal-meta-dot" aria-hidden="true">•</span>
                <i className="fa-solid fa-earth-americas" aria-label="University-wide audience" title="University-wide"></i>
                <span className="uw-modal-meta-dot" aria-hidden="true">•</span>
                <span className="uw-modal-category">{categoryLabel}</span>
              </div>
            </div>
          </div>

          <div className="uw-modal-topbar-right">
            <span className={`uw-modal-badge-type ${isEvent ? 'is-event' : 'is-announcement'}`}>
              <i className={isEvent ? 'fa-regular fa-calendar' : 'fa-solid fa-bullhorn'} aria-hidden="true"></i>
              <span>{isEvent ? 'Event' : 'Announcement'}</span>
            </span>
            <button type="button" className="uw-modal-close" onClick={onClose} aria-label="Close spotlight details">
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>

        {/* Body: Title -> Description -> Optional Photo -> Structured Metadata Strip */}
        <div className="uw-modal-scroll">
          <div className="uw-modal-body">
            <div className="uw-modal-copy-block">
              <h2 className="uw-modal-title">{item.title}</h2>
              {bodyText && <p className="uw-modal-text">{bodyText}</p>}
            </div>

            {showPhoto && (
              <div className="uw-modal-hero">
                <img src={item.image_url} alt={item.title} onError={() => setHeroImgFailed(true)} />
              </div>
            )}

            {(isEvent || item.expires_at || item.page_id) && (
              <div className="uw-modal-info-strip">
                <div className="uw-modal-strip-items">
                  {isEvent && (
                    <>
                      <span className="uw-modal-strip-item">
                        <i className="fa-regular fa-calendar" style={{ color: '#881337' }} aria-hidden="true"></i>
                        <span>{formatReadableDate(item.event_date, true)}</span>
                      </span>
                      <span className="uw-modal-strip-item">
                        <i className="fa-solid fa-location-dot" style={{ color: '#881337' }} aria-hidden="true"></i>
                        <span>{item.location || item.venue || 'WMSU Main Campus'}</span>
                      </span>
                      <span className="uw-modal-strip-item">
                        <i className="fa-solid fa-users" style={{ color: '#2563eb' }} aria-hidden="true"></i>
                        <span>{item.registered_count ?? 0} / {item.capacity || 'Unlimited'} Slots</span>
                      </span>
                    </>
                  )}
                  {item.expires_at && (
                    <span className="uw-modal-strip-item">
                      <i className="fa-solid fa-hourglass-half" style={{ color: '#881337' }} aria-hidden="true"></i>
                      <span>Active until {formatReadableDate(item.expires_at, true)}</span>
                    </span>
                  )}
                </div>

                {item.page_id && (
                  <button
                    type="button"
                    className="uw-modal-strip-cta"
                    onClick={() => onNavigateToPage(item.page_id)}
                  >
                    <span>Visit Page</span>
                    <i className="fa-solid fa-chevron-right" aria-hidden="true"></i>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function UniversityWideSpotlight({ role = 'student', variant = 'desktop', onCreateSpotlight }) {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isPaused, setIsPaused] = useState(false);
  const [selectedPost, setSelectedPost] = useState(null);
  const [brokenImages, setBrokenImages] = useState({});

  const applySpotlightItems = useCallback((fetched) => {
    setItems(fetched);
    setNowMs(Date.now());
  }, []);

  useEffect(() => {
    let mounted = true;
    fetchSpotlightItemsShared(false).then((fetched) => {
      if (mounted) applySpotlightItems(fetched);
    });
    const refreshId = setInterval(() => {
      fetchSpotlightItemsShared(true).then((fetched) => {
        if (mounted) applySpotlightItems(fetched);
      });
    }, REFRESH_INTERVAL_MS);
    const onSpotlightRefresh = () => {
      fetchSpotlightItemsShared(true).then((fetched) => {
        if (mounted) applySpotlightItems(fetched);
      });
    };
    window.addEventListener('spotlight:refresh', onSpotlightRefresh);
    return () => {
      mounted = false;
      clearInterval(refreshId);
      window.removeEventListener('spotlight:refresh', onSpotlightRefresh);
    };
  }, [applySpotlightItems]);

  const activeItems = useMemo(
    () => items.filter((item) => isItemCurrentlyActive(item, nowMs)),
    [items, nowMs]
  );

  // Exact expiration timer: immediately expire items at their expires_at timestamp
  useEffect(() => {
    const nextExpiryMs = activeItems.reduce((earliest, item) => {
      if (!item?.expires_at) return earliest;
      const ms = new Date(item.expires_at).getTime();
      if (Number.isNaN(ms) || ms <= nowMs) return earliest;
      return earliest === null ? ms : Math.min(earliest, ms);
    }, null);

    if (nextExpiryMs === null) return undefined;
    const delay = Math.min(Math.max(nextExpiryMs - nowMs + 50, 50), 2147483647);
    const expiryTimer = setTimeout(() => {
      setNowMs(Date.now());
      fetchSpotlightItemsShared(true).then((fetched) => {
        applySpotlightItems(fetched);
      });
    }, delay);
    return () => clearTimeout(expiryTimer);
  }, [activeItems, nowMs, applySpotlightItems]);

  // 5-second auto rotation & expiration tick
  useEffect(() => {
    if (activeItems.length === 0) return undefined;
    const timer = setInterval(() => {
      setNowMs(Date.now());
      if (!isPaused && !selectedPost && activeItems.length > 1) {
        setCurrentIndex((prev) => (prev + 1) % activeItems.length);
      }
    }, ROTATION_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [activeItems.length, isPaused, selectedPost]);

  const handleNavigateToPage = useCallback((pageId) => {
    setSelectedPost(null);
    if (role === 'admin') {
      navigate(`/admin/page/${pageId}`);
      return;
    }
    navigate(`/${role === 'staff' ? 'staff' : 'student'}/page/${pageId}`);
  }, [navigate, role]);

  // Dynamically collapse when there are no active University-Wide items (except Admin desktop rail, which shows an empty-state card)
  if (activeItems.length === 0) {
    if (role === 'admin' && variant === 'desktop') {
      return (
        <>
          <section className="uw-spotlight-card" aria-label="University-Wide Announcements and Events Spotlight">
            <div className="uw-spotlight-header">
              <div className="uw-spotlight-heading">
                <span className="uw-spotlight-dot" aria-hidden="true"></span>
                <span>Crimson Spotlight</span>
              </div>
              <span className="uw-spotlight-counter">0 Active</span>
            </div>
            <div style={{ padding: '1rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.55rem' }}>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b', lineHeight: 1.45 }}>
                No active spotlight posts right now.
              </p>
              {onCreateSpotlight && (
                <button
                  type="button"
                  onClick={onCreateSpotlight}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.42rem 0.85rem',
                    borderRadius: '9999px',
                    border: '1px solid #fecdd3',
                    backgroundColor: '#fff1f2',
                    color: '#881337',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  <i className="fa-solid fa-plus" style={{ fontSize: '0.7rem' }}></i>
                  <span>Post to Spotlight</span>
                </button>
              )}
            </div>
          </section>
          {selectedPost && (
            <SpotlightDetailModal
              key={selectedPost.id}
              item={selectedPost}
              onClose={() => setSelectedPost(null)}
              onNavigateToPage={handleNavigateToPage}
            />
          )}
        </>
      );
    }

    return selectedPost ? (
      <SpotlightDetailModal
        key={selectedPost.id}
        item={selectedPost}
        onClose={() => setSelectedPost(null)}
        onNavigateToPage={handleNavigateToPage}
      />
    ) : null;
  }

  const safeIndex = currentIndex % activeItems.length;
  const trackStyle = {
    transform: `translateX(-${safeIndex * 100}%)`,
  };

  const handlePrev = (e) => {
    e.stopPropagation();
    setCurrentIndex((prev) => (prev - 1 + activeItems.length) % activeItems.length);
  };

  const handleNext = (e) => {
    e.stopPropagation();
    setCurrentIndex((prev) => (prev + 1) % activeItems.length);
  };

  if (variant === 'mobile') {
    return (
      <>
        <div
          className="uw-spotlight-mobile"
          aria-label="University-Wide Announcements and Events Spotlight"
        >
          <div className="uw-mobile-viewport">
            <div className="uw-spotlight-track" style={trackStyle}>
              {activeItems.map((slideItem, idx) => {
                const slideHasPhoto = Boolean(slideItem.image_url) && !brokenImages[slideItem.id];
                return (
                  <div
                    key={slideItem.id || idx}
                    className="uw-mobile-slide"
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedPost(slideItem)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedPost(slideItem);
                      }
                    }}
                    aria-label={`University-wide spotlight: ${slideItem.title}`}
                  >
                    <div className={`uw-mobile-thumb ${slideHasPhoto ? '' : 'is-logo'}`}>
                      <img
                        src={slideHasPhoto ? slideItem.image_url : logo}
                        alt={slideHasPhoto ? slideItem.title : 'WMSU Logo'}
                        onError={() => setBrokenImages((prev) => ({ ...prev, [slideItem.id]: true }))}
                      />
                    </div>

                    <div className="uw-mobile-info">
                      <div className="uw-mobile-top-row">
                        <span className="uw-mobile-badge">
                          <span className="uw-spotlight-dot" aria-hidden="true"></span>
                          Crimson Spotlight
                        </span>
                      </div>
                      <h4 className="uw-mobile-title">{slideItem.title}</h4>
                      <div className="uw-mobile-sub">
                        <span className="uw-mobile-page">{slideItem.page_name || 'University Office'}</span>
                        <span className="uw-spotlight-cta">
                          View
                          <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" style={{ fontSize: '0.62rem' }}></i>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {activeItems.length > 1 && (
            <div className="uw-mobile-controls" onClick={(e) => e.stopPropagation()}>
              <span className="uw-spotlight-counter">
                {safeIndex + 1} / {activeItems.length}
              </span>
              <div className="uw-mobile-arrow-row">
                <button type="button" className="uw-mobile-arrow-btn" onClick={handlePrev} aria-label="Previous spotlight item">
                  <i className="fa-solid fa-chevron-left"></i>
                </button>
                <button type="button" className="uw-mobile-arrow-btn" onClick={handleNext} aria-label="Next spotlight item">
                  <i className="fa-solid fa-chevron-right"></i>
                </button>
              </div>
            </div>
          )}
        </div>

        <SpotlightDetailModal
          key={selectedPost?.id || 'mobile-modal'}
          item={selectedPost}
          onClose={() => setSelectedPost(null)}
          onNavigateToPage={handleNavigateToPage}
        />
      </>
    );
  }

  return (
    <>
      <section
        className="uw-spotlight-card"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        aria-label="University-Wide Announcements and Events Spotlight"
      >
        <div className="uw-spotlight-header">
          <div className="uw-spotlight-heading">
            <span className="uw-spotlight-dot" aria-hidden="true"></span>
            <span>Crimson Spotlight</span>
          </div>
          {activeItems.length > 1 && (
            <span className="uw-spotlight-counter">
              {safeIndex + 1} / {activeItems.length}
            </span>
          )}
        </div>

        <div className="uw-spotlight-viewport">
          <div className="uw-spotlight-track" style={trackStyle}>
            {activeItems.map((slideItem, idx) => {
              const slideHasPhoto = Boolean(slideItem.image_url) && !brokenImages[slideItem.id];
              return (
                <div
                  key={slideItem.id || idx}
                  className="uw-spotlight-slide"
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedPost(slideItem)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedPost(slideItem);
                    }
                  }}
                >
                  <div className="uw-spotlight-media">
                    {slideHasPhoto ? (
                      <img
                        src={slideItem.image_url}
                        alt={slideItem.title}
                        className="uw-spotlight-img"
                        onError={() => setBrokenImages((prev) => ({ ...prev, [slideItem.id]: true }))}
                      />
                    ) : (
                      <div className="uw-spotlight-logo-fallback">
                        <div className="uw-spotlight-logo-ring">
                          <img src={logo} alt="WMSU Official Logo" className="uw-spotlight-logo-img" />
                        </div>
                      </div>
                    )}

                    <div className="uw-spotlight-title-overlay">
                      <h4 className="uw-spotlight-overlay-title">{slideItem.title}</h4>
                    </div>
                  </div>

                  <div className="uw-spotlight-content">
                    <div className="uw-spotlight-meta">
                      <span className="uw-spotlight-page">{slideItem.page_name || 'University Office'}</span>
                      <span className="uw-spotlight-cta">
                        View
                        <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" style={{ fontSize: '0.65rem' }}></i>
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {activeItems.length > 1 && (
            <>
              <button type="button" className="uw-nav-arrow prev" onClick={handlePrev} aria-label="Previous spotlight item">
                <i className="fa-solid fa-chevron-left"></i>
              </button>
              <button type="button" className="uw-nav-arrow next" onClick={handleNext} aria-label="Next spotlight item">
                <i className="fa-solid fa-chevron-right"></i>
              </button>
            </>
          )}
        </div>

        {activeItems.length > 1 && (
          <div className="uw-spotlight-footer">
            <div className="uw-dots" role="tablist" aria-label="Spotlight slides">
              {activeItems.map((item, idx) => (
                <button
                  key={item.id || idx}
                  type="button"
                  className={`uw-dot ${idx === safeIndex ? 'active' : ''}`}
                  onClick={() => setCurrentIndex(idx)}
                  aria-label={`Show spotlight item ${idx + 1}: ${item.title}`}
                />
              ))}
            </div>
          </div>
        )}
      </section>

      <SpotlightDetailModal
        key={selectedPost?.id || 'desktop-modal'}
        item={selectedPost}
        onClose={() => setSelectedPost(null)}
        onNavigateToPage={handleNavigateToPage}
      />
    </>
  );
}
