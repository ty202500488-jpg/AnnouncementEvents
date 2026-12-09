import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import logo from '../images/wmsu-logo.png';
import { useSidebar } from '../../context/SidebarContext';
import { useSystemConfig } from '../../context/SystemConfigContext';

/**
 * Reusable edge-mounted circular chevron collapse/expand toggle button for all dashboards.
 */
export function SidebarCollapseToggle({
  isCollapsed,
  onToggle,
  variant = 'light',
  className = '',
}) {
  const label = isCollapsed ? 'Expand sidebar' : 'Collapse sidebar';

  return (
    <button
      type="button"
      onClick={onToggle}
      className={`wmsu-sidebar-toggle wmsu-sidebar-toggle--${variant} ${isCollapsed ? 'is-collapsed' : 'is-expanded'} ${className}`.trim()}
      aria-label={label}
      aria-expanded={!isCollapsed}
      title={label}
    >
      {isCollapsed ? (
        <ChevronRight size={15} strokeWidth={2.5} aria-hidden="true" />
      ) : (
        <ChevronLeft size={15} strokeWidth={2.5} aria-hidden="true" />
      )}
    </button>
  );
}

/**
 * Portal-based hover/focus tooltip for collapsed icon-only sidebar items.
 * Renders into document.body so it is never clipped by sidebar overflow scrolling.
 */
export function SidebarTooltip({ label, enabled = false, children }) {
  const triggerRef = useRef(null);
  const [coords, setCoords] = useState(null);

  const show = useCallback(() => {
    if (!enabled || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    setCoords({
      top: rect.top + rect.height / 2,
      left: rect.right + 12,
    });
  }, [enabled]);

  const hide = useCallback(() => {
    setCoords(null);
  }, []);

  useEffect(() => {
    if (!coords) return undefined;
    const handleDismiss = () => setCoords(null);
    window.addEventListener('scroll', handleDismiss, true);
    window.addEventListener('resize', handleDismiss);
    return () => {
      window.removeEventListener('scroll', handleDismiss, true);
      window.removeEventListener('resize', handleDismiss);
    };
  }, [coords]);

  return (
    <div
      ref={triggerRef}
      className="wmsu-sidebar-tooltip-trigger"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onClick={hide}
    >
      {children}
      {enabled && coords && typeof document !== 'undefined' && document.body
        ? createPortal(
            <div
              role="tooltip"
              className="wmsu-sidebar-tooltip"
              style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
            >
              {label}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}

/**
 * Shared announcement megaphone SVG icon used across Student, Staff, and MyPage sidebars.
 */
export const SIDEBAR_MEGAPHONE_ICON = (
  <svg
    className="nav-icon"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    style={{ width: '18px', height: '18px' }}
  >
    <path d="M20.2 3.2c.5-.2 1.1.2 1.1.8v14c0 .6-.6 1-1.1.8l-7.7-3.1H9v3.6c0 .8-.7 1.5-1.5 1.5h-1c-.8 0-1.5-.7-1.5-1.5v-3.6H4.5C3.1 15.7 2 14.6 2 13.2V9.8C2 8.4 3.1 7.3 4.5 7.3h8l7.7-4.1z" />
  </svg>
);

/**
 * Unified collapsible left sidebar shared by Student, Staff, and MyPage dashboards.
 * Supports expanded/collapsed desktop & tablet states plus mobile off-canvas drawer.
 */
export function PortalSidebar({
  homeHref = '/',
  homeAriaLabel = 'CRIMSON Home',
  navAriaLabel = 'Portal Navigation',
  profile = { initials: 'WM', title: '', subtitle: '', avatarUrl: '' },
  sections = [],
  shouldReveal = false,
  revealItemClass = '',
}) {
  const navigate = useNavigate();
  const { isCollapsed, toggleCollapsed, isMobileOpen, closeMobile } = useSidebar();
  const { config } = useSystemConfig();
  const showCollapsed = isCollapsed && !isMobileOpen;
  const activeSy = config?.active_academic_year;
  const schoolYearLabel = activeSy?.start_year && activeSy?.end_year
    ? `SY ${activeSy.start_year}–${activeSy.end_year}`
    : null;
  const schoolYearTitle = schoolYearLabel
    ? activeSy?.semester
      ? `${schoolYearLabel} · ${activeSy.semester}`
      : schoolYearLabel
    : undefined;

  return (
    <>
      {isMobileOpen && (
        <div
          className="mobile-overlay wmsu-mobile-backdrop"
          onClick={closeMobile}
          aria-hidden="true"
        />
      )}

      <aside
        id="leftSidebar"
        aria-label={navAriaLabel}
        className={`lg-col-3 ${isMobileOpen ? 'mobile-sidebar-active' : 'hidden lg-block'} ${showCollapsed ? 'is-collapsed' : 'is-expanded'}`}
      >
        <SidebarCollapseToggle
          isCollapsed={isCollapsed}
          onToggle={toggleCollapsed}
          variant="light"
          className="fb-sidebar-collapse-btn"
        />

        <div className="card space-y-4">
          {/* Brand Header */}
          <div className="fb-sidebar-brand">
            <a
              href={homeHref}
              onClick={(e) => {
                e.preventDefault();
                closeMobile();
                navigate(homeHref);
              }}
              className="fb-brand-link"
              aria-label={homeAriaLabel}
              title={showCollapsed ? (schoolYearLabel ? `CRIMSON Home · ${schoolYearLabel}` : 'CRIMSON Home') : schoolYearTitle}
            >
              <img
                src={logo}
                alt="CRIMSON Logo"
                className="fb-brand-img"
              />
              <span className="fb-brand-text-group">
                <span
                  className="fb-brand-wordmark"
                  style={{ fontFamily: "'Unbounded', sans-serif", fontWeight: 800, letterSpacing: '0.05em' }}
                >
                  CRIM<span className="fb-brand-accent">SON</span>
                </span>
                {schoolYearLabel && (
                  <span className="fb-brand-sy" title={schoolYearTitle}>
                    {schoolYearLabel}
                  </span>
                )}
              </span>
            </a>

            {isMobileOpen && (
              <button
                type="button"
                className="wmsu-mobile-close-btn"
                onClick={closeMobile}
                aria-label="Close navigation menu"
              >
                <i className="fa-solid fa-xmark" aria-hidden="true"></i>
              </button>
            )}
          </div>

          {/* Mobile Drawer Profile Summary */}
          <div className="fb-sidebar-profile">
            <div className="fb-sidebar-profile-inner">
              <span className="fb-avatar-badge" aria-hidden="true" style={{ overflow: 'hidden' }}>
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.title}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  profile.initials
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
                  {profile.title}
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
                  {profile.subtitle}
                </span>
              </div>
            </div>
          </div>

          {/* Navigation Sections */}
          <div className="fb-sidebar-nav-card">
            {sections.map((section) => (
              <div key={section.title} className="fb-nav-section">
                <div
                  className={`nav-group-title ${section.scopeFilter ? 'has-scope-filter' : ''}`.trim()}
                  aria-hidden={showCollapsed ? 'true' : undefined}
                >
                  <span>{section.title}</span>
                  {section.scopeFilter && !showCollapsed && (
                    <SidebarScopeDropdown
                      activeScope={section.scopeFilter.activeScope}
                      basePath={section.scopeFilter.basePath}
                      onSelectComplete={closeMobile}
                    />
                  )}
                </div>
                <nav className="space-y-1">
                  {section.items.map((item) => {
                    const revealStyle =
                      shouldReveal && typeof item.staggerIndex === 'number'
                        ? { '--dr-stagger-index': item.staggerIndex }
                        : undefined;
                    const revealClass =
                      shouldReveal && revealItemClass ? revealItemClass : '';
                    const itemClass = item.isLogout
                      ? `nav-item nav-item-logout ${revealClass}`.trim()
                      : `nav-item ${item.isActive ? 'active btn-nav' : ''} ${revealClass}`.trim();

                    const content = (
                      <div className="nav-item-content">
                        {item.customIcon ? (
                          item.customIcon
                        ) : (
                          <i className={`${item.icon} nav-icon`} aria-hidden="true"></i>
                        )}
                        <span className="nav-item-label">{item.label}</span>
                      </div>
                    );

                    if (item.isLogout || !item.to) {
                      return (
                        <SidebarTooltip key={item.id || item.label} label={item.label} enabled={showCollapsed}>
                          <button
                            type="button"
                            className={itemClass}
                            style={revealStyle}
                            aria-label={item.label}
                            onClick={(e) => {
                              closeMobile();
                              item.onClick?.(e);
                            }}
                          >
                            {content}
                          </button>
                        </SidebarTooltip>
                      );
                    }

                    return (
                      <SidebarTooltip key={item.id || item.to} label={item.label} enabled={showCollapsed}>
                        <Link
                          to={item.to}
                          className={itemClass}
                          style={revealStyle}
                          aria-label={item.label}
                          aria-current={item.isActive ? 'page' : undefined}
                          onClick={(e) => {
                            closeMobile();
                            item.onClick?.(e);
                          }}
                        >
                          {content}
                        </Link>
                      </SidebarTooltip>
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </>
  );
}

/**
 * Compact feed-scope dropdown rendered parallel to the MAIN sidebar header
 * on Announcements and Events pages to switch between All Campus and Following.
 */
function SidebarScopeDropdown({ activeScope = 'all', basePath = '/student/announcements', onSelectComplete }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const options = [
    { id: 'all', label: 'All Campus', icon: 'fa-solid fa-globe', to: basePath },
    { id: 'following', label: 'Following', icon: 'fa-solid fa-user-check', to: `${basePath}?scope=following` },
  ];

  const currentOption = options.find((opt) => opt.id === activeScope) || options[0];

  return (
    <div ref={wrapRef} className="fb-sidebar-scope-dropdown">
      <button
        type="button"
        className={`fb-sidebar-scope-trigger ${open ? 'is-open' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Feed filter: ${currentOption.label}`}
      >
        <i className={`${currentOption.icon} fb-sidebar-scope-trigger-icon`} aria-hidden="true"></i>
        <span>{currentOption.label}</span>
        <i className="fa-solid fa-chevron-down fb-sidebar-scope-caret" aria-hidden="true"></i>
      </button>

      {open && (
        <div className="fb-sidebar-scope-menu" role="menu" aria-label="Feed filter options">
          {options.map((opt) => {
            const isSelected = opt.id === activeScope;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={isSelected}
                className={`fb-sidebar-scope-option ${isSelected ? 'is-selected' : ''}`}
                onClick={() => {
                  setOpen(false);
                  navigate(opt.to);
                  onSelectComplete?.();
                }}
              >
                <i className={`${opt.icon} fb-sidebar-scope-option-icon`} aria-hidden="true"></i>
                <span className="fb-sidebar-scope-option-label">{opt.label}</span>
                {isSelected && <i className="fa-solid fa-check fb-sidebar-scope-check" aria-hidden="true"></i>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
