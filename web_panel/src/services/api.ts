import axios, { AxiosError } from 'axios';

// Production builds must set VITE_API_BASE_URL; only the dev server falls back to the local API.
export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? 'http://localhost:5001/api' : '/api');
const TOKEN_KEY = 'subah.admin.token';

export const tokenStore = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string | null) => {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable */
    }
  },
};

export const api = axios.create({ baseURL: API_BASE_URL, timeout: 20_000 });

api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (error: AxiosError) => {
    if (error.response?.status === 401 && !error.config?.url?.includes('/auth/')) {
      tokenStore.set(null);
      window.location.assign('/login');
    }
    return Promise.reject(error);
  },
);

export interface ApiErrorBody {
  message?: string;
  code?: string;
  details?: unknown;
}

export function errorMessage(e: unknown): string {
  const ax = e as AxiosError<ApiErrorBody>;
  if (ax?.response?.data?.message) return ax.response.data.message;
  if (ax?.code === 'ERR_NETWORK') return `Cannot reach the server at ${API_BASE_URL}`;
  return (e as Error)?.message ?? 'Something went wrong';
}

export async function get<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  const r = await api.get<{ data: T }>(url, { params });
  return r.data.data;
}
export async function post<T>(url: string, body?: unknown): Promise<T> {
  const r = await api.post<{ data: T }>(url, body);
  return r.data.data;
}
export async function patch<T>(url: string, body?: unknown): Promise<T> {
  const r = await api.patch<{ data: T }>(url, body);
  return r.data.data;
}
export async function put<T>(url: string, body?: unknown): Promise<T> {
  const r = await api.put<{ data: T }>(url, body);
  return r.data.data;
}
export async function del<T>(url: string): Promise<T> {
  const r = await api.delete<{ data: T }>(url);
  return r.data.data;
}
