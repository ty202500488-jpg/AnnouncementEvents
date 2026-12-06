import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import logo from '../../assets/images/wmsu-logo.png';
import { PostPageAvatar, PortalMobileBottomNav, getInitials } from './PortalShellElements';
import NotificationRowActions from './NotificationRowActions';
import { formatPostTimestamp } from '../../utils/dateUtils';
import { formatNotificationDisplay, getNotificationBadgeMeta } from '../../utils/notificationUtils';
import { performSecureLogout } from './ProtectedRoute';
import '../../pages/styles/AdminDashboard.css';
import '../../pages/styles/Notification.css';
import revealStyles from '../../styles/DashboardReveal.module.css';

const AdminLayout = ({ children, headerCenter = null, fullBleed = false }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [shouldReveal] = useState(() => Boolean(location.state?.dashboardReveal));

  // Mobile menu toggle state
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Admin Official Page State
  const [user, setUser] = useState({
    displayName: 'Western Mindanao State University',
    subtitle: 'System Administrator',
    avatarUrl: ''
  });

  // Profile Dropdown State & Logic
  const [showProfileDropdown, setShowProfileDropdown] = useState(false);
  const profileDropdownRef = useRef(null);

  // Notification State & Dropdown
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

  // Sidebar Pending Counts State
  const [sidebarCounts, setSidebarCounts] = useState({
    pendingPosts: 0,
    pendingPages: 0
  });

  const unreadNotifCount = notifications.filter(n => !n.is_read && !n.is_archived).length;

  const fetchAdminSidebarCounts = async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    };
    try {
      const response = await fetch('/api/admin/sidebar-counts', { headers });
      if (response.ok) {
        const data = await response.json();
        setSidebarCounts({
          pendingPosts: Number(data.pendingPosts) || 0,
          pendingPages: Number(data.pendingPages) || 0
        });
        return;
      }

      // Fallback to existing overview endpoint if server hasn't restarted for /sidebar-counts
      const dashRes = await fetch('/api/admin/overview', { headers });
      if (dashRes.ok) {
        const dashData = await dashRes.json();
        const pending = dashData?.kpis?.pendingApprovals || {};
        setSidebarCounts({
          pendingPosts: Number(pending.pendingPosts) || 0,
          pendingPages: Number(pending.pendingPages) || 0
        });
      }
    } catch (err) {
      console.warn('Failed to fetch admin sidebar counts:', err);
    }
  };

  const fetchAdminNotifications = async () => {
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
  };

  const loadAdminIdentity = () => {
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
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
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
  };

  useEffect(() => {
    loadAdminIdentity();
    window.addEventListener('storage', loadAdminIdentity);

    fetchAdminNotifications();
    fetchAdminSidebarCounts();
    const pollId = setInterval(() => {
      fetchAdminNotifications();
      fetchAdminSidebarCounts();
    }, 30000);
    const onNotificationsUpdated = () => {
      fetchAdminNotifications();
      fetchAdminSidebarCounts();
    };
    const onCountsUpdated = () => fetchAdminSidebarCounts();
    window.addEventListener('notifications-updated', onNotificationsUpdated);
    window.addEventListener('admin-counts-updated', onCountsUpdated);
    window.addEventListener('focus', onNotificationsUpdated);

    // Click outside listener for dropdowns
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
      window.removeEventListener('admin-counts-updated', onCountsUpdated);
      window.removeEventListener('focus', onNotificationsUpdated);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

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
        setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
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
        setNotifications(prev =>
          prev.map(n => (n.id === notif.id ? { ...n, is_read: nextIsRead } : n))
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
        setNotifications(prev => prev.filter(n => n.id !== notif.id));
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
            setNotifications(prev => prev.map(n => (n.id === notif.id ? { ...n, is_read: true } : n)));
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

  const navigationSections = [
    {
      title: 'Main Navigation',
      items: [
        { label: 'Overview', path: '/admin', aliases: ['/admin', '/admin/dashboard'], icon: 'fa-solid fa-chart-pie' },
        { label: 'Campus Feed', path: '/admin/content-feed', aliases: ['/admin/content-feed'], icon: 'fa-solid fa-newspaper' },
      ],
    },
    {
      title: 'Management',
      items: [
        { label: 'Post Approvals', path: '/admin/post-approval', aliases: ['/admin/post-approval', '/admin/posts', '/admin/moderation'], icon: 'fa-solid fa-file-circle-check', badgeCount: sidebarCounts.pendingPosts },
        { label: 'Page Management', path: '/admin/pages', aliases: ['/admin/pages'], icon: 'fa-solid fa-layer-group', badgeCount: sidebarCounts.pendingPages },
        { label: 'User Management', path: '/admin/users', aliases: ['/admin/users'], icon: 'fa-solid fa-users' },
      ],
    },
    {
      title: 'Records & Analytics',
      items: [
        { label: 'Archives', path: '/admin/archives', aliases: ['/admin/archives'], icon: 'fa-solid fa-box-archive' },
        { label: 'Reports', path: '/admin/reports', aliases: ['/admin/reports'], icon: 'fa-solid fa-chart-line' },
        { label: 'Audit Logs', path: '/admin/audit-logs', aliases: ['/admin/audit-logs'], icon: 'fa-solid fa-clipboard-list' },
      ],
    },
    {
      title: 'Administration',
      items: [
        { label: 'My Profile', path: '/admin/profile', aliases: ['/admin/profile', '/admin/mypage/profile'], icon: 'fa-solid fa-user' },
        { label: 'System Settings', path: '/admin/settings', aliases: ['/admin/settings'], icon: 'fa-solid fa-sliders' },
      ],
    },
  ];

  const adminInitials = getInitials(user.displayName, 'WM');

  return (
    <div className={`admin-dashboard-container ${shouldReveal ? revealStyles.workspaceReveal : ''}`}>
      {/* ==================== HEADER BAR ==================== */}
      <header className="header">
        <div className="admin-header-inner">
          {/* Left Brand Logo + Mobile Sidebar Toggle */}
          <div className="admin-header-brand">
            <button
              type="button"
              className="admin-sidebar-toggle"
              onClick={() => setIsMobileMenuOpen((prev) => !prev)}
              aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={isMobileMenuOpen}
            >
              <i className={`fa-solid ${isMobileMenuOpen ? 'fa-xmark' : 'fa-bars'}`}></i>
            </button>
            <Link to="/admin" className="admin-brand-link" aria-label="CRIMSON Admin Home">
              <img
                src={logo}
                alt="WMSU Crimson Logo"
                style={{ height: '48px', width: '48px', objectFit: 'contain', borderRadius: '50%' }}
              />
              <span
                className="admin-brand-wordmark"
                style={{ fontFamily: "'Unbounded', sans-serif", fontWeight: 800, letterSpacing: '0.05em' }}
              >
                CRIM<span className="admin-brand-accent">SON</span>
              </span>
            </Link>
          </div>

          {headerCenter && (
            <div className="admin-header-center">
              {headerCenter}
            </div>
          )}

          {/* Right Header Actions */}
          <div className="header-right">
            {/* Notifications Dropdown */}
            <div ref={notifDropdownRef} style={{ position: 'relative', flexShrink: 0 }}>
              <button
                type="button"
                className="bell-btn icon-btn"
                onClick={() => {
                  const next = !showNotifDropdown;
                  setShowNotifDropdown(next);
                  if (next) fetchAdminNotifications();
                }}
                aria-label="Notifications"
              >
                <i className="fa-solid fa-bell" style={{ fontSize: '0.95rem' }}></i>
                {unreadNotifCount > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: '-2px',
                      right: '-2px',
                      backgroundColor: '#881337',
                      color: '#ffffff',
                      fontSize: '10px',
                      fontWeight: 700,
                      padding: '1px 5px',
                      borderRadius: '9999px',
                      lineHeight: 1.3
                    }}
                  >
                    {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                  </span>
                )}
              </button>

              {showNotifDropdown && (() => {
                const INITIAL_DROPDOWN_NOTIFS = 5;
                const activeNotifs = notifications.filter(n => !n.is_archived);
                const displayedNotifs = notifTab === 'unread'
                  ? activeNotifs.filter(n => !n.is_read)
                  : activeNotifs;
                const visibleDropdownNotifs = showAllNotifsInDropdown
                  ? displayedNotifs
                  : displayedNotifs.slice(0, INITIAL_DROPDOWN_NOTIFS);
                const hasMoreNotifs = !showAllNotifsInDropdown && displayedNotifs.length > INITIAL_DROPDOWN_NOTIFS;

                return (
                <div className="admin-notif-dropdown fb-notif-dropdown">
                  <div className="fb-notif-dropdown-top">
                    <div className="fb-notif-dropdown-header">
                      <span className="fb-notif-dropdown-title">
                        Notifications
                      </span>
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
                              disabled={unreadNotifCount === 0}
                              onClick={() => {
                                setShowNotifMenu(false);
                                handleMarkAllAdminRead();
                              }}
                            >
                              <i className="fa-solid fa-check" aria-hidden="true"></i>
                              <span>Mark all as read</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="fb-notif-option-item"
                              onClick={() => {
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
                              onClick={() => {
                                setShowNotifMenu(false);
                                setShowNotifDropdown(false);
                                navigate('/admin/post-approval?tab=pending');
                              }}
                            >
                              <i className="fa-solid fa-display" aria-hidden="true"></i>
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
                        onClick={() => {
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
                        onClick={() => {
                          setNotifTab('unread');
                          setShowAllNotifsInDropdown(false);
                        }}
                      >
                        <span>Unread</span>
                        {unreadNotifCount > 0 && (
                          <span className="fb-notif-pill-count">{unreadNotifCount > 99 ? '99+' : unreadNotifCount}</span>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="fb-notif-list">
                    {loadingNotifs ? (
                      <div className="fb-notif-empty">
                        Loading notifications...
                      </div>
                    ) : displayedNotifs.length === 0 ? (
                      <div className="fb-notif-empty">
                        {notifTab === 'unread' ? 'No unread notifications' : 'No pending notifications'}
                      </div>
                    ) : (
                      <>
                        {visibleDropdownNotifs.map(notif => {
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
                                  size="2.75rem"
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

            {/* Profile Dropdown Component */}
            <div ref={profileDropdownRef} style={{ position: 'relative', flexShrink: 0 }}>
              <button
                type="button"
                className="admin-profile-trigger"
                onClick={() => setShowProfileDropdown(!showProfileDropdown)}
                aria-expanded={showProfileDropdown}
                aria-label="Account menu"
              >
                <span className="admin-avatar-badge" aria-hidden="true" style={{ overflow: 'hidden' }}>
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt={user.displayName} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  ) : (
                    adminInitials
                  )}
                </span>
                <div className="profile-details-text" style={{ textAlign: 'left', minWidth: 0, overflow: 'hidden' }}>
                  <div style={{ fontWeight: 600, color: '#1e293b', fontSize: '0.8125rem', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {user.displayName}
                  </div>
                  <div style={{ fontSize: '10px', color: '#64748b', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {user.subtitle}
                  </div>
                </div>
                <i className="fa-solid fa-chevron-down" style={{ color: '#94a3b8', fontSize: '10px', flexShrink: 0 }}></i>
              </button>

              {showProfileDropdown && (
                <div 
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 0.5rem)',
                    right: 0,
                    width: '240px',
                    backgroundColor: '#ffffff',
                    borderRadius: '0.75rem',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)',
                    zIndex: 100,
                    padding: '0.5rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.25rem'
                  }}
                >
                  <Link
                    to="/admin/profile"
                    onClick={() => setShowProfileDropdown(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      padding: '0.5rem 0.65rem',
                      borderRadius: '0.5rem',
                      textDecoration: 'none',
                      borderBottom: '1px solid #cbd5e1',
                      marginBottom: '0.25rem',
                      paddingBottom: '0.65rem',
                      transition: 'background 0.15s'
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    <span style={{ width: '34px', height: '34px', borderRadius: '50%', backgroundColor: '#7B0D1E', color: '#ffffff', fontSize: '0.75rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden', letterSpacing: '-0.02em' }}>
                      {user.avatarUrl ? (
                        <img src={user.avatarUrl} alt={user.displayName} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                      ) : (
                        adminInitials
                      )}
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {user.displayName}
                      </div>
                      <div style={{ fontSize: '11px', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {user.subtitle}
                      </div>
                    </div>
                  </Link>

                  <Link to="/admin/settings" onClick={() => setShowProfileDropdown(false)} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 0.75rem', borderRadius: '0.375rem', fontSize: '0.8125rem', color: '#334155', textDecoration: 'none' }}>
                    <i className="fa-solid fa-gear" style={{ width: '16px', color: '#64748b' }}></i> Settings
                  </Link>

                  <div style={{ marginTop: '0.15rem' }}>
                    <button 
                      onClick={handleLogout} 
                      style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 0.75rem', borderRadius: '0.375rem', fontSize: '0.8125rem', color: '#e11d48', background: 'none', border: 'none', width: '100%', cursor: 'pointer' }}
                    >
                      <i className="fa-solid fa-right-from-bracket" style={{ width: '16px' }}></i> Logout
                    </button>
                  </div>
                </div>
              )}
            </div>

          </div>
        </div>
      </header>

      {/* ==================== MAIN BODY LAYOUT ==================== */}
      <div className="app-container">
        {isMobileMenuOpen && (
          <div
            className="admin-sidebar-backdrop"
            onClick={() => setIsMobileMenuOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* DOCKED CRIMSON SIDEBAR */}
        <aside className={`sidebar ${isMobileMenuOpen ? 'is-open' : ''}`} aria-label="Admin Navigation">
          <nav className="admin-sidebar-nav">
            {navigationSections.map((section, sectionIdx) => (
              <React.Fragment key={sectionIdx}>
                <div className="nav-section-title">{section.title}</div>
                <ul className="nav-list">
                  {section.items.map((item, itemIdx) => {
                    const isActive = item.aliases
                      ? item.aliases.includes(location.pathname)
                      : location.pathname === item.path;
                    const staggerIndex =
                      navigationSections
                        .slice(0, sectionIdx)
                        .reduce((acc, s) => acc + s.items.length, 0) + itemIdx;
                    return (
                      <li
                        key={itemIdx}
                        className={shouldReveal ? revealStyles.staggerSidebarItem : undefined}
                        style={shouldReveal ? { '--dr-stagger-index': staggerIndex } : undefined}
                      >
                        <Link
                          to={item.path}
                          className={`nav-item-link ${isActive ? 'active' : ''}`}
                          title={item.label}
                          onClick={() => setIsMobileMenuOpen(false)}
                        >
                          <div className="nav-item-content">
                            <i className={`${item.icon} nav-icon`}></i>
                            <span className="nav-item-text">{item.label}</span>
                          </div>
                          {item.badgeCount > 0 && (
                            <span className="admin-sidebar-badge" aria-label={`${item.badgeCount} pending`}>
                              {item.badgeCount > 99 ? '99+' : item.badgeCount}
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </React.Fragment>
            ))}
          </nav>
        </aside>

        {/* MAIN VIEWPORT CANVAS */}
        <main className={`main-viewport ${fullBleed ? 'admin-main-fullbleed' : ''}`}>
          <div className="admin-viewport-body">
            {children}
          </div>

          {!fullBleed && (
            <footer className="admin-portal-footer">
              <div className="admin-footer-copy">
                &copy; {new Date().getFullYear()} <strong>CRIMSON</strong> &middot; WMSU Campus Portal. All rights reserved.
              </div>
            </footer>
          )}
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <PortalMobileBottomNav
        context="admin"
        activePage={
          location.pathname.startsWith('/admin/content-feed')
            ? 'content-feed'
            : location.pathname.startsWith('/admin/post-approval') || location.pathname.startsWith('/admin/posts')
              ? 'post-approval'
              : location.pathname.startsWith('/admin/pages')
                ? 'pages'
                : location.pathname.startsWith('/admin/users')
                  ? 'users'
                  : location.pathname === '/admin' || location.pathname.startsWith('/admin/dashboard')
                    ? 'dashboard'
                    : ''
        }
        pendingPostsCount={sidebarCounts.pendingPosts}
        pendingPagesCount={sidebarCounts.pendingPages}
        onNavigate={() => setIsMobileMenuOpen(false)}
      />
    </div>
  );
};

export default AdminLayout;