import { API_BASE } from './config';
import { clearSession, getSessionToken } from './auth';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** True when the server rejected the request because this device is locked. */
    public locked = false,
  ) {
    super(message);
  }
}

export const DEVICE_LOCKED_MESSAGE = 'Dieses Gerät wurde gesperrt.';

/**
 * Called when the server says our session is gone (401) or the device was
 * locked (403 + `locked: true`). The AuthProvider registers a handler that
 * drops the in-memory user so the router guard redirects to /login.
 * The stored session has already been cleared by the time this fires.
 */
export type SessionLostHandler = (info: { status: number; locked: boolean; message: string }) => void;

let sessionLostHandler: SessionLostHandler | null = null;

export function setSessionLostHandler(handler: SessionLostHandler | null) {
  sessionLostHandler = handler;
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
    const locked = res.status === 403 && body.locked === true;
    if (res.status === 401 || locked) {
      // Session token is dead server-side: revoked, expired, or device locked.
      // Forget it locally and let the auth provider bounce the user to /login.
      await clearSession().catch(() => {});
      const message = locked ? DEVICE_LOCKED_MESSAGE : body.error || 'Sitzung abgelaufen.';
      sessionLostHandler?.({ status: res.status, locked, message });
      throw new ApiError(res.status, message, locked);
    }
    throw new ApiError(res.status, body.error || `HTTP ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export type ReservationStatus =
  | 'pending'
  | 'confirmed'
  | 'seated'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export type TableStatus = 'free' | 'reserved' | 'occupied' | 'maintenance';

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
  status: ReservationStatus;
  notes?: string | null;
  occasion?: string | null;
  source?: string | null;
  guest: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email?: string | null;
    phone?: string | null;
  } | null;
  table: {
    id: string;
    name: string;
    area?: string | null;
  } | null;
}

export interface Reservation extends UpcomingReservation {
  guestId?: string | null;
  tableId?: string | null;
  combinedTableIds?: string[] | null;
  durationMinutes?: number | null;
  bufferMinutes?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export type TableShape = 'rect' | 'round';
export type TableSize = 'sm' | 'md' | 'lg';

export interface SeatLayout {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface Table {
  id: string;
  name: string;
  area: string | null;
  areaId?: string | null;
  minCapacity: number;
  maxCapacity: number;
  status: TableStatus;
  isCombinable?: boolean;
  isOnlineBookable?: boolean;
  tags?: string[];
  posX?: number | null;
  posY?: number | null;
  rotation?: number | null;
  shape?: TableShape;
  size?: TableSize;
  floorWidth?: number | null;
  floorHeight?: number | null;
  seatLayout?: SeatLayout | null;
  combinableWith?: string[];
  combiSeatsLost?: Record<string, number>;
  // Legacy aliases kept for backwards-compat with call sites that predate posX/posY
  positionX?: number | null;
  positionY?: number | null;
}

export interface FloorPoint {
  x: number;
  y: number;
}

export type FloorPlanElement =
  | {
      id: string;
      type: 'wall';
      points: FloorPoint[];
      thickness?: number;
    }
  | {
      id: string;
      type: 'divider';
      points: FloorPoint[];
    }
  | {
      id: string;
      type: 'door';
      x: number;
      y: number;
      width: number;
      angle: number;
      flipped?: boolean;
      wallId?: string;
    }
  | {
      id: string;
      type: 'label';
      x: number;
      y: number;
      text: string;
      fontSize?: number;
      rotation?: number;
    }
  | {
      id: string;
      type: 'areaShape';
      areaId: string;
      points: FloorPoint[];
      fillColor?: string;
    };

export type FloorPlanElementType = FloorPlanElement['type'];

export interface Area {
  id: string;
  restaurantId: string;
  name: string;
  isActive: boolean;
  isOnlineBookable: boolean;
  color: string | null;
}

export interface Restaurant {
  id: string;
  name: string;
  floorPlanElements: FloorPlanElement[] | null;
}

export interface AvailabilityTable extends Table {
  tags: string[];
  isBooked: boolean;
  bookedTime?: string | null;
  bookedPartySize?: number | null;
  hasWarning: boolean;
  warningTime?: string | null;
  warningPartySize?: number | null;
  fitsPartySize: boolean;
}

export interface AvailabilityCombination {
  tableIds: string[];
  names: string[];
  areas: (string | null)[];
  tags: string[];
  combinedMinCapacity: number;
  combinedMaxCapacity: number;
  fitsPartySize: boolean;
  isBooked: boolean;
  hasWarning: boolean;
  warningTime?: string | null;
}

export interface Tag {
  id: string;
  restaurantId: string;
  name: string;
  sortOrder: number;
}

export interface AvailabilityResponse {
  tables: AvailabilityTable[];
  combinations: AvailabilityCombination[];
  warningMinutes: number;
  durationMinutes: number;
  bufferMinutes: number;
  nextAvailableTime: string | null;
}

export interface Guest {
  id: string;
  restaurantId: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  noShowCount: number;
  reservationCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateReservationInput {
  date: string;
  time: string;
  partySize: number;
  guestEmail: string;
  guestFirstName: string;
  guestLastName: string;
  guestPhone?: string;
  tableId?: string | null;
  combinedTableIds?: string[];
  requiredTagIds?: string[];
  durationMinutes?: number;
  bufferMinutes?: number;
  status?: ReservationStatus;
  occasion?: string;
  notes?: string;
  source?: 'online' | 'phone' | 'walkin' | 'google' | 'api';
}

export interface UpdateReservationInput {
  status?: ReservationStatus;
  tableId?: string | null;
  notes?: string;
  time?: string;
  date?: string;
  partySize?: number;
  durationMinutes?: number;
  occasion?: string;
}

function normalizeTable(raw: any): Table {
  const area = raw?.area;
  const areaName =
    typeof area === 'string'
      ? area
      : area && typeof area === 'object' && typeof area.name === 'string'
        ? area.name
        : null;
  const areaId =
    raw?.areaId ??
    (area && typeof area === 'object' && typeof area.id === 'string'
      ? area.id
      : null);
  return { ...raw, area: areaName, areaId };
}

// Old DB rows used a line shape: { type, x1, y1, x2, y2, label? }.
// The new editor stores polylines, doors, point labels, and area shapes.
// Migrate on read so the mobile app handles both at once.
function migrateFloorPlanElement(raw: any): FloorPlanElement | null {
  if (!raw || typeof raw !== 'object' || !raw.id || !raw.type) return null;

  if (Array.isArray(raw.points)) return raw as FloorPlanElement;
  if (raw.type === 'door' && typeof raw.width === 'number') return raw as FloorPlanElement;
  if (raw.type === 'areaShape' && typeof raw.areaId === 'string') return raw as FloorPlanElement;
  if (raw.type === 'label' && typeof raw.text === 'string' && typeof raw.x === 'number') {
    return raw as FloorPlanElement;
  }

  const x1 = typeof raw.x1 === 'number' ? raw.x1 : null;
  const y1 = typeof raw.y1 === 'number' ? raw.y1 : null;
  const x2 = typeof raw.x2 === 'number' ? raw.x2 : null;
  const y2 = typeof raw.y2 === 'number' ? raw.y2 : null;
  if (x1 == null || y1 == null || x2 == null || y2 == null) return null;
  const id = String(raw.id);
  if (raw.type === 'wall') {
    return { id, type: 'wall', points: [{ x: x1, y: y1 }, { x: x2, y: y2 }] };
  }
  if (raw.type === 'divider') {
    return { id, type: 'divider', points: [{ x: x1, y: y1 }, { x: x2, y: y2 }] };
  }
  if (raw.type === 'label') {
    const text = typeof raw.label === 'string' ? raw.label : '';
    return { id, type: 'label', x: (x1 + x2) / 2, y: (y1 + y2) / 2, text };
  }
  return null;
}

export function migrateFloorPlanElements(raw: unknown): FloorPlanElement[] {
  if (!Array.isArray(raw)) return [];
  const out: FloorPlanElement[] = [];
  for (const r of raw) {
    const m = migrateFloorPlanElement(r);
    if (m) out.push(m);
  }
  return out;
}

// ── Aktivitäten (resource) types ──────────────────────────────────

export type ResourcePriceMode =
  | 'free'
  | 'per_hour'
  | 'per_booking'
  | 'per_person';

export type ResourceBookingStatus =
  | 'pending'
  | 'confirmed'
  | 'cancelled'
  | 'completed'
  | 'no_show';

export interface ResourceCategory {
  id: string;
  restaurantId: string;
  name: string;
  slug: string;
  description: string | null;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface Resource {
  id: string;
  restaurantId: string;
  categoryId: string | null;
  name: string;
  description: string | null;
  imageUrl: string | null;
  quantity: number;
  maxPartySize: number;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  slotIntervalMinutes: number;
  minAdvanceHours: number;
  maxAdvanceDays: number;
  bufferMinutes: number;
  priceMode: ResourcePriceMode;
  priceCents: number;
  taxRate: number;
  cancellationHours: number;
  confirmationMode: 'instant' | 'request';
  isOnlineBookable: boolean;
  isActive: boolean;
  useRestaurantHours: boolean;
  sortOrder: number;
  // Floor plan placement (null = not placed) + server-derived live status.
  posX?: number | null;
  posY?: number | null;
  rotation?: number;
  floorShape?: TableShape;
  floorWidth?: number | null;
  floorHeight?: number | null;
  floorStatus?: TableStatus;
}

export interface ResourceBookingGuest {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
}

export interface ResourceBooking {
  id: string;
  restaurantId: string;
  resourceId: string;
  guestId: string;
  startsAt: string; // ISO timestamp
  endsAt: string;   // ISO timestamp
  partySize: number;
  status: ResourceBookingStatus;
  priceCents: number;
  notes: string | null;
  source: 'online' | 'phone' | 'walkin' | 'google' | 'api';
  createdAt: string;
  updatedAt: string;
  resource: { id: string; name: string } | null;
  guest: ResourceBookingGuest | null;
}

export function resourceBookingStatusLabel(s: ResourceBookingStatus | string) {
  switch (s) {
    case 'pending':
      return 'Offen';
    case 'confirmed':
      return 'Bestätigt';
    case 'cancelled':
      return 'Storniert';
    case 'completed':
      return 'Abgeschlossen';
    case 'no_show':
      return 'No-Show';
    default:
      return String(s);
  }
}

export function formatPriceCents(cents: number) {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
  }).format(cents / 100);
}

export function priceLabelFor(
  mode: ResourcePriceMode,
  cents: number,
): string | null {
  if (mode === 'free' || cents === 0) return null;
  const formatted = formatPriceCents(cents);
  switch (mode) {
    case 'per_hour':
      return `${formatted} / Stunde`;
    case 'per_booking':
      return `${formatted} pro Buchung`;
    case 'per_person':
      return `${formatted} pro Person`;
    default:
      return formatted;
  }
}

export const api = {
  dashboard: () => request<DashboardSummary>('/api/admin/dashboard'),
  upcoming: (limit = 10, includeToday = false) =>
    request<UpcomingReservation[]>(
      `/api/admin/reservations/upcoming?limit=${limit}${includeToday ? '&includeToday=true' : ''}`,
    ),
  reservationsByDate: (date: string) =>
    request<Reservation[]>(`/api/admin/reservations?date=${date}`),
  reservation: (id: string) =>
    request<Reservation>(`/api/admin/reservations/${id}`),
  createReservation: (input: CreateReservationInput) =>
    request<Reservation>('/api/admin/reservations', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateReservation: (id: string, input: UpdateReservationInput) =>
    request<Reservation>(`/api/admin/reservations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  deleteReservation: (id: string) =>
    request<void>(`/api/admin/reservations/${id}`, { method: 'DELETE' }),
  reservationSummary: (year: number, month: number) =>
    request<Record<string, number>>(
      `/api/admin/reservations/summary?year=${year}&month=${month}`,
    ),
  tables: async () => {
    const raw = await request<any[]>('/api/admin/tables');
    return raw.map(normalizeTable);
  },
  restaurant: async () => {
    const raw = await request<any>('/api/admin/restaurant');
    return {
      ...raw,
      floorPlanElements: migrateFloorPlanElements(raw?.floorPlanElements),
    } as Restaurant;
  },
  areas: () => request<Area[]>('/api/admin/areas'),
  tableAvailability: (date: string, time: string, partySize: number) =>
    request<AvailabilityResponse>(
      `/api/admin/tables/availability?date=${date}&time=${time}&partySize=${partySize}`,
    ),
  tags: () => request<Tag[]>('/api/admin/tags'),
  updateTable: async (
    id: string,
    input: { status?: TableStatus; name?: string },
  ) => {
    // The route only exports PUT. Ops roles (host/manager/owner) may send a
    // status-only body `{ status }`; a full table body is reserved for admin
    // roles. Only forward the fields actually given so a status change stays
    // status-only.
    const body: { status?: TableStatus; name?: string } = {};
    if (input.status !== undefined) body.status = input.status;
    if (input.name !== undefined) body.name = input.name;
    const raw = await request<any>(`/api/admin/tables/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
    return normalizeTable(raw);
  },
  guests: () => request<Guest[]>('/api/admin/guests'),
  guest: (id: string) => request<Guest>(`/api/admin/guests/${id}`),
  loyaltyScan: (qrToken: string) =>
    request<LoyaltyScanResult>('/api/admin/loyalty/scan', {
      method: 'POST',
      body: JSON.stringify({ qrToken }),
    }),
  loyaltyAdjust: (
    cardId: string,
    delta: number,
    type: 'earn' | 'redeem' | 'adjust' = 'earn',
    note?: string,
  ) =>
    request<{ stampCount: number; pointsBalance: number; redeemedCount: number }>(
      `/api/admin/loyalty/cards/${cardId}/adjust`,
      {
        method: 'POST',
        body: JSON.stringify({ delta, type, note }),
      },
    ),
  resources: () => request<Resource[]>('/api/admin/resources'),
  resourceCategories: () =>
    request<ResourceCategory[]>('/api/admin/resource-categories'),
  resourceBookings: (opts: { from?: string; limit?: number } = {}) => {
    const params = new URLSearchParams();
    if (opts.from) params.set('from', opts.from);
    if (opts.limit) params.set('limit', String(opts.limit));
    const qs = params.toString();
    return request<ResourceBooking[]>(
      `/api/admin/resource-bookings${qs ? `?${qs}` : ''}`,
    );
  },
  updateResourceBooking: (
    id: string,
    input: { status?: ResourceBookingStatus; notes?: string; partySize?: number },
  ) =>
    request<ResourceBooking>(`/api/admin/resource-bookings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  deleteResourceBooking: (id: string) =>
    request<{ success: boolean }>(`/api/admin/resource-bookings/${id}`, {
      method: 'DELETE',
    }),
};

export interface LoyaltyScanResult {
  card: {
    id: string;
    cardNumber: string;
    stampCount: number;
    pointsBalance: number;
    redeemedCount: number;
    status: string;
    expiresAt: string | null;
  };
  program: {
    id: string;
    mode: 'stamp' | 'points';
    stampsRequired: number;
    pointsPerVisit: number;
    rewardTitle: string;
  };
  guest: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
  };
}

export function statusLabel(s: ReservationStatus | string) {
  switch (s) {
    case 'confirmed':
      return 'Bestätigt';
    case 'pending':
      return 'Offen';
    case 'seated':
      return 'Sitzt';
    case 'cancelled':
      return 'Abgesagt';
    case 'no_show':
      return 'No-Show';
    case 'completed':
      return 'Fertig';
    default:
      return String(s);
  }
}

export function tableLabel(name: string | null | undefined) {
  if (!name) return '';
  return /^tisch/i.test(name) ? name : `Tisch ${name}`;
}

export function tableStatusLabel(s: TableStatus | string) {
  switch (s) {
    case 'free':
      return 'Frei';
    case 'reserved':
      return 'Reserviert';
    case 'occupied':
      return 'Besetzt';
    case 'maintenance':
      return 'Wartung';
    default:
      return String(s);
  }
}
