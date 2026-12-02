const rawApiUrl = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  ''
).trim();

// Normalize to origin without trailing slash or trailing /api
export const API_BASE = rawApiUrl
  .replace(/\/+$/, '')
  .replace(/\/api$/i, '');

const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1):5000(?=\/|$)/i;
const RELATIVE_API_RE = /^\/(api|users)(?=\/|\?|$)/i;

export function resolveApiUrl(url) {
  if (!API_BASE || typeof url !== 'string') return url;
  if (LOCAL_ORIGIN_RE.test(url)) {
    return url.replace(LOCAL_ORIGIN_RE, API_BASE);
  }
  if (RELATIVE_API_RE.test(url)) {
    return `${API_BASE}${url}`;
  }
  return url;
}

if (typeof window !== 'undefined' && API_BASE && !window.__apiFetchPatched) {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (typeof input === 'string') {
      return originalFetch(resolveApiUrl(input), init);
    }
    if (input instanceof URL) {
      return originalFetch(resolveApiUrl(input.toString()), init);
    }
    if (input instanceof Request) {
      const nextUrl = resolveApiUrl(input.url);
      if (nextUrl !== input.url) {
        return originalFetch(new Request(nextUrl, input), init);
      }
    }
    return originalFetch(input, init);
  };
  window.__apiFetchPatched = true;
}
