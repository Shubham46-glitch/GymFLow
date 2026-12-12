import type { AuthUser } from '../types/gymflow';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export interface BackendGym {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  timezone: string;
  currency: string;
  status: string;
}

export interface AuthSessionPayload {
  user: AuthUser;
  gym: BackendGym;
}

export interface ApiResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  code?: string;
  status?: number;
}

export async function requestJson<T>(
  path: string,
  options: RequestInit = {}
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers ?? {}),
      },
    });

    let body: {
      success?: boolean;
      data?: T;
      error?: { code?: string; message?: string };
    } | null = null;

    try {
      body = await res.json();
    } catch {
      body = null;
    }

    if (!res.ok || !body?.success) {
      const fallbackMessage =
        res.status >= 500
          ? 'Server or database connection error. Please check that the backend and MongoDB Atlas are configured.'
          : 'Request failed. Please verify your details.';
      return {
        ok: false,
        status: res.status,
        code: body?.error?.code,
        error: body?.error?.message || fallbackMessage,
      };
    }

    return { ok: true, status: res.status, data: body.data };
  } catch {
    return {
      ok: false,
      status: 0,
      error:
        'Unable to connect to the GymFlow server. Ensure the FastAPI backend is running on port 8000.',
    };
  }
}

export async function registerOwnerApi(input: {
  gymName: string;
  ownerName: string;
  email: string;
  password: string;
}): Promise<ApiResult<AuthSessionPayload>> {
  return requestJson<AuthSessionPayload>('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function registerStaffAccountApi(input: {
  staffId: string;
  email: string;
  otp: string;
  password: string;
  confirmPassword: string;
}): Promise<ApiResult<AuthSessionPayload>> {
  return requestJson<AuthSessionPayload>('/api/v1/auth/staff/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function loginApi(input: {
  email: string;
  password: string;
  role?: 'OWNER' | 'STAFF';
}): Promise<ApiResult<AuthSessionPayload>> {
  return requestJson<AuthSessionPayload>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function fetchSessionApi(): Promise<ApiResult<AuthSessionPayload>> {
  const res = await requestJson<AuthSessionPayload>('/api/v1/auth/me', {
    method: 'GET',
  });
  if (!res.ok && res.status === 401) {
    const refreshed = await requestJson<AuthSessionPayload>('/api/v1/auth/refresh', {
      method: 'POST',
    });
    if (refreshed.ok) {
      return refreshed;
    }
  }
  return res;
}

export async function logoutApi(): Promise<ApiResult<{ message: string }>> {
  return requestJson<{ message: string }>('/api/v1/auth/logout', {
    method: 'POST',
  });
}
