import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';

const NOTIFICATION_META_MAP = {
  event: { boxClass: 'event', iconClass: 'fa-solid fa-calendar-days', label: 'Event' },
  reminder: { boxClass: 'event', iconClass: 'fa-solid fa-bell', label: 'Reminder' },
  registration: { boxClass: 'event', iconClass: 'fa-solid fa-user-plus', label: 'Registration' },
  attendance: { boxClass: 'event', iconClass: 'fa-solid fa-clipboard-check', label: 'Attendance' },
  moderation: { boxClass: 'announcement', iconClass: 'fa-solid fa-shield-halved', label: 'Moderation' },
  page: { boxClass: 'announcement', iconClass: 'fa-solid fa-layer-group', label: 'Page Status' },
  announcement: { boxClass: 'announcement', iconClass: 'fa-solid fa-bullhorn', label: 'Announcement' },
  system: { boxClass: 'announcement', iconClass: 'fa-solid fa-circle-info', label: 'System' }
};

export function useHighlightedPost(isReady, onDeepLink) {
  const location = useLocation();
  const [highlightedId, setHighlightedId] = useState(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('postId') && onDeepLink) {
      onDeepLink();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const targetId = params.get('postId');
    if (!targetId || !isReady) return undefined;

    let timer;
    const frame = requestAnimationFrame(() => {
      const el = document.getElementById(`feed-post-${targetId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedId(String(targetId));
        timer = setTimeout(() => {
          setHighlightedId(prev => (prev === String(targetId) ? null : prev));
        }, 3500);
      } else {
        isPostAvailable(targetId).then((available) => {
          if (!available) showPostUnavailableToast();
        });
      }
    });

    return () => {
      cancelAnimationFrame(frame);
      if (timer) clearTimeout(timer);
    };
  }, [location.search, isReady]);

  return highlightedId;
}

export function getHighlightedCardProps(item, highlightedPostId) {
  const idVal = item?.id ?? item?.post_id;
  const isHighlighted = highlightedPostId && idVal != null && String(idVal) === highlightedPostId;
  return {
    domId: idVal != null ? `feed-post-${idVal}` : undefined,
    isHighlighted,
    highlightStyle: isHighlighted
      ? {
          border: '2px solid #8c1030',
          boxShadow: '0 0 0 4px rgba(140, 16, 48, 0.14), 0 8px 24px rgba(140, 16, 48, 0.12)',
          transition: 'box-shadow 0.3s ease, border-color 0.3s ease'
        }
      : {}
  };
}

/** Small self-contained toast so any click handler can say "Post unavailable". */
export function showPostUnavailableToast(message = 'Post unavailable') {
  if (typeof document === 'undefined') return;
  document.getElementById('post-unavailable-toast')?.remove();
  const el = document.createElement('div');
  el.id = 'post-unavailable-toast';
  el.setAttribute('role', 'alert');
  el.textContent = message;
  Object.assign(el.style, {
    position: 'fixed',
    left: '50%',
    bottom: '5.5rem',
    transform: 'translateX(-50%)',
    zIndex: '10000',
    maxWidth: 'calc(100vw - 2rem)',
    padding: '0.7rem 1.25rem',
    borderRadius: '9999px',
    background: '#1e293b',
    color: '#ffffff',
    fontSize: '0.875rem',
    fontWeight: '600',
    boxShadow: '0 10px 25px -5px rgba(0,0,0,0.3)',
  });
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

/** Asks the server whether a post can still be viewed. Fails open on network errors. */
export async function isPostAvailable(postId) {
  if (!postId) return true;
  try {
    const res = await fetch(`/api/posts/${postId}/availability`);
    if (!res.ok) return true;
    const data = await res.json();
    return data.available !== false;
  } catch {
    return true;
  }
}

/**
 * Student notification click guard: if the notification points to a post that was taken down,
 * show "Post unavailable" and report false so the caller does not navigate.
 */
export async function ensureNotificationPostAvailable(notif) {
  const url = String(notif?.url || notif?.link || '');
  if (!notif?.post_id || !url.startsWith('/student/')) return true;
  const available = await isPostAvailable(notif.post_id);
  if (!available) showPostUnavailableToast();
  return available;
}

export function dispatchNotificationsUpdated() {
  window.dispatchEvent(new CustomEvent('notifications-updated'));
}

export function cleanNotificationTitle(title) {
  return String(title || '').replace(/^(?:New Campus Event|New Announcement):\s*/i, '').trim();
}

export function formatNotificationDisplay(notif) {
  const pageName = notif?.page_name || 'Campus System';
  const title = cleanNotificationTitle(notif?.title);
  const rawMessage = String(notif?.message || '').trim();
  const isRedundantPostMsg =
    /posted:\s*".*"\.?$/i.test(rawMessage) ||
    /published a new event:\s*".*"\.?$/i.test(rawMessage);

  const summary = isRedundantPostMsg
    ? (String(notif?.type || '').toLowerCase() === 'event'
        ? 'Published a new event'
        : 'Published a new announcement')
    : rawMessage;

  // Split a trailing "Reason: ..." off the message so it can be shown on its own line below.
  const reasonMatch = summary.match(/^([\s\S]*?)\s*\bReason:\s*([\s\S]+)$/i);
  const mainSummary = reasonMatch ? reasonMatch[1].trim() : summary;
  const reason = reasonMatch ? reasonMatch[2].trim() : '';

  return {
    pageName,
    title: title && title.toLowerCase() !== pageName.toLowerCase() ? title : '',
    summary: mainSummary,
    reason,
  };
}

/**
 * Color indicator for a notification, derived automatically from its type and title:
 *  - red   : admin actions that remove or reject content (archived, taken down, removed,
 *            deleted, rejected, suspended, correction requested)
 *  - green : admin approvals (post / event / page approved)
 *  - blue  : everything else (general notices and post-related updates)
 * A server-provided `tone` ('red' | 'green' | 'blue') always wins.
 */
const RED_ACTION_PATTERN = /\b(archived|taken down|take down|takedown|removed|deleted|rejected|declined|suspended|revoked|cancelled|canceled|correction)\b/i;
const GREEN_ACTION_PATTERN = /\b(approved|approval granted|accepted|confirmed|published)\b/i;

export function getNotificationTone(notif) {
  const explicit = String(notif?.tone || '').toLowerCase();
  if (explicit === 'red' || explicit === 'green' || explicit === 'blue') return explicit;

  const text = `${String(notif?.title || '')} ${String(notif?.message || '')}`;
  if (RED_ACTION_PATTERN.test(text)) return 'red';
  if (GREEN_ACTION_PATTERN.test(text)) return 'green';
  return 'blue';
}

const NOTIFICATION_BADGE_META = {
  green: { icon: 'fa-solid fa-check', bg: '#16a34a' },
  red: { icon: 'fa-solid fa-exclamation', bg: '#dc2626' },
  blue: { icon: 'fa-solid fa-bell', bg: '#2563eb' },
};

/**
 * Facebook-style small corner badge metadata overlaid on the notification avatar.
 * Keeps semantic color meaning (approved/rejected/general) without left bars or tinted borders.
 */
export function getNotificationBadgeMeta(notif) {
  const tone = getNotificationTone(notif);
  if (tone === 'green' || tone === 'red') {
    return { ...NOTIFICATION_BADGE_META[tone], tone };
  }
  const type = String(notif?.type || '').toLowerCase();
  const typeMeta = NOTIFICATION_META_MAP[type];
  return {
    icon: typeMeta?.iconClass || NOTIFICATION_BADGE_META.blue.icon,
    bg: NOTIFICATION_BADGE_META.blue.bg,
    tone: 'blue',
  };
}

/** Clean Facebook-style inline row fallback (no left accent bar or colored outer border). */
export function getNotificationToneStyle(notif) {
  return {
    backgroundColor: notif?.is_read ? '#ffffff' : 'transparent',
    border: 'none',
  };
}

export function getNotificationMeta(type) {
  const key = String(type || 'announcement').toLowerCase();
  return NOTIFICATION_META_MAP[key] || {
    boxClass: 'announcement',
    iconClass: 'fa-solid fa-bullhorn',
    label: type || 'Notice'
  };
}

export function useNotificationCenter(baseEndpoint) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  const fetchNotifications = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      setLoading(false);
      return;
    }

    try {
      const response = await fetch(baseEndpoint, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (response.ok && Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
      }
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
    } finally {
      setLoading(false);
    }
  }, [baseEndpoint]);

  useEffect(() => {
    fetchNotifications();
    const onRefresh = () => fetchNotifications();
    window.addEventListener('notifications-updated', onRefresh);
    window.addEventListener('focus', onRefresh);
    return () => {
      window.removeEventListener('notifications-updated', onRefresh);
      window.removeEventListener('focus', onRefresh);
    };
  }, [fetchNotifications]);

  const handleMarkAsRead = async (notifId, e) => {
    if (e) e.stopPropagation();
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${baseEndpoint}/${notifId}/read`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ is_read: true })
      });
      if (response.ok) {
        setNotifications(prev =>
          prev.map(n => (n.id === notifId ? { ...n, is_read: true } : n))
        );
        dispatchNotificationsUpdated();
      }
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
    }
  };

  const handleToggleRead = async (notifId, nextIsRead, e) => {
    if (e) e.stopPropagation();
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${baseEndpoint}/${notifId}/read`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ is_read: Boolean(nextIsRead) })
      });
      if (response.ok) {
        setNotifications(prev =>
          prev.map(n => (n.id === notifId ? { ...n, is_read: Boolean(nextIsRead) } : n))
        );
        dispatchNotificationsUpdated();
      }
    } catch (err) {
      console.error('Failed to update notification read status:', err);
    }
  };

  const handleMarkAllAsRead = async () => {
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${baseEndpoint}/read-all`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      if (response.ok) {
        setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
        dispatchNotificationsUpdated();
      }
    } catch (err) {
      console.error('Failed to mark all notifications as read:', err);
    }
  };

  const handleToggleArchive = async (notifId, currentArchived, e) => {
    if (e) e.stopPropagation();
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${baseEndpoint}/${notifId}/archive`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ is_archived: !currentArchived })
      });
      if (response.ok) {
        setNotifications(prev =>
          prev.map(n => (n.id === notifId ? { ...n, is_archived: !currentArchived } : n))
        );
        dispatchNotificationsUpdated();
      }
    } catch (err) {
      console.error('Failed to update archive state:', err);
    }
  };

  const handleDelete = async (notifId, e) => {
    if (e) e.stopPropagation();
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`${baseEndpoint}/${notifId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (response.ok) {
        setNotifications(prev => prev.filter(n => n.id !== notifId));
        dispatchNotificationsUpdated();
        return true;
      }
    } catch (err) {
      console.error('Failed to delete notification:', err);
    }
    return false;
  };

  const handleDeleteMany = async (notifIds) => {
    if (!Array.isArray(notifIds) || notifIds.length === 0) return [];
    const token = localStorage.getItem('token');
    try {
      const results = await Promise.all(
        notifIds.map(async (id) => {
          const response = await fetch(`${baseEndpoint}/${id}`, {
            method: 'DELETE',
            headers: {
              'Authorization': `Bearer ${token}`
            }
          });
          return response.ok ? id : null;
        })
      );
      const deletedIds = results.filter((id) => id !== null);
      if (deletedIds.length > 0) {
        const deletedSet = new Set(deletedIds);
        setNotifications(prev => prev.filter(n => !deletedSet.has(n.id)));
        dispatchNotificationsUpdated();
      }
      return deletedIds;
    } catch (err) {
      console.error('Failed to delete notifications:', err);
      return [];
    }
  };

  const handleNotificationClick = async (notif, navigate) => {
    if (!notif.is_read) {
      handleMarkAsRead(notif.id);
    }
    if (notif.url && navigate) {
      if (!(await ensureNotificationPostAvailable(notif))) return;
      navigate(notif.url);
    }
  };

  const unreadCount = notifications.filter(n => !n.is_read && !n.is_archived).length;
  const archivedCount = notifications.filter(n => n.is_archived).length;

  const filteredNotifications = notifications.filter(n => {
    if (filter === 'unread') return !n.is_read && !n.is_archived;
    if (filter === 'archived') return n.is_archived;
    return !n.is_archived;
  });

  return {
    notifications,
    loading,
    filter,
    setFilter,
    unreadCount,
    archivedCount,
    filteredNotifications,
    fetchNotifications,
    handleMarkAsRead,
    handleToggleRead,
    handleMarkAllAsRead,
    handleToggleArchive,
    handleDelete,
    handleDeleteMany,
    handleNotificationClick
  };
}
