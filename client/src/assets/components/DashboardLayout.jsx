import { ensureNotificationPostAvailable } from '../../utils/notificationUtils';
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

export default function DashboardLayout({ children, activePage, hideRightSidebar = false, hideLeftSidebar = false }) {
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
  const [activeSchoolYear, setActiveSchoolYear] = useState(null);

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
  } = usePortalSearch('student');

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
      const response = await fetch('/api/student/notifications', {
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
      console.error('Failed to fetch student notifications:', err);
    } finally {
      setLoadingNotifs(false);
    }
  };

  const fetchActiveSchoolYear = async () => {
    try {
      const response = await fetch('/api/active-academic-year', {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
      });
      if (!response.ok) return;
      const data = await response.json();
      if (data && Object.prototype.hasOwnProperty.call(data, 'activeAcademicYear')) {
        setActiveSchoolYear(data.activeAcademicYear || null);
      }
    } catch (err) {
      console.error('Failed to fetch active school year:', err);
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

    fetchApprovedPages();
    fetchNotifications();
    fetchActiveSchoolYear();

    const pollId = setInterval(fetchNotifications, 30000);
    const onNotificationsUpdated = () => fetchNotifications();
    const onWindowFocus = () => {
      fetchNotifications();
      fetchActiveSchoolYear();
    };
    window.addEventListener('notifications-updated', onNotificationsUpdated);
    window.addEventListener('focus', onWindowFocus);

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
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleMarkAllAsRead = async () => {
    const token = localStorage.getItem('token');
    try {
      const response = await fetch('/api/student/notifications/read-all', {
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
      const response = await fetch(`/api/student/notifications/${notif.id}/read`, {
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
      const response = await fetch(`/api/student/notifications/${notif.id}`, {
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
        const response = await fetch(`/api/student/notifications/${notif.id}/read`, {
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
    if (!(await ensureNotificationPostAvailable(notif))) return;
    if (notif.url) {
      navigate(notif.url);
    } else {
      navigate('/student/notifications');
    }
  };

  const handleLogout = async () => {
    await performSecureLogout();
    window.location.href = '/auth';
  };

  const userInitials = getInitials(`${user.firstName} ${user.lastName}`, 'ST');

  const studentSidebarSections = [
    {
      title: 'Main',
      items: [
        { id: 'home', label: 'Home', to: '/student/dashboard', icon: 'fa-solid fa-house', isActive: activePage === 'home', staggerIndex: 0 },
        { id: 'announcements', label: 'Announcements', to: '/student/announcements', customIcon: SIDEBAR_MEGAPHONE_ICON, isActive: activePage === 'announcements', staggerIndex: 1 },
        { id: 'events', label: 'Events', to: '/student/events', icon: 'fa-solid fa-calendar-days', isActive: activePage === 'events', staggerIndex: 2 },
      ],
    },
    {
      title: 'Personal',
      items: [
        { id: 'my-events', label: 'My Events', to: '/student/my-events', icon: 'fa-solid fa-calendar-check', isActive: activePage === 'my-events', staggerIndex: 3 },
      ],
    },
  ];

  return (
    <div className={`student-dashboard-wrapper fb-shell-layout ${isCollapsed ? 'sidebar-collapsed' : 'sidebar-expanded'} ${hideRightSidebar ? 'fb-no-right-sidebar' : ''} ${hideLeftSidebar ? 'fb-standalone-navbar fb-no-left-sidebar' : ''} ${shouldReveal ? revealStyles.workspaceReveal : ''}`}>
      <style>{`
        @media (min-width: 768px) {
          .mobile-bottom-nav {
            display: none !important;
          }
        }
        @media (max-width: 640px) {
          .user-program {
            display: none !important;
          }
          .search-input {
            font-size: 0.75rem !important;
          }
        }
      `}</style>

      {/* TOP NAVBAR */}
      <PortalNavbar
        homeHref="/student/dashboard"
        hideSearch={!['home', 'announcements', 'events', 'following'].includes(activePage)}
        homeAriaLabel="CRIMSON Student Home"
        isMobileMenuOpen={hideLeftSidebar ? false : isMobileMenuOpen}
        onToggleMobileMenu={hideLeftSidebar ? () => navigate('/student/dashboard') : toggleMobile}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        filterCategory={filterCategory}
        onToggleFilter={toggleFilterCategory}
        searchPlaceholder={`Search ${filterCategory === 'all' ? 'Announcements, Events...' : filterCategory + '...'}`}
        searchResults={searchResults}
        isSearching={isSearching}
        showSearchDropdown={showDropdown}
        onSelectSearchResult={handleSelectSearchResult}
        searchContainerRef={searchContainerRef}
        showQrButton={false}
        qrHref="/student/attendance/check-in/scan"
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
        profileMenuItems={buildPortalProfileMenuItems({ role: 'student' })}
        onLogout={handleLogout}
        activeSchoolYear={activeSchoolYear}
      />

      {/* MAIN CONTAINER GRID */}
      <div className="main-container">

        {/* LEFT SIDEBAR */}
        {!hideLeftSidebar && (
          <PortalSidebar
            homeHref="/student/dashboard"
            homeAriaLabel="CRIMSON Student Home"
            navAriaLabel="Student Navigation"
            profile={{
              initials: userInitials,
              title: `${user.firstName} ${user.lastName}`,
              subtitle: String(user.program || '').replace(/\s*\([^)]*\)/g, '').trim(),
            }}
            sections={studentSidebarSections}
            shouldReveal={shouldReveal}
            revealItemClass={revealStyles.staggerSidebarItem}
          />
        )}

        {/* DYNAMIC CENTER CONTENT */}
        <div className="fb-center-track">
          {activeSchoolYear?.start_year && activeSchoolYear?.end_year && (
            <div
              className="fb-mobile-sy-bar"
              aria-label={`Active School Year: S.Y. ${activeSchoolYear.start_year}-${activeSchoolYear.end_year}${activeSchoolYear.semester ? `, ${activeSchoolYear.semester}` : ''}`}
            >
              <span className="fb-sy-indicator fb-sy-indicator--mobile">
                S.Y.{' '}
                <span className="fb-brand-accent">
                  {activeSchoolYear.start_year}-{activeSchoolYear.end_year}
                </span>
              </span>
            </div>
          )}
          {!hideRightSidebar && (
            <div className="mobile-spotlight-slot">
              <UniversityWideSpotlight role="student" variant="mobile" />
            </div>
          )}
          {children}
        </div>

        {/* RIGHT SIDEBAR */}
        {!hideRightSidebar && (
          <aside className="lg-col-3 space-y-6 hidden lg-block">
            <UniversityWideSpotlight role="student" variant="desktop" />
            <DepartmentPagesSidebarList
              departments={departments}
              loadingDepts={loadingDepts}
              pageBasePath="/student/page"
              seeMoreHref="/student/following?tab=all"
            />
          </aside>
        )}

      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <PortalMobileBottomNav
        context="student"
        activePage={activePage}
        unreadNotifCount={unreadNotifCount}
        onNavigate={closeMobile}
      />
    </div>
  );
}