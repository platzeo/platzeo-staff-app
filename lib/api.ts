import { API_BASE } from './config';
import { getSessionToken } from './auth';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getSessionToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export interface DashboardSummary {
  date: string;
  reservations: {
    total: number;
    confirmed: number;
    seated: number;
    completed: number;
    cancelled: number;
    noShow: number;
    pending: number;
    totalCovers: number;
  };
  tables: {
    total: number;
    free: number;
    reserved: number;
    occupied: number;
    maintenance: number;
  };
}

export interface UpcomingReservation {
  id: string;
  date: string;
  time: string;
  partySize: number;
  status: string;
  notes?: string | null;
  guest: {
    id: string;
    firstName: string | null;
    lastName: string | null;
  } | null;
  table: {
    id: string;
    name: string;
  } | null;
}

export const api = {
  dashboard: () => request<DashboardSummary>('/api/admin/dashboard'),
  upcoming: (limit = 10) =>
    request<UpcomingReservation[]>(`/api/admin/reservations/upcoming?limit=${limit}`),
};
