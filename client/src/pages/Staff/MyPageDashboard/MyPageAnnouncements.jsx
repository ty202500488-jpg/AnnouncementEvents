import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import MyPageDashboardLayout from '../../../assets/components/MyPageDashboardLayout';
import {
  PostPageAvatar,
  PostAudienceBadge,
  PostOwnerActionMenu,
  PinReplaceConfirmModal,
  PortalToast,
  ExpandablePostText,
  PortalFeedPostCard,
  PostEditDeleteModals,
  PostApprovalNotice,
  updatePostRequest,
  deletePostRequest,
  isPostPinEligible,
  pinPagePostRequest,
  unpinPagePostRequest,
  normalizeEditableAudience,
} from '../../../assets/components/PortalShellElements';
import { formatPostTimestamp } from '../../../utils/dateUtils';
import '../../styles/MyPageDashboard.css';

export default function MyPageAnnouncements() {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeMenuKey, setActiveMenuKey] = useState(null);
  const [editingPost, setEditingPost] = useState(null);
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postAudience, setPostAudience] = useState('All Campus');
  const [submittingPost, setSubmittingPost] = useState(false);
  const [deletingPost, setDeletingPost] = useState(null);
  const [filter] = useState('all');
  const [myPageId, setMyPageId] = useState(null);
  const [pageDepartmentId, setPageDepartmentId] = useState(null);
  const [pageCollegeCode, setPageCollegeCode] = useState('');
  const [currentPinnedPost, setCurrentPinnedPost] = useState(null);
  const [pinLoadingId, setPinLoadingId] = useState(null);
  const [pendingPinTarget, setPendingPinTarget] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const showToast = (title, message, type = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ title, message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  };

  const executePinPost = async (item) => {
    if (!myPageId || !item) return;
    const targetId = item.announcement_id || item.id || item.post_id;
    setPinLoadingId(targetId);
    try {
      const res = await pinPagePostRequest(myPageId, targetId, 'announcement');
      if (res.ok) {
        setCurrentPinnedPost({ ...item, id: targetId, post_id: targetId, is_pinned: true });
        setAnnouncements((prev) =>
          prev.map((p) => ({
            ...p,
            is_pinned: Number(p.announcement_id || p.id || p.post_id) === Number(targetId),
          }))
        );
        showToast(
          res.replacedPrevious ? 'Pinned Post Replaced' : 'Post Pinned',
          res.message || 'Announcement pinned to your page profile.',
          'success'
        );
      } else {
        showToast('Pin Failed', res.message || 'Unable to pin announcement.', 'error');
      }
    } catch {
      showToast('Network Error', 'Network error while pinning announcement.', 'error');
    } finally {
      setPinLoadingId(null);
      setPendingPinTarget(null);
      setActiveMenuKey(null);
    }
  };

  const handleRequestPinPost = (item) => {
    setActiveMenuKey(null);
    const targetId = item.announcement_id || item.id || item.post_id;
    const currentId = currentPinnedPost ? (currentPinnedPost.id || currentPinnedPost.post_id) : null;
    if (currentPinnedPost && Number(currentId) !== Number(targetId)) {
      setPendingPinTarget(item);
      return;
    }
    executePinPost(item);
  };

  const handleUnpinPost = async (item) => {
    if (!myPageId || !item) return;
    const targetId = item.announcement_id || item.id || item.post_id;
    setPinLoadingId(targetId);
    setActiveMenuKey(null);
    try {
      const res = await unpinPagePostRequest(myPageId, targetId);
      if (res.ok) {
        setCurrentPinnedPost(null);
        setAnnouncements((prev) => prev.map((p) => ({ ...p, is_pinned: false })));
        showToast('Post Unpinned', res.message || 'Announcement unpinned.', 'success');
      } else {
        showToast('Unpin Failed', res.message || 'Unable to unpin announcement.', 'error');
      }
    } catch {
      showToast('Network Error', 'Network error while unpinning announcement.', 'error');
    } finally {
      setPinLoadingId(null);
    }
  };

  const handleOpenEditPost = (item) => {
    setEditingPost(item);
    setPostTitle(item.title || '');
    setPostContent(item.content || item.description || '');
    setPostAudience(normalizeEditableAudience(item.audience));
    setActiveMenuKey(null);
  };

  const handleSavePostEdit = async (e) => {
    e.preventDefault();
    if (!editingPost) return;
    setSubmittingPost(true);
    try {
      const result = await updatePostRequest(editingPost, {
        title: postTitle,
        content: postContent,
        audience: postAudience,
      });
      if (result.ok) {
        const updatedRow = result.data?.announcement || result.data?.event || {};
        setAnnouncements((prev) =>
          prev.map((p) =>
            (p.id || p.post_id) === result.id
              ? {
                  ...p,
                  title: postTitle,
                  content: postContent,
                  description: postContent,
                  audience: updatedRow.audience ?? postAudience,
                  moderation_status: updatedRow.moderation_status ?? p.moderation_status,
                  status: updatedRow.status ?? p.status,
                  is_pinned: updatedRow.is_pinned !== undefined ? updatedRow.is_pinned : p.is_pinned,
                }
              : p
          )
        );
        setEditingPost(null);
        if (String(updatedRow.moderation_status || '').toLowerCase() === 'pending') {
          showToast(
            'Submitted for Approval',
            'Changes saved and submitted for Admin approval before appearing publicly.',
            'info'
          );
        } else {
          showToast('Post Updated', 'Your announcement has been updated.', 'success');
        }
      } else {
        showToast('Update Failed', result.message || 'Failed to update post.', 'error');
      }
    } catch {
      showToast('Network Error', 'Network error while updating post.', 'error');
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
      setLoading(true);
      setError(null);
      try {
        const token = localStorage.getItem('token');
        const headers = {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        };

        const statusRes = await fetch('/api/my-page-status', { headers });
        if (!statusRes.ok) {
          setError('Could not load page status.');
          return;
        }
        const statusData = await statusRes.json();
        if (!statusData.exists || !statusData.pageId) {
          setAnnouncements([]);
          return;
        }

        setMyPageId(statusData.pageId);
        setPageDepartmentId(statusData.departmentId || statusData.department_id || null);
        setPageCollegeCode(statusData.collegeCode || '');

        const [myPostsRes, dashRes, pinRes] = await Promise.all([
          fetch(`/api/mypage/posts?pageId=${statusData.pageId}`, { headers }),
          fetch('/users/dashboard-data', { method: 'POST', headers }),
          fetch(`/api/pages/${statusData.pageId}/pinned-post`, { headers }),
        ]);
        if (!myPostsRes.ok && !dashRes.ok) {
          setError('Failed to load announcements.');
          return;
        }
        const myPostsData = myPostsRes.ok ? await myPostsRes.json().catch(() => ({})) : {};
        const dashData = dashRes.ok ? await dashRes.json().catch(() => ({})) : {};
        const ownedAnns = Array.isArray(myPostsData.announcements)
          ? myPostsData.announcements.map((a) => ({ ...a, is_owner: true }))
          : [];
        const campusAnns = Array.isArray(dashData.announcements) ? dashData.announcements : [];
        const mergedMap = new Map();
        for (const a of ownedAnns) {
          const key = String(a.announcement_id || a.id || a.post_id);
          mergedMap.set(key, a);
        }
        for (const a of campusAnns) {
          const key = String(a.announcement_id || a.id || a.post_id);
          if (mergedMap.has(key)) {
            mergedMap.set(key, { ...a, ...mergedMap.get(key), is_owner: true, is_followed: Boolean(a.is_followed || mergedMap.get(key).is_followed) });
          } else {
            mergedMap.set(key, a);
          }
        }
        setAnnouncements(Array.from(mergedMap.values()));
        if (pinRes.ok) {
          const pinData = await pinRes.json().catch(() => ({}));
          setCurrentPinnedPost(pinData.pinnedPost || null);
        }
      } catch (err) {
        console.error('Failed to fetch page announcements:', err);
        setError('Unable to reach the server.');
      } finally {
        setLoading(false);
      }
    };
    fetchAnnouncements();
  }, []);

  const [searchParams] = useSearchParams();
  const feedScope = searchParams.get('scope') === 'following' ? 'following' : 'all';

  const filteredAnnouncements = announcements.filter(item => {
    if (feedScope === 'following' && !item.is_followed) return false;
    if (filter === 'university') return item.is_university;
    if (filter === 'department') return !item.is_university;
    return true;
  });

  return (
    <MyPageDashboardLayout activeTab="announcements">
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
        ) : error ? (
          <div style={{ textAlign: 'center', padding: '1.5rem', color: '#991b1b', background: '#fef2f2', borderRadius: '0.625rem', border: '1px solid #fecdd3' }}>
            {error}
          </div>
        ) : filteredAnnouncements.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--slate-500)', backgroundColor: '#ffffff', borderRadius: '0.625rem', border: '1px solid var(--slate-200)' }}>
            <i className="fa-solid fa-bullhorn" style={{ fontSize: '2.25rem', marginBottom: '0.625rem', color: 'var(--slate-300)' }}></i>
            <p style={{ fontSize: '0.875rem', fontWeight: 500 }}>
              {feedScope === 'following'
                ? 'No announcements from followed pages yet.'
                : 'No announcements available for this filter.'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {filteredAnnouncements.map((item, index) => {
              const deptName = item.page_name || item.department_name || 'My Page';
              const avatarText = item.department_code || deptName.split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();
              const postDate = formatPostTimestamp(item.created_at);
              const postImage = item.image_url || item.image || null;

              return (
                <PortalFeedPostCard
                  key={item.announcement_id || item.id || index}
                  item={item}
                  isEvent={false}
                  deptName={deptName}
                  fallbackCode={item.code || item.department_code}
                  showApprovalNotice={Boolean(item.is_owner)}
                  headerRightExtra={
                    item.is_owner ? (
                      <PostOwnerActionMenu
                        isOpen={activeMenuKey === (item.id || item.post_id || index)}
                        onToggle={() => {
                          const key = item.id || item.post_id || index;
                          setActiveMenuKey((prev) => (prev === key ? null : key));
                        }}
                        canPin={Boolean(myPageId && isPostPinEligible(item))}
                        isPinned={Boolean(item.is_pinned)}
                        pinLoading={pinLoadingId === (item.announcement_id || item.id || item.post_id)}
                        onPin={() => handleRequestPinPost(item)}
                        onUnpin={() => handleUnpinPost(item)}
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
      <PortalToast toast={toast} onClose={() => setToast(null)} />
      <PinReplaceConfirmModal
        isOpen={Boolean(pendingPinTarget)}
        currentPinnedPost={currentPinnedPost}
        targetPost={pendingPinTarget}
        loading={Boolean(pinLoadingId)}
        onConfirm={() => executePinPost(pendingPinTarget)}
        onCancel={() => setPendingPinTarget(null)}
      />
      <PostEditDeleteModals
        editingPost={editingPost}
        postTitle={postTitle}
        postContent={postContent}
        postAudience={postAudience}
        allowCollegeOnly={Boolean(pageDepartmentId)}
        collegeLabel={pageCollegeCode ? `${pageCollegeCode} Only` : 'College Only'}
        onChangeTitle={setPostTitle}
        onChangeContent={setPostContent}
        onChangeAudience={setPostAudience}
        onCloseEdit={() => setEditingPost(null)}
        onSubmitEdit={handleSavePostEdit}
        submitting={submittingPost}
        deletingPost={deletingPost}
        onCloseDelete={() => setDeletingPost(null)}
        onConfirmDelete={handleDeletePost}
      />
    </MyPageDashboardLayout>
  );
}