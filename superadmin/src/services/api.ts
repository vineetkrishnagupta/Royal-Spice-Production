export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const API_ORIGIN = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
export const API_BASE = `${API_ORIGIN}/api/v1`;

export function resolveAssetUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/') && API_ORIGIN) return `${API_ORIGIN}${url}`;
  return url;
}

export interface RefreshedAuthSession {
  accessToken: string;
  session: any;
}

// Held strictly in JS memory
let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<RefreshedAuthSession | null> | null = null;
let lastRefreshAt = 0;
let lastRefreshResult: RefreshedAuthSession | null = null;

export interface GetRequestOptions {
  forceRefresh?: boolean;
  staleTimeMs?: number;
}

export interface PeekOptions {
  allowStale?: boolean;
  maxAgeMs?: number;
}

interface CacheEntry {
  data: unknown;
  updatedAt: number;
  invalidated: boolean;
}

const DEFAULT_MAX_PEEK_AGE_MS = 10 * 60_000;
const responseCache = new Map<string, CacheEntry>();
const inFlightGets = new Map<string, { promise: Promise<unknown>; epoch: number }>();
let cacheEpoch = 0;

function resolveDefaultStaleTimeMs(path: string): number {
  if (path.startsWith('/public/config')) return 5 * 60_000;
  if (path.startsWith('/super-admin/plans') || path.startsWith('/super-admin/settings')) return 2 * 60_000;
  if (path.startsWith('/super-admin/dashboard') || path.startsWith('/super-admin/audit-logs')) return 30_000;
  if (path.startsWith('/super-admin/tenants')) return 25_000;
  return 20_000;
}

export function invalidateApiCache(prefixes: string | string[]) {
  const list = Array.isArray(prefixes) ? prefixes : [prefixes];
  cacheEpoch += 1;
  for (const [key, entry] of responseCache.entries()) {
    if (list.some((p) => key.startsWith(p))) {
      entry.invalidated = true;
    }
  }
}

export function clearApiCache() {
  cacheEpoch += 1;
  responseCache.clear();
  inFlightGets.clear();
  lastRefreshResult = null;
  lastRefreshAt = 0;
}

function invalidateForMutationPath(path: string) {
  cacheEpoch += 1;
  const targets = path.startsWith('/super-admin/plans')
    ? ['/super-admin/plans', '/super-admin/tenants', '/super-admin/dashboard']
    : path.startsWith('/super-admin/settings')
    ? ['/super-admin/settings', '/super-admin/audit-logs', '/public/config']
    : path.startsWith('/super-admin/website')
    ? ['/super-admin/website']
    : ['/super-admin'];
  for (const [key, entry] of responseCache.entries()) {
    if (targets.some((p) => key.startsWith(p))) {
      entry.invalidated = true;
    }
  }
}

export function setAccessToken(token: string | null) {
  if (token === null) {
    clearApiCache();
  } else {
    lastRefreshResult = null;
    lastRefreshAt = 0;
  }
  inMemoryAccessToken = token;
}

export async function refreshAuthSession(): Promise<RefreshedAuthSession | null> {
  if (
    lastRefreshResult &&
    inMemoryAccessToken === lastRefreshResult.accessToken &&
    Date.now() - lastRefreshAt < 2500
  ) {
    return lastRefreshResult;
  }
  if (refreshPromise) return refreshPromise;

  const attemptRefresh = () =>
    fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'X-App-Scope': 'super_admin'
      }
    });

  refreshPromise = (async () => {
    try {
      let res = await attemptRefresh();
      if (!res.ok && res.status >= 500) {
        await new Promise((r) => setTimeout(r, 300));
        res = await attemptRefresh();
      }
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          inMemoryAccessToken = null;
          lastRefreshResult = null;
        }
        return null;
      }
      const json = await res.json();
      const token = json?.data?.accessToken ?? null;
      const session = json?.data?.session ?? null;
      if (!token || !session || session.scope !== 'super_admin') {
        inMemoryAccessToken = null;
        lastRefreshResult = null;
        return null;
      }
      inMemoryAccessToken = token;
      const payload: RefreshedAuthSession = { accessToken: token, session };
      lastRefreshResult = payload;
      lastRefreshAt = Date.now();
      return payload;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function tryRefreshAccessToken(): Promise<string | null> {
  const refreshed = await refreshAuthSession();
  return refreshed?.accessToken ?? null;
}

async function parseResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    if (!res.ok) throw new ApiError(res.status, 'HTTP_ERROR', text || res.statusText);
    return text as unknown as T;
  }

  if (!res.ok || json?.success === false) {
    const errObj = json?.error || {};
    throw new ApiError(
      res.status,
      errObj.code || 'API_ERROR',
      errObj.message || res.statusText || 'Request failed',
      errObj.details
    );
  }
  return json?.data as T;
}

const DEFAULT_TIMEOUT_MS = 20_000;

async function fetchWithTimeout(input: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (init.signal) {
    init.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new ApiError(408, 'REQUEST_TIMEOUT', 'Request timed out. Please check your connection and try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const { headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (!headers.has('Content-Type') && rest.body !== undefined && !(rest.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  const method = (rest.method || 'GET').toUpperCase();
  const canRetryTransientGet = method === 'GET';
  const execFetch = () =>
    fetchWithTimeout(
      `${API_BASE}${path}`,
      {
        ...rest,
        headers,
        credentials: 'include'
      },
      DEFAULT_TIMEOUT_MS
    );

  let res: Response;
  try {
    res = await execFetch();
    if (canRetryTransientGet && [502, 503, 504].includes(res.status)) {
      await new Promise((r) => setTimeout(r, 250));
      res = await execFetch();
    }
  } catch (err) {
    if (canRetryTransientGet && !(err instanceof ApiError && err.status === 408)) {
      await new Promise((r) => setTimeout(r, 250));
      res = await execFetch();
    } else {
      throw err;
    }
  }

  if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')) {
    const newToken = await tryRefreshAccessToken();
    if (newToken) {
      headers.set('Authorization', `Bearer ${newToken}`);
      const retryRes = await execFetch();
      return parseResponse<T>(retryRes);
    }
  }

  return parseResponse<T>(res);
}

async function performGet<T>(path: string, options?: GetRequestOptions): Promise<T> {
  const staleTimeMs = options?.staleTimeMs ?? resolveDefaultStaleTimeMs(path);
  const existing = responseCache.get(path);

  if (
    !options?.forceRefresh &&
    existing &&
    !existing.invalidated &&
    Date.now() - existing.updatedAt <= staleTimeMs
  ) {
    return existing.data as T;
  }

  if (!options?.forceRefresh) {
    const pending = inFlightGets.get(path);
    if (pending) {
      return pending.promise as Promise<T>;
    }
  }

  const startEpoch = cacheEpoch;
  const p = request<T>(path, { method: 'GET' })
    .then((data) => {
      if (startEpoch === cacheEpoch || options?.forceRefresh) {
        responseCache.set(path, {
          data,
          updatedAt: Date.now(),
          invalidated: false
        });
      }
      return data;
    })
    .finally(() => {
      const current = inFlightGets.get(path);
      if (current && current.promise === p) {
        inFlightGets.delete(path);
      }
    });

  inFlightGets.set(path, { promise: p, epoch: startEpoch });
  return p;
}

export const api = {
  peek: <T>(path: string, options?: PeekOptions): T | null => {
    const entry = responseCache.get(path);
    if (!entry) return null;
    const maxAge = options?.maxAgeMs ?? DEFAULT_MAX_PEEK_AGE_MS;
    if (Date.now() - entry.updatedAt > maxAge) return null;
    if (options?.allowStale === false && entry.invalidated) return null;
    return entry.data as T;
  },
  prefetch: (path: string, options?: GetRequestOptions) => {
    void performGet(path, options).catch(() => undefined);
  },
  invalidate: invalidateApiCache,
  clearCache: clearApiCache,
  get: <T>(path: string, options?: GetRequestOptions) => performGet<T>(path, options),
  post: async <T>(path: string, body?: unknown, extraHeaders?: Record<string, string>) => {
    const res = await request<T>(path, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      headers: extraHeaders
    });
    invalidateForMutationPath(path);
    return res;
  },
  patch: async <T>(path: string, body?: unknown) => {
    const res = await request<T>(path, { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined });
    invalidateForMutationPath(path);
    return res;
  },
  delete: async <T>(path: string, body?: unknown) => {
    const res = await request<T>(path, { method: 'DELETE', body: body !== undefined ? JSON.stringify(body) : undefined });
    invalidateForMutationPath(path);
    return res;
  },
  upload: async <T>(path: string, formData: FormData) => {
    const res = await request<T>(path, { method: 'POST', body: formData });
    invalidateForMutationPath(path);
    return res;
  }
};
