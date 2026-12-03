import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import DashboardLayout from '../../assets/components/DashboardLayout';
import QRCheckInScanner from '../../assets/components/QRCheckInScanner';
import {
  EventPostMeta,
  EventPostActionBar,
  EventAttendanceButton,
  EventDetailsModal,
  PostOwnerActionMenu,
  ExpandablePostText,
  PostEditDeleteModals,
  CancelRegistrationModal,
  PortalToast,
  applyEventRegistrationUpdate,
  updatePostRequest,
  deletePostRequest,
} from '../../assets/components/PortalShellElements';
import EventRegistrationModal from '../../assets/components/EventRegistrationModal';
import '../styles/StudentDashboard.css';

export default function MyEvents() {
  const [myEvents, setMyEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [togglingPageId, setTogglingPageId] = useState(null);
  const [activeMenuKey, setActiveMenuKey] = useState(null);
  const [editingPost, setEditingPost] = useState(null);
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [submittingPost, setSubmittingPost] = useState(false);
  const [deletingPost, setDeletingPost] = useState(null);
  const [registeringModalEvent, setRegisteringModalEvent] = useState(null);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [scannerEvent, setScannerEvent] = useState(null);
  const [cancellingEvent, setCancellingEvent] = useState(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [toast, setToast] = useState(null);
  const token = localStorage.getItem('token');

  const showToast = (title, message, type = 'success') => {
    setToast({ title, message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const handleOpenEditPost = (item) => {
    setEditingPost(item);
    setPostTitle(item.title || item.event_title || '');
    setPostContent(item.description || item.event_description || item.content || '');
    setActiveMenuKey(null);
  };

  const handleSavePostEdit = async (e) => {
    e.preventDefault();
    if (!editingPost) return;
    setSubmittingPost(true);
    try {
      const result = await updatePostRequest(editingPost, { title: postTitle, content: postContent });
      if (result.ok) {
        setMyEvents((prev) =>
          prev.map((p) =>
            (p.id || p.event_id) === result.id
              ? { ...p, title: postTitle, event_title: postTitle, content: postContent, description: postContent, event_description: postContent }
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
        setMyEvents((prev) => prev.filter((p) => (p.id || p.event_id) !== result.id));
      } else {
        alert(result.message || 'Failed to delete post.');
      }
    } catch {
      alert('Network error while deleting post.');
    } finally {
      setDeletingPost(null);
    }
  };

  const fetchMyEvents = useCallback(async () => {
    try {
      const storedUser = localStorage.getItem('user');
      const parsedUser = storedUser ? JSON.parse(storedUser) : {};
      const studentId = parsedUser.id || parsedUser.student_id;

      const response = await fetch(`http://localhost:5000/users/my-events?student_id=${studentId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });
      const data = await response.json();
      if (response.ok && data.events) {
        setMyEvents(data.events);
      }
    } catch (err) {
      console.error('Failed to fetch user events:', err);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchMyEvents();
  }, [fetchMyEvents]);

  useEffect(() => {
    const handleWindowFocus = () => {
      fetchMyEvents();
    };
    window.addEventListener('focus', handleWindowFocus);
    return () => window.removeEventListener('focus', handleWindowFocus);
  }, [fetchMyEvents]);

  useEffect(() => {
    if (!scannerEvent) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setScannerEvent(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [scannerEvent]);

  const handleCancelRegistration = (eventItem) => {
    setCancellingEvent(eventItem);
  };

  const confirmCancelRegistration = async () => {
    if (!cancellingEvent) return;
    const eventId = cancellingEvent.id;
    setIsCancelling(true);
    try {
      const storedUser = localStorage.getItem('user');
      const parsedUser = storedUser ? JSON.parse(storedUser) : {};
      const studentId = parsedUser.id || parsedUser.student_id;

      const response = await fetch(`http://localhost:5000/users/events/${eventId}/cancel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ student_id: studentId })
      });

      if (response.ok) {
        setMyEvents(prev => prev.filter(ev => ev.id !== eventId));
        setSelectedEvent(prev => (prev?.id === eventId ? null : prev));
        showToast('Unregistered', `Cancelled registration for "${cancellingEvent.title || 'event'}".`, 'success');
      } else {
        const errData = await response.json().catch(() => ({}));
        showToast('Cancel Failed', errData.message || 'Could not cancel registration.', 'error');
      }
    } catch (err) {
      console.error('Failed to cancel event registration', err);
      showToast('Network Error', 'Failed to cancel event registration.', 'error');
    } finally {
      setIsCancelling(false);
      setCancellingEvent(null);
    }
  };

  const handleToggleFollow = async (pageId, currentFollowState) => {
    if (!pageId || !token) return;
    setTogglingPageId(pageId);
    const method = currentFollowState ? 'DELETE' : 'POST';
    try {
      const response = await fetch(`http://localhost:5000/api/pages/${pageId}/follow`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      if (response.ok) {
        setMyEvents(prev =>
          prev.map(item =>
            item.page_id === pageId ? { ...item, is_followed: !currentFollowState } : item
          )
        );
      }
    } catch (err) {
      console.error('Failed to update follow status:', err);
    } finally {
      setTogglingPageId(null);
    }
  };

  const filteredEvents = myEvents.filter(item => {
    if (statusFilter === 'upcoming') return new Date(item.date) >= new Date();
    if (statusFilter === 'completed') return new Date(item.date) < new Date();
    return true;
  });

  return (
    <DashboardLayout activePage="my-events">
      <main 
        className="lg-col-6 hide-scrollbar" 
        style={{ 
          height: 'calc(100vh - 5rem)', 
          overflowY: 'auto',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
          paddingBottom: '2.5rem'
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
            <p style={{ fontSize: '0.875rem' }}>Loading your events...</p>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--slate-500)', backgroundColor: '#ffffff', borderRadius: '0.625rem', border: '1px solid var(--slate-200)' }}>
            <i className="fa-solid fa-calendar-check" style={{ fontSize: '2.25rem', marginBottom: '0.625rem', color: 'var(--slate-300)' }}></i>
            <p style={{ fontSize: '0.875rem', fontWeight: 500 }}>You have not registered for any events yet.</p>
            <a 
              href="/student/events" 
              style={{ 
                display: 'inline-flex', 
                alignItems: 'center', 
                gap: '0.375rem', 
                marginTop: '0.875rem', 
                fontSize: '0.8125rem', 
                color: '#8c1030', 
                fontWeight: 600, 
                textDecoration: 'none',
                padding: '0.4rem 0.875rem',
                borderRadius: '0.375rem',
                backgroundColor: '#fff1f2',
                border: '1px solid #ffe4e6'
              }}
            >
              Browse Campus Events <i className="fa-solid fa-arrow-right" style={{ fontSize: '0.75rem' }}></i>
            </a>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {filteredEvents.map((item) => {
              const isUpcoming = new Date(item.end_date || item.date) >= new Date();
              const deptName = item.department_name || 'University Office';
              const avatarText = deptName.split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();
              const pageId = item.page_id;
              const isFollowed = !!item.is_followed;
              const postDate = item.date ? new Date(item.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'TBA';
              const postImage = item.image_url || item.image || null;
              
              const currentRegistered = item.registered_count ?? item.current_registered ?? 0;
              const maxCapacity = item.max_capacity || item.capacity || 'Unlimited';
              const locationText = item.location || 'University Campus';

              return (
                <article 
                  key={item.id} 
                  className="card card-interactive" 
                  style={{ 
                    padding: '1rem 0', 
                    borderRadius: '1.25rem',
                    border: '1px solid var(--slate-200, #e2e8f0)',
                    backgroundColor: '#ffffff',
                    boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.04)',
                    overflow: 'hidden'
                  }}
                >
                  {/* Post Header */}
                  <div className="my-events-card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', padding: '0 1rem 0.875rem 1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0, flex: 1 }}>
                      <div 
                        style={{ 
                          width: '2.5rem', 
                          height: '2.5rem', 
                          borderRadius: '50%', 
                          background: 'linear-gradient(135deg, #9f1239 0%, #881337 100%)', 
                          color: '#ffffff', 
                          display: 'flex', 
                          alignItems: 'center', 
                          justifyContent: 'center', 
                          fontWeight: 800, 
                          fontSize: '0.8rem',
                          flexShrink: 0,
                          overflow: 'hidden'
                        }}
                      >
                        {item.page_avatar_url ? (
                          <img src={item.page_avatar_url} alt={deptName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          avatarText
                        )}
                      </div>

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <h4 style={{ fontWeight: 700, color: '#16162b', fontSize: '0.9375rem', margin: 0, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {deptName}
                          </h4>
                          {pageId && (
                            <>
                              <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>•</span>
                              <button
                                type="button"
                                onClick={() => handleToggleFollow(pageId, isFollowed)}
                                disabled={togglingPageId === pageId}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  margin: 0,
                                  color: '#2563eb',
                                  fontSize: '0.8125rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  lineHeight: 1.2
                                }}
                                title={isFollowed ? 'Click to unfollow' : 'Click to follow'}
                              >
                                {togglingPageId === pageId ? 'Updating...' : isFollowed ? 'Following' : 'Follow'}
                              </button>
                            </>
                          )}
                          {(() => {
                            const sLower = String(item.registration_status || 'Registered').toLowerCase();
                            const isAttended =
                              sLower === 'attended' ||
                              String(item.user_attendance_status || '').toUpperCase() === 'PRESENT';
                            const badgeLabel = isAttended
                              ? 'Attended'
                              : sLower === 'pending'
                                ? 'Pending Approval'
                                : sLower === 'rejected'
                                  ? 'Declined'
                                  : isUpcoming
                                    ? 'Confirmed'
                                    : 'Ended';
                            const badgeBg = isAttended
                              ? '#e6f7ef'
                              : sLower === 'pending'
                                ? '#fef3c7'
                                : sLower === 'rejected'
                                  ? '#ffe4e6'
                                  : isUpcoming
                                    ? '#e6f7ef'
                                    : '#f1f5f9';
                            const badgeColor = isAttended
                              ? '#0f8a5f'
                              : sLower === 'pending'
                                ? '#b45309'
                                : sLower === 'rejected'
                                  ? '#be123c'
                                  : isUpcoming
                                    ? '#0f8a5f'
                                    : '#475569';
                            const badgeBorder = isAttended
                              ? '#a7e3c8'
                              : sLower === 'pending'
                                ? '#fde68a'
                                : sLower === 'rejected'
                                  ? '#fecdd3'
                                  : isUpcoming
                                    ? '#a7e3c8'
                                    : '#e2e8f0';
                            return (
                              <span
                                style={{
                                  fontSize: '0.625rem',
                                  fontWeight: 600,
                                  padding: '0.1rem 0.4rem',
                                  borderRadius: '9999px',
                                  backgroundColor: badgeBg,
                                  color: badgeColor,
                                  border: `1px solid ${badgeBorder}`
                                }}
                              >
                                {badgeLabel}
                              </span>
                            );
                          })()}
                        </div>
                        <div style={{ fontSize: '0.775rem', color: '#64748b', marginTop: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <EventPostMeta
                            registeredCount={currentRegistered}
                            capacity={item.max_capacity || item.capacity}
                            createdAt={item.created_at}
                            audience={item.audience}
                            requiresRegistration={item.requires_registration !== false}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="my-events-card-header-actions" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                      {item.is_owner && (
                        <PostOwnerActionMenu
                          isOpen={activeMenuKey === (item.id || item.event_id)}
                          onToggle={() => {
                            const key = item.id || item.event_id;
                            setActiveMenuKey((prev) => (prev === key ? null : key));
                          }}
                          onEdit={() => handleOpenEditPost(item)}
                          onDelete={() => {
                            setDeletingPost(item);
                            setActiveMenuKey(null);
                          }}
                        />
                      )}
                      <EventAttendanceButton
                        isRegistered={Boolean(item.is_registered)}
                        registrationStatus={item.registration_status || 'Registered'}
                        attendanceStatus={item.attendance_status}
                        attendanceOpenTime={item.attendance_open_time}
                        attendanceCloseTime={item.attendance_close_time}
                        userAttendanceStatus={item.user_attendance_status}
                        userCheckinTime={item.user_checkin_time}
                        onScanAttendance={
                          item.is_registered && item.attendance_status === 'ACTIVE'
                            ? () => setScannerEvent(item)
                            : null
                        }
                      />
                    </div>
                  </div>

                  {/* Post Content & Media (click to open full event details & unregister) */}
                  <div
                    onClick={() => setSelectedEvent(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedEvent(item);
                      }
                    }}
                    style={{ padding: postImage ? '0.25rem 1rem 0.75rem 1rem' : '0.5rem 1rem 1rem 1rem', cursor: 'pointer' }}
                  >
                    <h3 style={{ fontWeight: 800, color: '#16162b', fontSize: postImage ? '1.0625rem' : '1.125rem', lineHeight: 1.35, margin: 0, ...(postImage ? {} : { textTransform: 'uppercase', letterSpacing: '0.01em' }) }}>
                      {item.title}
                    </h3>
                    <ExpandablePostText
                      text={item.description}
                      style={{ color: '#475569', fontSize: postImage ? '0.9rem' : '0.9375rem', lineHeight: postImage ? 1.5 : 1.6, margin: postImage ? '0.4rem 0 0 0' : '0.75rem 0 0 0' }}
                    />
                  </div>
                  {postImage && (
                    <div
                      onClick={() => setSelectedEvent(item)}
                      style={{
                        backgroundColor: '#0f172a',
                        width: '100%',
                        maxHeight: '450px',
                        overflow: 'hidden',
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        position: 'relative',
                        cursor: 'pointer'
                      }}
                    >
                      <img
                        src={postImage}
                        alt={item.title}
                        style={{ width: '100%', height: 'auto', objectFit: 'cover' }}
                      />
                    </div>
                  )}

                  {/* Inline Action Bar (Attendance / Unregister / Resubmit) */}
                  <EventPostActionBar
                    isRegistered={Boolean(item.is_registered)}
                    registrationStatus={item.registration_status || 'Registered'}
                    rejectionReason={item.rejection_reason}
                    requiresRegistration={item.requires_registration !== false}
                    registeredCount={currentRegistered}
                    capacity={item.max_capacity || item.capacity}
                    attendanceStatus={item.attendance_status}
                    attendanceOpenTime={item.attendance_open_time}
                    attendanceCloseTime={item.attendance_close_time}
                    userAttendanceStatus={item.user_attendance_status}
                    userCheckinTime={item.user_checkin_time}
                    onToggleRegister={
                      isUpcoming
                        ? () => {
                            if (String(item.registration_status || '').toLowerCase() === 'rejected') {
                              setRegisteringModalEvent(item);
                            } else {
                              handleCancelRegistration(item);
                            }
                          }
                        : null
                    }
                    onScanAttendance={
                      item.is_registered && item.attendance_status === 'ACTIVE'
                        ? () => setScannerEvent(item)
                        : null
                    }
                    hideRegisterAction
                    hideAttendanceAction
                  />
                </article>
              );
            })}
          </div>
        )}
      </main>
      {scannerEvent &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`QR Attendance Check-In for ${scannerEvent.title || 'Event'}`}
            onClick={() => setScannerEvent(null)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.65)',
              backdropFilter: 'blur(5px)',
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 'clamp(0.625rem, 2.5vw, 1.25rem)',
              boxSizing: 'border-box',
            }}
          >
            <QRCheckInScanner
              role="student"
              isModal={true}
              expectedEventId={scannerEvent.id}
              eventTitle={scannerEvent.title}
              onClose={() => setScannerEvent(null)}
              onCheckInSuccess={(data) => {
                const targetId = scannerEvent.id;
                setMyEvents((prev) =>
                  prev.map((ev) =>
                    ev.id === targetId
                      ? {
                          ...ev,
                          user_attendance_status: 'PRESENT',
                          user_checkin_time: data?.checkinTime || new Date().toISOString(),
                          registration_status: 'Attended',
                          is_registered: true,
                        }
                      : ev
                  )
                );
              }}
            />
          </div>,
          document.body
        )}
      {registeringModalEvent && (
        <EventRegistrationModal
          event={registeringModalEvent}
          onClose={() => setRegisteringModalEvent(null)}
          onSuccess={(data, targetId) => {
            setMyEvents((prev) => applyEventRegistrationUpdate(prev, targetId, data?.status || 'Registered'));
            setRegisteringModalEvent(null);
          }}
        />
      )}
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
      <EventDetailsModal
        event={selectedEvent}
        skipCancelConfirm
        onClose={() => setSelectedEvent(null)}
        onToggleRegister={
          selectedEvent &&
          !(selectedEvent.event_date && new Date(selectedEvent.event_date) < new Date(new Date().setHours(0, 0, 0, 0)))
            ? () => {
                if (String(selectedEvent.registration_status || '').toLowerCase() === 'rejected') {
                  setRegisteringModalEvent(selectedEvent);
                  setSelectedEvent(null);
                } else {
                  handleCancelRegistration(selectedEvent);
                }
              }
            : null
        }
      />
      <CancelRegistrationModal
        event={cancellingEvent}
        submitting={isCancelling}
        onClose={() => setCancellingEvent(null)}
        onConfirm={confirmCancelRegistration}
      />
      <PortalToast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}