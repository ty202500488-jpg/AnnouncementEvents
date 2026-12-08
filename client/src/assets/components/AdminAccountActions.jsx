import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PostPageAvatar, getInitials } from './PortalShellElements';
import NotificationRowActions from './NotificationRowActions';
import { formatPostTimestamp } from '../../utils/dateUtils';
import { formatNotificationDisplay, getNotificationBadgeMeta } from '../../utils/notificationUtils';
import { performSecureLogout } from './ProtectedRoute';
import '../../pages/styles/Notification.css';

const AdminAccountActions = ({ showDivider = true }) => {
  const navigate = useNavigate();

  const [user, setUser] = useState({
    displayName: 'Western Mindanao State University',
    subtitle: 'System Administrator',
    avatarUrl: ''
  });

  const [showProfileDropdown, setShowProfileDropdown] = useState(false);
  const profileDropdownRef = useRef(null);

  const [notifications, setNotifications] = useState([]);
  const [loadingNotifs, setLoadingNotifs] = useState(true);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [showAllNotifsInDropdown, setShowAllNotifsInDropdown] = useState(false);
  const [notifTab, setNotifTab] = useState('all');
  const [openRowMenuId, setOpenRowMenuId] = useState(null);
  const notifDropdownRef = useRef(null);
  const notifMenuRef = useRef(null);

  const closeRowMenu = useCallback(() => setOpenRowMenuId(null), []);
  const toggleRowMenu = useCallback((id) => {
    setOpenRowMenuId((prev) => (prev === id ? null : id));
  }, []);

  useEffect(() => {
    if (!showNotifDropdown) {
      setShowNotifMenu(false);
      setShowAllNotifsInDropdown(false);
      setOpenRowMenuId(null);
    }
  }, [showNotifDropdown]);

  useEffect(() => {
    if (!showNotifMenu) return undefined;
    const handleOutside = (e) => {
      if (notifMenuRef.current && !notifMenuRef.current.contains(e.target)) {
        setShowNotifMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showNotifMenu]);

  const fetchAdminNotifications = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      setLoadingNotifs(false);
      return;
    }
    try {
      const response = await fetch('/api/admin/notifications', {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (response.ok && Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
      }
    } catch (err) {
      console.warn('Failed to fetch admin notifications:', err);
    } finally {
      setLoadingNotifs(false);
    }
  }, []);

  const loadAdminIdentity = useCallback(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        setUser((prev) => ({
          displayName: parsed.page_name || prev.displayName || 'Western Mindanao State University',
          subtitle: 'System Administrator',
          avatarUrl: parsed.avatar_url || prev.avatarUrl || ''
        }));
      } catch (err) {
        console.error('Failed to parse admin user data:', err);
      }
    }

    const token = localStorage.getItem('token');
    if (token) {
      fetch('/api/admin/official-page', {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.page) {
            setUser({
              displayName: data.page.page_name || 'Western Mindanao State University',
              subtitle: 'System Administrator',
              avatarUrl: data.page.avatar_url || ''
            });
          }
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    loadAdminIdentity();
    fetchAdminNotifications();

    const pollId = setInterval(() => {
      fetchAdminNotifications();
    }, 30000);

    const onNotificationsUpdated = () => fetchAdminNotifications();
    window.addEventListener('storage', loadAdminIdentity);
    window.addEventListener('notifications-updated', onNotificationsUpdated);
    window.addEventListener('focus', onNotificationsUpdated);

    const handleClickOutside = (e) => {
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(e.target)) {
        setShowProfileDropdown(false);
      }
      if (
        notifDropdownRef.current &&
        !notifDropdownRef.current.contains(e.target) &&
        !e.target.closest?.('[data-notif-row-popover="true"]')
      ) {
        setShowNotifDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      clearInterval(pollId);
      window.removeEventListener('storage', loadAdminIdentity);
      window.removeEventListener('notifications-updated', onNotificationsUpdated);
      window.removeEventListener('focus', onNotificationsUpdated);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [loadAdminIdentity, fetchAdminNotifications]);

  const unreadNotifCount = notifications.filter((n) => !n.is_read && !n.is_archived).length;
  const adminInitials = getInitials(user.displayName, 'WM').slice(0, 2).toUpperCase();

  const handleMarkAllAdminRead = async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const response = await fetch('/api/admin/notifications/read-all', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      if (response.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
        window.dispatchEvent(new CustomEvent('notifications-updated'));
      }
    } catch (err) {
      console.warn('Failed to mark admin notifications as read:', err);
    }
  };

  const handleToggleAdminNotifRead = async (notif) => {
    const token = localStorage.getItem('token');
    if (!token) return;
    const nextIsRead = !notif.is_read;
    try {
      const response = await fetch(`/api/admin/notifications/${notif.id}/read`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ is_read: nextIsRead })
      });
      if (response.ok) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, is_read: nextIsRead } : n))
        );
        window.dispatchEvent(new CustomEvent('notifications-updated'));
      }
    } catch (err) {
      console.warn('Failed to toggle admin notification read status:', err);
    }
  };

  const handleDeleteAdminNotif = async (notif) => {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const response = await fetch(`/api/admin/notifications/${notif.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      if (response.ok) {
        setNotifications((prev) => prev.filter((n) => n.id !== notif.id));
        window.dispatchEvent(new CustomEvent('notifications-updated'));
      }
    } catch (err) {
      console.warn('Failed to delete admin notification:', err);
    }
  };

  const handleAdminNotifClick = async (notif) => {
    if (!notif.is_read) {
      const token = localStorage.getItem('token');
      if (token) {
        try {
          const response = await fetch(`/api/admin/notifications/${notif.id}/read`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            }
          });
          if (response.ok) {
            setNotifications((prev) =>
              prev.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n))
            );
            window.dispatchEvent(new CustomEvent('notifications-updated'));
          }
        } catch (err) {
          console.warn('Failed to mark admin notification as read:', err);
        }
      }
    }
    setShowNotifDropdown(false);
    navigate(notif.url || '/admin/post-approval?tab=pending');
  };

  const handleLogout = async () => {
    await performSecureLogout();
    window.location.href = '/auth';
  };

  return (
    <div className="admin-account-actions">
      {showDivider && <span className="admin-account-divider" aria-hidden="true" />}

      {/* Notifications Dropdown */}
      <div ref={notifDropdownRef} style={{ position: 'relative', flexShrink: 0 }}>
        <button
          type="button"
          className="admin-inline-bell-btn"
          onClick={() => {
            const next = !showNotifDropdown;
            setShowNotifDropdown(next);
            if (next) fetchAdminNotifications();
          }}
          aria-label="Notifications"
          aria-expanded={showNotifDropdown}
        >
          <i className="fa-regular fa-bell" aria-hidden="true"></i>
          {unreadNotifCount > 0 && (
            <span className="admin-inline-bell-badge">
              {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
            </span>
          )}
        </button>

        {showNotifDropdown && (() => {
          const INITIAL_DROPDOWN_NOTIFS = 5;
          const activeNotifs = notifications.filter((n) => !n.is_archived);
          const displayedNotifs = notifTab === 'unread'
            ? activeNotifs.filter((n) => !n.is_read)
            : activeNotifs;
          const visibleDropdownNotifs = showAllNotifsInDropdown
            ? displayedNotifs
            : displayedNotifs.slice(0, INITIAL_DROPDOWN_NOTIFS);
          const hasMoreNotifs = !showAllNotifsInDropdown && displayedNotifs.length > INITIAL_DROPDOWN_NOTIFS;

          return (
            <div className="admin-notif-dropdown fb-notif-dropdown">
              <div className="fb-notif-dropdown-top">
                <div className="fb-notif-dropdown-header">
                  <span className="fb-notif-dropdown-title">Notifications</span>
                  <div className="fb-notif-menu-wrap" ref={notifMenuRef}>
                    <button
                      type="button"
                      className={`fb-notif-menu-trigger ${showNotifMenu ? 'is-open' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowNotifMenu((prev) => !prev);
                      }}
                      aria-label="Notification options"
                      aria-expanded={showNotifMenu}
                      aria-haspopup="menu"
                    >
                      <i className="fa-solid fa-ellipsis" aria-hidden="true"></i>
                    </button>

                    {showNotifMenu && (
                      <div className="fb-notif-options-popover" role="menu" aria-label="Notification options">
                        <button
                          type="button"
                          role="menuitem"
                          className="fb-notif-option-item"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowNotifMenu(false);
                            handleMarkAllAdminRead();
                          }}
                          disabled={unreadNotifCount === 0}
                        >
                          <i className="fa-solid fa-check-double" aria-hidden="true"></i>
                          <span>Mark all as read</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="fb-notif-option-item"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowNotifMenu(false);
                            setShowNotifDropdown(false);
                            navigate('/admin/settings');
                          }}
                        >
                          <i className="fa-solid fa-gear" aria-hidden="true"></i>
                          <span>Notification settings</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="fb-notif-option-item"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowNotifMenu(false);
                            setShowNotifDropdown(false);
                            navigate('/admin/post-approval?tab=pending');
                          }}
                        >
                          <i className="fa-solid fa-clipboard-check" aria-hidden="true"></i>
                          <span>Open Post Approvals</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="fb-notif-filter-row" role="tablist" aria-label="Filter notifications">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={notifTab === 'all'}
                    className={`fb-notif-filter-pill ${notifTab === 'all' ? 'active' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setNotifTab('all');
                      setShowAllNotifsInDropdown(false);
                    }}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={notifTab === 'unread'}
                    className={`fb-notif-filter-pill ${notifTab === 'unread' ? 'active' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setNotifTab('unread');
                      setShowAllNotifsInDropdown(false);
                    }}
                  >
                    Unread
                    {unreadNotifCount > 0 && (
                      <span className="fb-notif-pill-count">{unreadNotifCount > 99 ? '99+' : unreadNotifCount}</span>
                    )}
                  </button>
                </div>
              </div>

              <div className="fb-notif-list">
                {loadingNotifs ? (
                  <div className="fb-notif-empty">Loading notifications...</div>
                ) : displayedNotifs.length === 0 ? (
                  <div className="fb-notif-empty">
                    {notifTab === 'unread' ? 'No unread notifications' : 'No pending notifications'}
                  </div>
                ) : (
                  <>
                    {visibleDropdownNotifs.map((notif) => {
                      const { pageName, title: displayTitle, summary, reason } = formatNotificationDisplay(notif);
                      const badge = getNotificationBadgeMeta(notif);
                      return (
                        <div
                          key={notif.id}
                          className={`fb-notif-row ${notif.is_read ? 'read' : 'unread'} ${openRowMenuId === notif.id ? 'menu-open' : ''}`}
                          onClick={() => handleAdminNotifClick(notif)}
                        >
                          <div className="fb-notif-avatar-wrap">
                            <PostPageAvatar
                              avatarUrl={notif.page_avatar_url}
                              label={pageName}
                              fallbackCode={notif.page_code}
                              size="2.15rem"
                            />
                            <span
                              className="fb-notif-avatar-badge"
                              style={{ backgroundColor: badge.bg }}
                              aria-hidden="true"
                            >
                              <i className={badge.icon}></i>
                            </span>
                          </div>

                          <div className="fb-notif-content">
                            <p className="fb-notif-copy">
                              <strong className="fb-notif-actor">{pageName}</strong>
                              {displayTitle && (
                                <span className="fb-notif-headline"> — {displayTitle}</span>
                              )}
                            </p>
                            {summary && (
                              <p className="fb-notif-summary">{summary}</p>
                            )}
                            {reason && (
                              <p className="fb-notif-reason">
                                <strong>Reason:</strong> {reason}
                              </p>
                            )}
                            <span className="fb-notif-time">
                              {formatPostTimestamp(notif.created_at)}
                            </span>
                          </div>

                          <NotificationRowActions
                            notif={notif}
                            isOpen={openRowMenuId === notif.id}
                            onToggle={toggleRowMenu}
                            onClose={closeRowMenu}
                            onToggleRead={handleToggleAdminNotifRead}
                            onDelete={handleDeleteAdminNotif}
                          />
                        </div>
                      );
                    })}

                    {hasMoreNotifs && (
                      <button
                        type="button"
                        className="fb-notif-load-more-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowAllNotifsInDropdown(true);
                        }}
                      >
                        See previous notifications
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Compact Circular Profile Avatar + Dropdown */}
      <div ref={profileDropdownRef} style={{ position: 'relative', flexShrink: 0 }}>
        <button
          type="button"
          className={`admin-inline-avatar-btn ${showProfileDropdown ? 'is-open' : ''}`}
          onClick={() => setShowProfileDropdown((prev) => !prev)}
          aria-expanded={showProfileDropdown}
          aria-label="Account menu"
          title={user.displayName}
        >
          <span className="admin-inline-avatar-circle">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.displayName}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : (
              adminInitials
            )}
          </span>
          <span className="admin-inline-avatar-caret" aria-hidden="true">
            <i className="fa-solid fa-chevron-down"></i>
          </span>
        </button>

        {showProfileDropdown && (
          <div className="admin-inline-profile-menu" role="menu">
            <Link
              to="/admin/profile"
              onClick={() => setShowProfileDropdown(false)}
              className="admin-inline-profile-header"
            >
              <span className="admin-inline-profile-avatar">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.displayName}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  adminInitials
                )}
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="admin-inline-profile-name">{user.displayName}</div>
                <div className="admin-inline-profile-sub">{user.subtitle}</div>
              </div>
            </Link>

            <Link
              to="/admin/settings"
              onClick={() => setShowProfileDropdown(false)}
              className="admin-inline-profile-item"
              role="menuitem"
            >
              <i className="fa-solid fa-gear" aria-hidden="true"></i>
              <span>Settings</span>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="admin-inline-profile-item is-danger"
              role="menuitem"
            >
              <i className="fa-solid fa-right-from-bracket" aria-hidden="true"></i>
              <span>Logout</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminAccountActions;
