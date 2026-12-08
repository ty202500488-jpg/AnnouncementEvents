import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import '../../pages/styles/StudentDashboard.css';
import '../../pages/styles/MyPageDashboard.css';
import '../../pages/styles/AdminDashboard.css';
import '../../pages/styles/Overview.css';
import useSessionGuard from './useSessionGuard';
import { performSecureLogout } from './ProtectedRoute';
import { usePortalSearch } from '../../utils/usePortalSearch';
import { useSidebar } from '../../context/SidebarContext';
import { PortalSidebar, SIDEBAR_MEGAPHONE_ICON } from './CollapsibleSidebarPrimitives';
import {
  PortalNavbar,
  PortalMobileBottomNav,
  buildPortalProfileMenuItems,
  getInitials,
} from './PortalShellElements';

/**
 * Reconstructed Staff MyPage Management layout — visually and structurally
 * consistent with the MyPage Home UI (floating left sidebar card, identical
 * Main / Management / Page nav groups, active styles, and top PortalNavbar),
 * with a full-width management canvas (no right spotlight rail) for wide tables.
 */
export default function MyPageManagementLayout({ children, activeTab, onSwitchToStaffDashboard }) {
  const navigate = useNavigate();
  useSessionGuard();

  const {
    isCollapsed,
    isMobileOpen: isMobileMenuOpen,
    toggleMobile,
    closeMobile,
  } = useSidebar();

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

  const myPageSidebarSections = [
    {
      title: 'Main',
      items: [
        { id: 'overview', label: 'Home', to: '/staff/mypage/dashboard', icon: 'fa-solid fa-house', isActive: activeTab === 'overview' },
        { id: 'announcements', label: 'Announcements', to: '/staff/mypage/announcements', customIcon: SIDEBAR_MEGAPHONE_ICON, isActive: activeTab === 'announcements' },
        { id: 'events', label: 'Events', to: '/staff/mypage/events', icon: 'fa-solid fa-calendar-days', isActive: activeTab === 'events' },
      ],
    },
    {
      title: 'Management',
      items: [
        { id: 'registrations', label: 'Registrations', to: '/staff/mypage/registrations', icon: 'fa-solid fa-users-rectangle', isActive: activeTab === 'registrations' },
        { id: 'attendance', label: 'Attendance', to: '/staff/mypage/attendance', icon: 'fa-solid fa-clipboard-user', isActive: activeTab === 'attendance' },
        { id: 'activities', label: 'Activities', to: '/staff/mypage/activities', icon: 'fa-solid fa-clock-rotate-left', isActive: activeTab === 'activities' },
        { id: 'reports', label: 'Reports', to: '/staff/mypage/reports', icon: 'fa-solid fa-chart-column', isActive: activeTab === 'reports' },
      ],
    },
    {
      title: 'Page',
      items: [
        { id: 'following', label: 'Following', to: '/staff/mypage/following', icon: 'fa-solid fa-building-columns', isActive: activeTab === 'following' },
      ],
    },
  ];

  return (
    <div className={`staff-dashboard staff-dashboard-wrapper student-dashboard-wrapper fb-shell-layout mypage-shell mypage-manage-shell ${isCollapsed ? 'sidebar-collapsed' : 'sidebar-expanded'}`}>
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
        @media (min-width: 768px) {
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
            padding: 1.25rem clamp(1.25rem, 2.5vw, 2.5rem) 2.5rem;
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
        @media (max-width: 767px) {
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
        hideSearch
        isMobileMenuOpen={isMobileMenuOpen}
        onToggleMobileMenu={toggleMobile}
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

      {/* MAIN CONTAINER (Home UI Left Sidebar Card + Full-Width Management Canvas) */}
      <div className="mp-manage-grid">
        {/* LEFT SIDEBAR — 100% consistent with MyPageDashboardLayout Home UI */}
        <PortalSidebar
          homeHref="/staff/mypage/dashboard"
          homeAriaLabel="CRIMSON MyPage Home"
          navAriaLabel="MyPage Navigation"
          profile={{
            initials: pageInitials,
            title: pageInfo.name,
            subtitle: pageInfo.subtitle,
            avatarUrl: pageInfo.avatarUrl,
          }}
          sections={myPageSidebarSections}
        />

        {/* FULL-WIDTH MANAGEMENT CONTENT */}
        <main className="mp-manage-main-col">
          <nav className="mp-manage-mobile-tabs" aria-label="Event Management Sections">
            {mobileManageTabs.map((item) => {
              const isActive = activeTab === item.key;
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  onClick={closeMobile}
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
        onNavigate={closeMobile}
      />
    </div>
  );
}
