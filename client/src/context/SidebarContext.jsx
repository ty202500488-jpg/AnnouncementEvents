import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';

const SIDEBAR_STORAGE_KEYS = {
  portal: 'wmsu_sidebar_collapsed_portal',
  admin: 'wmsu_sidebar_collapsed_admin_v2',
};

const DEFAULT_COLLAPSED_BY_SCOPE = {
  // Student, Staff, and MyPage sidebars default to open (expanded)
  portal: false,
  // Admin sidebar defaults to open (expanded), with edge button to collapse
  admin: false,
};

const DESKTOP_TABLET_MEDIA_QUERY = '(min-width: 768px)';

const SidebarContext = createContext(null);

function getScopeForPathname(pathname) {
  if (typeof pathname === 'string' && (pathname === '/admin' || pathname.startsWith('/admin/'))) {
    return 'admin';
  }
  return 'portal';
}

function readInitialCollapsedPreference(scope) {
  const defaultValue = DEFAULT_COLLAPSED_BY_SCOPE[scope];
  if (typeof window === 'undefined') return defaultValue;
  try {
    const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEYS[scope]);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {
    // Ignore storage read errors in restricted environments
  }
  return defaultValue;
}

function writeCollapsedPreference(scope, collapsed) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEYS[scope], collapsed ? 'true' : 'false');
  } catch {
    // Ignore storage write errors in restricted environments
  }
}

export function SidebarProvider({ children }) {
  const location = useLocation();
  const currentRouteKey = `${location.pathname}${location.search}`;
  const scope = getScopeForPathname(location.pathname);

  const [collapsedByScope, setCollapsedByScope] = useState(() => ({
    portal: readInitialCollapsedPreference('portal'),
    admin: readInitialCollapsedPreference('admin'),
  }));
  const [mobileOpenRoute, setMobileOpenRoute] = useState(null);

  const isCollapsed = collapsedByScope[scope];
  const isMobileOpen = mobileOpenRoute === currentRouteKey;

  const setCollapsed = useCallback(
    (nextValue) => {
      setCollapsedByScope((prev) => {
        const current = prev[scope];
        const resolved = typeof nextValue === 'function' ? nextValue(current) : Boolean(nextValue);
        writeCollapsedPreference(scope, resolved);
        if (resolved === current) return prev;
        return { ...prev, [scope]: resolved };
      });
    },
    [scope]
  );

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => !prev);
  }, [setCollapsed]);

  const setIsMobileOpen = useCallback(
    (nextValue) => {
      setMobileOpenRoute((prev) => {
        const currentlyOpen = prev === currentRouteKey;
        const resolved = typeof nextValue === 'function' ? nextValue(currentlyOpen) : Boolean(nextValue);
        return resolved ? currentRouteKey : null;
      });
    },
    [currentRouteKey]
  );

  const openMobile = useCallback(() => setMobileOpenRoute(currentRouteKey), [currentRouteKey]);
  const closeMobile = useCallback(() => setMobileOpenRoute(null), []);
  const toggleMobile = useCallback(() => {
    setMobileOpenRoute((prev) => (prev === currentRouteKey ? null : currentRouteKey));
  }, [currentRouteKey]);

  // Close mobile drawer automatically when resizing up to tablet/desktop
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia(DESKTOP_TABLET_MEDIA_QUERY);
    const handleChange = (event) => {
      if (event.matches) {
        setMobileOpenRoute(null);
      }
    };
    if (mq.addEventListener) {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, []);

  // Prevent background scrolling while mobile drawer is open, and support Escape key
  useEffect(() => {
    if (!isMobileOpen || typeof document === 'undefined') return undefined;

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMobileOpenRoute(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMobileOpen]);

  // Keep desktop collapse preference synced across tabs per scope
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleStorage = (event) => {
      if (event.key === SIDEBAR_STORAGE_KEYS.portal) {
        const nextVal =
          event.newValue === 'true'
            ? true
            : event.newValue === 'false'
              ? false
              : DEFAULT_COLLAPSED_BY_SCOPE.portal;
        setCollapsedByScope((prev) => (prev.portal === nextVal ? prev : { ...prev, portal: nextVal }));
      } else if (event.key === SIDEBAR_STORAGE_KEYS.admin) {
        const nextVal =
          event.newValue === 'true'
            ? true
            : event.newValue === 'false'
              ? false
              : DEFAULT_COLLAPSED_BY_SCOPE.admin;
        setCollapsedByScope((prev) => (prev.admin === nextVal ? prev : { ...prev, admin: nextVal }));
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const value = useMemo(
    () => ({
      isCollapsed,
      setCollapsed,
      toggleCollapsed,
      isMobileOpen,
      setIsMobileOpen,
      openMobile,
      closeMobile,
      toggleMobile,
    }),
    [isCollapsed, setCollapsed, toggleCollapsed, isMobileOpen, setIsMobileOpen, openMobile, closeMobile, toggleMobile]
  );

  return <SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>;
}

export function useSidebar() {
  const ctx = useContext(SidebarContext);
  if (!ctx) {
    throw new Error('useSidebar must be used within a SidebarProvider');
  }
  return ctx;
}
