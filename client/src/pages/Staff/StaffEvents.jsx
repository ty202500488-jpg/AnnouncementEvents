import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import StaffDashboardLayout from '../../assets/components/StaffDashboardLayout';
import {
  EventPostActionBar,
  EventDetailsModal,
  PortalFeedPostCard,
  toggleEventRegistrationRequest,
  applyEventRegistrationUpdate,
} from '../../assets/components/PortalShellElements';
import EventRegistrationModal from '../../assets/components/EventRegistrationModal';
import { getHighlightedCardProps, useHighlightedPost } from '../../utils/notificationUtils';
import '../styles/StaffDashboard.css';

export default function StaffEvents() {
  const navigate = useNavigate();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [registeringEventId, setRegisteringEventId] = useState(null);
  const [registeringModalEvent, setRegisteringModalEvent] = useState(null);
  const [selectedEventModal, setSelectedEventModal] = useState(null);
  const highlightedPostId = useHighlightedPost(!loading && events.length > 0);
  const token = localStorage.getItem('token');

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
        const response = await fetch('/users/events-data', {
          method: 'GET',
          headers: { 
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          }
        });
        const data = await response.json();
        if (response.ok && data.events) {
          setEvents(data.events);
        }
      } catch (err) {
        console.error('Failed to fetch events:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchEvents();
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
        setEvents(prev =>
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
  const filteredEvents =
    feedScope === 'following'
      ? events.filter((item) => Boolean(item.is_followed))
      : events;

  return (
    <StaffDashboardLayout activePage="events">
      <main 
        className="lg-col-6 hide-scrollbar" 
        style={{ 
          height: 'calc(100vh - 5rem)', 
          overflowY: 'auto',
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
                : 'No campus events available yet.'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {filteredEvents.map((item, index) => {
              const deptName = item.department_name || item.page_name || 'University Office';
              const avatarText = deptName.split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();
              const isFollowed = !!item.is_followed;
              const postImage = item.image_url || item.image || null;
              
              const currentRegistered = item.registered_count ?? item.current_registered ?? 0;
              const locationText = item.location || 'University Campus';
              const { domId, highlightStyle } = getHighlightedCardProps(item, highlightedPostId);

              return (
                <PortalFeedPostCard
                  key={item.id || index}
                  domId={domId}
                  highlightStyle={highlightStyle}
                  item={item}
                  isEvent={true}
                  deptName={deptName}
                  fallbackCode={avatarText}
                  onAuthorClick={item.page_id ? () => navigate(`/staff/page/${item.page_id}`) : null}
                  onOpenEventDetails={() => setSelectedEventModal(item)}
                  canFollow={Boolean(item.page_id)}
                  isFollowed={isFollowed}
                  onToggleFollow={item.page_id ? () => handleToggleFollow(item.page_id, isFollowed) : null}
                  actionBar={
                    <EventPostActionBar
                      isRegistered={Boolean(item.is_registered)}
                      registrationStatus={item.registration_status}
                      rejectionReason={item.rejection_reason}
                      requiresRegistration={item.requires_registration !== false}
                      registeredCount={currentRegistered}
                      capacity={item.max_capacity || item.capacity}
                      pendingCount={item.pending_registration_count || 0}
                      isOwner={false}
                      isRegistering={registeringEventId === (item.id || item.post_id)}
                      onToggleRegister={!item.is_owner ? () => handleEventRegister(item) : null}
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
    </StaffDashboardLayout>
  );
}