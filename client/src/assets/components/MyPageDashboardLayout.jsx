import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import '../../pages/styles/StudentDashboard.css';
import '../../pages/styles/MyPageDashboard.css';
import useSessionGuard from './useSessionGuard';
import { performSecureLogout } from './ProtectedRoute';
import UniversityWideSpotlight from './UniversityWideSpotlight';
import { usePortalSearch } from '../../utils/usePortalSearch';
import { useSidebar } from '../../context/SidebarContext';
import { PortalSidebar, SIDEBAR_MEGAPHONE_ICON } from './CollapsibleSidebarPrimitives';
import {
  PortalNavbar,
  PortalMobileBottomNav,
  DepartmentPagesSidebarList,
  buildPortalProfileMenuItems,
  getInitials,
} from './PortalShellElements';

export default function MyPageDashboardLayout({ children, activeTab, onTabChange, onSwitchToStaffDashboard, onCreatePost = null, hideRightSidebar = false, hideLeftSidebar = false }) {
  const location = useLocation();
  const navigate = useNavigate();
  useSessionGuard();

  const [user, setUser] = useState({
    firstName: 'Charm',
    lastName: 'Lagare',
    program: 'BS Computer Science'
  });

  const [departments, setDepartments] = useState([]);
  const [loadingDepts, setLoadingDepts] = useState(true);

  // SHARED SIDEBAR STATE
  const {
    isCollapsed,
    isMobileOpen: isMobileMenuOpen,
    toggleMobile,
    closeMobile,
  } = useSidebar();

  // SEARCH BAR STATE & LOGIC
  const {
    searchQuery,
    filterCategory,
    searchResults,
    isSearching,
    showDropdown,
    searchContainerRef,
    handleSearchChange,
    handleToggleFilter: toggleFilterCategory,
    handleSelectSearchResult,
  } = usePortalSearch('mypage');

  // PROFILE DROPDOWN STATE & LOGIC
  const [showProfileDropdown, setShowProfileDropdown] = useState(false);
  const profileDropdownRef = useRef(null);

  // NOTIFICATIONS DROPDOWN STATE & LOGIC
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const notifDropdownRef = useRef(null);
  const [notifications, setNotifications] = useState([]);
  const [loadingNotifs, setLoadingNotifs] = useState(true);

  // State for page info
  const [pageInfo, setPageInfo] = useState({
    exists: false,
    status: 'none',
    name: 'College Of Computing Studies',
    subtitle: 'Academic College'
  });

  const unreadNotifCount = notifications.filter(n => !n.is_read && !n.is_archived).length;

  const loadUserData = () => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        setUser({
          firstName: parsed.first_name || 'Charm',
          lastName: parsed.last_name || 'Lagare',
          program: parsed.program_name || parsed.course || parsed.program || 'BS Computer Science'
        });
      } catch (err) {
        console.error('Failed to parse user from localStorage', err);
      }
    }
  };

  const fetchNotifications = async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      setLoadingNotifs(false);
      return;
    }

    try {
      const response = await fetch('/api/mypage/notifications', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (response.ok && data.notifications) {
        setNotifications(data.notifications);
      }
    } catch (err) {
      console.error('Failed to fetch MyPage notifications:', err);
    } finally {
      setLoadingNotifs(false);
    }
  };

  useEffect(() => {
    loadUserData();

    const fetchApprovedPages = async () => {
      try {
        const token = localStorage.getItem('token');
        const response = await fetch('/api/approved-pages', {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': token ? `Bearer ${token}` : ''
          }
        });
        const data = await response.json();
        if (response.ok && data.pages) {
          setDepartments(data.pages);
        }
      } catch (err) {
        console.error('Failed to fetch approved pages:', err);
      } finally {
        setLoadingDepts(false);
      }
    };

    const fetchUserPageStatus = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) return;

        const response = await fetch('/api/my-page-status', {
          method: 'GET',
          headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}` 
          }
        });
        const data = await response.json();
        if (response.ok) {
          setPageInfo({
            exists: data.exists || false,
            status: data.status || 'none',
            name: data.pageName || 'College Of Computing Studies',
            subtitle: data.category || 'Academic College'
          });
        }
      } catch (err) {
        console.error('Failed to fetch user page status:', err);
      }
    };

    fetchApprovedPages();
    fetchUserPageStatus();
    fetchNotifications();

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
    window.addEventListener('notifications-updated', fetchNotifications);
    window.addEventListener('focus', fetchNotifications);
    const notifInterval = setInterval(fetchNotifications, 30000);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('notifications-updated', fetchNotifications);
      window.removeEventListener('focus', fetchNotifications);
      clearInterval(notifInterval);
    };
  }, []);

  const handleMarkAllAsRead = async () => {
    const token = localStorage.getItem('token');
    try {
      const response = await fetch('/api/mypage/notifications/read-all', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      if (response.ok) {
        setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
        window.dispatchEvent(new CustomEvent('notifications-updated'));
      }
    } catch (err) {
      console.error('Failed to mark all notifications as read:', err);
    }
  };

  const handleToggleNotifRead = async (notif) => {
    const token = localStorage.getItem('token');
    const nextIsRead = !notif.is_read;
    try {
      const response = await fetch(`/api/mypage/notifications/${notif.id}/read`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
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
      console.error('Failed to update notification read status:', err);
    }
  };

  const handleDeleteNotif = async (notif) => {
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(`/api/mypage/notifications/${notif.id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (response.ok) {
        setNotifications(prev => prev.filter(n => n.id !== notif.id));
        window.dispatchEvent(new CustomEvent('notifications-updated'));
      }
    } catch (err) {
      console.error('Failed to delete notification:', err);
    }
  };

  const handleNotifClick = async (notif) => {
    if (!notif.is_read) {
      const token = localStorage.getItem('token');
      try {
        const response = await fetch(`/api/mypage/notifications/${notif.id}/read`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          }
        });
        if (response.ok) {
          setNotifications(prev =>
            prev.map(n => (n.id === notif.id ? { ...n, is_read: true } : n))
          );
          window.dispatchEvent(new CustomEvent('notifications-updated'));
        }
      } catch (err) {
        console.error('Failed to mark notification as read:', err);
      }
    }
    setShowNotifDropdown(false);
    if (notif.url) {
      navigate(notif.url);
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

  const activeFeedScope = new URLSearchParams(location.search).get('scope') === 'following' ? 'following' : 'all';
  const mainScopeFilter = {
    activeScope: activeFeedScope,
    basePath:
      activeTab === 'events'
        ? '/staff/mypage/events'
        : activeTab === 'announcements'
          ? '/staff/mypage/announcements'
          : '/staff/mypage/dashboard',
  };

  const myPageSidebarSections = [
    {
      title: 'Main',
      scopeFilter: mainScopeFilter,
      items: [
        { id: 'overview', label: 'Home', to: '/staff/mypage/dashboard', icon: 'fa-solid fa-house', isActive: activeTab === 'overview', onClick: () => onTabChange?.('overview') },
        { id: 'announcements', label: 'Announcements', to: '/staff/mypage/announcements', customIcon: SIDEBAR_MEGAPHONE_ICON, isActive: activeTab === 'announcements', onClick: () => onTabChange?.('announcements') },
        { id: 'events', label: 'Events', to: '/staff/mypage/events', icon: 'fa-solid fa-calendar-days', isActive: activeTab === 'events', onClick: () => onTabChange?.('events') },
      ],
    },
    {
      title: 'Management',
      items: [
        { id: 'registrations', label: 'Participants', to: '/staff/mypage/registrations', icon: 'fa-solid fa-clipboard-user', isActive: activeTab === 'registrations' || activeTab === 'attendance', onClick: () => onTabChange?.('registrations') },
        { id: 'activities', label: 'Activities', to: '/staff/mypage/activities', icon: 'fa-solid fa-clock-rotate-left', isActive: activeTab === 'activities', onClick: () => onTabChange?.('activities') },
        { id: 'reports', label: 'Reports', to: '/staff/mypage/reports', icon: 'fa-solid fa-chart-column', isActive: activeTab === 'reports', onClick: () => onTabChange?.('reports') },
      ],
    },
  ];

  return (
    <div className={`staff-dashboard staff-dashboard-wrapper student-dashboard-wrapper fb-shell-layout mypage-shell ${isCollapsed ? 'sidebar-collapsed' : 'sidebar-expanded'} ${hideRightSidebar ? 'fb-no-right-sidebar' : ''} ${hideLeftSidebar ? 'fb-standalone-navbar fb-no-left-sidebar' : ''}`}>
      <style>{`
        @media (min-width: 768px) {
          .mobile-bottom-nav {
            display: none !important;
          }
        }
        @media (max-width: 640px) {
          .profile-details-text {
            display: none !important;
          }
        }
      `}</style>

      {/* TOP NAVBAR */}
      <PortalNavbar
        homeHref="/staff/mypage/dashboard"
        homeAriaLabel="CRIMSON MyPage Home"
        hideSearch={!['overview', 'announcements', 'events', 'following'].includes(activeTab)}
        isMobileMenuOpen={hideLeftSidebar ? false : isMobileMenuOpen}
        onToggleMobileMenu={hideLeftSidebar ? () => navigate('/staff/mypage/dashboard') : toggleMobile}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        filterCategory={filterCategory}
        onToggleFilter={toggleFilterCategory}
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
        onCreatePost={onCreatePost}
      />

      {/* MAIN CONTAINER GRID */}
      <div className="main-container">

        {/* LEFT SIDEBAR */}
        {!hideLeftSidebar && (
          <PortalSidebar
            homeHref="/staff/mypage/dashboard"
            homeAriaLabel="CRIMSON MyPage Home"
            navAriaLabel="MyPage Navigation"
            profile={{
              initials: pageInitials,
              title: pageInfo.name,
              subtitle: pageInfo.subtitle,
            }}
            sections={myPageSidebarSections}
          />
        )}

        {/* DYNAMIC CENTER CONTENT */}
        <div className="fb-center-track">
          {!hideRightSidebar && (
            <div className="mobile-spotlight-slot">
              <UniversityWideSpotlight role="staff" variant="mobile" />
            </div>
          )}
          {children}
        </div>

        {/* RIGHT SIDEBAR */}
        {!hideRightSidebar && (
          <aside className="lg-col-3 space-y-6 hidden lg-block">
            <UniversityWideSpotlight role="staff" variant="desktop" />
            <DepartmentPagesSidebarList
              departments={departments}
              loadingDepts={loadingDepts}
              pageBasePath="/staff/page"
              seeMoreHref="/staff/mypage/following?tab=all"
            />
          </aside>
        )}

      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <PortalMobileBottomNav
        context="mypage"
        activePage={activeTab}
        unreadNotifCount={unreadNotifCount}
        onCreatePost={onCreatePost}
        onNavigate={closeMobile}
      />
    </div>
  );
}
