import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import DashboardLayout from '../../assets/components/DashboardLayout';
import StaffDashboardLayout from '../../assets/components/StaffDashboardLayout';
import MyPageDashboardLayout from '../../assets/components/MyPageDashboardLayout';
import { PostPageAvatar } from '../../assets/components/PortalShellElements';

export default function Following({ role = 'student', embedded = false }) {
  const isMyPage = role === 'mypage';
  const Layout = isMyPage
    ? MyPageDashboardLayout
    : role === 'staff'
      ? StaffDashboardLayout
      : DashboardLayout;
  const pageBasePath = role === 'staff' || isMyPage ? '/staff/page' : '/student/page';
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(() =>
    searchParams.get('tab') === 'all' ? 'all' : 'following'
  ); // 'following' | 'all'

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'all' || tabParam === 'following') {
      setActiveTab(tabParam);
    }
  }, [searchParams]);
  const [searchQuery, setSearchQuery] = useState('');
  const [togglingPageId, setTogglingPageId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const fetchPages = async () => {
      try {
        const token = localStorage.getItem('token');
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await fetch('/api/approved-pages', { headers });
        const data = await res.json();
        if (res.ok && Array.isArray(data.pages)) {
          let resolvedPages = data.pages;
          const hasFollowState = resolvedPages.some((p) => typeof p.is_followed === 'boolean');

          if (!hasFollowState && resolvedPages.length > 0 && token) {
            const enriched = await Promise.all(
              resolvedPages.map(async (page) => {
                try {
                  const detailRes = await fetch(`/api/pages/${page.id}`, { headers });
                  if (!detailRes.ok) return page;
                  const detailData = await detailRes.json();
                  const detail = detailData.page || detailData;
                  return {
                    ...page,
                    is_followed: Boolean(detail.is_followed),
                    followers_count: detail.followers_count ?? page.followers_count ?? 0
                  };
                } catch {
                  return page;
                }
              })
            );
            resolvedPages = enriched;
          }

          setPages(resolvedPages);
        } else {
          setErrorMsg(data.message || 'Unable to load pages.');
        }
      } catch (err) {
        console.error('Error fetching approved pages:', err);
        setErrorMsg('Network error loading pages.');
      } finally {
        setLoading(false);
      }
    };

    fetchPages();
  }, []);

  const handleToggleFollow = async (pageId, currentFollowed) => {
    const token = localStorage.getItem('token');
    if (!token || togglingPageId === pageId) return;

    setTogglingPageId(pageId);
    setErrorMsg('');

    try {
      const method = currentFollowed ? 'DELETE' : 'POST';
      const res = await fetch(`/api/pages/${pageId}/follow`, {
        method,
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setPages((prev) =>
          prev.map((page) =>
            page.id === pageId
              ? {
                  ...page,
                  is_followed: data.is_followed ?? !currentFollowed,
                  followers_count:
                    typeof data.followers_count === 'number'
                      ? data.followers_count
                      : Math.max(0, (Number(page.followers_count) || 0) + (currentFollowed ? -1 : 1))
                }
              : page
          )
        );
      } else {
        setErrorMsg(data.message || 'Unable to update follow status.');
      }
    } catch (err) {
      console.error('Error toggling follow:', err);
      setErrorMsg('Network error updating follow status.');
    } finally {
      setTogglingPageId(null);
    }
  };

  const followedCount = useMemo(
    () => pages.filter((p) => !!p.is_followed).length,
    [pages]
  );

  const visiblePages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pages.filter((page) => {
      if (activeTab === 'following' && !page.is_followed) return false;
      if (!q) return true;
      return (
        String(page.name || '').toLowerCase().includes(q) ||
        String(page.code || '').toLowerCase().includes(q) ||
        String(page.description || '').toLowerCase().includes(q)
      );
    });
  }, [pages, activeTab, searchQuery]);

  const content = (
    <main
      className={embedded ? '' : 'lg-col-6'}
      style={{
        flexShrink: 0,
        overflow: 'visible',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
        paddingBottom: embedded ? '0.5rem' : '2.5rem',
        width: embedded ? '100%' : undefined
      }}
    >
        {/* Facebook-style Pages Header Card */}
        <section
          className="card"
          style={{
            padding: '1.1rem 1.35rem 1rem',
            borderRadius: '16px',
            border: '1px solid rgba(15, 23, 42, 0.08)',
            boxShadow: '0 1px 4px rgba(15, 23, 42, 0.05)',
            backgroundColor: '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.85rem',
          }}
        >
          {/* Row 1: Title */}
          <div>
            <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.025em', lineHeight: 1.2 }}>
              Department Pages
            </h2>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: '#64748b' }}>
              Follow official WMSU departments and student organizations.
            </p>
          </div>

          {/* Row 2: Pill Tabs (Left) + Search (Right) */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap',
              paddingTop: '0.75rem',
              borderTop: '1px solid #f1f5f9',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }} role="tablist" aria-label="Page filter tabs">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'following'}
                onClick={() => setActiveTab('following')}
                style={{
                  padding: '0.42rem 0.9rem',
                  borderRadius: '9999px',
                  border: activeTab === 'following' ? '1px solid #fecdd3' : '1px solid transparent',
                  backgroundColor: activeTab === 'following' ? '#fff1f2' : '#f1f5f9',
                  fontSize: '0.8125rem',
                  fontWeight: 700,
                  color: activeTab === 'following' ? '#881337' : '#475569',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>Following</span>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    padding: '0.08rem 0.45rem',
                    borderRadius: '9999px',
                    backgroundColor: activeTab === 'following' ? '#881337' : '#e2e8f0',
                    color: activeTab === 'following' ? '#ffffff' : '#475569',
                  }}
                >
                  {followedCount}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'all'}
                onClick={() => setActiveTab('all')}
                style={{
                  padding: '0.42rem 0.9rem',
                  borderRadius: '9999px',
                  border: activeTab === 'all' ? '1px solid #fecdd3' : '1px solid transparent',
                  backgroundColor: activeTab === 'all' ? '#fff1f2' : '#f1f5f9',
                  fontSize: '0.8125rem',
                  fontWeight: 700,
                  color: activeTab === 'all' ? '#881337' : '#475569',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  transition: 'all 0.15s ease'
                }}
              >
                <span>Discover Pages</span>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    padding: '0.08rem 0.45rem',
                    borderRadius: '9999px',
                    backgroundColor: activeTab === 'all' ? '#881337' : '#e2e8f0',
                    color: activeTab === 'all' ? '#ffffff' : '#475569',
                  }}
                >
                  {pages.length}
                </span>
              </button>
            </div>

            <div style={{ position: 'relative', flex: '1 1 190px', maxWidth: '240px' }}>
              <i
                className="fa-solid fa-magnifying-glass"
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: '0.8rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#64748b',
                  fontSize: '0.78rem',
                  pointerEvents: 'none'
                }}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search pages..."
                aria-label="Search campus pages"
                style={{
                  width: '100%',
                  height: '36px',
                  padding: searchQuery ? '0 2rem 0 2.15rem' : '0 0.85rem 0 2.15rem',
                  borderRadius: '9999px',
                  border: '1px solid #e2e8f0',
                  backgroundColor: '#f1f5f9',
                  fontSize: '0.8125rem',
                  color: '#0f172a',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear filter"
                  style={{
                    position: 'absolute',
                    right: '0.4rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: '22px',
                    height: '22px',
                    borderRadius: '50%',
                    border: 'none',
                    background: '#e2e8f0',
                    color: '#475569',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    fontSize: '0.7rem',
                  }}
                >
                  <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                </button>
              )}
            </div>
          </div>
        </section>

        {errorMsg && (
          <div
            role="alert"
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '12px',
              backgroundColor: '#fff1f2',
              border: '1px solid #fecdd3',
              color: '#9f1239',
              fontSize: '0.825rem',
              fontWeight: 600,
            }}
          >
            <i className="fa-solid fa-circle-exclamation" style={{ marginRight: '0.45rem' }} aria-hidden="true"></i>
            {errorMsg}
          </div>
        )}

        {/* Content Area */}
        {loading ? (
          <div
            className="card"
            style={{
              padding: '3rem 1.5rem',
              borderRadius: '16px',
              textAlign: 'center',
              color: '#64748b',
              fontSize: '0.875rem',
              border: '1px solid rgba(15, 23, 42, 0.08)',
            }}
          >
            <i className="fa-solid fa-circle-notch fa-spin" style={{ color: '#881337', fontSize: '1.25rem', marginBottom: '0.5rem', display: 'block' }}></i>
            Loading campus pages...
          </div>
        ) : visiblePages.length === 0 ? (
          <div
            className="card"
            style={{
              padding: '3.25rem 1.5rem',
              borderRadius: '16px',
              textAlign: 'center',
              backgroundColor: '#ffffff',
              border: '1px solid rgba(15, 23, 42, 0.08)',
              boxShadow: '0 1px 4px rgba(15, 23, 42, 0.05)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                backgroundColor: '#fff1f2',
                border: '1px solid #fecdd3',
                color: '#881337',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.35rem',
                marginBottom: '0.9rem',
              }}
              aria-hidden="true"
            >
              <i className={activeTab === 'following' && !searchQuery.trim() ? 'fa-solid fa-building-columns' : 'fa-solid fa-magnifying-glass'}></i>
            </div>
            <h3 style={{ margin: 0, fontWeight: 800, fontSize: '1.05rem', color: '#0f172a' }}>
              {activeTab === 'following' && !searchQuery.trim()
                ? "You aren't following any pages yet"
                : 'No matching pages found'}
            </h3>
            <p style={{ margin: '0.35rem 0 1.25rem', fontSize: '0.84rem', color: '#64748b', maxWidth: '380px', lineHeight: 1.5 }}>
              {activeTab === 'following' && !searchQuery.trim()
                ? 'Follow official WMSU departments and student organizations to stay updated with their latest announcements and events.'
                : 'Try searching with a different page name or abbreviation.'}
            </p>
            {activeTab === 'following' && !searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                style={{
                  padding: '0.55rem 1.25rem',
                  borderRadius: '0.55rem',
                  border: 'none',
                  background: 'linear-gradient(135deg, #9f1239 0%, #7B0D1E 100%)',
                  color: '#ffffff',
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  boxShadow: '0 4px 10px rgba(123, 13, 30, 0.22)',
                }}
              >
                <i className="fa-solid fa-compass" aria-hidden="true"></i>
                <span>Discover Pages</span>
              </button>
            )}
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: '0.85rem',
            }}
          >
            {visiblePages.map((page) => {
              const isFollowed = !!page.is_followed;
              const isBusy = togglingPageId === page.id;
              const followerCount = Number(page.followers_count) || 0;

              return (
                <article
                  key={page.id}
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '14px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                  }}
                >
                  {/* Mini Cover Banner */}
                  <div
                    onClick={() => navigate(`${pageBasePath}/${page.id}`)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigate(`${pageBasePath}/${page.id}`);
                      }
                    }}
                    style={{
                      height: '72px',
                      background: 'linear-gradient(135deg, #7B0D1E 0%, #9f1239 60%, #4c0519 100%)',
                      position: 'relative',
                      cursor: 'pointer',
                      overflow: 'hidden',
                    }}
                  >
                    {page.cover_url ? (
                      <img src={page.cover_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          background: 'radial-gradient(circle at 85% 25%, rgba(255,255,255,0.16) 0%, transparent 60%)',
                        }}
                      />
                    )}
                  </div>

                  {/* Card Body */}
                  <div style={{ padding: '0 1rem 1rem', display: 'flex', flexDirection: 'column', flex: 1 }}>
                    {/* Overlapping Avatar */}
                    <div
                      onClick={() => navigate(`${pageBasePath}/${page.id}`)}
                      style={{
                        marginTop: '-26px',
                        marginBottom: '0.6rem',
                        width: 'fit-content',
                        borderRadius: '50%',
                        padding: '3px',
                        backgroundColor: '#ffffff',
                        boxShadow: '0 2px 8px rgba(15, 23, 42, 0.12)',
                        cursor: 'pointer',
                        position: 'relative',
                        zIndex: 2,
                      }}
                    >
                      <PostPageAvatar
                        avatarUrl={page.avatar_url}
                        label={page.name}
                        fallbackCode={page.code}
                        size="3.15rem"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate(`${pageBasePath}/${page.id}`)}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        textAlign: 'left',
                        cursor: 'pointer',
                        fontWeight: 800,
                        fontSize: '0.95rem',
                        color: '#0f172a',
                        lineHeight: 1.3,
                      }}
                    >
                      {page.name}
                    </button>

                    <div style={{ marginTop: '0.25rem', fontSize: '0.76rem', color: '#64748b', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <i className="fa-solid fa-users" style={{ fontSize: '0.7rem', color: '#881337' }} aria-hidden="true"></i>
                      <span>{followerCount} {followerCount === 1 ? 'follower' : 'followers'}</span>
                    </div>

                    {page.description && (
                      <p
                        style={{
                          margin: '0.45rem 0 0',
                          fontSize: '0.78rem',
                          color: '#64748b',
                          lineHeight: 1.45,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {page.description}
                      </p>
                    )}

                    {/* Action Buttons */}
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: 'auto', paddingTop: '0.9rem' }}>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleFollow(page.id, isFollowed)}
                        title={isFollowed ? 'Click to unfollow' : 'Click to follow'}
                        style={{
                          flex: 1,
                          padding: '0.48rem 0.75rem',
                          borderRadius: '0.5rem',
                          border: isFollowed ? '1px solid #cbd5e1' : 'none',
                          background: isFollowed
                            ? '#f1f5f9'
                            : 'linear-gradient(135deg, #9f1239 0%, #7B0D1E 100%)',
                          color: isFollowed ? '#334155' : '#ffffff',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          cursor: isBusy ? 'wait' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.35rem',
                        }}
                      >
                        <i className={`fa-solid ${isBusy ? 'fa-spinner fa-spin' : isFollowed ? 'fa-check' : 'fa-plus'}`} aria-hidden="true"></i>
                        <span>{isBusy ? 'Updating...' : isFollowed ? 'Following' : 'Follow'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigate(`${pageBasePath}/${page.id}`)}
                        style={{
                          padding: '0.48rem 0.8rem',
                          borderRadius: '0.5rem',
                          border: '1px solid #e2e8f0',
                          backgroundColor: '#f8fafc',
                          color: '#334155',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        View
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
    </main>
  );

  if (embedded) return content;

  return (
    <Layout {...(isMyPage ? { activeTab: 'following' } : { activePage: 'following' })}>
      {content}
    </Layout>
  );
}
