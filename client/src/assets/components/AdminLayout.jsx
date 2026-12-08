import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import logo from '../../assets/images/wmsu-logo.png';
import { PortalMobileBottomNav } from './PortalShellElements';
import AdminAccountActions from './AdminAccountActions';
import { useSidebar } from '../../context/SidebarContext';
import { useSystemConfig } from '../../context/SystemConfigContext';
import { SidebarCollapseToggle, SidebarTooltip } from './CollapsibleSidebarPrimitives';
import '../../pages/styles/AdminDashboard.css';
import revealStyles from '../../styles/DashboardReveal.module.css';

const AdminLayout = ({ children, fullBleed = false, showFloatingAccountActions = false, hideSidebar = false }) => {
  const location = useLocation();
  const [shouldReveal] = useState(() => Boolean(location.state?.dashboardReveal));
  const { config } = useSystemConfig();
  const activeSy = config?.active_academic_year;
  const schoolYearLabel = activeSy?.start_year && activeSy?.end_year
    ? `SY ${activeSy.start_year}–${activeSy.end_year}`
    : null;

  // Shared sidebar collapse & mobile drawer state
  const {
    isCollapsed,
    toggleCollapsed,
    isMobileOpen: isMobileMenuOpen,
    toggleMobile,
    closeMobile,
  } = useSidebar();
  const showCollapsed = isCollapsed && !isMobileMenuOpen;

  // Sidebar Pending Counts State
  const [sidebarCounts, setSidebarCounts] = useState({
    pendingPosts: 0,
    pendingPages: 0
  });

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

  useEffect(() => {
    fetchAdminSidebarCounts();
    const pollId = setInterval(() => {
      fetchAdminSidebarCounts();
    }, 30000);
    const onCountsUpdated = () => fetchAdminSidebarCounts();
    window.addEventListener('notifications-updated', onCountsUpdated);
    window.addEventListener('admin-counts-updated', onCountsUpdated);
    window.addEventListener('focus', onCountsUpdated);

    return () => {
      clearInterval(pollId);
      window.removeEventListener('notifications-updated', onCountsUpdated);
      window.removeEventListener('admin-counts-updated', onCountsUpdated);
      window.removeEventListener('focus', onCountsUpdated);
    };
  }, []);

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
  ];

  return (
    <div className={`admin-dashboard-container ${showCollapsed ? 'sidebar-collapsed' : 'sidebar-expanded'} ${hideSidebar ? 'admin-no-sidebar' : ''} ${shouldReveal ? revealStyles.workspaceReveal : ''}`}>
      {/* Mobile Sidebar Drawer Toggle (<= 767px only) */}
      {!hideSidebar && (
        <button
          type="button"
          className="admin-mobile-drawer-btn"
          onClick={toggleMobile}
          aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={isMobileMenuOpen}
        >
          <i className={`fa-solid ${isMobileMenuOpen ? 'fa-xmark' : 'fa-bars'}`}></i>
        </button>
      )}

      {/* ==================== MAIN BODY LAYOUT ==================== */}
      <div className="app-container">
        {!hideSidebar && isMobileMenuOpen && (
          <div
            className="admin-sidebar-backdrop"
            onClick={closeMobile}
            aria-hidden="true"
          />
        )}

        {/* DOCKED CRIMSON SIDEBAR */}
        {!hideSidebar && (
          <aside
            className={`sidebar ${isMobileMenuOpen ? 'is-open' : ''} ${showCollapsed ? 'is-collapsed' : 'is-expanded'}`}
            aria-label="Admin Navigation"
          >
          <SidebarCollapseToggle
            isCollapsed={isCollapsed}
            onToggle={toggleCollapsed}
            variant="crimson"
            className="admin-desktop-collapse-btn"
          />

          <div className="admin-sidebar-brand">
            <Link
              to="/admin"
              className="admin-sidebar-brand-link"
              aria-label="CRIMSON Admin Home"
              onClick={closeMobile}
            >
              <span className="admin-sidebar-brand-logo-wrap">
                <img
                  src={logo}
                  alt="WMSU Crimson Logo"
                  className="admin-sidebar-brand-logo"
                />
              </span>
              <div className="admin-sidebar-brand-text">
                <span className="admin-sidebar-brand-wordmark">CRIMSON</span>
                {schoolYearLabel && (
                  <span className="admin-sidebar-brand-sub">
                    {schoolYearLabel}
                  </span>
                )}
              </div>
            </Link>
          </div>

          <nav className="admin-sidebar-nav">
            {navigationSections.map((section, sectionIdx) => (
              <React.Fragment key={sectionIdx}>
                <div className="nav-section-title" aria-hidden={showCollapsed ? 'true' : undefined}>
                  {section.title}
                </div>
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
                        <SidebarTooltip label={item.label} enabled={showCollapsed}>
                          <Link
                            to={item.path}
                            className={`nav-item-link ${isActive ? 'active' : ''}`}
                            aria-label={item.label}
                            aria-current={isActive ? 'page' : undefined}
                            onClick={closeMobile}
                          >
                            <div className="nav-item-content">
                              <i className={`${item.icon} nav-icon`} aria-hidden="true"></i>
                              <span className="nav-item-text">{item.label}</span>
                            </div>
                            {item.badgeCount > 0 && (
                              <span className="admin-sidebar-badge" aria-label={`${item.badgeCount} pending`}>
                                {item.badgeCount > 99 ? '99+' : item.badgeCount}
                              </span>
                            )}
                          </Link>
                        </SidebarTooltip>
                      </li>
                    );
                  })}
                </ul>
              </React.Fragment>
            ))}
          </nav>
        </aside>
        )}

        {/* MAIN VIEWPORT CANVAS */}
        <main className={`main-viewport ${fullBleed ? 'admin-main-fullbleed' : ''}`}>
          {showFloatingAccountActions && (
            <div className="admin-floating-account-actions">
              <AdminAccountActions showDivider={false} />
            </div>
          )}
          <div className="admin-viewport-body">
            {children}
          </div>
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
        onNavigate={closeMobile}
      />
    </div>
  );
};

export default AdminLayout;
