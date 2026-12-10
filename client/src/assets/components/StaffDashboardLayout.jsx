import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import '../../pages/styles/StudentDashboard.css';
import revealStyles from '../../styles/DashboardReveal.module.css';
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

export default function StaffDashboardLayout({ children, activePage, hideRightSidebar = false, hideLeftSidebar = false }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [shouldReveal] = useState(() => Boolean(location.state?.dashboardReveal));
  useSessionGuard();

  const [user, setUser] = useState({
    firstName: 'Alex',
    lastName: 'Rivera',
    program: 'BS Computer Science'
  });

  const [departments, setDepartments] = useState([]);
  const [loadingDepts, setLoadingDepts] = useState(true);
  
  const [pageStatus, setPageStatus] = useState({
    exists: false,
    status: 'none',
    pageName: '',
    pageCode: ''
  });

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
  } = usePortalSearch('staff');

  // PROFILE DROPDOWN STATE & LOGIC
  const [showProfileDropdown, setShowProfileDropdown] = useState(false);
  const profileDropdownRef = useRef(null);

  // NOTIFICATIONS STATE & LOGIC
  const [notifications, setNotifications] = useState([]);
  const [loadingNotifs, setLoadingNotifs] = useState(true);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const notifDropdownRef = useRef(null);

  const unreadNotifCount = notifications.filter(n => !n.is_read && !n.is_archived).length;

  const loadUserData = () => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        setUser({
          firstName: parsed.first_name || parsed.firstName || 'Alex',
          lastName: parsed.last_name || parsed.lastName || 'Rivera',
          program: parsed.department_name || parsed.department || parsed.program_name || parsed.course || parsed.program || 'Campus Staff'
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
      const response = await fetch('/api/staff/notifications', {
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
      console.error('Failed to fetch staff notifications:', err);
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
          setPageStatus({
            exists: data.exists || false,
            status: data.status || 'none',
            pageName: data.pageName || data.page?.page_name || data.page_name || data.name || '',
            pageCode: data.pageCode || ''
          });
        }
      } catch (err) {
        console.error('Failed to fetch user page status:', err);
      }
    };

    fetchApprovedPages();
    fetchUserPageStatus();
    fetchNotifications();

    const pollId = setInterval(fetchNotifications, 30000);
    const onNotificationsUpdated = () => fetchNotifications();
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
      window.removeEventListener('notifications-updated', onNotificationsUpdated);
      window.removeEventListener('focus', onNotificationsUpdated);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleMarkAllAsRead = async () => {
    const token = localStorage.getItem('token');
    try {
      const response = await fetch('/api/staff/notifications/read-all', {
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
      const response = await fetch(`/api/staff/notifications/${notif.id}/read`, {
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
      const response = await fetch(`/api/staff/notifications/${notif.id}`, {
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
        const response = await fetch(`/api/staff/notifications/${notif.id}/read`, {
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
    } else {
      navigate('/staff/notifications');
    }
  };

  const handleLogout = async () => {
    await performSecureLogout();
    window.location.href = '/auth';
  };

  const isPageApproved = pageStatus.exists && (pageStatus.status === 'approved' || pageStatus.status === 'active');
  const userInitials = getInitials(`${user.firstName} ${user.lastName}`, 'ST');

  const staffProfileMenuItems = buildPortalProfileMenuItems({
    role: 'staff',
    hasApprovedPage: isPageApproved,
    swapDashboardHref: '/staff/mypage/dashboard',
    swapTargetName: pageStatus.pageName || 'My Page',
    swapTargetInitials: getInitials(pageStatus.pageName, pageStatus.pageCode || 'MP'),
  });

  const activeFeedScope = new URLSearchParams(location.search).get('scope') === 'following' ? 'following' : 'all';
  const mainScopeFilter =
    activePage === 'home' || activePage === 'announcements' || activePage === 'events'
      ? {
          activeScope: activeFeedScope,
          basePath:
            activePage === 'home'
              ? '/staff/dashboard'
              : activePage === 'events'
                ? '/staff/events'
                : '/staff/announcements',
        }
      : null;

  const staffSidebarSections = [
    {
      title: 'Main',
      scopeFilter: mainScopeFilter,
      items: [
        { id: 'home', label: 'Home', to: '/staff/dashboard', icon: 'fa-solid fa-house', isActive: activePage === 'home', staggerIndex: 0 },
        { id: 'announcements', label: 'Announcements', to: '/staff/announcements', customIcon: SIDEBAR_MEGAPHONE_ICON, isActive: activePage === 'announcements', staggerIndex: 1 },
        { id: 'events', label: 'Events', to: '/staff/events', icon: 'fa-solid fa-calendar-days', isActive: activePage === 'events', staggerIndex: 2 },
        { id: 'mypage', label: 'My Page', to: '/staff/mypage', icon: 'fa-solid fa-flag', isActive: activePage === 'mypage', staggerIndex: 3 },
      ],
    },
    {
      title: 'Personal',
      items: [
        { id: 'my-events', label: 'My Events', to: '/staff/my-events', icon: 'fa-solid fa-calendar-check', isActive: activePage === 'my-events', staggerIndex: 4 },
      ],
    },
  ];

  return (
    <div className={`staff-dashboard staff-dashboard-wrapper student-dashboard-wrapper fb-shell-layout ${isCollapsed ? 'sidebar-collapsed' : 'sidebar-expanded'} ${hideRightSidebar ? 'fb-no-right-sidebar' : ''} ${hideLeftSidebar ? 'fb-standalone-navbar fb-no-left-sidebar' : ''} ${shouldReveal ? revealStyles.workspaceReveal : ''}`}>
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
        homeHref="/staff/dashboard"
        hideSearch={!['home', 'announcements', 'events', 'following'].includes(activePage)}
        homeAriaLabel="CRIMSON Staff Home"
        isMobileMenuOpen={hideLeftSidebar ? false : isMobileMenuOpen}
        onToggleMobileMenu={hideLeftSidebar ? () => navigate('/staff/dashboard') : toggleMobile}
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
        profileTitle={`${user.firstName} ${user.lastName}`}
        profileSubtitle={user.program}
        profileInitials={userInitials}
        showProfileDropdown={showProfileDropdown}
        onToggleProfileDropdown={() => setShowProfileDropdown(!showProfileDropdown)}
        onCloseProfileDropdown={() => setShowProfileDropdown(false)}
        profileDropdownRef={profileDropdownRef}
        profileMenuItems={staffProfileMenuItems}
        onLogout={handleLogout}
      />

      {/* MAIN CONTAINER GRID */}
      <div className="main-container">

        {/* LEFT SIDEBAR */}
        {!hideLeftSidebar && (
          <PortalSidebar
            homeHref="/staff/dashboard"
            homeAriaLabel="CRIMSON Staff Home"
            navAriaLabel="Staff Navigation"
            profile={{
              initials: userInitials,
              title: `${user.firstName} ${user.lastName}`,
              subtitle: user.program,
            }}
            sections={staffSidebarSections}
            shouldReveal={shouldReveal}
            revealItemClass={revealStyles.staggerSidebarItem}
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

        {/* RIGHT SIDEBAR WITH CATEGORIES DISPLAYED BELOW DEPARTMENT NAMES */}
        {!hideRightSidebar && (
          <aside className="lg-col-3 space-y-6 hidden lg-block">
            <UniversityWideSpotlight role="staff" variant="desktop" />
            <DepartmentPagesSidebarList
              departments={departments}
              loadingDepts={loadingDepts}
              pageBasePath="/staff/page"
              seeMoreHref="/staff/following?tab=all"
            />
          </aside>
        )}

      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <PortalMobileBottomNav
        context="staff"
        activePage={activePage}
        unreadNotifCount={unreadNotifCount}
        onNavigate={closeMobile}
      />
    </div>
  );
}