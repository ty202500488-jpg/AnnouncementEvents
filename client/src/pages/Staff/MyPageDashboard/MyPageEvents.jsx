import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import MyPageDashboardLayout from '../../../assets/components/MyPageDashboardLayout';
import {
  EventPostMeta,
  EventPostActionBar,
  EventDetailsModal,
  EventViewRegistrationsButton,
  PostOwnerActionMenu,
  PinReplaceConfirmModal,
  PortalToast,
  ExpandablePostText,
  PortalFeedPostCard,
  PostEditDeleteModals,
  toggleEventRegistrationRequest,
  applyEventRegistrationUpdate,
  updatePostRequest,
  deletePostRequest,
  isPostPinEligible,
  pinPagePostRequest,
  unpinPagePostRequest,
  normalizeEditableAudience,
} from '../../../assets/components/PortalShellElements';
import EventRegistrationModal from '../../../assets/components/EventRegistrationModal';
import EventRegistrationsManagerModal from '../../../assets/components/EventRegistrationsManagerModal';
import '../../styles/MyPageDashboard.css';

export default function MyPageEvents() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [registeringEventId, setRegisteringEventId] = useState(null);
  const [registeringModalEvent, setRegisteringModalEvent] = useState(null);
  const [viewingRegistrationsEvent, setViewingRegistrationsEvent] = useState(null);
  const [selectedEventModal, setSelectedEventModal] = useState(null);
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
    const resolvedPageId = myPageId || item?.page_id;
    if (!resolvedPageId || !item) return;
    const targetId = item.event_id || item.id || item.post_id;
    setPinLoadingId(targetId);
    try {
      const res = await pinPagePostRequest(resolvedPageId, targetId, 'event');
      if (res.ok) {
        setCurrentPinnedPost({ ...item, id: targetId, post_id: targetId, is_pinned: true });
        setEvents((prev) =>
          prev.map((p) => {
            if (Number(p.page_id) !== Number(resolvedPageId)) return p;
            return {
              ...p,
              is_pinned: Number(p.event_id || p.id || p.post_id) === Number(targetId),
            };
          })
        );
        showToast(
          res.replacedPrevious ? 'Pinned Post Replaced' : 'Event Pinned',
          res.message || 'Event pinned to your page profile.',
          'success'
        );
      } else {
        showToast('Pin Failed', res.message || 'Unable to pin event.', 'error');
      }
    } catch {
      showToast('Network Error', 'Network error while pinning event.', 'error');
    } finally {
      setPinLoadingId(null);
      setPendingPinTarget(null);
      setActiveMenuKey(null);
    }
  };

  const handleRequestPinPost = (item) => {
    setActiveMenuKey(null);
    const targetId = item.event_id || item.id || item.post_id;
    const currentId = currentPinnedPost ? (currentPinnedPost.id || currentPinnedPost.post_id) : null;
    if (currentPinnedPost && Number(currentId) !== Number(targetId)) {
      setPendingPinTarget(item);
      return;
    }
    executePinPost(item);
  };

  const handleUnpinPost = async (item) => {
    const resolvedPageId = myPageId || item?.page_id;
    if (!resolvedPageId || !item) return;
    const targetId = item.event_id || item.id || item.post_id;
    setPinLoadingId(targetId);
    setActiveMenuKey(null);
    try {
      const res = await unpinPagePostRequest(resolvedPageId, targetId);
      if (res.ok) {
        setCurrentPinnedPost(null);
        setEvents((prev) =>
          prev.map((p) => (Number(p.page_id) === Number(resolvedPageId) ? { ...p, is_pinned: false } : p))
        );
        showToast('Event Unpinned', res.message || 'Event unpinned from your page profile.', 'success');
      } else {
        showToast('Unpin Failed', res.message || 'Unable to unpin event.', 'error');
      }
    } catch {
      showToast('Network Error', 'Network error while unpinning event.', 'error');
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
        const updatedRow = result.data?.event || result.data?.announcement || {};
        setEvents((prev) =>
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
          showToast('Event Updated', 'Your event has been updated.', 'success');
        }
      } else {
        showToast('Update Failed', result.message || 'Failed to update event.', 'error');
      }
    } catch {
      showToast('Network Error', 'Network error while updating event.', 'error');
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleDeletePost = async () => {
    if (!deletingPost) return;
    try {
      const result = await deletePostRequest(deletingPost);
      if (result.ok) {
        setEvents((prev) => prev.filter((p) => (p.id || p.post_id) !== result.id));
      } else {
        alert(result.message || 'Failed to delete post.');
      }
    } catch {
      alert('Network error while deleting post.');
    } finally {
      setDeletingPost(null);
    }
  };

  const handleEventRegister = async (eventItem) => {
    const eventId = eventItem.id || eventItem.post_id;
    const statusLower = String(eventItem.registration_status || '').toLowerCase();
    const isAlreadySubmitted = Boolean(eventItem.is_registered) || statusLower === 'registered' || statusLower === 'pending';

    if (!isAlreadySubmitted) {
      if (!localStorage.getItem('token')) {
        window.location.href = '/auth';
        return;
      }
      setRegisteringModalEvent(eventItem);
      return;
    }

    setRegisteringEventId(eventId);
    try {
      const result = await toggleEventRegistrationRequest(eventId, true);
      if (result.unauthenticated) {
        window.location.href = '/auth';
        return;
      }
      if (result.ok) {
        setEvents((prev) => applyEventRegistrationUpdate(prev, eventId, null));
      } else {
        alert(result.message || 'Failed to update event registration.');
      }
    } catch {
      alert('Network error while updating event registration.');
    } finally {
      setRegisteringEventId(null);
    }
  };

  useEffect(() => {
    const fetchEvents = async () => {
      try {
        const token = localStorage.getItem('token');
        const headers = {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        };
        const [evRes, myPostsRes, statusRes] = await Promise.all([
          fetch('/api/student/events-data', { method: 'GET', headers }),
          fetch('/api/mypage/posts', { method: 'GET', headers }),
          fetch('/api/my-page-status', { method: 'GET', headers }),
        ]);
        const data = evRes.ok ? await evRes.json().catch(() => ({})) : {};
        const myPostsData = myPostsRes.ok ? await myPostsRes.json().catch(() => ({})) : {};
        const statusData = statusRes.ok ? await statusRes.json().catch(() => ({})) : {};
        if (statusData.exists && statusData.pageId) {
          setMyPageId(statusData.pageId);
          setPageDepartmentId(statusData.departmentId || statusData.department_id || null);
          setPageCollegeCode(statusData.collegeCode || '');
          const pinRes = await fetch(`/api/pages/${statusData.pageId}/pinned-post`, { headers });
          if (pinRes.ok) {
            const pinData = await pinRes.json().catch(() => ({}));
            setCurrentPinnedPost(pinData.pinnedPost || null);
          }
        }
        const ownedEvents = Array.isArray(myPostsData.events)
          ? myPostsData.events.map((ev) => ({ ...ev, is_owner: true }))
          : [];
        const feedEvents = Array.isArray(data.events) ? data.events : [];
        const mergedMap = new Map();
        for (const ev of ownedEvents) mergedMap.set(String(ev.id || ev.event_id), ev);
        for (const ev of feedEvents) {
          const key = String(ev.id || ev.event_id);
          if (mergedMap.has(key)) {
            mergedMap.set(key, { ...ev, ...mergedMap.get(key), is_owner: true, is_followed: Boolean(ev.is_followed || mergedMap.get(key).is_followed) });
          } else {
            mergedMap.set(key, ev);
          }
        }
        setEvents(Array.from(mergedMap.values()));
      } catch (err) {
        console.error('Failed to fetch events:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchEvents();
  }, []);

  const [searchParams] = useSearchParams();
  const feedScope = searchParams.get('scope') === 'following' ? 'following' : 'all';

  const filteredEvents = events.filter(item => {
    if (feedScope === 'following' && !item.is_followed) return false;
    if (filter === 'upcoming') return new Date(item.date) >= new Date();
    if (filter === 'registered') return item.is_registered;
    return true;
  });

  return (
    <MyPageDashboardLayout activeTab="events">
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
            <p style={{ fontSize: '0.875rem' }}>Loading events...</p>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--slate-500)', backgroundColor: '#ffffff', borderRadius: '0.625rem', border: '1px solid var(--slate-200)' }}>
            <i className="fa-solid fa-calendar-xmark" style={{ fontSize: '2.25rem', marginBottom: '0.625rem', color: 'var(--slate-300)' }}></i>
            <p style={{ fontSize: '0.875rem', fontWeight: 500 }}>
              {feedScope === 'following'
                ? 'No events from followed pages yet.'
                : 'No events found for this filter.'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {filteredEvents.map((item, index) => {
              const deptName = item.department_name || item.page_name || 'University Office';
              const avatarText = deptName.split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();
              const postImage = item.image_url || item.image || null;
              
              const currentRegistered = item.registered_count ?? item.current_registered ?? 0;
              const locationText = item.location || 'University Campus';

              return (
                <PortalFeedPostCard
                  key={item.id || index}
                  item={item}
                  isEvent={true}
                  deptName={deptName}
                  fallbackCode={avatarText}
                  onOpenEventDetails={() => setSelectedEventModal(item)}
                  headerRightExtra={
                    item.is_owner ? (
                      <PostOwnerActionMenu
                        isOpen={activeMenuKey === (item.id || item.post_id || index)}
                        onToggle={() => {
                          const key = item.id || item.post_id || index;
                          setActiveMenuKey((prev) => (prev === key ? null : key));
                        }}
                        canPin={Boolean((myPageId || item.page_id) && isPostPinEligible(item))}
                        isPinned={Boolean(item.is_pinned)}
                        pinLoading={pinLoadingId === (item.event_id || item.id || item.post_id)}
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
                  actionBar={
                    <EventPostActionBar
                      isRegistered={Boolean(item.is_registered)}
                      registrationStatus={item.registration_status}
                      rejectionReason={item.rejection_reason}
                      requiresRegistration={item.requires_registration !== false}
                      registeredCount={currentRegistered}
                      capacity={item.max_capacity || item.capacity}
                      pendingCount={item.pending_registration_count || 0}
                      isOwner={Boolean(item.is_owner)}
                      isRegistering={registeringEventId === (item.id || item.post_id)}
                      onToggleRegister={!item.is_owner ? () => handleEventRegister(item) : null}
                      onViewRegistrations={() => setViewingRegistrationsEvent(item)}
                      hideRegisterAction
                      hideViewRegistrations
                    />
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
      {registeringModalEvent && (
        <EventRegistrationModal
          event={registeringModalEvent}
          onClose={() => setRegisteringModalEvent(null)}
          onSuccess={(data, targetId) => {
            setEvents((prev) => applyEventRegistrationUpdate(prev, targetId, data?.status || 'Registered'));
            setRegisteringModalEvent(null);
          }}
        />
      )}
      {viewingRegistrationsEvent && (
        <EventRegistrationsManagerModal
          event={viewingRegistrationsEvent}
          onClose={() => setViewingRegistrationsEvent(null)}
          onUpdated={(targetId, counts) => {
            setEvents((prev) =>
              prev.map((p) =>
                (p.id || p.post_id) === targetId
                  ? {
                      ...p,
                      registered_count: counts.registered_count,
                      current_registered: counts.registered_count,
                      pending_registration_count: counts.pending_registration_count,
                    }
                  : p
              )
            );
          }}
        />
      )}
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
      {selectedEventModal && (
        <EventDetailsModal
          event={
            events.find((ev) => (ev.id || ev.post_id) === (selectedEventModal.id || selectedEventModal.post_id)) ||
            selectedEventModal
          }
          onClose={() => setSelectedEventModal(null)}
          isRegistering={registeringEventId === (selectedEventModal.id || selectedEventModal.post_id)}
          onToggleRegister={() => {
            const target = selectedEventModal;
            setSelectedEventModal(null);
            handleEventRegister(target);
          }}
        />
      )}
    </MyPageDashboardLayout>
  );
}