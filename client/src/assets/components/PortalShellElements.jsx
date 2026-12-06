import { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import '../../pages/styles/PortalShell.css';
import logo from '../images/wmsu-logo.png';
import QRCheckInScanner from './QRCheckInScanner';
import { formatPostTimestamp } from '../../utils/dateUtils';
import { formatNotificationDisplay, getNotificationToneStyle } from '../../utils/notificationUtils';
import { getAttendanceButtonState } from '../../utils/attendanceUtils';

const MAX_COLLAPSED_DEPTS = 5;

/**
 * Build standardized profile dropdown items for all non-admin portal views.
 */
export function buildPortalProfileMenuItems({
  role = 'student',
  hasApprovedPage = false,
  swapDashboardHref,
  onSwapDashboard,
  swapTargetName = '',
  swapTargetInitials = '',
  extraItems = [],
} = {}) {
  const isMyPage = role === 'mypage';
  const isStaff = role === 'staff';
  const items = [];

  if ((isStaff || isMyPage) && hasApprovedPage && (swapDashboardHref || onSwapDashboard)) {
    items.push({
      isSwapItem: true,
      label: swapTargetName || 'Switch Now',
      initials: swapTargetInitials || getInitials(swapTargetName, 'SW'),
      href: swapDashboardHref || (isMyPage ? '/staff/dashboard' : '/staff/mypage/dashboard'),
      icon: 'fa-solid fa-repeat',
      iconColor: '#7B0D1E',
      onClick: onSwapDashboard,
    });
  }

  const followingHref = isMyPage
    ? '/staff/mypage/following'
    : isStaff
      ? '/staff/following'
      : '/student/following';

  const settingsHref = isMyPage
    ? '/staff/mypage/settings'
    : isStaff
      ? '/staff/settings'
      : '/student/settings';

  const myEventsItem = !isMyPage
    ? [
        {
          label: 'My Events',
          href: isStaff ? '/staff/my-events' : '/student/my-events',
          icon: 'fa-solid fa-calendar-check',
        },
      ]
    : [];

  items.push(
    ...extraItems,
    ...myEventsItem,
    {
      label: 'Following',
      href: followingHref,
      icon: 'fa-solid fa-building-columns',
    },
    {
      label: 'Settings',
      href: settingsHref,
      icon: 'fa-solid fa-gear',
    }
  );

  return items;
}

/**
 * Derive a short 2-3 character monogram from a full name or department title.
 */
export function getInitials(label, fallback = 'WM') {
  if (!label || typeof label !== 'string') return fallback;
  const words = label
    .trim()
    .split(/\s+/)
    .filter((word) => word && !['of', 'and', 'for', 'the'].includes(word.toLowerCase()));
  if (words.length === 0) return fallback;
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return words
    .map((word) => word[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
}

/**
 * Desktop Facebook-style centered icon navigation tabs rendered inside the 56px top bar.
 */
export function PortalHeaderCenterTabs({ tabs, activePage }) {
  return (
    <nav className="fb-header-tabs" aria-label="Primary portal navigation">
      {tabs.map((tab) => {
        const isActive = activePage === tab.id;
        return (
          <a
            key={tab.id}
            href={tab.href}
            title={tab.label}
            aria-label={tab.label}
            aria-current={isActive ? 'page' : undefined}
            className={`fb-header-tab ${isActive ? 'is-active' : ''}`}
          >
            <span className="fb-header-tab-pill">
              <i className={tab.icon} aria-hidden="true"></i>
            </span>
          </a>
        );
      })}
    </nav>
  );
}

const MEGAPHONE_SVG = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ width: '1.1rem', height: '1.1rem' }}>
    <path d="M20.2 3.2c.5-.2 1.1.2 1.1.8v14c0 .6-.6 1-1.1.8l-7.7-3.1H9v3.6c0 .8-.7 1.5-1.5 1.5h-1c-.8 0-1.5-.7-1.5-1.5v-3.6H4.5C3.1 15.7 2 14.6 2 13.2V9.8C2 8.4 3.1 7.3 4.5 7.3h8l7.7-4.1z" />
  </svg>
);

/**
 * Shared mobile bottom navigation bar for consistent navigation across Student, Staff, MyPage, and Admin portals.
 */
export function PortalMobileBottomNav({
  context = 'student',
  activePage = '',
  unreadNotifCount = 0,
  pendingPostsCount = 0,
  pendingPagesCount = 0,
  onNavigate,
}) {
  const navConfigs = {
    student: [
      { id: 'home', label: 'Home', to: '/student/dashboard', icon: 'fa-solid fa-house' },
      { id: 'announcements', label: 'Updates', to: '/student/announcements', customIcon: MEGAPHONE_SVG },
      { id: 'events', label: 'Events', to: '/student/events', icon: 'fa-solid fa-calendar-days' },
      { id: 'notifications', label: 'Alerts', to: '/student/notifications', icon: 'fa-solid fa-bell', badge: unreadNotifCount },
      { id: 'profile', label: 'Profile', to: '/student/profile', icon: 'fa-solid fa-user' },
    ],
    staff: [
      { id: 'home', label: 'Home', to: '/staff/dashboard', icon: 'fa-solid fa-house' },
      { id: 'announcements', label: 'Updates', to: '/staff/announcements', customIcon: MEGAPHONE_SVG },
      { id: 'events', label: 'Events', to: '/staff/events', icon: 'fa-solid fa-calendar-days' },
      { id: 'notifications', label: 'Alerts', to: '/staff/notifications', icon: 'fa-solid fa-bell', badge: unreadNotifCount },
      { id: 'mypage', label: 'My Page', to: '/staff/mypage', icon: 'fa-solid fa-flag' },
      { id: 'profile', label: 'Profile', to: '/staff/profile', icon: 'fa-solid fa-user' },
    ],
    mypage: [
      { id: 'overview', aliases: ['home'], label: 'Home', to: '/staff/mypage/dashboard', icon: 'fa-solid fa-house' },
      { id: 'announcements', label: 'Updates', to: '/staff/mypage/announcements', customIcon: MEGAPHONE_SVG },
      { id: 'events', label: 'Events', to: '/staff/mypage/events', icon: 'fa-solid fa-calendar-days' },
      { id: 'notifications', label: 'Alerts', to: '/staff/mypage/notifications', icon: 'fa-solid fa-bell', badge: unreadNotifCount },
      { id: 'attendance', aliases: ['registrations', 'reports'], label: 'Manage', to: '/staff/mypage/attendance', icon: 'fa-solid fa-clipboard-user' },
      { id: 'profile', label: 'Profile', to: '/staff/mypage/profile', icon: 'fa-solid fa-user' },
    ],
    admin: [
      { id: 'dashboard', aliases: ['overview'], label: 'Overview', to: '/admin/dashboard', icon: 'fa-solid fa-gauge-high' },
      { id: 'content-feed', label: 'Feed', to: '/admin/content-feed', icon: 'fa-solid fa-newspaper' },
      { id: 'post-approval', aliases: ['posts'], label: 'Approvals', to: '/admin/post-approval', icon: 'fa-solid fa-file-circle-check', badge: pendingPostsCount },
      { id: 'pages', label: 'Pages', to: '/admin/pages', icon: 'fa-solid fa-layer-group', badge: pendingPagesCount },
      { id: 'users', label: 'Users', to: '/admin/users', icon: 'fa-solid fa-users' },
    ],
  };

  const items = navConfigs[context] || navConfigs.student;

  const navElement = (
    <nav className="mobile-bottom-nav portal-mobile-nav" aria-label="Mobile Navigation">
      {items.map((item) => {
        const isActive =
          activePage === item.id ||
          (Array.isArray(item.aliases) && item.aliases.includes(activePage));
        const badgeCount = Number(item.badge || 0);

        return (
          <Link
            key={item.id}
            to={item.to}
            onClick={() => onNavigate?.(item.id)}
            className={`mobile-nav-item ${isActive ? 'is-active' : ''}`}
            aria-current={isActive ? 'page' : undefined}
          >
            <span className="mobile-nav-icon-wrap">
              {item.customIcon ? (
                item.customIcon
              ) : (
                <i className={item.icon} aria-hidden="true"></i>
              )}
              {badgeCount > 0 && (
                <span className="mobile-nav-badge" aria-label={`${badgeCount} pending`}>
                  {badgeCount > 99 ? '99+' : badgeCount}
                </span>
              )}
            </span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(navElement, document.body);
  }
  return navElement;
}

/**
 * Borderless right-rail Department Pages list rendered directly on the page canvas.
 */
export function DepartmentPagesSidebarList({
  departments = [],
  loadingDepts = false,
  pageBasePath = '/student/page',
}) {
  const [showAll, setShowAll] = useState(false);
  const hasOverflow = departments.length > MAX_COLLAPSED_DEPTS;
  const visibleDepartments =
    hasOverflow && !showAll ? departments.slice(0, MAX_COLLAPSED_DEPTS) : departments;

  return (
    <div className="card dept-pages-card">
      <div className="dept-section-header">
        <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
          <i className="fa-solid fa-building-columns" style={{ color: '#881337', fontSize: '0.95rem' }} aria-hidden="true"></i>
          <span>Department Pages</span>
        </h3>
        {hasOverflow && (
          <button
            type="button"
            className="dept-toggle-link"
            onClick={() => setShowAll((prev) => !prev)}
          >
            {showAll ? 'Show Less' : `View All (${departments.length})`}
          </button>
        )}
      </div>

      <div className="dept-list">
        {loadingDepts ? (
          <p className="dept-empty-state">Loading pages...</p>
        ) : departments.length === 0 ? (
          <p className="dept-empty-state">No approved pages found.</p>
        ) : (
          visibleDepartments.map((dept, index) => {
            const badgeLabel = (dept.code || getInitials(dept.name, 'DP')).slice(0, 3).toUpperCase();
            return (
              <a
                key={dept.id || index}
                href={dept.url || `${pageBasePath}/${dept.id}`}
                className="dept-item"
              >
                <span className="dept-badge" aria-hidden="true" style={{ overflow: 'hidden' }}>
                  {dept.avatar_url ? (
                    <img
                      src={dept.avatar_url}
                      alt={dept.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    badgeLabel
                  )}
                </span>
                <div className="dept-info">
                  <span className="dept-title">{dept.name}</span>
                  <span className="dept-sub">
                    {dept.category || dept.subtitle || 'Official Page'}
                  </span>
                </div>
              </a>
            );
          })
        )}

        {hasOverflow && (
          <button
            type="button"
            className="see-more-btn"
            onClick={() => setShowAll((prev) => !prev)}
          >
            <span>{showAll ? 'Show Less' : 'See More'}</span>
            <i
              className={`fa-solid ${showAll ? 'fa-chevron-up' : 'fa-chevron-down'}`}
              aria-hidden="true"
            ></i>
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Standardized MyPage-reference Top Navbar shared by Student, Staff, and MyPage dashboards.
 */
export function PortalNavbar({
  homeHref = '/',
  homeAriaLabel = 'CRIMSON Home',
  isMobileMenuOpen,
  onToggleMobileMenu,
  searchQuery,
  onSearchChange,
  filterCategory,
  onToggleFilter,
  searchPlaceholder,
  searchResults = [],
  isSearching = false,
  showSearchDropdown = false,
  onSelectSearchResult,
  searchContainerRef,
  showQrButton = false,
  qrHref = '/student/attendance/check-in/scan',
  notifications = [],
  loadingNotifs = false,
  unreadNotifCount = 0,
  showNotifDropdown = false,
  onToggleNotifDropdown,
  onMarkAllAsRead,
  onNotifClick,
  notifDropdownRef,
  profileTitle,
  profileSubtitle,
  profileInitials = 'WM',
  profileHref,
  showProfileDropdown = false,
  onToggleProfileDropdown,
  onCloseProfileDropdown,
  profileDropdownRef,
  profileMenuItems = [],
  onLogout,
}) {
  const navigate = useNavigate();
  const [showQrModal, setShowQrModal] = useState(false);
  const qrRole = String(qrHref || '').includes('/staff/') ? 'staff' : 'student';

  useEffect(() => {
    if (!showQrModal) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowQrModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showQrModal]);

  return (
    <>
    <header className="header">
      <div className="header-container">
        {/* Left: Mobile Hamburger + Brand Logo */}
        <div className="fb-header-brand">
          <button
            type="button"
            className="mobile-menu-btn icon-btn"
            onClick={onToggleMobileMenu}
            style={{ color: 'var(--slate-600)', background: 'none', border: 'none', cursor: 'pointer', padding: '0.25rem' }}
            aria-label="Toggle Menu"
          >
            <i className="fa-solid fa-bars" style={{ fontSize: '1.25rem' }}></i>
          </button>
          <a
            href={homeHref}
            onClick={(e) => {
              e.preventDefault();
              navigate(homeHref);
            }}
            className="fb-brand-link"
            aria-label={homeAriaLabel}
          >
            <img
              src={logo}
              alt="CRIMSON Logo"
              className="fb-brand-img"
              style={{ height: '48px', width: '48px', objectFit: 'contain', borderRadius: '50%' }}
            />
            <span
              className="fb-brand-wordmark"
              style={{ fontFamily: "'Unbounded', sans-serif", fontWeight: 800, letterSpacing: '0.05em' }}
            >
              CRIM<span className="fb-brand-accent">SON</span>
            </span>
          </a>
        </div>

        {/* Center: Search Bar */}
        <div className="search-container" ref={searchContainerRef}>
          <div className="search-wrapper">
            <i className="fa-solid fa-magnifying-glass search-icon" aria-hidden="true"></i>
            <input
              type="text"
              placeholder={searchPlaceholder || `Search ${filterCategory === 'all' ? 'Announcements, Events, Departments...' : filterCategory + '...'}`}
              className="search-input"
              aria-label="Search portal"
              value={searchQuery}
              onChange={onSearchChange}
              onFocus={() => searchQuery.trim() && onSelectSearchResult && onSelectSearchResult(null, true)}
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => onSearchChange({ target: { value: '' } })}
                title="Clear search"
                aria-label="Clear search"
              >
                <i className="fa-solid fa-xmark" aria-hidden="true"></i>
              </button>
            )}
            <button
              type="button"
              className={`filter-btn ${filterCategory !== 'all' ? 'is-filtered' : ''}`}
              onClick={onToggleFilter}
              title={`Filter: ${filterCategory.toUpperCase()} (click to switch)`}
              aria-label={`Filter search by category: ${filterCategory}`}
            >
              <i className="fa-solid fa-sliders" aria-hidden="true"></i>
              <span className="filter-btn-label">
                {filterCategory === 'all' ? 'All' : filterCategory.charAt(0).toUpperCase() + filterCategory.slice(1)}
              </span>
            </button>
          </div>

          {showSearchDropdown && (
            <div className="search-dropdown">
              {isSearching ? (
                <p style={{ padding: '0.875rem', fontSize: '0.8125rem', color: '#64748b', textAlign: 'center', margin: 0 }}>
                  <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: '0.5rem', color: '#881337' }} aria-hidden="true"></i>
                  Searching...
                </p>
              ) : searchResults.length === 0 ? (
                <p style={{ padding: '0.875rem', fontSize: '0.8125rem', color: '#64748b', textAlign: 'center', margin: 0 }}>
                  <i className="fa-regular fa-folder-open" style={{ marginRight: '0.5rem', color: '#94a3b8' }} aria-hidden="true"></i>
                  No matching announcements, events, or pages found
                </p>
              ) : (
                searchResults.map((result) => (
                  <a
                    key={result.key || `${result.type || 'item'}-${result.id}`}
                    href={result.url || '#'}
                    className="search-result-item"
                    onClick={(e) => {
                      e.preventDefault();
                      if (onSelectSearchResult) onSelectSearchResult(result, false);
                      if (result.url) navigate(result.url);
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: '#1e293b' }}>
                        {result.title}
                      </div>
                      <div style={{ fontSize: '11px', color: '#64748b', marginTop: '0.1rem' }}>
                        {result.typeLabel || result.type}
                        {result.subtitle ? ` • ${result.subtitle}` : ''}
                      </div>
                    </div>
                    <i className="fa-solid fa-chevron-right" style={{ fontSize: '10px', color: '#94a3b8' }} aria-hidden="true"></i>
                  </a>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right: Actions & Profile Dropdown */}
        <div className="fb-header-actions">
          {showQrButton && (
            <button
              type="button"
              className="icon-btn fb-header-circle-btn fb-qr-btn"
              onClick={() => setShowQrModal(true)}
              title="Scan QR Attendance with Camera"
              aria-label="Scan QR Attendance with Camera"
            >
              <i className="fa-solid fa-qrcode" style={{ fontSize: '0.95rem' }}></i>
            </button>
          )}

          {/* Notifications Dropdown */}
          <div ref={notifDropdownRef} style={{ position: 'relative', flexShrink: 0 }}>
            <button
              type="button"
              className="icon-btn fb-header-circle-btn"
              onClick={onToggleNotifDropdown}
              aria-label="Notifications"
            >
              <i className="fa-solid fa-bell" style={{ fontSize: '1.05rem' }}></i>
              {unreadNotifCount > 0 && (
                <span className="badge-dot" aria-label={`${unreadNotifCount} unread notifications`}>
                  {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                </span>
              )}
            </button>

            {showNotifDropdown && (
              <div
                className="notif-dropdown-menu"
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 0.5rem)',
                  right: 0,
                  width: 'clamp(270px, 82vw, 320px)',
                  backgroundColor: '#ffffff',
                  borderRadius: '0.75rem',
                  border: '1px solid var(--slate-200, #e2e8f0)',
                  boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)',
                  zIndex: 100,
                  padding: '0.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '0.5rem', borderBottom: '1px solid #cbd5e1' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.875rem', color: 'var(--slate-900, #0f172a)' }}>Notifications</div>
                  {unreadNotifCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllAsRead}
                      style={{ background: 'none', border: 'none', color: '#881337', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                    >
                      Mark all as read
                    </button>
                  )}
                </div>

                <div style={{ maxHeight: '280px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
                  {loadingNotifs ? (
                    <p style={{ padding: '1rem', fontSize: '0.8125rem', color: 'var(--slate-400)', textAlign: 'center' }}>Loading notifications...</p>
                  ) : notifications.filter((n) => !n.is_archived).length === 0 ? (
                    <p style={{ padding: '1rem', fontSize: '0.8125rem', color: 'var(--slate-400)', textAlign: 'center' }}>No new notifications</p>
                  ) : (
                    notifications
                      .filter((n) => !n.is_archived)
                      .map((notif) => {
                        const { pageName, title: displayTitle, summary, reason } = formatNotificationDisplay(notif);
                        return (
                        <div
                          key={notif.id}
                          onClick={() => onNotifClick(notif)}
                          style={{
                            padding: '0.625rem 0.75rem',
                            borderRadius: '0.5rem',
                            borderBottom: '1px solid #e2e8f0',
                            ...getNotificationToneStyle(notif),
                            cursor: 'pointer',
                            transition: 'background-color 0.15s ease',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.2rem',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.625rem' }}>
                            <PostPageAvatar
                              avatarUrl={notif.page_avatar_url}
                              label={pageName}
                              fallbackCode={notif.page_code}
                              size="2rem"
                            />
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                                <span style={{ fontWeight: !notif.is_read ? 700 : 600, fontSize: '0.8125rem', color: 'var(--slate-800, #1e293b)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {pageName}
                                </span>
                                <span style={{ fontSize: '10px', color: 'var(--slate-400, #94a3b8)', flexShrink: 0 }}>
                                  {formatPostTimestamp(notif.created_at)}
                                </span>
                              </div>
                              {displayTitle && (
                                <div style={{ fontWeight: 700, fontSize: '0.78rem', color: '#0f172a', marginTop: '0.1rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {displayTitle}
                                </div>
                              )}
                              {summary && (
                                <p style={{ fontSize: '0.725rem', color: 'var(--slate-600, #475569)', margin: '0.1rem 0 0 0', lineHeight: 1.3 }}>
                                  {summary}
                                </p>
                              )}
                              {reason && (
                                <p style={{ fontSize: '0.725rem', color: '#475569', margin: '0.2rem 0 0 0', lineHeight: 1.35 }}>
                                  <strong>Reason:</strong> {reason}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                        );
                      })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Profile Dropdown */}
          <div
            ref={profileDropdownRef}
            className="fb-profile-dropdown-wrap"
            style={{ position: 'relative', flexShrink: 0, minWidth: 0, display: 'flex', alignItems: 'center' }}
          >
            <button
              type="button"
              className="profile-btn fb-profile-trigger"
              onClick={onToggleProfileDropdown}
              aria-expanded={showProfileDropdown}
              aria-label={`Account menu for ${profileTitle || 'user'}`}
              title={profileTitle ? `${profileTitle}${profileSubtitle ? ` · ${profileSubtitle}` : ''}` : 'Account menu'}
            >
              <span className="fb-avatar-badge" aria-hidden="true">{profileInitials}</span>
              <span className="fb-profile-chevron-badge" aria-hidden="true">
                <i className="fa-solid fa-chevron-down"></i>
              </span>
            </button>

            {showProfileDropdown && (
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 0.5rem)',
                  right: 0,
                  width: '210px',
                  backgroundColor: '#ffffff',
                  borderRadius: '0.75rem',
                  border: '1px solid var(--slate-200, #e2e8f0)',
                  boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)',
                  zIndex: 100,
                  padding: '0.5rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.25rem',
                }}
              >
                <a
                  href={profileHref || (qrRole === 'staff' ? '/staff/profile' : '/student/profile')}
                  onClick={(e) => {
                    e.preventDefault();
                    if (onCloseProfileDropdown) onCloseProfileDropdown();
                    navigate(profileHref || (qrRole === 'staff' ? '/staff/profile' : '/student/profile'));
                  }}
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
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--slate-50)')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                >
                  <span style={{ width: '34px', height: '34px', borderRadius: '50%', backgroundColor: '#7B0D1E', color: '#ffffff', fontSize: '0.75rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, letterSpacing: '-0.02em' }}>
                    {profileInitials}
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--slate-800)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {profileTitle}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--slate-500)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                      {profileSubtitle}
                    </div>
                  </div>
                </a>

                {profileMenuItems.map((item) => {
                  if (item.isSwapItem) {
                    return (
                      <div key={item.label} style={{ borderBottom: '1px solid #cbd5e1', marginBottom: '0.25rem', paddingBottom: '0.35rem' }}>
                        <a
                          href={item.href || '#'}
                          onClick={(e) => {
                            e.preventDefault();
                            if (onCloseProfileDropdown) onCloseProfileDropdown();
                            if (item.onClick) {
                              item.onClick();
                            } else if (item.href) {
                              navigate(item.href);
                            }
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.65rem',
                            padding: '0.45rem 0.65rem',
                            borderRadius: '0.5rem',
                            fontSize: '0.8125rem',
                            fontWeight: 700,
                            color: '#0f172a',
                            textDecoration: 'none',
                            transition: 'background 0.15s',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--slate-50)')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                        >
                          <span style={{ position: 'relative', width: '32px', height: '32px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <svg width="32" height="32" viewBox="0 0 36 36" fill="none" aria-hidden="true" style={{ position: 'absolute', inset: 0 }}>
                              <path d="M18 3.5A14.5 14.5 0 0 1 31.8 13.5" stroke="#64748b" strokeWidth="2.2" strokeLinecap="round" />
                              <path d="M32.5 9.5L32.1 14.1L27.7 12.7" stroke="#64748b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                              <path d="M18 32.5A14.5 14.5 0 0 1 4.2 22.5" stroke="#64748b" strokeWidth="2.2" strokeLinecap="round" />
                              <path d="M3.5 26.5L3.9 21.9L8.3 23.3" stroke="#64748b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                            <span style={{ width: '21px', height: '21px', borderRadius: '50%', backgroundColor: '#7B0D1E', color: '#ffffff', fontSize: '9px', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', letterSpacing: '-0.02em' }}>
                              {item.initials}
                            </span>
                          </span>
                          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.label}
                          </span>
                        </a>
                      </div>
                    );
                  }
                  return (
                    <a
                      key={item.label}
                      href={item.href || '#'}
                      onClick={(e) => {
                        e.preventDefault();
                        if (onCloseProfileDropdown) onCloseProfileDropdown();
                        if (item.onClick) {
                          item.onClick();
                        } else if (item.href) {
                          navigate(item.href);
                        }
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        padding: '0.5rem 0.75rem',
                        borderRadius: '0.375rem',
                        fontSize: '0.8125rem',
                        color: 'var(--slate-700)',
                        textDecoration: 'none',
                        transition: 'background 0.15s',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--slate-50)')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <i className={item.icon} style={{ width: '16px', color: item.iconColor || 'var(--slate-500)' }}></i> {item.label}
                    </a>
                  );
                })}

                {typeof onLogout === 'function' && (
                  <div style={{ marginTop: '0.15rem' }}>
                    <button
                      type="button"
                      onClick={() => {
                        if (onCloseProfileDropdown) onCloseProfileDropdown();
                        onLogout();
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        padding: '0.5rem 0.75rem',
                        borderRadius: '0.375rem',
                        fontSize: '0.8125rem',
                        color: 'var(--rose-600)',
                        background: 'none',
                        border: 'none',
                        width: '100%',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--rose-50)')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <i className="fa-solid fa-right-from-bracket" style={{ width: '16px' }}></i> Logout
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
    {showQrModal &&
      createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label="QR Attendance Check-In"
          onClick={() => setShowQrModal(false)}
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
            role={qrRole}
            isModal={true}
            onClose={() => setShowQrModal(false)}
          />
        </div>,
        document.body
      )}
    </>
  );
}

/**
 * Shared Page Profile Header Card used by both MyPageProfile (owner) and PageView (visitor).
 */
export function PageProfileHeader({
  name,
  category,
  description,
  profileImage,
  avatarFallback,
  badges = null,
  actions = null,
}) {
  return (
    <div className="page-profile-card">
      <div className="page-profile-header-row">
        <div className="page-profile-identity">
          <div className="page-profile-avatar">
            {profileImage ? (
              <img src={profileImage} alt={name} />
            ) : (
              avatarFallback
            )}
          </div>

          <div style={{ flex: 1, minWidth: '180px' }}>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--slate-900, #0f172a)', margin: '0 0 0.25rem 0', lineHeight: 1.2 }}>
              {name}
            </h1>
            <p style={{ fontSize: '0.8125rem', fontWeight: 800, color: 'var(--color-accent, #881337)', margin: '0 0 0.75rem 0', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {category}
            </p>
            <p style={{ fontSize: '0.9rem', color: 'var(--slate-600, #475569)', lineHeight: 1.6, margin: '0 0 1rem 0' }}>
              {description || 'No description provided.'}
            </p>
            {badges && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
                {badges}
              </div>
            )}
          </div>
        </div>

        {actions && <div className="page-profile-actions">{actions}</div>}
      </div>
    </div>
  );
}

const PORTAL_STAR_TONES = ['white', 'slate', 'maroon'];

// Deterministic pseudo-random stars so each dot twinkles on its own phase & cadence
const PORTAL_STARS = Array.from({ length: 42 }, (_, index) => {
  const x = ((index * 37 + 11) % 96) + 2;
  const y = ((index * 53 + 7) % 94) + 3;
  const size = 3.5 + ((index * 17) % 4) * 0.5;
  const tone = PORTAL_STAR_TONES[index % PORTAL_STAR_TONES.length];
  const duration = (3.1 + ((index * 13) % 9) * 0.48).toFixed(2);
  const delay = (-(((index * 19) % 17) * 0.43)).toFixed(2);
  return { id: index, x, y, size, tone, duration, delay };
});

/**
 * Ambient twinkling background dots for `.fb-shell-layout` with staggered timings.
 */
export function PortalShellBackdrop() {
  return (
    <div className="fb-shell-backdrop" aria-hidden="true">
      {PORTAL_STARS.map((star) => (
        <span
          key={star.id}
          className={`fb-shell-star fb-shell-star--${star.tone}`}
          style={{
            left: `${star.x}%`,
            top: `${star.y}%`,
            width: `${star.size}px`,
            height: `${star.size}px`,
            animationDuration: `${star.duration}s`,
            animationDelay: `${star.delay}s`,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Consistent circular page avatar used across post cards and post composers.
 */
export function PostPageAvatar({ avatarUrl, label = 'University Office', fallbackCode = null, size = '2.5rem' }) {
  const initials = (fallbackCode || getInitials(label, 'WM')).slice(0, 3).toUpperCase();
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        background: 'linear-gradient(135deg, #9f1239 0%, #881337 100%)',
        color: '#ffffff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 800,
        fontSize: '0.8rem',
        flexShrink: 0,
        overflow: 'hidden',
      }}
    >
      {avatarUrl ? (
        <img src={avatarUrl} alt={label} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        initials
      )}
    </div>
  );
}

/**
 * Normalize a post's audience into 'private', 'followers', or 'public'.
 */
export function normalizePostAudience(audience) {
  const normalized = String(audience || '').trim().toLowerCase();
  if (normalized === 'private') return 'private';
  if (normalized === 'followers' || normalized === 'followers only' || normalized === 'only followers') {
    return 'followers';
  }
  return 'public';
}

/**
 * Display whether a post is Public, Followers, or Private (icon-only by default like Facebook).
 */
export function PostAudienceBadge({ audience, showLabel = false }) {
  const kind = normalizePostAudience(audience);
  const meta =
    kind === 'private'
      ? { label: 'Private', icon: 'fa-solid fa-lock', color: '#64748b', title: 'Private — Visible to page admins/owners only' }
      : kind === 'followers'
        ? { label: 'Followers', icon: 'fa-solid fa-user-group', color: '#64748b', title: 'Followers — Visible to page followers only' }
        : { label: 'Public', icon: 'fa-solid fa-earth-americas', color: '#64748b', title: 'Public — Visible to everyone' };

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.25rem',
        color: meta.color,
        fontWeight: 500,
      }}
      title={meta.title}
      aria-label={meta.label}
    >
      <i
        className={meta.icon}
        style={{ fontSize: '0.72rem', color: '#94a3b8' }}
      ></i>
      {showLabel && <span>{meta.label}</span>}
    </span>
  );
}

export const EVENT_PRESET_REQUIREMENTS = [
  { id: 'full_name', label: 'Full Name', fieldType: 'text', isCustom: false, autoFill: 'full_name', locked: false, hint: 'Auto-filled' },
  { id: 'student_id', label: 'Student ID (Picture)', fieldType: 'image', isCustom: false, autoFill: 'student_id_image', locked: false, hint: 'Image' },
  { id: 'course_and_year', label: 'Course and Year', fieldType: 'text', isCustom: false, autoFill: 'course_and_year', locked: true, hint: 'Auto-filled & locked' },
  { id: 'school_email', label: 'School Email', fieldType: 'text', isCustom: false, autoFill: 'email', locked: false, hint: 'Auto-filled' },
  { id: 'contact_number', label: 'Contact Number', fieldType: 'text', isCustom: false, autoFill: null, locked: false, hint: 'Text' },
  { id: 'cor', label: 'COR', fieldType: 'image', isCustom: false, autoFill: 'cor_image', locked: false, hint: 'Image' },
  { id: 'parent_consent', label: "Parent's Consent / Waiver", fieldType: 'image', isCustom: false, autoFill: null, locked: false, hint: 'Image' },
  { id: 'medical_certificate', label: 'Medical Certificate', fieldType: 'image', isCustom: false, autoFill: null, locked: false, hint: 'Image' },
  { id: 'proof_of_payment', label: 'Proof of Payment', fieldType: 'image', isCustom: false, autoFill: null, locked: false, hint: 'Image' },
];

const PRESET_MAP = new Map(EVENT_PRESET_REQUIREMENTS.map((item) => [item.id, item]));

export function normalizeEventRequirements(raw) {
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  list.forEach((entry, idx) => {
    if (typeof entry === 'string') {
      const preset = PRESET_MAP.get(entry);
      if (preset && !seen.has(preset.id)) {
        seen.add(preset.id);
        out.push({ ...preset });
      }
      return;
    }
    if (!entry || typeof entry !== 'object') return;
    const preset = PRESET_MAP.get(entry.id);
    if (preset && !entry.isCustom) {
      if (!seen.has(preset.id)) {
        seen.add(preset.id);
        out.push({ ...preset });
      }
      return;
    }
    const label = String(entry.label || '').trim();
    const id = String(entry.id || `custom_${idx + 1}`).trim();
    if (!label || seen.has(id)) return;
    seen.add(id);
    out.push({
      id,
      label,
      fieldType: String(entry.fieldType || '').toLowerCase() === 'image' ? 'image' : 'text',
      isCustom: true,
      autoFill: null,
      locked: false,
    });
  });
  return out;
}

/**
 * Staff event composer controls for registration toggle, mode (FCFS vs Manual), and preset/custom requirements.
 */
export function EventRequirementsPicker({
  requiresRegistration = true,
  onChangeRequiresRegistration,
  registrationMode = 'first_come',
  onChangeRegistrationMode,
  requirements = [],
  onChangeRequirements,
}) {
  const [customLabel, setCustomLabel] = useState('');
  const [customType, setCustomType] = useState('text');

  const normalized = normalizeEventRequirements(requirements);
  const selectedIds = new Set(normalized.map((r) => r.id));
  const customItems = normalized.filter((r) => r.isCustom);

  const togglePreset = (preset) => {
    if (selectedIds.has(preset.id)) {
      onChangeRequirements?.(normalized.filter((r) => r.id !== preset.id));
    } else {
      onChangeRequirements?.([...normalized, { ...preset }]);
    }
  };

  const handleAddCustom = () => {
    const label = customLabel.trim();
    if (!label) return;
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || 'item';
    let suffix = 1;
    let id = `custom_${slug}`;
    while (selectedIds.has(id)) {
      suffix += 1;
      id = `custom_${slug}_${suffix}`;
    }
    onChangeRequirements?.([
      ...normalized,
      { id, label, fieldType: customType, isCustom: true, autoFill: null, locked: false },
    ]);
    setCustomLabel('');
    setCustomType('text');
  };

  const handleRemoveCustom = (id) => {
    onChangeRequirements?.(normalized.filter((r) => r.id !== id));
  };

  return (
    <div style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: '0.625rem', border: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', gap: '0.5rem' }}>
        <div>
          <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#0f172a' }}>Require Registration for this Event</div>
          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Toggle off for informational events that do not require sign-ups.</div>
        </div>
        <input
          type="checkbox"
          checked={Boolean(requiresRegistration)}
          onChange={(e) => onChangeRequiresRegistration?.(e.target.checked)}
          style={{ width: '1.1rem', height: '1.1rem', accentColor: '#881337', cursor: 'pointer' }}
        />
      </label>

      {requiresRegistration && (
        <>
          {/* Mode Selector */}
          <div>
            <div style={{ fontSize: '10px', fontWeight: 700, color: '#881337', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
              Registration Approval Mode
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              {[
                { id: 'first_come', title: 'First Come, First Serve', desc: 'Instant slot confirmation' },
                { id: 'manual_approval', title: 'Manual Approval', desc: 'Review & approve pending requests' },
              ].map((opt) => {
                const active = registrationMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeRegistrationMode?.(opt.id)}
                    style={{
                      textAlign: 'left',
                      padding: '0.5rem 0.65rem',
                      borderRadius: '0.5rem',
                      border: active ? '1.5px solid #881337' : '1px solid #cbd5e1',
                      backgroundColor: active ? '#fff1f2' : '#ffffff',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: active ? '#881337' : '#0f172a' }}>{opt.title}</div>
                    <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '0.1rem' }}>{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Preset Requirements Checklist */}
          <div>
            <div style={{ fontSize: '10px', fontWeight: 700, color: '#881337', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
              Student Requirements (Optional)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: '0.4rem' }}>
              {EVENT_PRESET_REQUIREMENTS.map((preset) => {
                const checked = selectedIds.has(preset.id);
                return (
                  <label
                    key={preset.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.4rem 0.55rem',
                      borderRadius: '0.45rem',
                      border: checked ? '1px solid #fda4af' : '1px solid #e2e8f0',
                      backgroundColor: checked ? '#fff1f2' : '#ffffff',
                      cursor: 'pointer',
                      fontSize: '0.75rem',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePreset(preset)}
                      style={{ accentColor: '#881337', cursor: 'pointer', flexShrink: 0 }}
                    />
                    <span style={{ fontWeight: 600, color: '#0f172a', flex: 1, minWidth: 0 }}>{preset.label}</span>
                    <span style={{ fontSize: '0.64rem', color: '#64748b', flexShrink: 0 }}>{preset.hint}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Others / Custom Requirements */}
          <div>
            <div style={{ fontSize: '10px', fontWeight: 700, color: '#881337', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
              Others (Custom Requirements)
            </div>

            {customItems.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.5rem' }}>
                {customItems.map((item) => (
                  <span
                    key={item.id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.25rem 0.55rem',
                      borderRadius: '9999px',
                      backgroundColor: '#fff1f2',
                      border: '1px solid #fda4af',
                      color: '#881337',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                    }}
                  >
                    <span>{item.label}</span>
                    <span style={{ fontSize: '0.65rem', color: '#64748b', textTransform: 'uppercase' }}>({item.fieldType})</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustom(item.id)}
                      style={{ background: 'none', border: 'none', color: '#be123c', cursor: 'pointer', padding: 0, fontSize: '0.8rem', lineHeight: 1 }}
                      aria-label={`Remove ${item.label}`}
                    >
                      <i className="fa-solid fa-xmark"></i>
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="Custom requirement name (e.g. T-Shirt Size)..."
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustom();
                  }
                }}
                style={{ flex: '1 1 160px', padding: '0.4rem 0.6rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.75rem', backgroundColor: '#ffffff' }}
              />
              <select
                value={customType}
                onChange={(e) => setCustomType(e.target.value)}
                style={{ padding: '0.4rem 0.55rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.75rem', backgroundColor: '#ffffff' }}
              >
                <option value="text">Text</option>
                <option value="image">Image</option>
              </select>
              <button
                type="button"
                onClick={handleAddCustom}
                disabled={!customLabel.trim()}
                style={{
                  padding: '0.4rem 0.75rem',
                  borderRadius: '0.375rem',
                  border: 'none',
                  backgroundColor: '#881337',
                  color: '#ffffff',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: customLabel.trim() ? 'pointer' : 'not-allowed',
                  opacity: customLabel.trim() ? 1 : 0.55,
                }}
              >
                + Add
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Consistent metadata line for event posts across all portal feeds and pages.
 */
export function EventPostMeta({
  registeredCount = 0,
  capacity,
  createdAt,
  audience,
  requiresRegistration = true,
}) {
  const maxCapacity = capacity || 'Unlimited';
  const postedAt = createdAt ? formatPostTimestamp(createdAt) : null;

  return (
    <>
      {requiresRegistration !== false ? (
        <span>
          <i className="fa-solid fa-users" style={{ color: '#94a3b8' }}></i> {registeredCount} / {maxCapacity} Slots
        </span>
      ) : (
        <span>
          <i className="fa-solid fa-door-open" style={{ color: '#94a3b8' }}></i> Open Event
        </span>
      )}
      {postedAt && (
        <>
          <span>•</span>
          <span>{postedAt}</span>
        </>
      )}
      <span>•</span>
      <PostAudienceBadge audience={audience} />
    </>
  );
}

/**
 * Toggle event registration via the shared user events API.
 */
export async function toggleEventRegistrationRequest(eventId, isAlreadyRegistered, submissionData = null) {
  const token = localStorage.getItem('token');
  if (!token) {
    return { ok: false, unauthenticated: true, message: 'Please sign in first.' };
  }

  const method = isAlreadyRegistered ? 'DELETE' : 'POST';
  const endpoint = isAlreadyRegistered
    ? `/api/users/events/${eventId}/cancel`
    : `/api/users/events/${eventId}/register`;

  const response = await fetch(endpoint, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    ...(!isAlreadyRegistered ? { body: JSON.stringify({ submission_data: submissionData || {} }) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  return {
    ok: response.ok,
    data,
    status: data.status || (isAlreadyRegistered ? null : 'Registered'),
    message: data.message,
  };
}

/**
 * Update an item list's `is_registered`, `registration_status`, and `registered_count` after registering/unregistering.
 */
export function applyEventRegistrationUpdate(items, eventId, nextStatusOrBool) {
  const nextStatus =
    typeof nextStatusOrBool === 'boolean'
      ? nextStatusOrBool
        ? 'Registered'
        : null
      : nextStatusOrBool;

  return items.map((item) => {
    const itemId = item.id ?? item.post_id;
    const isEventItem =
      item.post_type === 'event' || item.type === 'event' || item.event_date !== undefined;
    if (!isEventItem || itemId !== eventId) return item;

    const wasConfirmed =
      Boolean(item.is_registered) || String(item.registration_status || '').toLowerCase() === 'registered';
    const isNowConfirmed = String(nextStatus || '').toLowerCase() === 'registered';
    const delta = (isNowConfirmed ? 1 : 0) - (wasConfirmed ? 1 : 0);

    const currentCount = item.registered_count ?? item.current_registered ?? 0;
    const nextCount = Math.max(0, currentCount + delta);

    return {
      ...item,
      is_registered: isNowConfirmed,
      registration_status: nextStatus,
      rejection_reason: nextStatus === 'Rejected' ? item.rejection_reason : null,
      registered_count: nextCount,
      current_registered: nextCount,
    };
  });
}

/**
 * Shared event registration button/badge (Register / Unregister / Pending / Full / Attended / No Registration Required).
 */
export function EventRegisterButton({
  isRegistered = false,
  registrationStatus = null,
  requiresRegistration = true,
  registeredCount = 0,
  capacity = null,
  isRegistering = false,
  onToggleRegister = null,
  userAttendanceStatus = null,
  compactOnMobile = true,
  solidPrimary = false,
}) {
  const responsiveBtnClass = compactOnMobile ? 'fb-event-reg-btn' : '';
  const responsiveLabelClass = compactOnMobile ? 'fb-event-reg-label' : '';
  const effectiveStatus = registrationStatus || (isRegistered ? 'Registered' : null);
  const normStatus = String(effectiveStatus || '').toLowerCase();
  const isConfirmed = normStatus === 'registered' || normStatus === 'attended';
  const isAttended =
    normStatus === 'attended' || String(userAttendanceStatus || '').toUpperCase() === 'PRESENT';
  const isPending = normStatus === 'pending';
  const isFull = Boolean(capacity && Number(registeredCount) >= Number(capacity));

  if (requiresRegistration === false) {
    return (
      <span
        className={responsiveBtnClass}
        title="No Registration Required"
        aria-label="No Registration Required"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          padding: '0.38rem 0.75rem',
          borderRadius: '0.5rem',
          backgroundColor: '#f8fafc',
          color: '#64748b',
          border: '1px solid #e2e8f0',
          fontSize: '0.78rem',
          fontWeight: 600,
        }}
      >
        <i className="fa-solid fa-door-open" aria-hidden="true"></i>
        <span className={responsiveLabelClass}>No Registration Required</span>
      </span>
    );
  }

  if (!onToggleRegister) return null;

  if (isConfirmed) {
    return isAttended ? (
      <span
        className={responsiveBtnClass}
        title="Attended"
        aria-label="Attended"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          padding: '0.4rem 0.75rem',
          borderRadius: '0.5rem',
          backgroundColor: '#ecfdf5',
          color: '#047857',
          border: '1px solid #a7f3d0',
          fontSize: '0.8rem',
          fontWeight: 600,
        }}
      >
        <i className="fa-solid fa-circle-check" aria-hidden="true"></i>
        <span className={responsiveLabelClass}>Attended</span>
      </span>
    ) : (
      <button
        type="button"
        className={responsiveBtnClass}
        onClick={onToggleRegister}
        disabled={isRegistering}
        title="Unregister"
        aria-label="Unregister"
        style={{
          background: 'transparent',
          border: '1px solid #fecdd3',
          color: '#e11d48',
          padding: '0.45rem 0.875rem',
          borderRadius: '0.5rem',
          fontSize: '0.8rem',
          fontWeight: 600,
          cursor: isRegistering ? 'not-allowed' : 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
        }}
      >
        {isRegistering ? (
          <i className="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
        ) : (
          <>
            <i className="fa-solid fa-circle-xmark" aria-hidden="true"></i>
            <span className={responsiveLabelClass}>Unregister</span>
          </>
        )}
      </button>
    );
  }

  if (isPending) {
    return (
      <>
        <span
          className={responsiveBtnClass}
          title="Pending Approval"
          aria-label="Pending Approval"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '0.4rem 0.75rem',
            borderRadius: '0.5rem',
            backgroundColor: '#fffbeb',
            color: '#b45309',
            border: '1px solid #fde68a',
            fontSize: '0.8rem',
            fontWeight: 600,
          }}
        >
          <i className="fa-solid fa-clock" aria-hidden="true"></i>
          <span className={responsiveLabelClass}>Pending Approval</span>
        </span>
        <button
          type="button"
          className={responsiveBtnClass}
          onClick={onToggleRegister}
          disabled={isRegistering}
          title="Cancel Request"
          aria-label="Cancel Request"
          style={{
            background: 'transparent',
            border: '1px solid #cbd5e1',
            color: '#475569',
            padding: '0.45rem 0.875rem',
            borderRadius: '0.5rem',
            fontSize: '0.8rem',
            fontWeight: 600,
            cursor: isRegistering ? 'not-allowed' : 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}
        >
          {isRegistering ? (
            <i className="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
          ) : (
            <>
              <i className="fa-solid fa-xmark" aria-hidden="true"></i>
              <span className={responsiveLabelClass}>Cancel Request</span>
            </>
          )}
        </button>
      </>
    );
  }

  if (isFull) {
    return (
      <button
        type="button"
        className={responsiveBtnClass}
        disabled
        title="Event Full"
        aria-label="Event Full"
        style={{
          backgroundColor: '#f1f5f9',
          color: '#64748b',
          border: '1px solid #cbd5e1',
          padding: '0.45rem 1rem',
          borderRadius: '0.5rem',
          fontSize: '0.8rem',
          fontWeight: 700,
          cursor: 'not-allowed',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
        }}
      >
        <i className="fa-solid fa-ban" aria-hidden="true"></i>
        <span className={responsiveLabelClass}>Event Full</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      className={responsiveBtnClass}
      onClick={onToggleRegister}
      disabled={isRegistering}
      title="Register"
      aria-label="Register"
      style={{
        background: solidPrimary ? '#881337' : 'transparent',
        border: solidPrimary ? '1px solid #881337' : '1px solid #7B0D1E',
        color: solidPrimary ? '#ffffff' : '#7B0D1E',
        padding: '0.45rem 0.95rem',
        borderRadius: '0.5rem',
        fontSize: '0.8rem',
        fontWeight: 600,
        cursor: isRegistering ? 'not-allowed' : 'pointer',
        opacity: isRegistering ? 0.7 : 1,
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.35rem',
      }}
    >
      {isRegistering ? (
        <i className="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
      ) : (
        <>
          <i className="fa-solid fa-circle-plus" aria-hidden="true"></i>
          <span className={responsiveLabelClass}>Register</span>
        </>
      )}
    </button>
  );
}

/**
 * Shared Event Details Modal shown when clicking an event card in the feed.
 */
export function EventDetailsModal({
  event,
  onClose,
  onToggleRegister,
  isRegistering = false,
  skipCancelConfirm = false,
}) {
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  useEffect(() => {
    setConfirmingCancel(false);
  }, [event]);

  useEffect(() => {
    if (!event) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (confirmingCancel) setConfirmingCancel(false);
        else onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [event, onClose, confirmingCancel]);

  if (!event) return null;

  const statusLower = String(event.registration_status || '').toLowerCase();
  const isCurrentlyRegistered =
    Boolean(event.is_registered) ||
    statusLower === 'registered' ||
    statusLower === 'pending';

  const handleRegisterButtonClick = () => {
    if (!onToggleRegister) return;
    if (isCurrentlyRegistered && !skipCancelConfirm) {
      setConfirmingCancel(true);
      return;
    }
    onToggleRegister();
  };

  const deptName = event.department_name || event.page_name || 'University Event';
  const postImage = event.image_url || event.image || null;
  const currentRegistered = event.registered_count ?? event.current_registered ?? 0;
  const maxCapacity = event.max_capacity || event.capacity || 'Unlimited';
  const eventDate = formatPostTimestamp(event.event_date || event.date || event.created_at);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={event.title || event.event_title || 'Event Details'}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        backgroundColor: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '680px',
          maxHeight: '90vh',
          backgroundColor: '#ffffff',
          borderRadius: '1rem',
          border: '1px solid #e2e8f0',
          boxShadow: '0 24px 55px rgba(15, 23, 42, 0.24)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            padding: '1rem 1.25rem',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
            <PostPageAvatar
              avatarUrl={event.page_avatar_url || event.avatar_url}
              label={deptName}
              fallbackCode={event.code || event.department_code}
              size="2.5rem"
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {deptName}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                Event • {eventDate}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close event modal"
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              border: '1px solid #e2e8f0',
              backgroundColor: '#f8fafc',
              color: '#475569',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <i className="fa-solid fa-xmark" aria-hidden="true"></i>
          </button>
        </div>

        <div style={{ overflowY: 'auto', flex: 1 }}>
          {postImage && (
            <div style={{ backgroundColor: '#0f172a', width: '100%' }}>
              <img
                src={postImage}
                alt={event.title || event.event_title || 'Event'}
                style={{ width: '100%', maxHeight: '300px', objectFit: 'cover', display: 'block' }}
              />
            </div>
          )}

          <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.35 }}>
              {event.title || event.event_title}
            </h2>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {event.location && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.3rem 0.7rem', borderRadius: '9999px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '0.76rem', color: '#334155', fontWeight: 600 }}>
                  <i className="fa-solid fa-location-dot" style={{ color: '#881337' }} aria-hidden="true"></i>
                  <span>{event.location}</span>
                </span>
              )}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.3rem 0.7rem', borderRadius: '9999px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '0.76rem', color: '#334155', fontWeight: 600 }}>
                <i className="fa-solid fa-users" style={{ color: '#881337' }} aria-hidden="true"></i>
                <span>
                  {event.requires_registration === false
                    ? 'Open Attendance'
                    : `${currentRegistered} / ${maxCapacity} Slots`}
                </span>
              </span>
            </div>

            <p style={{ margin: 0, fontSize: '0.9rem', color: '#334155', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
              {event.description || event.content}
            </p>
          </div>
        </div>

        <div
          style={{
            padding: '0.9rem 1.25rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '0.65rem',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '0.45rem 0.95rem',
              borderRadius: '0.5rem',
              border: '1px solid #cbd5e1',
              backgroundColor: '#ffffff',
              color: '#334155',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Close
          </button>
          <EventRegisterButton
            isRegistered={Boolean(event.is_registered)}
            registrationStatus={event.registration_status}
            requiresRegistration={event.requires_registration !== false}
            registeredCount={currentRegistered}
            capacity={event.max_capacity || event.capacity}
            userAttendanceStatus={event.user_attendance_status}
            isRegistering={isRegistering}
            onToggleRegister={onToggleRegister ? handleRegisterButtonClick : null}
            compactOnMobile={false}
            solidPrimary
          />
        </div>
      </div>
      <CancelRegistrationModal
        event={confirmingCancel ? event : null}
        submitting={isRegistering}
        onClose={() => setConfirmingCancel(false)}
        onConfirm={async () => {
          await onToggleRegister?.();
          setConfirmingCancel(false);
        }}
      />
    </div>,
    document.body
  );
}

/**
 * Shared owner button to view event registrations and pending requests.
 */
export function EventViewRegistrationsButton({
  registeredCount = 0,
  capacity = null,
  pendingCount = 0,
  onViewRegistrations = null,
  iconOnly = false,
}) {
  if (!onViewRegistrations) return null;
  const tooltipText = pendingCount > 0
    ? `Registrations (${pendingCount} pending)`
    : capacity
      ? `Registrations (${registeredCount} / ${capacity})`
      : 'View Registrations';

  if (iconOnly) {
    return (
      <button
        type="button"
        onClick={onViewRegistrations}
        title={tooltipText}
        aria-label={tooltipText}
        style={{
          position: 'relative',
          backgroundColor: '#fff1f2',
          color: '#881337',
          border: '1px solid #fecdd3',
          width: '34px',
          height: '34px',
          padding: 0,
          borderRadius: '9999px',
          fontSize: '0.82rem',
          fontWeight: 700,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <i className="fa-solid fa-users" aria-hidden="true"></i>
        {pendingCount > 0 && (
          <span
            style={{
              position: 'absolute',
              top: '-4px',
              right: '-4px',
              backgroundColor: '#d97706',
              color: '#ffffff',
              fontSize: '0.62rem',
              fontWeight: 800,
              minWidth: '16px',
              height: '16px',
              padding: '0 4px',
              borderRadius: '9999px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1,
            }}
          >
            {pendingCount > 99 ? '99+' : pendingCount}
          </span>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onViewRegistrations}
      title={tooltipText}
      style={{
        backgroundColor: '#fff1f2',
        color: '#881337',
        border: '1px solid #fecdd3',
        padding: '0.45rem 0.875rem',
        borderRadius: '0.5rem',
        fontSize: '0.8rem',
        fontWeight: 700,
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.4rem',
      }}
    >
      <i className="fa-solid fa-users"></i>
      <span>Registrations</span>
      {pendingCount > 0 && (
        <span
          style={{
            backgroundColor: '#d97706',
            color: '#ffffff',
            fontSize: '0.68rem',
            fontWeight: 800,
            padding: '0.1rem 0.45rem',
            borderRadius: '9999px',
          }}
        >
          {pendingCount} Pending
        </span>
      )}
    </button>
  );
}

/**
 * Compact header/action-bar attendance button (Attendance / Present / Scheduled / Closed).
 */
export function EventAttendanceButton({
  isRegistered = false,
  registrationStatus = null,
  attendanceStatus = undefined,
  attendanceOpenTime = null,
  attendanceCloseTime = null,
  userAttendanceStatus = null,
  userCheckinTime = null,
  onScanAttendance = null,
  compactOnMobile = true,
}) {
  const effectiveStatus = registrationStatus || (isRegistered ? 'Registered' : null);
  const normStatus = String(effectiveStatus || '').toLowerCase();
  const isConfirmed = normStatus === 'registered' || normStatus === 'attended';
  const responsiveBtnClass = compactOnMobile ? 'event-action-responsive-btn' : undefined;
  const responsiveLabelClass = compactOnMobile ? 'event-action-responsive-label' : undefined;

  const attendanceBtn =
    attendanceStatus !== undefined
      ? getAttendanceButtonState({
          attendanceStatus,
          attendanceOpenTime,
          attendanceCloseTime,
          userAttendanceStatus,
          registrationStatus: effectiveStatus,
        })
      : null;

  const parsedCheckinDate = userCheckinTime ? new Date(userCheckinTime) : null;
  const formattedCheckinTime =
    parsedCheckinDate && !Number.isNaN(parsedCheckinDate.getTime())
      ? parsedCheckinDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : '';

  if (attendanceBtn?.visible) {
    if (attendanceBtn.mode === 'PRESENT') {
      return (
        <span
          className={responsiveBtnClass}
          title={
            formattedCheckinTime
              ? `Attendance recorded at ${formattedCheckinTime}`
              : attendanceBtn.tooltip
          }
          aria-label="Present"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '0.45rem 0.8rem',
            borderRadius: '0.5rem',
            backgroundColor: '#ecfdf5',
            color: '#047857',
            border: '1px solid #a7f3d0',
            fontSize: '0.8rem',
            fontWeight: 700,
          }}
        >
          <i className="fa-solid fa-circle-check" aria-hidden="true"></i>
          <span className={responsiveLabelClass}>Present</span>
        </span>
      );
    }

    if (attendanceBtn.mode === 'ACTIVE') {
      return (
        <button
          type="button"
          className={responsiveBtnClass}
          onClick={onScanAttendance || undefined}
          disabled={!onScanAttendance}
          title={attendanceBtn.tooltip || 'Scan QR Attendance'}
          aria-label="Attendance"
          style={{
            backgroundColor: '#8c1030',
            color: '#ffffff',
            border: '1px solid #8c1030',
            padding: '0.45rem 0.875rem',
            borderRadius: '0.5rem',
            fontSize: '0.8rem',
            fontWeight: 700,
            cursor: onScanAttendance ? 'pointer' : 'not-allowed',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}
        >
          <i className="fa-solid fa-qrcode" aria-hidden="true"></i>
          <span className={responsiveLabelClass}>Attendance</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        className={responsiveBtnClass}
        disabled
        title={attendanceBtn.tooltip}
        aria-label={attendanceBtn.label}
        style={{
          backgroundColor: '#f1f5f9',
          color: '#64748b',
          border: '1px solid #cbd5e1',
          padding: '0.45rem 0.875rem',
          borderRadius: '0.5rem',
          fontSize: '0.8rem',
          fontWeight: 600,
          cursor: 'not-allowed',
          opacity: 0.7,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
        }}
      >
        <i className={`fa-solid ${attendanceBtn.mode === 'SCHEDULED' ? 'fa-clock' : 'fa-lock'}`} aria-hidden="true"></i>
        <span className={responsiveLabelClass}>{attendanceBtn.label}</span>
      </button>
    );
  }

  if (onScanAttendance && isConfirmed) {
    return (
      <button
        type="button"
        className={responsiveBtnClass}
        onClick={onScanAttendance}
        title="Scan Attendance"
        aria-label="Scan Attendance"
        style={{
          backgroundColor: '#ffffff',
          color: '#475569',
          border: '1px solid #e2e8f0',
          padding: '0.45rem 0.875rem',
          borderRadius: '0.5rem',
          fontSize: '0.8rem',
          fontWeight: 600,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
        }}
      >
        <i className="fa-solid fa-qrcode" aria-hidden="true"></i>
        <span className={responsiveLabelClass}>Scan Attendance</span>
      </button>
    );
  }

  return null;
}

/**
 * Consistent action bar for event posts (Register / Pending / Unregister + Scan Attendance + Staff View Registrations).
 */
export function EventPostActionBar({
  isRegistered = false,
  registrationStatus = null,
  rejectionReason = null,
  requiresRegistration = true,
  registeredCount = 0,
  capacity = null,
  pendingCount = 0,
  isOwner = false,
  isRegistering = false,
  onToggleRegister = null,
  onScanAttendance = null,
  onViewRegistrations = null,
  hideRegisterAction = false,
  hideAttendanceAction = false,
  hideViewRegistrations = false,
  attendanceStatus = undefined,
  attendanceOpenTime = null,
  attendanceCloseTime = null,
  userAttendanceStatus = null,
  userCheckinTime = null,
}) {
  const effectiveStatus = registrationStatus || (isRegistered ? 'Registered' : null);
  const normStatus = String(effectiveStatus || '').toLowerCase();
  const isConfirmed = normStatus === 'registered' || normStatus === 'attended';
  const isRejected = normStatus === 'rejected';
  const attendanceBtn =
    !hideAttendanceAction && attendanceStatus !== undefined
      ? getAttendanceButtonState({
          attendanceStatus,
          attendanceOpenTime,
          attendanceCloseTime,
          userAttendanceStatus,
          registrationStatus: effectiveStatus,
        })
      : null;

  if (requiresRegistration === false) {
    if (hideRegisterAction) return null;
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
          gap: '0.5rem',
          margin: '0.75rem 1rem 0.25rem 1rem',
          paddingTop: '0.75rem',
          borderTop: '1px solid #e6ebf0',
        }}
      >
        <EventRegisterButton requiresRegistration={false} />
      </div>
    );
  }

  const hasBottomActions =
    (!hideRegisterAction && Boolean(onToggleRegister)) ||
    (!hideAttendanceAction && Boolean(onScanAttendance && isConfirmed)) ||
    (!hideAttendanceAction && Boolean(attendanceBtn?.visible)) ||
    (!hideViewRegistrations && Boolean(onViewRegistrations && isOwner));

  if (!hasBottomActions && !(isRejected && rejectionReason)) {
    return null;
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
        margin: '0.75rem 1rem 0.25rem 1rem',
        paddingTop: '0.75rem',
        borderTop: '1px solid #e6ebf0',
      }}
    >
      {isRejected && rejectionReason && (
        <div
          style={{
            padding: '0.5rem 0.75rem',
            borderRadius: '0.5rem',
            backgroundColor: '#fff1f2',
            border: '1px solid #fecdd3',
            color: '#9f1239',
            fontSize: '0.78rem',
            lineHeight: 1.4,
            wordBreak: 'break-word',
          }}
        >
          <strong style={{ backgroundColor: 'transparent', color: '#881337' }}>Registration Declined:</strong>{' '}
          {rejectionReason}
        </div>
      )}

      {hasBottomActions && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          {!hideViewRegistrations && isOwner && (
            <EventViewRegistrationsButton
              registeredCount={registeredCount}
              capacity={capacity}
              pendingCount={pendingCount}
              onViewRegistrations={onViewRegistrations}
            />
          )}

          {!hideAttendanceAction && (
            <EventAttendanceButton
              isRegistered={isRegistered}
              registrationStatus={registrationStatus}
              attendanceStatus={attendanceStatus}
              attendanceOpenTime={attendanceOpenTime}
              attendanceCloseTime={attendanceCloseTime}
              userAttendanceStatus={userAttendanceStatus}
              userCheckinTime={userCheckinTime}
              onScanAttendance={onScanAttendance}
              compactOnMobile={false}
            />
          )}

          {!hideRegisterAction && (
            <EventRegisterButton
              isRegistered={isRegistered}
              registrationStatus={registrationStatus}
              requiresRegistration={requiresRegistration}
              registeredCount={registeredCount}
              capacity={capacity}
              isRegistering={isRegistering}
              onToggleRegister={onToggleRegister}
              userAttendanceStatus={userAttendanceStatus}
            />
          )}
        </div>
      )}
    </div>
  );
}

function resolvePostKindAndId(post) {
  const isEvent =
    post?._type === 'Event' ||
    post?.post_type === 'event' ||
    post?.type === 'Event' ||
    Boolean(post?.event_id || post?.event_title || post?.event_date);
  const id = isEvent
    ? post?.event_id || post?.id || post?.post_id
    : post?.announcement_id || post?.id || post?.post_id;
  return { isEvent, id };
}

/**
 * Update an announcement or event post via the shared backend endpoint.
 */
export async function updatePostRequest(post, { title, content, audience }) {
  const token = localStorage.getItem('token');
  if (!token || !post) {
    return { ok: false, message: 'Not authenticated.' };
  }
  const { isEvent, id } = resolvePostKindAndId(post);
  const endpoint = isEvent
    ? `/api/events/${id}`
    : `/api/announcements/${id}`;
  const body = isEvent
    ? { event_title: title, event_description: content, ...(audience ? { audience } : {}) }
    : { title, content, ...(audience ? { audience } : {}) };

  const res = await fetch(endpoint, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data, message: data.message, isEvent, id };
}

/**
 * Delete an announcement or event post via the shared backend endpoint.
 */
export async function deletePostRequest(post) {
  const token = localStorage.getItem('token');
  if (!token || !post) {
    return { ok: false, message: 'Not authenticated.' };
  }
  const { isEvent, id } = resolvePostKindAndId(post);
  const endpoint = isEvent
    ? `/api/events/${id}`
    : `/api/announcements/${id}`;

  const res = await fetch(endpoint, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data, message: data.message, isEvent, id };
}

/**
 * Shared 3-dots owner action menu (Edit / Delete) for feed and list cards.
 */
export function PostOwnerActionMenu({ isOpen, onToggle, onEdit, onDelete }) {
  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        style={{
          background: 'transparent',
          border: 'none',
          color: '#64748b',
          cursor: 'pointer',
          padding: '0.35rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: '9999px',
        }}
        title="Manage post"
      >
        <i className="fa-solid fa-ellipsis-vertical" style={{ fontSize: '0.95rem' }}></i>
      </button>

      {isOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            marginTop: '0.25rem',
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '0.625rem',
            boxShadow: '0 10px 25px rgba(15, 23, 42, 0.12)',
            minWidth: '130px',
            zIndex: 30,
            overflow: 'hidden',
          }}
        >
          <button
            type="button"
            onClick={onEdit}
            style={{
              width: '100%',
              padding: '0.55rem 0.85rem',
              background: 'transparent',
              border: 'none',
              textAlign: 'left',
              fontSize: '0.8125rem',
              fontWeight: 600,
              color: '#1e293b',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <i className="fa-solid fa-pen-to-square"></i> Edit
          </button>
          <button
            type="button"
            onClick={onDelete}
            style={{
              width: '100%',
              padding: '0.55rem 0.85rem',
              background: 'transparent',
              border: 'none',
              borderTop: '1px solid #f1f5f9',
              textAlign: 'left',
              fontSize: '0.8125rem',
              fontWeight: 600,
              color: '#b91c1c',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <i className="fa-solid fa-trash-can"></i> Delete
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Shared Edit & Delete confirmation modals for post owners.
 */
export function PostEditDeleteModals({
  editingPost,
  postTitle,
  postContent,
  postAudience,
  onChangeTitle,
  onChangeContent,
  onChangeAudience,
  onCloseEdit,
  onSubmitEdit,
  submitting,
  deletingPost,
  onCloseDelete,
  onConfirmDelete,
}) {
  return (
    <>
      {editingPost && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 60,
            padding: '1rem',
          }}
          onClick={onCloseEdit}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '1rem',
              width: '100%',
              maxWidth: '480px',
              padding: '1.25rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 700, color: '#0f172a' }}>Edit Post</h3>
              <button
                type="button"
                onClick={onCloseEdit}
                style={{ background: 'none', border: 'none', fontSize: '1.125rem', color: '#64748b', cursor: 'pointer' }}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            <form onSubmit={onSubmitEdit} style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                  Title
                </label>
                <input
                  type="text"
                  value={postTitle}
                  onChange={(e) => onChangeTitle(e.target.value)}
                  required
                  style={{ width: '100%', padding: '0.625rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.875rem', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                  Content
                </label>
                <textarea
                  rows="5"
                  value={postContent}
                  onChange={(e) => onChangeContent(e.target.value)}
                  required
                  style={{ width: '100%', padding: '0.625rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.875rem', resize: 'vertical', boxSizing: 'border-box' }}
                />
              </div>
              {onChangeAudience && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                    Audience
                  </label>
                  <select
                    value={postAudience || 'All Campus'}
                    onChange={(e) => onChangeAudience(e.target.value)}
                    style={{ width: '100%', padding: '0.625rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.875rem', backgroundColor: '#ffffff', boxSizing: 'border-box' }}
                  >
                    <option value="All Campus">Public</option>
                    <option value="Followers Only">Followers</option>
                    <option value="Private">Private</option>
                  </select>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
                <button
                  type="button"
                  onClick={onCloseEdit}
                  style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0', background: '#ffffff', color: '#475569', fontWeight: 600, fontSize: '0.8125rem', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ padding: '0.5rem 1.25rem', borderRadius: '0.5rem', border: 'none', background: '#881337', color: '#ffffff', fontWeight: 600, fontSize: '0.8125rem', cursor: 'pointer' }}
                >
                  {submitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingPost && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 60,
            padding: '1rem',
          }}
          onClick={onCloseDelete}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '1rem',
              width: '100%',
              maxWidth: '400px',
              padding: '1.25rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.0625rem', fontWeight: 700, color: '#0f172a' }}>Delete Post?</h3>
            <p style={{ margin: '0 0 1.25rem 0', fontSize: '0.875rem', color: '#475569', lineHeight: 1.5 }}>
              Are you sure you want to delete this post? This action cannot be undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={onCloseDelete}
                style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0', background: '#ffffff', color: '#475569', fontWeight: 600, fontSize: '0.8125rem', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirmDelete}
                style={{ padding: '0.5rem 1.25rem', borderRadius: '0.5rem', border: 'none', background: '#dc2626', color: '#ffffff', fontWeight: 600, fontSize: '0.8125rem', cursor: 'pointer' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Floating UI toast notification replacing native browser alert() dialogs.
 */
export function PortalToast({ toast, onClose }) {
  if (!toast || !toast.message) return null;

  const toneMap = {
    success: {
      bg: '#f0fdf4',
      border: '#bbf7d0',
      iconBg: '#dcfce7',
      iconColor: '#15803d',
      titleColor: '#14532d',
      textColor: '#166534',
      icon: 'fa-solid fa-circle-check',
    },
    info: {
      bg: '#eff6ff',
      border: '#bfdbfe',
      iconBg: '#dbeafe',
      iconColor: '#1d4ed8',
      titleColor: '#1e3a8a',
      textColor: '#1e40af',
      icon: 'fa-solid fa-circle-info',
    },
    warning: {
      bg: '#fffbeb',
      border: '#fde68a',
      iconBg: '#fef3c7',
      iconColor: '#b45309',
      titleColor: '#78350f',
      textColor: '#92400e',
      icon: 'fa-solid fa-triangle-exclamation',
    },
    error: {
      bg: '#fef2f2',
      border: '#fecaca',
      iconBg: '#fee2e2',
      iconColor: '#dc2626',
      titleColor: '#7f1d1d',
      textColor: '#991b1b',
      icon: 'fa-solid fa-circle-exclamation',
    },
  };

  const theme = toneMap[toast.type] || toneMap.success;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        top: '1.25rem',
        right: '1.25rem',
        zIndex: 10050,
        maxWidth: '400px',
        width: 'calc(100vw - 2rem)',
        backgroundColor: theme.bg,
        border: `1px solid ${theme.border}`,
        borderRadius: '0.875rem',
        padding: '0.875rem 1rem',
        boxShadow: '0 14px 30px -6px rgba(15, 23, 42, 0.18)',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '0.75rem',
      }}
    >
      <span
        style={{
          width: '32px',
          height: '32px',
          borderRadius: '50%',
          backgroundColor: theme.iconBg,
          color: theme.iconColor,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          fontSize: '0.95rem',
        }}
      >
        <i className={theme.icon} aria-hidden="true"></i>
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        {toast.title && (
          <div style={{ fontSize: '0.85rem', fontWeight: 700, color: theme.titleColor, marginBottom: '0.15rem' }}>
            {toast.title}
          </div>
        )}
        <div style={{ fontSize: '0.8125rem', fontWeight: 500, color: theme.textColor, lineHeight: 1.4 }}>
          {toast.message}
        </div>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss notification"
          style={{
            background: 'transparent',
            border: 'none',
            color: theme.textColor,
            opacity: 0.7,
            cursor: 'pointer',
            padding: '0.15rem',
            lineHeight: 1,
            flexShrink: 0,
          }}
        >
          <i className="fa-solid fa-xmark"></i>
        </button>
      )}
    </div>,
    document.body
  );
}

/**
 * Renders post body text clamped to `maxLines` with a "See more" / "See less" toggle
 * whenever the rendered text overflows the clamp height.
 */
export function ExpandablePostText({
  text,
  maxLines = 4,
  className = '',
  style = {},
  buttonStyle = {},
  onSeeMore = null,
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [truncatedText, setTruncatedText] = useState(null);
  const measureRef = useRef(null);

  const rawText = typeof text === 'string' ? text : text ? String(text) : '';
  const normalizedText = rawText.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

  useEffect(() => {
    setIsExpanded(false);
    setTruncatedText(null);
  }, [normalizedText]);

  useLayoutEffect(() => {
    const el = measureRef.current;
    if (!el || isExpanded || !normalizedText) return;

    const calculateTruncation = () => {
      const target = measureRef.current;
      if (!target) return;

      const computed = window.getComputedStyle(target);
      const fontSize = parseFloat(computed.fontSize) || 14;
      const parsedLineHeight = parseFloat(computed.lineHeight);
      const lineHeight = Number.isFinite(parsedLineHeight) ? parsedLineHeight : fontSize * 1.45;
      const paddingY = (parseFloat(computed.paddingTop) || 0) + (parseFloat(computed.paddingBottom) || 0);
      const maxAllowedHeight = lineHeight * maxLines + paddingY + 2;

      target.textContent = normalizedText;
      if (target.scrollHeight <= maxAllowedHeight) {
        setHasOverflow(false);
        setTruncatedText(null);
        return;
      }

      target.textContent = '';
      const textNode = document.createTextNode('');
      const suffix = document.createElement('span');
      suffix.style.fontWeight = '600';
      suffix.style.fontSize = '0.82em';
      suffix.textContent = '... See more';
      target.appendChild(textNode);
      target.appendChild(suffix);

      let low = 0;
      let high = normalizedText.length;
      let best = 0;

      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        textNode.nodeValue = normalizedText.slice(0, mid).replace(/[\s.,;:!?]+$/, '');
        if (target.scrollHeight <= maxAllowedHeight) {
          best = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      setHasOverflow(true);
      setTruncatedText(normalizedText.slice(0, best).replace(/[\s.,;:!?]+$/, ''));
    };

    calculateTruncation();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(calculateTruncation);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', calculateTruncation);
    return () => window.removeEventListener('resize', calculateTruncation);
  }, [normalizedText, isExpanded, maxLines]);

  if (!normalizedText) return null;

  const mergedStyle = { whiteSpace: 'pre-wrap', ...style };

  const toggleButton = (hasOverflow || isExpanded) ? (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        if (onSeeMore && !isExpanded) {
          onSeeMore();
          return;
        }
        setIsExpanded((prev) => !prev);
      }}
      style={{
        background: 'none',
        border: 'none',
        padding: 0,
        color: '#2563eb',
        fontFamily: 'inherit',
        fontSize: '0.82em',
        fontWeight: 600,
        letterSpacing: '0.01em',
        cursor: 'pointer',
        lineHeight: 'inherit',
        display: 'inline',
        verticalAlign: 'baseline',
        ...buttonStyle,
      }}
    >
      {isExpanded ? 'See less' : 'See more'}
    </button>
  ) : null;

  return (
    <div style={{ position: 'relative' }}>
      {!isExpanded && (
        <p
          ref={measureRef}
          aria-hidden="true"
          className={className}
          style={{
            ...mergedStyle,
            position: 'absolute',
            visibility: 'hidden',
            pointerEvents: 'none',
            top: 0,
            left: 0,
            right: 0,
            margin: 0,
            zIndex: -1,
          }}
        />
      )}
      <p className={className} style={mergedStyle}>
        {!isExpanded && hasOverflow && truncatedText !== null ? (
          <>
            {truncatedText}
            {'... '}
            {toggleButton}
          </>
        ) : (
          <>
            {normalizedText}
            {isExpanded && toggleButton ? (
              <>
                {' '}
                {toggleButton}
              </>
            ) : null}
          </>
        )}
      </p>
    </div>
  );
}

/**
 * In-app confirmation modal for cancelling an event registration (replaces browser window.confirm).
 */
export function CancelRegistrationModal({
  event,
  submitting = false,
  onClose,
  onConfirm,
}) {
  if (!event || typeof document === 'undefined' || !document.body) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-reg-modal-title"
      onClick={() => {
        if (!submitting) onClose?.();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '400px',
          backgroundColor: '#ffffff',
          borderRadius: '1rem',
          border: '1px solid #e2e8f0',
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.22)',
          overflow: 'hidden',
        }}
      >
        <div style={{ padding: '1.25rem 1.25rem 1rem 1.25rem', display: 'flex', gap: '0.85rem', alignItems: 'flex-start' }}>
          <div
            style={{
              width: '2.5rem',
              height: '2.5rem',
              borderRadius: '9999px',
              backgroundColor: '#fff1f2',
              color: '#be123c',
              border: '1px solid #fecdd3',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              fontSize: '1rem',
            }}
          >
            <i className="fa-solid fa-calendar-xmark" aria-hidden="true"></i>
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3
              id="cancel-reg-modal-title"
              style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a', lineHeight: 1.3 }}
            >
              Cancel Registration?
            </h3>
            <p style={{ margin: '0.35rem 0 0 0', fontSize: '0.84rem', color: '#475569', lineHeight: 1.45 }}>
              Are you sure you want to unregister from{' '}
              <strong style={{ color: '#0f172a' }}>{event.title || 'this event'}</strong>? Your slot will be released.
            </p>
          </div>
        </div>

        <div
          style={{
            padding: '0.85rem 1.25rem',
            backgroundColor: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.5rem',
          }}
        >
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            style={{
              padding: '0.5rem 0.95rem',
              borderRadius: '0.5rem',
              border: '1px solid #cbd5e1',
              backgroundColor: '#ffffff',
              color: '#334155',
              fontSize: '0.8125rem',
              fontWeight: 600,
              cursor: submitting ? 'not-allowed' : 'pointer',
            }}
          >
            Keep Slot
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onConfirm}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: '0.5rem',
              border: 'none',
              backgroundColor: '#be123c',
              color: '#ffffff',
              fontSize: '0.8125rem',
              fontWeight: 700,
              cursor: submitting ? 'not-allowed' : 'pointer',
              opacity: submitting ? 0.7 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            {submitting && <i className="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>}
            <span>{submitting ? 'Cancelling...' : 'Yes, Unregister'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/**
 * Approval state of a post for its owner. Returns null when the post is approved
 * (or has no moderation info), otherwise { key, label, hint }.
 */
export function getPostApprovalState(post) {
  const raw = String(post?.moderation_status || '').trim().toLowerCase();
  if (!raw || raw === 'approved') return null;
  if (raw === 'rejected') {
    return { key: 'rejected', label: 'Rejected', hint: 'An admin rejected this post. It stays hidden and has no activity.' };
  }
  if (raw === 'correction' || raw === 'needs_correction') {
    return { key: 'correction', label: 'Needs Correction', hint: 'An admin requested changes. It stays hidden and has no activity until approved.' };
  }
  return {
    key: 'pending',
    label: 'Pending',
    hint: 'Waiting for admin approval. Only your page team can see this. Registration and attendance are locked until it is approved.',
  };
}

/** Status banner shown on a staff-side post card that is not yet approved. */
export function PostApprovalNotice({ post }) {
  const state = getPostApprovalState(post);
  if (!state) return null;
  const tones = {
    pending: { bg: '#fffbeb', border: '#fde68a', text: '#92400e', icon: 'fa-hourglass-half' },
    correction: { bg: '#fff7ed', border: '#fed7aa', text: '#9a3412', icon: 'fa-pen-to-square' },
    rejected: { bg: '#fef2f2', border: '#fecaca', text: '#991b1b', icon: 'fa-circle-xmark' },
  };
  const tone = tones[state.key] || tones.pending;
  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: '0.6rem',
        margin: '0 1rem 0.5rem 1rem',
        padding: '0.55rem 0.75rem',
        borderRadius: '0.6rem',
        backgroundColor: tone.bg,
        border: `1px solid ${tone.border}`,
        color: tone.text,
        fontSize: '0.78rem',
        lineHeight: 1.4,
      }}
    >
      <i className={`fa-solid ${tone.icon}`} aria-hidden="true" style={{ marginTop: '0.15rem' }}></i>
      <div>
        <span
          style={{
            display: 'inline-block',
            fontWeight: 800,
            fontSize: '0.7rem',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            padding: '0.05rem 0.5rem',
            marginRight: '0.4rem',
            borderRadius: '9999px',
            border: `1px solid ${tone.border}`,
            backgroundColor: '#ffffff',
          }}
        >
          {state.label}
        </span>
        {state.hint}
      </div>
    </div>
  );
}
