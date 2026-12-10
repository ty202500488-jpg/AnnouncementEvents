import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import DashboardLayout from '../../assets/components/DashboardLayout';
import {
  PostPageAvatar,
  PostAudienceBadge,
  PostOwnerActionMenu,
  ExpandablePostText,
  PortalFeedPostCard,
  PostEditDeleteModals,
  updatePostRequest,
  deletePostRequest,
} from '../../assets/components/PortalShellElements';
import { getHighlightedCardProps, useHighlightedPost } from '../../utils/notificationUtils';
import { formatPostTimestamp } from '../../utils/dateUtils';
import '../styles/StudentDashboard.css';

export default function Announcements() {
  const navigate = useNavigate();
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeMenuKey, setActiveMenuKey] = useState(null);
  const [editingPost, setEditingPost] = useState(null);
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [submittingPost, setSubmittingPost] = useState(false);
  const [deletingPost, setDeletingPost] = useState(null);
  const highlightedPostId = useHighlightedPost(!loading && announcements.length > 0);
  const token = localStorage.getItem('token');

  const handleOpenEditPost = (item) => {
    setEditingPost(item);
    setPostTitle(item.title || '');
    setPostContent(item.content || item.description || '');
    setActiveMenuKey(null);
  };

  const handleSavePostEdit = async (e) => {
    e.preventDefault();
    if (!editingPost) return;
    setSubmittingPost(true);
    try {
      const result = await updatePostRequest(editingPost, { title: postTitle, content: postContent });
      if (result.ok) {
        setAnnouncements((prev) =>
          prev.map((p) =>
            (p.id || p.post_id) === result.id
              ? { ...p, title: postTitle, content: postContent, description: postContent }
              : p
          )
        );
        setEditingPost(null);
      } else {
        alert(result.message || 'Failed to update post.');
      }
    } catch {
      alert('Network error while updating post.');
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleDeletePost = async () => {
    if (!deletingPost) return;
    try {
      const result = await deletePostRequest(deletingPost);
      if (result.ok) {
        setAnnouncements((prev) => prev.filter((p) => (p.id || p.post_id) !== result.id));
      } else {
        alert(result.message || 'Failed to delete post.');
      }
    } catch {
      alert('Network error while deleting post.');
    } finally {
      setDeletingPost(null);
    }
  };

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
        console.error('Failed to fetch announcements:', err);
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
    <DashboardLayout activePage="announcements">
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
              const deptName = item.department_name || item.page_name || 'University Notice';
              const avatarText = item.department_code || deptName.split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();
              const isFollowed = !!item.is_followed;
              const postDate = formatPostTimestamp(item.created_at);
              const postImage = item.image_url || item.image || null;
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
                  onAuthorClick={item.page_id ? () => navigate(`/student/page/${item.page_id}`) : null}
                  canFollow={Boolean(item.page_id)}
                  isFollowed={isFollowed}
                  onToggleFollow={item.page_id ? () => handleToggleFollow(item.page_id, isFollowed) : null}
                  headerRightExtra={
                    item.is_owner ? (
                      <PostOwnerActionMenu
                        isOpen={activeMenuKey === (item.id || item.post_id || index)}
                        onToggle={() => {
                          const key = item.id || item.post_id || index;
                          setActiveMenuKey((prev) => (prev === key ? null : key));
                        }}
                        onEdit={() => handleOpenEditPost(item)}
                        onDelete={() => {
                          setDeletingPost(item);
                          setActiveMenuKey(null);
                        }}
                      />
                    ) : null
                  }
                />
              );
            })}
          </div>
        )}
      </main>
      <PostEditDeleteModals
        editingPost={editingPost}
        postTitle={postTitle}
        postContent={postContent}
        onChangeTitle={setPostTitle}
        onChangeContent={setPostContent}
        onCloseEdit={() => setEditingPost(null)}
        onSubmitEdit={handleSavePostEdit}
        submitting={submittingPost}
        deletingPost={deletingPost}
        onCloseDelete={() => setDeletingPost(null)}
        onConfirmDelete={handleDeletePost}
      />
    </DashboardLayout>
  );
}