import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../assets/components/DashboardLayout';
import StaffDashboardLayout from '../../assets/components/StaffDashboardLayout';
import MyPageDashboardLayout from '../../assets/components/MyPageDashboardLayout';
import { PostPageAvatar } from '../../assets/components/PortalShellElements';

export default function Following({ role = 'student' }) {
  const isMyPage = role === 'mypage';
  const Layout = isMyPage
    ? MyPageDashboardLayout
    : role === 'staff'
      ? StaffDashboardLayout
      : DashboardLayout;
  const pageBasePath = role === 'staff' || isMyPage ? '/staff/page' : '/student/page';
  const navigate = useNavigate();
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('following'); // 'following' | 'all'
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

  return (
    <Layout {...(isMyPage ? { activeTab: 'following' } : { activePage: 'following' })}>
      <main
        className="lg-col-6 no-scrollbar"
        style={{
          overflowY: 'auto',
          maxHeight: '100%',
          minHeight: 0,
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          paddingBottom: '2rem'
        }}
      >
        <section className="card" style={{ padding: 0, borderRadius: '14px', overflow: 'hidden' }}>
          {/* Controls */}
          <div style={{ padding: '0.75rem 1.35rem 0' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                gap: '1rem',
                flexWrap: 'wrap',
                borderBottom: '1px solid #e2e8f0'
              }}
            >
              <div style={{ display: 'flex', gap: '1.5rem' }} role="tablist" aria-label="Page filter tabs">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'following'}
                  onClick={() => setActiveTab('following')}
                  style={{
                    padding: '0.5rem 0.1rem 0.7rem',
                    border: 'none',
                    borderBottom: activeTab === 'following' ? '2.5px solid #881337' : '2.5px solid transparent',
                    marginBottom: '-1px',
                    background: 'transparent',
                    fontSize: '0.875rem',
                    fontWeight: activeTab === 'following' ? 700 : 600,
                    color: activeTab === 'following' ? '#0f172a' : '#64748b',
                    cursor: 'pointer',
                    transition: 'color 0.15s ease, border-color 0.15s ease'
                  }}
                >
                  Following ({followedCount})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'all'}
                  onClick={() => setActiveTab('all')}
                  style={{
                    padding: '0.5rem 0.1rem 0.7rem',
                    border: 'none',
                    borderBottom: activeTab === 'all' ? '2.5px solid #881337' : '2.5px solid transparent',
                    marginBottom: '-1px',
                    background: 'transparent',
                    fontSize: '0.875rem',
                    fontWeight: activeTab === 'all' ? 700 : 600,
                    color: activeTab === 'all' ? '#0f172a' : '#64748b',
                    cursor: 'pointer',
                    transition: 'color 0.15s ease, border-color 0.15s ease'
                  }}
                >
                  All Pages ({pages.length})
                </button>
              </div>

              <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: '250px', marginBottom: '0.5rem' }}>
                <i
                  className="fa-solid fa-magnifying-glass"
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: '0.75rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: '#94a3b8',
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
                    height: '34px',
                    padding: searchQuery ? '0 2rem 0 2.05rem' : '0 0.75rem 0 2.05rem',
                    borderRadius: '9999px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#f8fafc',
                    fontSize: '0.8rem',
                    color: '#0f172a',
                    outline: 'none'
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear filter"
                    style={{
                      position: 'absolute',
                      right: '0.45rem',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      border: 'none',
                      background: 'transparent',
                      color: '#64748b',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer'
                    }}
                  >
                    <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                  </button>
                )}
              </div>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              style={{
                margin: '0.85rem 1.35rem 0',
                padding: '0.6rem 0.85rem',
                borderRadius: '8px',
                backgroundColor: '#fff1f2',
                border: '1px solid #fecdd3',
                color: '#9f1239',
                fontSize: '0.8rem'
              }}
            >
              {errorMsg}
            </div>
          )}

          {/* Unified List */}
          {loading ? (
            <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--slate-500)', fontSize: '0.875rem' }}>
              Loading campus pages...
            </div>
          ) : visiblePages.length === 0 ? (
            <div style={{ padding: '2.75rem 1.5rem', textAlign: 'center', color: 'var(--slate-600)' }}>
              <p style={{ margin: 0, fontWeight: 600, fontSize: '0.92rem', color: '#0f172a' }}>
                {activeTab === 'following' && !searchQuery.trim()
                  ? 'You are not following any pages yet'
                  : 'No matching pages found'}
              </p>
              <p style={{ margin: '0.3rem 0 1rem', fontSize: '0.8rem', color: '#64748b' }}>
                {activeTab === 'following' && !searchQuery.trim()
                  ? 'Browse all campus pages to follow departments and organizations.'
                  : 'Try adjusting your search term.'}
              </p>
              {activeTab === 'following' && !searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => setActiveTab('all')}
                  style={{
                    padding: '0.45rem 1.05rem',
                    borderRadius: '9999px',
                    border: 'none',
                    backgroundColor: '#881337',
                    color: '#ffffff',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Browse All Pages
                </button>
              )}
            </div>
          ) : (
            <div>
              {visiblePages.map((page, idx) => {
                const isFollowed = !!page.is_followed;
                const isBusy = togglingPageId === page.id;
                const followerCount = Number(page.followers_count) || 0;

                return (
                  <div
                    key={page.id}
                    style={{
                      padding: '1rem 1.35rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '1rem',
                      borderTop: idx === 0 ? 'none' : '1px solid #f1f5f9',
                      transition: 'background-color 0.15s ease'
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#f8fafc'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`${pageBasePath}/${page.id}`)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.9rem',
                        minWidth: 0,
                        flex: 1,
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        textAlign: 'left',
                        cursor: 'pointer'
                      }}
                    >
                      <PostPageAvatar
                        avatarUrl={page.avatar_url}
                        label={page.name}
                        fallbackCode={page.code}
                        size="2.75rem"
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.92rem', color: '#0f172a', lineHeight: 1.3 }}>
                          {page.name}
                        </div>
                        {page.description && (
                          <div
                            style={{
                              marginTop: '0.15rem',
                              fontSize: '0.78rem',
                              color: '#64748b',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            {page.description}
                          </div>
                        )}
                        <div style={{ marginTop: '0.2rem', fontSize: '0.72rem', color: '#94a3b8', fontWeight: 500 }}>
                          {followerCount} {followerCount === 1 ? 'follower' : 'followers'}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleFollow(page.id, isFollowed)}
                      title={isFollowed ? 'Click to unfollow' : 'Click to follow'}
                      style={{
                        padding: '0.42rem 0.95rem',
                        borderRadius: '9999px',
                        border: isFollowed ? '1px solid #cbd5e1' : '1px solid #881337',
                        backgroundColor: isFollowed ? '#f8fafc' : '#881337',
                        color: isFollowed ? '#334155' : '#ffffff',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        cursor: isBusy ? 'wait' : 'pointer',
                        flexShrink: 0,
                        minWidth: '90px'
                      }}
                    >
                      {isBusy ? 'Updating...' : isFollowed ? 'Following' : 'Follow'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </Layout>
  );
}
