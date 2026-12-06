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
  PortalMobileBottomNav,
  buildPortalProfileMenuItems,
  getInitials,
} from './PortalShellElements';

/**
 * Dedicated Manage Page workspace layout (Manage Page left sidebar + full-width
 * content area, no right spotlight rail) for Staff MyPage management views.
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
      fetch('http://localhost:5000/api/my-page-status', {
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
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(event.target)) {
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
      console.error('Failed to mark all notifications read:', err);
    }
  };

  const handleNotifClick = async (notif) => {
    const token = localStorage.getItem('token');
    if (!notif.is_read && token) {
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
        console.error('Failed to mark notification read:', err);
      }
    }
    setShowNotifDropdown(false);
    navigate('/staff/mypage/notifications');
  };

  const handleLogout = async () => {
    await performSecureLogout();
    window.location.href = '/auth';
  };

  const handleSwitchToStaff = () => {
    if (onSwitchToStaffDashboard) onSwitchToStaffDashboard();
    else navigate('/staff/dashboard');
  };

  const pageInitials = pageInfo.code || getInitials(pageInfo.name, 'MP');
  const staffDisplayName = `${user.firstName} ${user.lastName}`.trim() || 'Staff Dashboard';

  const myPageProfileMenuItems = buildPortalProfileMenuItems({
    role: 'mypage',
    hasApprovedPage: true,
    swapDashboardHref: '/staff/dashboard',
    swapTargetName: staffDisplayName,
    swapTargetInitials: getInitials(staffDisplayName, 'ST'),
    onSwapDashboard: handleSwitchToStaff,
  });

  const managePageItems = [
    {
      key: 'registrations',
      label: 'Registrations',
      to: '/staff/mypage/registrations',
      icon: 'fa-solid fa-users-rectangle',
      iconColor: '#0284c7',
    },
    {
      key: 'attendance',
      label: 'Attendance',
      to: '/staff/mypage/attendance',
      icon: 'fa-solid fa-clipboard-user',
      iconColor: '#4f46e5',
    },
    {
      key: 'activities',
      label: 'Activities',
      to: '/staff/mypage/activities',
      icon: 'fa-solid fa-clock-rotate-left',
      iconColor: '#b45309',
    },
    {
      key: 'reports',
      label: 'Reports',
      to: '/staff/mypage/reports',
      icon: 'fa-solid fa-chart-column',
      iconColor: '#059669',
    },
  ];

  return (
    <div
      className="staff-dashboard staff-dashboard-wrapper student-dashboard-wrapper fb-shell-layout mypage-shell mp-manage-root"
      style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: '#f3f5f9' }}
    >
      <style>{`
        .student-dashboard-wrapper.fb-shell-layout.mp-manage-root {
          height: auto !important;
          min-height: 100vh;
          overflow-y: visible !important;
          overflow-x: clip !important;
        }
        .mp-manage-shell {
          display: flex;
          flex: 1;
          width: 100%;
          min-height: calc(100vh - 64px);
        }
        .mp-manage-sidebar {
          width: 280px;
          flex-shrink: 0;
          background-color: #ffffff;
          border-right: 1px solid #e2e8f0;
          padding: 1.15rem 0.9rem;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 1rem;
          position: sticky;
          top: 64px;
          height: calc(100vh - 64px);
          overflow-y: auto;
          z-index: 30;
          transition: width 0.2s ease, padding 0.2s ease, opacity 0.2s ease;
        }
        .mp-manage-sidebar.is-hidden {
          display: none;
        }
        .mp-show-menu-btn {
          display: inline-flex;
          align-items: center;
          gap: 0.45rem;
          padding: 0.42rem 0.8rem;
          margin-bottom: 0.85rem;
          border-radius: 9999px;
          border: 1px solid #cbd5e1;
          background-color: #ffffff;
          color: #0f172a;
          font-size: 0.8rem;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
          transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
        }
        .mp-show-menu-btn:hover {
          background-color: #fff1f2;
          border-color: #fda4af;
          color: #881337;
        }
        @media (max-width: 1023px) {
          .mp-show-menu-btn {
            display: none;
          }
        }
        .mp-manage-main {
          flex: 1;
          min-width: 0;
          padding: 1.5rem 2rem 2.5rem;
          max-width: 1280px;
          margin: 0 auto;
          width: 100%;
          box-sizing: border-box;
        }
        .mp-manage-nav-link {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          padding: 0.625rem 0.75rem;
          border-radius: 0.625rem;
          text-decoration: none;
          font-size: 0.875rem;
          font-weight: 600;
          color: #334155;
          border: 1px solid transparent;
          transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
        }
        .mp-manage-nav-link:hover {
          background-color: #f8fafc;
          color: #0f172a;
        }
        .mp-manage-nav-link.is-active {
          background-color: #fff1f2;
          color: #881337;
          border-color: #fecdd3;
          font-weight: 700;
        }
        .mp-manage-mobile-tabs {
          display: none;
        }
        @media (min-width: 1024px) {
          .mobile-bottom-nav {
            display: none !important;
          }
        }
        @media (max-width: 1023px) {
          .mp-manage-sidebar {
            position: fixed;
            top: 0;
            left: 0;
            bottom: 0;
            height: 100vh;
            transform: translateX(-100%);
            transition: transform 0.25s ease;
            z-index: 50;
            box-shadow: 10px 0 25px rgba(15, 23, 42, 0.16);
          }
          .mp-manage-sidebar.is-open {
            transform: translateX(0);
          }
          .mp-manage-main {
            padding: 0.875rem 1rem 5rem;
          }
          .mp-manage-mobile-tabs {
            display: flex;
            align-items: center;
            gap: 0.25rem;
            background: #e9edf4;
            border: 1px solid #d5dce6;
            border-radius: 14px;
            padding: 0.25rem;
            margin-bottom: 1rem;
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

      {isMobileMenuOpen && (
        <div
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

      <div className="mp-manage-shell">
        {/* MANAGE PAGE SIDEBAR (Facebook Manage Page inspired) */}
        <aside className={`mp-manage-sidebar ${isMobileMenuOpen ? 'is-open' : ''}`} aria-label="Event Management Navigation">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Event Management Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 0.25rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                Event Management
              </h2>
            </div>

            {/* Active Page Identity */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.65rem 0.75rem',
                borderRadius: '0.75rem',
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
              }}
            >
              <span
                style={{
                  width: '2.35rem',
                  height: '2.35rem',
                  borderRadius: '9999px',
                  background: 'linear-gradient(135deg, #9f1239 0%, #881337 100%)',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  overflow: 'hidden',
                }}
              >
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
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    color: '#0f172a',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {pageInfo.name}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  {pageInfo.subtitle}
                </div>
              </div>
            </div>

            {/* Registration & Attendance Management Links */}
            <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              {managePageItems.map((item) => {
                const isActive = activeTab === item.key;
                return (
                  <Link
                    key={item.key}
                    to={item.to}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className={`mp-manage-nav-link ${isActive ? 'is-active' : ''}`}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.7rem' }}>
                      <i
                        className={item.icon}
                        style={{
                          width: '18px',
                          textAlign: 'center',
                          color: isActive ? '#881337' : item.iconColor,
                          fontSize: '0.95rem',
                        }}
                        aria-hidden="true"
                      ></i>
                      <span>{item.label}</span>
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Bottom Logout Button */}
          <div
            style={{
              paddingTop: '0.75rem',
              borderTop: '1px solid #e2e8f0',
            }}
          >
            <button
              type="button"
              onClick={handleLogout}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                padding: '0.6rem 0.85rem',
                borderRadius: '0.5rem',
                border: '1px solid #fecdd3',
                backgroundColor: '#fff1f2',
                color: '#881337',
                fontSize: '0.825rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <i className="fa-solid fa-right-from-bracket" aria-hidden="true"></i>
              <span>Logout</span>
            </button>
          </div>
        </aside>

        {/* FULL-WIDTH MANAGEMENT CONTENT (Admin Overview style) */}
        <main className="mp-manage-main">
          <nav className="mp-manage-mobile-tabs" aria-label="Event Management Sections">
            {managePageItems.map((item) => {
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
