import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import '../../pages/styles/StudentDashboard.css';
import revealStyles from '../../styles/DashboardReveal.module.css';
import useSessionGuard from './useSessionGuard';
import { performSecureLogout } from './ProtectedRoute';
import UniversityWideSpotlight from './UniversityWideSpotlight';
import { usePortalSearch } from '../../utils/usePortalSearch';
import {
  PortalNavbar,
  DepartmentPagesSidebarList,
  buildPortalProfileMenuItems,
  getInitials,
} from './PortalShellElements';

export default function StaffDashboardLayout({ children, activePage }) {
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

  // MOBILE MENU STATE
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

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
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(e.target)) {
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

  return (
    <div className={`staff-dashboard staff-dashboard-wrapper student-dashboard-wrapper fb-shell-layout ${shouldReveal ? revealStyles.workspaceReveal : ''}`}>
      <style>{`
        @media (min-width: 1024px) {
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
        homeAriaLabel="CRIMSON Staff Home"
        isMobileMenuOpen={isMobileMenuOpen}
        onToggleMobileMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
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
            zIndex: 45
          }}
        ></div>
      )}

      {/* MAIN CONTAINER GRID */}
      <div className="main-container">

        {/* LEFT SIDEBAR */}
        <aside 
          id="leftSidebar" 
          className={`lg-col-3 space-y-6 ${isMobileMenuOpen ? 'mobile-sidebar-active' : 'hidden lg-block'}`}
          style={isMobileMenuOpen ? {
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
            transition: 'transform 0.3s ease-in-out'
          } : {}}
        >
          <div className="card space-y-4">
            
            <div className="fb-sidebar-profile">
              <div className="fb-sidebar-profile-inner">
                <span className="fb-avatar-badge" aria-hidden="true">{userInitials}</span>
                <div style={{ minWidth: 0, textAlign: 'left' }}>
                  <span style={{ fontWeight: 600, color: 'var(--slate-900)', fontSize: '0.875rem', display: 'block', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {user.firstName} {user.lastName}
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--slate-600)', display: 'block', marginTop: '2px', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {user.program}
                  </span>
                </div>
              </div>
              {isMobileMenuOpen && (
                <button 
                  type="button" 
                  onClick={() => setIsMobileMenuOpen(false)}
                  style={{ color: 'var(--slate-600)', background: 'none', border: 'none', padding: '0.5rem', cursor: 'pointer' }}
                  aria-label="Close navigation menu"
                >
                  <i className="fa-solid fa-xmark" style={{ fontSize: '1.2rem' }}></i>
                </button>
              )}
            </div>

            <div className="fb-nav-section">
              <div className="nav-group-title">Main</div>
              <nav className="space-y-1">
                <a
                  href="/staff/dashboard"
                  className={`nav-item ${activePage === 'home' ? 'active btn-nav' : ''} ${shouldReveal ? revealStyles.staggerSidebarItem : ''}`}
                  style={shouldReveal ? { '--dr-stagger-index': 0 } : undefined}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-house nav-icon"></i>
                    <span>Home</span>
                  </div>
                </a>
                <a
                  href="/staff/announcements"
                  className={`nav-item ${activePage === 'announcements' ? 'active btn-nav' : ''} ${shouldReveal ? revealStyles.staggerSidebarItem : ''}`}
                  style={shouldReveal ? { '--dr-stagger-index': 1 } : undefined}
                >
                  <div className="nav-item-content">
                    <svg className="nav-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ width: '20px', height: '20px' }}>
                      <path d="M20.2 3.2c.5-.2 1.1.2 1.1.8v14c0 .6-.6 1-1.1.8l-7.7-3.1H9v3.6c0 .8-.7 1.5-1.5 1.5h-1c-.8 0-1.5-.7-1.5-1.5v-3.6H4.5C3.1 15.7 2 14.6 2 13.2V9.8C2 8.4 3.1 7.3 4.5 7.3h8l7.7-4.1z" />
                    </svg>
                    <span>Announcements</span>
                  </div>
                </a>
                <a
                  href="/staff/events"
                  className={`nav-item ${activePage === 'events' ? 'active btn-nav' : ''} ${shouldReveal ? revealStyles.staggerSidebarItem : ''}`}
                  style={shouldReveal ? { '--dr-stagger-index': 2 } : undefined}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-calendar-days nav-icon"></i>
                    <span>Events</span>
                  </div>
                </a>
                <a
                  href="/staff/mypage"
                  className={`nav-item ${activePage === 'mypage' ? 'active btn-nav' : ''} ${shouldReveal ? revealStyles.staggerSidebarItem : ''}`}
                  style={shouldReveal ? { '--dr-stagger-index': 3 } : undefined}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-flag nav-icon"></i>
                    <span>My Page</span>
                  </div>
                </a>
              </nav>
            </div>

            <div className="fb-nav-section">
              <div className="nav-group-title">Personal</div>
              <nav className="space-y-1">
                <a
                  href="/staff/profile"
                  className={`nav-item ${activePage === 'profile' ? 'active btn-nav' : ''} ${shouldReveal ? revealStyles.staggerSidebarItem : ''}`}
                  style={shouldReveal ? { '--dr-stagger-index': 4 } : undefined}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-user nav-icon"></i>
                    <span>Profile</span>
                  </div>
                </a>
                <a
                  href="/staff/notifications"
                  className={`nav-item ${activePage === 'notifications' ? 'active btn-nav' : ''} ${shouldReveal ? revealStyles.staggerSidebarItem : ''}`}
                  style={shouldReveal ? { '--dr-stagger-index': 5 } : undefined}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-bell nav-icon"></i>
                    <span>Notifications</span>
                  </div>
                  {unreadNotifCount > 0 && (
                    <span style={{ backgroundColor: '#881337', color: '#ffffff', fontSize: '10px', fontWeight: 700, padding: '2px 6px', borderRadius: '9999px' }}>
                      {unreadNotifCount}
                    </span>
                  )}
                </a>
                <a
                  href="/staff/my-events"
                  className={`nav-item ${activePage === 'my-events' ? 'active btn-nav' : ''} ${shouldReveal ? revealStyles.staggerSidebarItem : ''}`}
                  style={shouldReveal ? { '--dr-stagger-index': 6 } : undefined}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-calendar-check nav-icon"></i>
                    <span>My Events</span>
                  </div>
                </a>
                <a
                  href="/staff/following"
                  className={`nav-item ${activePage === 'following' ? 'active btn-nav' : ''} ${shouldReveal ? revealStyles.staggerSidebarItem : ''}`}
                  style={shouldReveal ? { '--dr-stagger-index': 7 } : undefined}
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
                  href="/staff/settings"
                  className={`nav-item ${activePage === 'settings' ? 'active btn-nav' : ''} ${shouldReveal ? revealStyles.staggerSidebarItem : ''}`}
                  style={shouldReveal ? { '--dr-stagger-index': 7 } : undefined}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-gear nav-icon"></i>
                    <span>Settings</span>
                  </div>
                </a>
                <a
                  href="/auth"
                  className={`nav-item nav-item-logout ${shouldReveal ? revealStyles.staggerSidebarItem : ''}`}
                  style={shouldReveal ? { '--dr-stagger-index': 8 } : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    handleLogout();
                  }}
                >
                  <div className="nav-item-content">
                    <i className="fa-solid fa-right-from-bracket nav-icon"></i>
                    <span>Logout</span>
                  </div>
                </a>
              </nav>
            </div>
          </div>
        </aside>

        {/* DYNAMIC CENTER CONTENT */}
        <div className="fb-center-track">
          <div className="mobile-spotlight-slot">
            <UniversityWideSpotlight role="staff" variant="mobile" />
          </div>
          {children}
        </div>

        {/* RIGHT SIDEBAR WITH CATEGORIES DISPLAYED BELOW DEPARTMENT NAMES */}
        <aside className="lg-col-3 space-y-6 hidden lg-block">
          <UniversityWideSpotlight role="staff" variant="desktop" />
          <DepartmentPagesSidebarList
            departments={departments}
            loadingDepts={loadingDepts}
            pageBasePath="/staff/page"
          />
        </aside>

      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
        <a
          href="/staff/dashboard"
          className={`mobile-nav-item ${activePage === 'home' ? 'is-active' : ''}`}
        >
          <i className="fa-solid fa-house" aria-hidden="true"></i>
          <span>Home</span>
        </a>

        <a
          href="/staff/announcements"
          className={`mobile-nav-item ${activePage === 'announcements' ? 'is-active' : ''}`}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ width: '1.1rem', height: '1.1rem' }}>
            <path d="M20.2 3.2c.5-.2 1.1.2 1.1.8v14c0 .6-.6 1-1.1.8l-7.7-3.1H9v3.6c0 .8-.7 1.5-1.5 1.5h-1c-.8 0-1.5-.7-1.5-1.5v-3.6H4.5C3.1 15.7 2 14.6 2 13.2V9.8C2 8.4 3.1 7.3 4.5 7.3h8l7.7-4.1z" />
          </svg>
          <span>Updates</span>
        </a>

        <a
          href="/staff/events"
          className={`mobile-nav-item ${activePage === 'events' ? 'is-active' : ''}`}
        >
          <i className="fa-solid fa-calendar-days" aria-hidden="true"></i>
          <span>Events</span>
        </a>

        <a
          href="/staff/notifications"
          className={`mobile-nav-item ${activePage === 'notifications' ? 'is-active' : ''}`}
        >
          <span className="mobile-nav-icon-wrap">
            <i className="fa-solid fa-bell" aria-hidden="true"></i>
            {unreadNotifCount > 0 && (
              <span className="mobile-nav-badge" aria-label={`${unreadNotifCount} unread notifications`}>
                {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
              </span>
            )}
          </span>
          <span>Alerts</span>
        </a>

        <a
          href="/staff/mypage"
          className={`mobile-nav-item ${activePage === 'mypage' ? 'is-active' : ''}`}
        >
          <i className="fa-solid fa-flag" aria-hidden="true"></i>
          <span>My Page</span>
        </a>

        <a
          href="/staff/profile"
          className={`mobile-nav-item ${activePage === 'profile' ? 'is-active' : ''}`}
        >
          <i className="fa-solid fa-user" aria-hidden="true"></i>
          <span>Profile</span>
        </a>
      </nav>
    </div>
  );
}