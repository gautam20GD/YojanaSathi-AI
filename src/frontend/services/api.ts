const TOKEN_KEY = 'ys_auth_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!headers.has('X-Language')) {
    try {
      const lang = localStorage.getItem('ys_preferred_language') || 'en';
      headers.set('X-Language', lang);
    } catch {
      headers.set('X-Language', 'en');
    }
  }
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json().catch(() => ({})) : {};

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/') && typeof window !== 'undefined' && token === getStoredToken()) {
      setStoredToken(null);
      window.dispatchEvent(new Event('ys-session-expired'));
    }
    throw new ApiError(
      (data as { error?: string }).error || `Request failed with status ${res.status}`,
      res.status,
      (data as { code?: string }).code
    );
  }

  return data as T;
}
