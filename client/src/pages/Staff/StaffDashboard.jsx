import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import StaffDashboardLayout from '../../assets/components/StaffDashboardLayout';
import HiddenPostCard from '../../assets/components/HiddenPostCard';
import IncomingTurnoverBanner from '../../assets/components/IncomingTurnoverBanner';
import {
  EventPostActionBar,
  EventDetailsModal,
  PortalFeedPostCard,
  normalizePostAudience,
  toggleEventRegistrationRequest,
  applyEventRegistrationUpdate,
} from '../../assets/components/PortalShellElements';
import EventRegistrationModal from '../../assets/components/EventRegistrationModal';
import { getHighlightedCardProps, useHighlightedPost } from '../../utils/notificationUtils';
import { formatPostTimestamp } from '../../utils/dateUtils';
import {
  shuffleFeedItems,
  hidePostOnServer,
  unhidePostOnServer,
  hideAllFromPageOnServer,
} from '../../utils/feedUtils';
import '../styles/StaffDashboard.css';

export default function StaffDashboard() {
  const navigate = useNavigate();
  const [feed, setFeed] = useState([]);
  const [loading, setLoading] = useState(true);
  const [togglingPageId, setTogglingPageId] = useState(null);
  const [hiddenPosts, setHiddenPosts] = useState({});
  const [hiddenPageKeys, setHiddenPageKeys] = useState([]);
  const [registeringEventId, setRegisteringEventId] = useState(null);
  const [registeringModalEvent, setRegisteringModalEvent] = useState(null);
  const [selectedEventModal, setSelectedEventModal] = useState(null);
  const highlightedPostId = useHighlightedPost(!loading && feed.length > 0);

  const handleEventRegister = async (eventItem) => {
    const eventId = eventItem.id || eventItem.post_id;
    const statusLower = String(eventItem.registration_status || '').toLowerCase();
    if (statusLower === 'attended') {
      alert('Attendance has already been recorded for this event.');
      return;
    }
    const isAlreadySubmitted = Boolean(eventItem.is_registered) || statusLower === 'registered' || statusLower === 'pending';

    if (!isAlreadySubmitted) {
      if (!token) {
        navigate('/auth');
        return;
      }
      setRegisteringModalEvent(eventItem);
      return;
    }

    setRegisteringEventId(eventId);
    try {
      const result = await toggleEventRegistrationRequest(eventId, true);
      if (result.unauthenticated) {
        navigate('/auth');
        return;
      }
      if (result.ok) {
        setFeed((prev) => applyEventRegistrationUpdate(prev, eventId, null));
      } else {
        alert(result.message || 'Failed to update event registration.');
      }
    } catch {
      alert('Network error while updating event registration.');
    } finally {
      setRegisteringEventId(null);
    }
  };

  const token = localStorage.getItem('token');

  const fetchDashboardContent = async () => {
    try {
      const response = await fetch('/users/dashboard-data', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        }
      });
      const data = await response.json();
      if (response.ok) {
        // Tag each item with its type then shuffle feed on load
        const announcements = (data.announcements || []).map(a => ({ ...a, _type: 'Announcement' }));
        const events = (data.events || []).map(e => ({ ...e, _type: 'Event' }));
        setFeed(shuffleFeedItems([...announcements, ...events]));
      }
    } catch (err) {
      console.error('Failed to fetch dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardContent();
  }, [token]);

  const handleToggleFollow = async (pageId, currentFollowState) => {
    if (!pageId) return;
    if (!token) {
      navigate('/auth');
      return;
    }

    setTogglingPageId(pageId);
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
        setFeed(prev =>
          prev.map(item =>
            item.page_id === pageId ? { ...item, is_followed: !currentFollowState } : item
          )
        );
        fetchDashboardContent();
      }
    } catch (err) {
      console.error('Error toggling follow from feed:', err);
    } finally {
      setTogglingPageId(null);
    }
  };

  const handleHidePost = (postKey, postId) => {
    setHiddenPosts(prev => ({
      ...prev,
      [postKey]: { reason: null, dismissed: false, postId }
    }));
    hidePostOnServer(postId, token);
  };

  const handleUndoHidePost = (postKey, postId) => {
    setHiddenPosts(prev => {
      const next = { ...prev };
      delete next[postKey];
      return next;
    });
    unhidePostOnServer(postId, token);
  };

  const handleSelectHideReason = (postKey, postId, reason) => {
    setHiddenPosts(prev => ({
      ...prev,
      [postKey]: { ...(prev[postKey] || {}), reason, dismissed: false }
    }));
    hidePostOnServer(postId, token, reason);
  };

  const handleHideAllFromPage = (pageKey, pageId) => {
    if (!pageKey) return;
    setHiddenPageKeys(prev => (prev.includes(pageKey) ? prev : [...prev, pageKey]));
    if (pageId) hideAllFromPageOnServer(pageId, token);
  };

  const [searchParams] = useSearchParams();
  const feedScope = searchParams.get('scope') === 'following' ? 'following' : 'all';

  const visibleFeed = feed.filter((item, idx) => {
    const key = `${item._type}-${item.id || idx}`;
    const pageKey = item.page_id || item.department_name || item.page_name;
    if (pageKey && hiddenPageKeys.includes(pageKey)) return false;
    if (hiddenPosts[key]?.dismissed) return false;
    if (feedScope === 'following' && !item.is_followed) return false;

    const audienceKind = normalizePostAudience(item.audience);
    if (audienceKind === 'private') return !!item.is_owner;
    if (audienceKind === 'followers') return !!item.is_followed || !!item.is_owner;
    return true;
  });

  return (
    <StaffDashboardLayout activePage="home">
      {/* Hidden Scrollbar Global Style Injection */}
      <style>{`
        /* Hide scrollbar for Chrome, Safari and Opera */
        .no-scrollbar::-webkit-scrollbar {
          display: none;
        }
        /* Hide scrollbar for IE, Edge and Firefox */
        .no-scrollbar {
          -ms-overflow-style: none;  /* IE and Edge */
          scrollbar-width: none;  /* Firefox */
        }
      `}</style>

      {/* ==================== CENTER MAIN CONTENT (DYNAMIC FEED) ==================== */}
      <main 
        className="lg-col-6 no-scrollbar" 
        style={{ 
          overflowY: 'auto', 
          maxHeight: '100%',
          minHeight: 0, 
          flex: 1, 
          display: 'flex', 
          flexDirection: 'column', 
          gap: '1.25rem', 
          paddingBottom: '2rem' 
        }}
      >
        <IncomingTurnoverBanner />
        {loading ? (
          <p style={{ textAlign: 'center', color: 'var(--slate-500)', padding: '2rem' }}>Loading database feeds...</p>
        ) : visibleFeed.length === 0 ? (
          <article className="card" style={{ padding: '1.75rem', textAlign: 'center' }}>
            <p style={{ color: 'var(--slate-600)' }}>
              {feedScope === 'following'
                ? 'No posts from followed pages yet.'
                : 'No posts available yet.'}
            </p>
          </article>
        ) : (
          visibleFeed.map((item, index) => {
            const postKey = `${item._type}-${item.id || index}`;
            const isEvent = item._type === 'Event';
            const deptName = item.department_name || item.page_name || 'Staff Department Office';
            const avatarText = item.code || deptName.split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();
            const isFollowed = !!item.is_followed;
            const pageId = item.page_id;
            
            // Format Timestamp / Date
            const postDate = formatPostTimestamp(item.created_at || item.date || item.event_date);
            const postImage = item.image_url || item.image || null;

            // Event-specific details
            const currentRegistered = item.registered_count ?? item.current_registered ?? 0;
            const maxCapacity = item.max_capacity || item.capacity || 'Unlimited';
            const locationText = item.location || 'University Campus';
            const { domId, highlightStyle } = getHighlightedCardProps(item, highlightedPostId);
            const hideState = hiddenPosts[postKey];
            const pageKey = pageId || deptName;
            const postId = item.id || item.post_id;

            if (hideState) {
              return (
                <HiddenPostCard
                  key={item.id || index}
                  deptName={deptName}
                  pageId={pageId}
                  isFollowed={isFollowed}
                  togglingPageId={togglingPageId}
                  selectedReason={hideState.reason}
                  onUndo={() => handleUndoHidePost(postKey, postId)}
                  onSelectReason={(reason) => handleSelectHideReason(postKey, postId, reason)}
                  onUnfollow={() => handleToggleFollow(pageId, true)}
                  onHideAllFromPage={() => handleHideAllFromPage(pageKey, pageId)}
                  onViewPage={() => navigate(`/staff/page/${pageId}`)}
                />
              );
            }

            return (
              <PortalFeedPostCard
                key={item.id || index}
                domId={domId}
                highlightStyle={highlightStyle}
                item={item}
                isEvent={isEvent}
                deptName={deptName}
                fallbackCode={avatarText}
                onAuthorClick={pageId ? () => navigate(`/staff/page/${pageId}`) : null}
                onOpenEventDetails={isEvent ? () => setSelectedEventModal(item) : null}
                canFollow={Boolean(pageId)}
                isFollowed={isFollowed}
                isTogglingFollow={togglingPageId === pageId}
                onToggleFollow={pageId ? () => handleToggleFollow(pageId, isFollowed) : null}
                actionBar={
                  isEvent ? (
                    <EventPostActionBar
                      isRegistered={Boolean(item.is_registered)}
                      registrationStatus={item.registration_status}
                      rejectionReason={item.rejection_reason}
                      requiresRegistration={item.requires_registration !== false}
                      registeredCount={currentRegistered}
                      capacity={item.max_capacity || item.capacity}
                      pendingCount={item.pending_registration_count || 0}
                      isOwner={false}
                      isRegistering={registeringEventId === postId}
                      onToggleRegister={!item.is_owner ? () => handleEventRegister(item) : null}
                      hideRegisterAction
                      hideViewRegistrations
                    />
                  ) : null
                }
              />
            );
          })
        )}
      </main>

      {registeringModalEvent && (
        <EventRegistrationModal
          event={registeringModalEvent}
          onClose={() => setRegisteringModalEvent(null)}
          onSuccess={(data, targetId) => {
            setFeed((prev) => applyEventRegistrationUpdate(prev, targetId, data?.status || 'Registered'));
            setRegisteringModalEvent(null);
          }}
        />
      )}

      {selectedEventModal && (
        <EventDetailsModal
          event={
            feed.find(
              (f) =>
                f._type === 'Event' &&
                (f.id || f.post_id) === (selectedEventModal.id || selectedEventModal.post_id)
            ) || selectedEventModal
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
    </StaffDashboardLayout>
  );
}