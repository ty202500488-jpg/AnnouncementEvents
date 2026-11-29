import { useEffect, useRef, useState } from 'react';

/**
 * Provides mouse-tracking spotlight, dot-grid mask, parallax, and click-ripple handlers
 * for a full-bleed crimson background container.
 */
export function useInteractiveCrimsonBg(
  ignoreSelector = 'a, button, input, select, textarea, label, .login-card, .hero-card'
) {
  const hostRef = useRef(null);
  const bgElRef = useRef(null);
  const rectCacheRef = useRef({ rect: null, ts: 0 });
  const latestPointerRef = useRef({ x: 0, y: 0 });
  const rippleIdRef = useRef(0);
  const moveRafRef = useRef(null);
  const [ripples, setRipples] = useState([]);

  useEffect(() => {
    const invalidateRect = () => {
      rectCacheRef.current.rect = null;
    };
    window.addEventListener('resize', invalidateRect, { passive: true });
    window.addEventListener('scroll', invalidateRect, { passive: true });
    return () => {
      window.removeEventListener('resize', invalidateRect);
      window.removeEventListener('scroll', invalidateRect);
      if (moveRafRef.current) cancelAnimationFrame(moveRafRef.current);
    };
  }, []);

  const getTargetBg = () => {
    const host = hostRef.current;
    if (!host) return null;
    if (!bgElRef.current || !host.contains(bgElRef.current)) {
      bgElRef.current = host.querySelector('.hero-interactive-bg') || host;
    }
    return bgElRef.current;
  };

  const getHostRect = () => {
    const host = hostRef.current;
    if (!host) return null;
    const now = performance.now();
    if (!rectCacheRef.current.rect || now - rectCacheRef.current.ts > 200) {
      rectCacheRef.current.rect = host.getBoundingClientRect();
      rectCacheRef.current.ts = now;
    }
    return rectCacheRef.current.rect;
  };

  const onMouseMove = (e) => {
    latestPointerRef.current.x = e.clientX;
    latestPointerRef.current.y = e.clientY;
    if (moveRafRef.current) return;
    moveRafRef.current = requestAnimationFrame(() => {
      moveRafRef.current = null;
      const target = getTargetBg();
      const rect = getHostRect();
      if (!target || !rect) return;
      const x = latestPointerRef.current.x - rect.left;
      const y = latestPointerRef.current.y - rect.top;
      const normX = (x / Math.max(rect.width, 1) - 0.5) * 2;
      const normY = (y / Math.max(rect.height, 1) - 0.5) * 2;
      target.style.setProperty('--mx', `${x.toFixed(1)}px`);
      target.style.setProperty('--my', `${y.toFixed(1)}px`);
      target.style.setProperty('--px', `${normX.toFixed(3)}`);
      target.style.setProperty('--py', `${normY.toFixed(3)}`);
      target.style.setProperty('--glow-opacity', '1');
    });
  };

  const onMouseLeave = () => {
    if (moveRafRef.current) {
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }
    const target = getTargetBg();
    if (!target) return;
    target.style.setProperty('--px', '0');
    target.style.setProperty('--py', '0');
    target.style.setProperty('--glow-opacity', '0.45');
  };

  const onClick = (e) => {
    if (ignoreSelector && e.target.closest(ignoreSelector)) return;
    const host = hostRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    rectCacheRef.current = { rect, ts: performance.now() };
    const id = ++rippleIdRef.current;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setRipples((prev) => [...prev.slice(-4), { id, x, y }]);
    setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 850);
  };

  return { hostRef, ripples, onMouseMove, onMouseLeave, onClick };
}
