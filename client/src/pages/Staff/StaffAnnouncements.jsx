import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import StaffDashboardLayout from '../../assets/components/StaffDashboardLayout';
import { PortalFeedPostCard } from '../../assets/components/PortalShellElements';
import { getHighlightedCardProps, useHighlightedPost } from '../../utils/notificationUtils';
import '../styles/StaffDashboard.css';

export default function StaffAnnouncements() {
  const navigate = useNavigate();
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const highlightedPostId = useHighlightedPost(!loading && announcements.length > 0);
  const token = localStorage.getItem('token');

  useEffect(() => {
    const fetchAnnouncements = async () => {
      try {
        const response = await fetch('/users/dashboard-data', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          }
        });
        const data = await response.json();
        if (response.ok && data.announcements) {
          setAnnouncements(data.announcements);
        }
      } catch (err) {
        console.error('Failed to fetch staff announcements:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchAnnouncements();
  }, [token]);

  const handleToggleFollow = async (pageId, currentFollowState) => {
    if (!pageId || !token) return;
    const method = currentFollowState ? 'DELETE' : 'POST';
    try {
      const response = await fetch(`/api/pages/${pageId}/follow`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      if (response.ok) {
        setAnnouncements(prev =>
          prev.map(item =>
            item.page_id === pageId ? { ...item, is_followed: !currentFollowState } : item
          )
        );
      }
    } catch (err) {
      console.error('Failed to update follow status:', err);
    }
  };

  const [searchParams] = useSearchParams();
  const feedScope = searchParams.get('scope') === 'following' ? 'following' : 'all';
  const filteredAnnouncements =
    feedScope === 'following'
      ? announcements.filter((item) => Boolean(item.is_followed))
      : announcements;

  return (
    <StaffDashboardLayout activePage="announcements">
      <main 
        className="lg-col-6 hide-scrollbar" 
        style={{ 
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
          paddingBottom: '2rem'
        }}
      >
        <style>{`
          .hide-scrollbar::-webkit-scrollbar {
            display: none;
          }
        `}</style>

        {loading ? (
          <div style={{ textAlign: 'center', color: 'var(--slate-500)', padding: '2rem 1rem' }}>
            <i className="fa-solid fa-circle-notch fa-spin" style={{ fontSize: '1.25rem', marginBottom: '0.5rem', color: '#8c1030' }}></i>
            <p style={{ fontSize: '0.875rem' }}>Loading announcements...</p>
          </div>
        ) : filteredAnnouncements.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--slate-500)', backgroundColor: '#ffffff', borderRadius: '0.625rem', border: '1px solid var(--slate-200)' }}>
            <i className="fa-solid fa-bullhorn" style={{ fontSize: '2.25rem', marginBottom: '0.625rem', color: 'var(--slate-300)' }}></i>
            <p style={{ fontSize: '0.875rem', fontWeight: 500 }}>
              {feedScope === 'following'
                ? 'No announcements from followed pages yet.'
                : 'No campus announcements available yet.'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {filteredAnnouncements.map((item, index) => {
              const deptName = item.department_name || item.page_name || 'Staff Department Office';
              const isFollowed = !!item.is_followed;
              const { domId, highlightStyle } = getHighlightedCardProps(item, highlightedPostId);

              return (
                <PortalFeedPostCard
                  key={item.id || index}
                  domId={domId}
                  highlightStyle={highlightStyle}
                  item={item}
                  isEvent={false}
                  deptName={deptName}
                  fallbackCode={item.code || item.department_code}
                  onAuthorClick={item.page_id ? () => navigate(`/staff/page/${item.page_id}`) : null}
                  canFollow={Boolean(item.page_id)}
                  isFollowed={isFollowed}
                  onToggleFollow={item.page_id ? () => handleToggleFollow(item.page_id, isFollowed) : null}
                />
              );
            })}
          </div>
        )}
      </main>
    </StaffDashboardLayout>
  );
}