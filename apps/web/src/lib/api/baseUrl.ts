/**
 * Resolves the Fulfillio backend API base URL safely in all environments.
 *
 * Precedence:
 * 1. Explicit `NEXT_PUBLIC_API_URL` build/runtime env var (stripped of trailing slashes).
 * 2. Browser hostname detection when env var is omitted:
 *    - `*.fulfillio.online` / `fulfillio.online` -> `https://api.fulfillio.online/api`
 *    - any other non-localhost host -> `${window.location.origin}/api`
 * 3. Server-side `INTERNAL_API_URL` (if set).
 * 4. Local development default (`http://localhost:4000/api`).
 */
export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'fulfillio.online' || host.endsWith('.fulfillio.online')) {
      return 'https://api.fulfillio.online/api';
    }
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `${window.location.origin}/api`;
    }
  } else {
    const internal = process.env.INTERNAL_API_URL?.trim();
    if (internal) {
      return internal.replace(/\/+$/, '');
    }
    if (process.env.NODE_ENV === 'production') {
      return 'https://api.fulfillio.online/api';
    }
  }

  return 'http://localhost:4000/api';
}
