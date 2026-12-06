import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import '../../pages/styles/StudentDashboard.css';
import '../../pages/styles/MyPageDashboard.css';
import '../../pages/styles/AdminDashboard.css';
import '../../pages/styles/Overview.css';
import useSessionGuard from './useSessionGuard';
import { performSecureLogout } from './ProtectedRoute';
import { usePortalSearch } from '../../utils/usePortalSearch';
import {
  PortalNavbar,
  PortalSidebarBrand,
  PortalMobileBottomNav,
  buildPortalProfileMenuItems,
  getInitials,
} from './PortalShellElements';

/**
 * Reconstructed Staff MyPage Management layout — visually and structurally
 * consistent with the MyPage Home UI (floating left sidebar card, identical
 * Main / Management / System nav groups, active styles, and top PortalNavbar),
 * with a full-width management canvas (no right spotlight rail) for wide tables.
 */
export default function MyPageManagementLayout({ children, activeTab, onSwitchToStaffDashboard }) {
  const navigate = useNavigate();
  useSessionGuard();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [user, setUser] = useState({
    firstName: 'Staff',
    lastName: 'Member',
  });

  const [pageInfo, setPageInfo] = useState({
    name: 'Campus Page',
    code: '',
    subtitle: 'Page Management',
    avatarUrl: '',
  });

  const {
    searchQuery,
    filterCategory,
    searchResults,
    isSearching,
    showDropdown,
    searchContainerRef,
    handleSearchChange,
    handleToggleFilter,
    handleSelectSearchResult,
  } = usePortalSearch('mypage');

  const [showProfileDropdown, setShowProfileDropdown] = useState(false);
  const profileDropdownRef = useRef(null);

  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const notifDropdownRef = useRef(null);
  const [notifications, setNotifications] = useState([]);
  const [loadingNotifs, setLoadingNotifs] = useState(true);

  const unreadNotifCount = notifications.filter((n) => !n.is_read && !n.is_archived).length;

  const fetchNotifications = async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      setLoadingNotifs(false);
      return;
    }
    try {
      const response = await fetch('/api/staff/notifications', {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      if (response.ok) {
        const data = await response.json();
        setNotifications(data.notifications || []);
      }
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
    } finally {
      setLoadingNotifs(false);
    }
  };

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        setUser({
          firstName: parsed.first_name || parsed.firstName || 'Staff',
          lastName: parsed.last_name || parsed.lastName || 'Member',
        });
      } catch (err) {
        console.error('Failed to parse user from localStorage', err);
      }
    }

    const token = localStorage.getItem('token');
    if (token) {
      fetch('/api/my-page-status', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.exists) {
            setPageInfo({
              name: data.pageName || data.name || 'Campus Page',
              code: data.pageCode || '',
              subtitle: data.category || 'Page Management',
              avatarUrl: data.profile_image || data.logo || data.image_url || '',
            });
          }
        })
        .catch((err) => console.warn('Failed to load page info:', err));
    }

    fetchNotifications();
  }, []);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(event.target)) {
        setShowProfileDropdown(false);
      }
      if (
        notifDropdownRef.current &&
        !notifDropdownRef.current.contains(event.target) &&
        !event.target.closest?.('[data-notif-row-popover="true"]')
      ) {
        setShowNotifDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleMarkAllAsRead = async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const response = await fetch('/api/staff/notifications/read-all', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      if (response.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      }
    } catch (err) {
      console.error('Failed to mark all as read:', err);
    }
  };

  const handleToggleNotifRead = async (notif) => {
    const token = localStorage.getItem('token');
    if (!token) return;
    const nextIsRead = !notif.is_read;
    try {
      const response = await fetch(`/api/staff/notifications/${notif.id}/read`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ is_read: nextIsRead }),
      });
      if (response.ok) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, is_read: nextIsRead } : n))
        );
        window.dispatchEvent(new CustomEvent('notifications-updated'));
      }
    } catch (err) {
      console.error('Failed to update notification read status:', err);
    }
  };

  const handleDeleteNotif = async (notif) => {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const response = await fetch(`/api/staff/notifications/${notif.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (response.ok) {
        setNotifications((prev) => prev.filter((n) => n.id !== notif.id));
        window.dispatchEvent(new CustomEvent('notifications-updated'));
      }
    } catch (err) {
      console.error('Failed to delete notification:', err);
    }
  };

  const handleNotifClick = async (notif) => {
    const token = localStorage.getItem('token');
    if (token && !notif.is_read) {
      try {
        const response = await fetch(`/api/staff/notifications/${notif.id}/read`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
        if (response.ok) {
          setNotifications((prev) =>
            prev.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n))
          );
        }
      } catch (err) {
        console.error('Failed to mark notification as read:', err);
      }
    }
    setShowNotifDropdown(false);
    if (notif.link) {
      navigate(notif.link);
    } else {
      navigate('/staff/mypage/notifications');
    }
  };

  const handleNavigation = (tab) => {
    setIsMobileMenuOpen(false);
    switch (tab) {
      case 'overview':
        navigate('/staff/mypage/dashboard');
        break;
      case 'announcements':
        navigate('/staff/mypage/announcements');
        break;
      case 'events':
        navigate('/staff/mypage/events');
        break;
      case 'registrations':
        navigate('/staff/mypage/registrations');
        break;
      case 'attendance':
        navigate('/staff/mypage/attendance');
        break;
      case 'activities':
        navigate('/staff/mypage/activities');
        break;
      case 'reports':
        navigate('/staff/mypage/reports');
        break;
      case 'notifications':
        navigate('/staff/mypage/notifications');
        break;
      case 'profile':
        navigate('/staff/mypage/profile');
        break;
      case 'following':
        navigate('/staff/mypage/following');
        break;
      case 'settings':
        navigate('/staff/mypage/settings');
        break;
      default:
        break;
    }
  };

  const handleLogout = async () => {
    await performSecureLogout();
    window.location.href = '/auth';
  };

  const pageInitials = getInitials(pageInfo.name, 'MP');

  const myPageProfileMenuItems = buildPortalProfileMenuItems({
    role: 'mypage',
    hasApprovedPage: true,
    swapDashboardHref: '/staff/dashboard',
    swapTargetName: `${user.firstName} ${user.lastName}`.trim() || 'Staff Dashboard',
    swapTargetInitials: getInitials(`${user.firstName} ${user.lastName}`, 'ST'),
    onSwapDashboard: () => {
      if (onSwitchToStaffDashboard) onSwitchToStaffDashboard();
      else navigate('/staff/dashboard');
    },
  });

  const mobileManageTabs = [
    { key: 'registrations', label: 'Registrations', icon: 'fa-solid fa-users-rectangle', to: '/staff/mypage/registrations' },
    { key: 'attendance', label: 'Attendance', icon: 'fa-solid fa-clipboard-user', to: '/staff/mypage/attendance' },
    { key: 'activities', label: 'Activities', icon: 'fa-solid fa-clock-rotate-left', to: '/staff/mypage/activities' },
    { key: 'reports', label: 'Reports', icon: 'fa-solid fa-chart-column', to: '/staff/mypage/reports' },
  ];

  return (
    <div className="staff-dashboard staff-dashboard-wrapper student-dashboard-wrapper fb-shell-layout mypage-shell mypage-manage-shell">
      <style>{`
        .mypage-manage-shell .mp-manage-grid {
          max-width: none;
          width: 100%;
          margin: 0;
          padding: 0.875rem 1rem 5rem;
          display: grid;
          grid-template-columns: 1fr;
          gap: 0;
          box-sizing: border-box;
        }
        @media (min-width: 1024px) {
          .mypage-manage-shell {
            height: 100vh;
            overflow: hidden;
            display: flex;
            flex-direction: column;
          }
          .mypage-manage-shell .mp-manage-grid {
            flex: 1 1 auto;
            min-height: 0;
            height: calc(100vh - 76px);
            padding: 0;
            grid-template-columns: minmax(0, 1fr);
            overflow: hidden;
            align-items: stretch;
          }
          .mypage-manage-shell .mp-manage-main-col {
            height: 100%;
            min-height: 0;
            min-width: 0;
            overflow-y: auto;
            overflow-x: hidden;
            padding: 1.25rem clamp(1.5rem, 2.5vw, 2.5rem) 2.5rem;
            box-sizing: border-box;
          }
          .mobile-bottom-nav {
            display: none !important;
          }
        }
        @media (max-width: 640px) {
          .profile-details-text {
            display: none !important;
          }
        }
        .mypage-manage-shell .mp-manage-main-col {
          min-width: 0;
          width: 100%;
        }
        .mp-manage-mobile-tabs {
          display: none;
        }
        @media (max-width: 1023px) {
          .mp-manage-mobile-tabs {
            display: flex;
            align-items: center;
            gap: 0.25rem;
            background: #e9edf4;
            border: 1px solid #d5dce6;
            border-radius: 14px;
            padding: 0.25rem;
            margin-bottom: 1rem;
            overflow-x: auto;
          }
          .mp-manage-mobile-tab {
            flex: 1 1 auto;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 0.4rem;
            padding: 0.55rem 0.7rem;
            border-radius: 10px;
            font-size: 0.78rem;
            font-weight: 600;
            letter-spacing: -0.01em;
            color: #475569;
            text-decoration: none;
            white-space: nowrap;
            transition: background-color 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
          }
          .mp-manage-mobile-tab:hover {
            color: #0f172a;
          }
          .mp-manage-mobile-tab.is-active {
            background: linear-gradient(135deg, #9f1239 0%, #800020 100%);
            color: #ffffff;
            font-weight: 700;
            box-shadow: 0 2px 8px rgba(136, 19, 55, 0.28);
          }
          @media (max-width: 390px) {
            .mp-manage-mobile-tab {
              padding: 0.5rem 0.45rem;
              font-size: 0.73rem;
              gap: 0.3rem;
            }
          }
        }
      `}</style>

      {/* TOP NAVBAR (Identical to Home UI) */}
      <PortalNavbar
        homeHref="/staff/mypage/dashboard"
        homeAriaLabel="CRIMSON MyPage Home"
        isMobileMenuOpen={isMobileMenuOpen}
        onToggleMobileMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        filterCategory={filterCategory}
        onToggleFilter={handleToggleFilter}
        searchPlaceholder={`Search ${filterCategory === 'all' ? 'Announcement, Events, Departments...' : filterCategory + '...'}`}
        searchResults={searchResults}
        isSearching={isSearching}
        showSearchDropdown={showDropdown}
        onSelectSearchResult={handleSelectSearchResult}
        searchContainerRef={searchContainerRef}
        showQrButton={false}
        qrHref="/staff/attendance/check-in/scan"
        notifications={notifications}
        loadingNotifs={loadingNotifs}
        unreadNotifCount={unreadNotifCount}
        showNotifDropdown={showNotifDropdown}
        onToggleNotifDropdown={() => {
          const next = !showNotifDropdown;
          setShowNotifDropdown(next);
          if (next) fetchNotifications();
        }}
        onMarkAllAsRead={handleMarkAllAsRead}
        onToggleNotifRead={handleToggleNotifRead}
        onDeleteNotif={handleDeleteNotif}
        onNotifClick={handleNotifClick}
        notifDropdownRef={notifDropdownRef}
        profileTitle={pageInfo.name}
        profileSubtitle={pageInfo.subtitle}
        profileInitials={pageInitials}
        profileHref="/staff/mypage/profile"
        showProfileDropdown={showProfileDropdown}
        onToggleProfileDropdown={() => setShowProfileDropdown(!showProfileDropdown)}
        onCloseProfileDropdown={() => setShowProfileDropdown(false)}
        profileDropdownRef={profileDropdownRef}
        profileMenuItems={myPageProfileMenuItems}
        onLogout={handleLogout}
      />

      {/* MOBILE BACKDROP OVERLAY */}
      {isMobileMenuOpen && (
        <div
          className="mobile-overlay"
          onClick={() => setIsMobileMenuOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(4px)',
            zIndex: 45,
          }}
        />
      )}

      {/* MAIN CONTAINER (Home UI Left Sidebar Card + Full-Width Management Canvas) */}
      <div className="mp-manage-grid">
        {/* LEFT SIDEBAR — 100% consistent with MyPageDashboardLayout Home UI */}
        <aside
          id="leftSidebar"
          className={`lg-col-3 space-y-6 ${isMobileMenuOpen ? 'mobile-sidebar-active' : 'hidden lg-block'}`}
          aria-label="MyPage Navigation"
          style={
            isMobileMenuOpen
              ? {
                  display: 'block',
                  position: 'fixed',
                  top: 0,
                  left: 0,
                  width: '280px',
                  height: '100vh',
                  zIndex: 50,
                  backgroundColor: '#ffffff',
                  boxShadow: '10px 0 25px rgba(0, 0, 0, 0.15)',
                  overflowY: 'auto',
                  padding: '1rem',
                  transition: 'transform 0.3s ease-in-out',
                }
              : {}
          }
        >
          <div className="card space-y-4">
            <PortalSidebarBrand
              homeHref="/staff/mypage/dashboard"
              ariaLabel="CRIMSON MyPage Home"
              onNavigate={() => setIsMobileMenuOpen(false)}
            />
            <div className="fb-sidebar-profile">
              <div className="fb-sidebar-profile-inner">
                <span className="fb-avatar-badge" aria-hidden="true" style={{ overflow: 'hidden' }}>
                  {pageInfo.avatarUrl ? (
                    <img
                      src={pageInfo.avatarUrl}
                      alt={pageInfo.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    pageInitials
                  )}
                </span>
                <div style={{ minWidth: 0, textAlign: 'left' }}>
                  <span
                    style={{
                      fontWeight: 600,
                      color: 'var(--slate-900)',
                      fontSize: '0.875rem',
                      display: 'block',
                      lineHeight: 1.2,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {pageInfo.name}
                  </span>
                  <span
                    style={{
                      fontSize: '11px',
                      color: 'var(--slate-600)',
                      display: 'block',
                      marginTop: '2px',
                      lineHeight: 1.2,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {pageInfo.subtitle}
                  </span>
                </div>
              </div>
              {isMobileMenuOpen && (
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(false)}
                  style={{
                    color: 'var(--slate-600)',
                    background: 'none',
                    border: 'none',
                    padding: '0.5rem',
                    cursor: 'pointer',
                  }}
                  aria-label="Close navigation menu"
                >
                  <i className="fa-solid fa-xmark" style={{ fontSize: '1.2rem' }}></i>
                </button>
              )}
            </div>

            <div className="fb-sidebar-nav-card">
            <div className="fb-nav-section">
              <div className="nav-group-title">Main</div>
              <nav className="space-y-1">
                <a
                  href="/staff/mypage/dashboard"
                  onClick={(e) => { e.preventDefault(); handleNavigation('overview'); }}
                  className={`nav-item ${activeTab === 'overview' ? 'active btn-nav' : ''}`}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-house nav-icon"></i>
                    <span>Home</span>
                  </div>
                </a>
                <a
                  href="/staff/mypage/announcements"
                  onClick={(e) => { e.preventDefault(); handleNavigation('announcements'); }}
                  className={`nav-item ${activeTab === 'announcements' ? 'active btn-nav' : ''}`}
                >
                  <div className="nav-item-content">
                    <svg className="nav-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ width: '20px', height: '20px' }}>
                      <path d="M20.2 3.2c.5-.2 1.1.2 1.1.8v14c0 .6-.6 1-1.1.8l-7.7-3.1H9v3.6c0 .8-.7 1.5-1.5 1.5h-1c-.8 0-1.5-.7-1.5-1.5v-3.6H4.5C3.1 15.7 2 14.6 2 13.2V9.8C2 8.4 3.1 7.3 4.5 7.3h8l7.7-4.1z" />
                    </svg>
                    <span>Announcements</span>
                  </div>
                </a>
                <a
                  href="/staff/mypage/events"
                  onClick={(e) => { e.preventDefault(); handleNavigation('events'); }}
                  className={`nav-item ${activeTab === 'events' ? 'active btn-nav' : ''}`}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-calendar-days nav-icon"></i>
                    <span>Events</span>
                  </div>
                </a>
              </nav>
            </div>

            <div className="fb-nav-section">
              <div className="nav-group-title">Management</div>
              <nav className="space-y-1">
                <a
                  href="/staff/mypage/registrations"
                  onClick={(e) => { e.preventDefault(); handleNavigation('registrations'); }}
                  className={`nav-item ${activeTab === 'registrations' ? 'active btn-nav' : ''}`}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-users-rectangle nav-icon"></i>
                    <span>Registrations</span>
                  </div>
                </a>
                <a
                  href="/staff/mypage/attendance"
                  onClick={(e) => { e.preventDefault(); handleNavigation('attendance'); }}
                  className={`nav-item ${activeTab === 'attendance' ? 'active btn-nav' : ''}`}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-clipboard-user nav-icon"></i>
                    <span>Attendance</span>
                  </div>
                </a>
                <a
                  href="/staff/mypage/activities"
                  onClick={(e) => { e.preventDefault(); handleNavigation('activities'); }}
                  className={`nav-item ${activeTab === 'activities' ? 'active btn-nav' : ''}`}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-clock-rotate-left nav-icon"></i>
                    <span>Activities</span>
                  </div>
                </a>
                <a
                  href="/staff/mypage/reports"
                  onClick={(e) => { e.preventDefault(); handleNavigation('reports'); }}
                  className={`nav-item ${activeTab === 'reports' ? 'active btn-nav' : ''}`}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-chart-column nav-icon"></i>
                    <span>Reports</span>
                  </div>
                </a>
              </nav>
            </div>

            <div className="fb-nav-section">
              <div className="nav-group-title">Page</div>
              <nav className="space-y-1">
                <a
                  href="/staff/mypage/profile"
                  onClick={(e) => { e.preventDefault(); handleNavigation('profile'); }}
                  className={`nav-item ${activeTab === 'profile' ? 'active btn-nav' : ''}`}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-id-badge nav-icon"></i>
                    <span>Page Profile</span>
                  </div>
                </a>
                <a
                  href="/staff/mypage/following"
                  onClick={(e) => { e.preventDefault(); handleNavigation('following'); }}
                  className={`nav-item ${activeTab === 'following' ? 'active btn-nav' : ''}`}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-building-columns nav-icon"></i>
                    <span>Following</span>
                  </div>
                </a>
              </nav>
            </div>

            <div className="fb-nav-section">
              <div className="nav-group-title">System</div>
              <nav className="space-y-1">
                <a
                  href="/staff/mypage/settings"
                  onClick={(e) => { e.preventDefault(); handleNavigation('settings'); }}
                  className={`nav-item ${activeTab === 'settings' ? 'active btn-nav' : ''}`}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-gear nav-icon"></i>
                    <span>Settings</span>
                  </div>
                </a>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="nav-item nav-item-logout"
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-right-from-bracket nav-icon"></i>
                    <span>Logout</span>
                  </div>
                </button>
              </nav>
            </div>
            </div>
          </div>
        </aside>

        {/* FULL-WIDTH MANAGEMENT CONTENT */}
        <main className="mp-manage-main-col">
          <nav className="mp-manage-mobile-tabs" aria-label="Event Management Sections">
            {mobileManageTabs.map((item) => {
              const isActive = activeTab === item.key;
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`mp-manage-mobile-tab ${isActive ? 'is-active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <i className={item.icon} aria-hidden="true" style={{ fontSize: '0.85rem' }}></i>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div
            className="admin-dashboard-container"
            style={{ height: 'auto', width: '100%', overflow: 'visible', backgroundColor: 'transparent' }}
          >
            <div className="admin-overview-wrapper">{children}</div>
          </div>
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <PortalMobileBottomNav
        context="mypage"
        activePage={activeTab}
        unreadNotifCount={unreadNotifCount}
        onNavigate={() => setIsMobileMenuOpen(false)}
      />
    </div>
  );
}
