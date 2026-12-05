/**
 * Fulfillio Universal API Client
 * Connects Next.js 15 frontend to NestJS 11 backend with JWT auth header injection
 * and graceful fallback support.
 */

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export interface ApiFetchOptions extends RequestInit {
  params?: Record<string, string | number | boolean | undefined>;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data?: any,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function fetchApi<T = any>(
  endpoint: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const { params, headers, ...rest } = options;

  let url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  if (params) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null) {
        query.append(key, String(val));
      }
    });
    const queryString = query.toString();
    if (queryString) {
      url += (url.includes('?') ? '&' : '?') + queryString;
    }
  }

  // Retrieve token & actor metadata from client storage scoped by active portal
  let token: string | null = null;
  const actorHeaders: Record<string, string> = {};
  if (typeof window !== 'undefined') {
    const pathname = window.location?.pathname || '';
    if (pathname.startsWith('/wms')) {
      token =
        localStorage.getItem('fulfillio_worker_token') ||
        localStorage.getItem('fulfillio_admin_token') ||
        localStorage.getItem('fulfillio_token') ||
        localStorage.getItem('token');
      try {
        const rawWorker = localStorage.getItem('fulfillio_active_worker_session_v1');
        if (rawWorker) {
          const w = JSON.parse(rawWorker);
          if (w?.id) actorHeaders['x-staff-id'] = String(w.id);
          if (w?.staffCode) actorHeaders['x-staff-code'] = String(w.staffCode);
          if (w?.name) actorHeaders['x-staff-name'] = String(w.name);
          if (w?.role) actorHeaders['x-actor-role'] = String(w.role);
        }
      } catch {}
    } else if (pathname.startsWith('/admin')) {
      token =
        localStorage.getItem('fulfillio_admin_token') ||
        localStorage.getItem('fulfillio_token') ||
        localStorage.getItem('token');
      try {
        const rawAdmin = localStorage.getItem('fulfillio_active_admin_session_v1');
        if (rawAdmin) {
          const a = JSON.parse(rawAdmin);
          if (a?.id) actorHeaders['x-staff-id'] = String(a.id);
          if (a?.name) actorHeaders['x-staff-name'] = String(a.name);
          actorHeaders['x-actor-role'] = 'SUPER_ADMIN';
        }
      } catch {}
    } else if (pathname.startsWith('/merchant')) {
      token =
        localStorage.getItem('fulfillio_merchant_token') ||
        localStorage.getItem('fulfillio_token') ||
        localStorage.getItem('token');
    } else {
      token =
        localStorage.getItem('fulfillio_token') ||
        localStorage.getItem('fulfillio_worker_token') ||
        localStorage.getItem('fulfillio_merchant_token') ||
        localStorage.getItem('fulfillio_admin_token') ||
        localStorage.getItem('token');
    }
  }

  const finalHeaders: HeadersInit = {
    'Content-Type': 'application/json',
    ...actorHeaders,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(headers as any),
  };

  try {
    const res = await fetch(url, {
      ...rest,
      headers: finalHeaders,
    });

    if (!res.ok) {
      let errorBody: any = null;
      try {
        errorBody = await res.json();
      } catch {
        errorBody = { message: res.statusText };
      }
      throw new ApiError(
        errorBody?.message || `Request failed with status ${res.status}`,
        res.status,
        errorBody,
      );
    }

    if (res.status === 204 || res.status === 205) {
      return undefined as T;
    }

    const text = await res.text();
    if (!text) {
      return undefined as T;
    }

    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  } catch (err: any) {
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError(err?.message || 'Network error occurred', 0);
  }
}
