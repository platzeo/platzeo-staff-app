import { apiBase } from './config';
import { clearSessionIfStill, getSessionToken } from './session-store';
import { noteServerTime } from './clock';
import { debugLog, noteRequest } from './debug-log';
import { ApiError, errorFromFailure, errorFromResponse, MESSAGES, sessionEndMessage } from './errors';
import { netStatus } from './net-status';
import type { BodyOf, Elem, ResponseOf } from './api-generated';

export { ApiError } from './errors';

export const DEVICE_LOCKED_MESSAGE = MESSAGES.locked;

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

/**
 * Called when the server refuses an action for lack of a permission (403
 * FORBIDDEN). The device's rights may have been changed in the dashboard
 * since the app last asked, so the AuthProvider fetches them again and the
 * screens hide what is no longer allowed.
 */
let forbiddenHandler: ((restaurantState: boolean) => void) | null = null;

/** `restaurantState`: the refusal was about the restaurant, not about a right. */
export function setForbiddenHandler(handler: ((restaurantState: boolean) => void) | null) {
  forbiddenHandler = handler;
}

// How long one attempt may take. Reads are retried, so they get a shorter
// window than writes, which run exactly once.
const READ_TIMEOUT_MS = 10_000;
const WRITE_TIMEOUT_MS = 20_000;
// No new attempt of a read starts after this long. A server that refuses
// connections fails three times within a few seconds; one that hangs is
// given up after two attempts, about 20 seconds, instead of three.
const READ_BUDGET_MS = 15_000;
// Pauses before the second and third attempt of a read.
const RETRY_DELAYS_MS = [700, 1800];
// An answer that took longer than this goes into the diagnostics log.
const SLOW_MS = 3000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface RequestOptions extends RequestInit {
  /** Time limit of one attempt in ms. */
  timeoutMs?: number;
  /** Extra attempts after a failed one. Default: 2 for GET, 0 otherwise. */
  retries?: number;
  /** Send no session token and do not treat a 401 as a lost session. */
  anonymous?: boolean;
  /** A POST that changes nothing (a lookup that keeps its code out of the address): treated like a GET. */
  readOnly?: boolean;
  /** Do not report the outcome to the offline banner. */
  silent?: boolean;
  /** A 401 answer does not end the local session (used while logging out). */
  keepSessionOnAuthError?: boolean;
}

/** One attempt with a time limit. Throws ApiError `timeout` or `offline`. */
async function attempt(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (cause) {
    throw errorFromFailure(cause, timedOut);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A 401 on an ordinary route does not say why the session is gone. The
 * session route does: 403 `DEVICE_LOCKED` for a device that was locked in
 * the dashboard, 401 with a `reason` otherwise. Asked once, so the login
 * screen can say what happened.
 */
async function whySessionEnded(token: string | null): Promise<{ locked: boolean; reason: unknown }> {
  if (!token) return { locked: false, reason: null };
  try {
    const res = await attempt(
      `${apiBase()}/api/admin/staff-app/session`,
      { headers: { Authorization: `Bearer ${token}` } },
      6000,
    );
    const body = await res.json().catch(() => ({}));
    if (res.status === 403) {
      return { locked: body?.locked === true || body?.revoked === true || body?.code === 'DEVICE_LOCKED', reason: null };
    }
    // 401: `reason` is signed_out, expired, removed_from_team or unknown.
    return { locked: false, reason: res.status === 401 ? body?.reason : null };
  } catch {
    return { locked: false, reason: null };
  }
}

/**
 * Every request of the app goes through here:
 *
 * - each attempt has a time limit, so nothing waits forever;
 * - reads (GET) are tried up to three times when the server cannot be
 *   reached, times out or answers 502/503/504, within a total budget of
 *   about 20 seconds. Writes are sent once: after a
 *   timeout nobody knows whether the server acted on it, and sending a
 *   walk-in twice seats two parties;
 * - failures become an ApiError with a German sentence (lib/errors.ts);
 * - the outcome feeds the offline banner (lib/net-status.ts) and the
 *   server's clock (lib/clock.ts).
 */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { timeoutMs, retries, anonymous, silent, readOnly, keepSessionOnAuthError, ...init } = options;
  const method = (init.method || 'GET').toUpperCase();
  const isRead = method === 'GET' || !!readOnly;
  const limit = timeoutMs ?? (isRead ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS);
  const extraAttempts = retries ?? (isRead ? RETRY_DELAYS_MS.length : 0);

  const token = anonymous ? null : await getSessionToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((init.headers as Record<string, string> | undefined) || {}),
  };

  let lastError: ApiError | null = null;
  const startedAt = Date.now();
  // Without the query: a guest search carries names and e-mail addresses.
  const label = `${method} ${path.split('?')[0]}`;

  for (let n = 0; n <= extraAttempts; n++) {
    if (n > 0) {
      if (Date.now() - startedAt > READ_BUDGET_MS) break;
      await sleep(RETRY_DELAYS_MS[Math.min(n - 1, RETRY_DELAYS_MS.length - 1)]);
    }

    noteRequest(method, path);
    const attemptAt = Date.now();
    let res: Response;
    try {
      res = await attempt(`${apiBase()}${path}`, { ...init, method, headers }, limit);
    } catch (err) {
      lastError = err as ApiError;
      debugLog(
        'warn',
        'api',
        `${label} attempt ${n + 1}/${extraAttempts + 1}: ${lastError.kind} after ${Date.now() - attemptAt} ms` +
          (lastError.detail ? ` (${lastError.detail})` : ''),
      );
      continue;
    }

    const took = Date.now() - attemptAt;
    if (took > SLOW_MS) debugLog('info', 'api', `${label}: ${res.status} after ${took} ms (slow)`);
    noteServerTime(res.headers.get('date'));

    if (res.ok) {
      if (!silent) netStatus.reportSuccess();
      if (res.status === 204) return undefined as T;
      try {
        return (await res.json()) as T;
      } catch {
        throw new ApiError('server', MESSAGES.server, { status: res.status });
      }
    }

    const body = await res.json().catch(() => ({}));
    const error = errorFromResponse(res.status, body);
    debugLog(
      res.status >= 500 ? 'error' : 'warn',
      'api',
      `${label}: HTTP ${res.status}${error.code ? ` ${error.code}` : ''} after ${took} ms`,
    );

    if (!anonymous && !keepSessionOnAuthError && (res.status === 401 || error.locked)) {
      // Session token is dead server-side: revoked, expired, or device locked.
      // Forget it locally and let the auth provider bounce the user to /login.
      if (!silent) netStatus.reportSuccess();
      // A login made while this request was under way (a new code scanned
      // after the old session ended) has its own token: the answer to the
      // old one must not wipe it (S2P2-02).
      if (token === null || (await getSessionToken()) !== token) throw error;
      const why = error.locked ? { locked: true, reason: null } : await whySessionEnded(token);
      const locked = why.locked;
      if (!(await clearSessionIfStill(token).catch(() => false))) throw error;
      sessionLostHandler?.({
        status: res.status,
        locked,
        message: locked ? MESSAGES.locked : sessionEndMessage(why.reason),
      });
      throw locked && !error.locked ? new ApiError('locked', MESSAGES.locked, { status: 403, locked: true }) : error;
    }

    // The rights of the device changed, or the restaurant was locked or
    // archived while the app was open: the session is read again.
    if (res.status === 403) {
      if (error.code === 'FORBIDDEN') forbiddenHandler?.(false);
      else if (error.code === 'TENANT_LOCKED' || error.code === 'RESTAURANT_ARCHIVED') forbiddenHandler?.(true);
    }

    // A gateway that cannot reach the app server is worth another try.
    const transient = res.status === 502 || res.status === 503 || res.status === 504;
    if (transient && n < extraAttempts) {
      lastError = error;
      continue;
    }

    if (!silent) {
      if (res.status >= 500) netStatus.reportServerError();
      else netStatus.reportSuccess();
    }
    throw error;
  }

  const error = lastError ?? new ApiError('offline', MESSAGES.offline);
  debugLog('error', 'api', `${label}: gave up after ${Date.now() - startedAt} ms, ${error.kind}`);
  if (!silent) {
    if (error.isConnectionProblem) netStatus.reportOffline();
    else netStatus.reportServerError();
  }
  // A write that timed out may still have gone through; one without a
  // connection was never sent.
  if (!isRead && error.kind === 'timeout') {
    throw new ApiError('timeout', MESSAGES.writeUncertain);
  }
  if (!isRead && error.kind === 'offline' && !silent) {
    throw new ApiError('offline', MESSAGES.writeOffline, { detail: error.detail });
  }
  throw error;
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
  /**
   * Requests that wait for an answer, from today on. Missing from the
   * answer of an older server.
   */
  openRequests?: number;
  /**
   * Every party that is seated right now, whatever day its reservation is
   * dated: after midnight the guests of the evening are still in the house.
   * `reservations.seated` counts today's only. Missing from the answer of
   * an older server.
   */
  inHouse?: { parties: number; covers: number; fromEarlierDays: number };
}

/** A visit the server completed because its table was set to "Frei". */
export interface CompletedVisit {
  id: string;
  guestName: string;
  time: string;
  partySize: number;
}

/** One page of the coming reservations. */
export interface UpcomingPage {
  reservations: UpcomingReservation[];
  /**
   * How many rows the whole list has. Undefined when an older server
   * answered: it sends the first rows and does not say how many follow.
   */
  total?: number;
  /** Requests that wait for an answer, from today on (newer servers). */
  openRequests?: number;
}

/**
 * How the card or deposit of a reservation, or the ticket of an activity, stands (web/lib/payments/words.ts;
 * the sentences are in lib/payment-words.ts). Cents.
 */
export interface PaymentBrief {
  id: string;
  kind: 'card' | 'deposit' | 'ticket';
  state:
    | 'paying'
    /** The restaurant said yes, the guest has a link to pay. */
    | 'invited'
    /** An activity, paid. */
    | 'ticket'
    | 'card'
    | 'deposit'
    | 'kept'
    | 'collecting'
    | 'waits_for_guest'
    | 'collected'
    | 'not_collected'
    | 'refund_sent'
    | 'refunded'
    | 'refund_failed'
    | 'disputed'
    | 'dispute_lost'
    | 'released'
    | 'missing';
  amount: number;
  paid: number;
  refunded: number;
  /** What the state is about: the fee, the refund, the disputed sum. */
  stateAmount: number;
  /** The guest has until then to pay, after a yes or for a fee. */
  until: string | null;
  /** The deadline the guest accepted. */
  deadline: string | null;
  /** Cancelled until then, everything goes back: that deadline, or a later one. */
  freeUntil: string | null;
  /** A deposit that was taken off the bill. */
  deducted: boolean;
}

/** What the guest would like instead, while nobody has answered. */
export interface ChangeWish {
  date: string;
  time: string;
  partySize: number;
}

/**
 * The guest on a reservation. Everything after the name only comes to a
 * device with `guests.read`.
 */
export interface ReservationGuest {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email?: string | null;
  phone?: string | null;
  /** Whether a mail can reach the guest; sent to every role. */
  hasEmail?: boolean;
  vip?: boolean;
  allergies?: string | null;
  notes?: string | null;
  noShowCount?: number;
  /** Visits before today, and the last of them. */
  visits?: number;
  lastVisit?: string | null;
  /** Somebody else with this number who often did not come. */
  sameNumberAs?: { name: string; noShowCount: number } | null;
}

export interface UpcomingReservation {
  id: string;
  /** Counts the changes. Sent back with a change, so nobody overwrites a colleague (lib/reservation-changes.ts). */
  revision?: number;
  date: string;
  time: string;
  partySize: number;
  status: ReservationStatus;
  notes?: string | null;
  occasion?: string | null;
  source?: string | null;
  /** What a pending reservation waits for: the guest's payment, the guest's click in the mail, or an answer. */
  waitingFor?: 'payment' | 'verification' | 'request' | null;
  /** A table offered to somebody on the waitlist, theirs to accept until then. */
  offeredUntil?: string | null;
  /** The guest answered "Wir kommen". */
  guestComingAt?: string | null;
  /** The number given with this booking; only for a device with `guests.read`. */
  phone?: string | null;
  payment?: PaymentBrief | null;
  /** Missing from the list of the coming reservations. */
  changeRequest?: ChangeWish | null;
  guest: ReservationGuest | null;
  table: {
    id: string;
    name: string;
    /** The table's area; its name is in GET /api/admin/areas. */
    areaId?: string | null;
  } | null;
}

/** A guest found while somebody types (GET /api/admin/guests?q=). */
export interface FoundGuest {
  id: string;
  firstName: string;
  lastName: string;
  /** Empty without an address. */
  email: string;
  phone: string | null;
  noShowCount: number;
  vip: boolean;
  allergies: string | null;
  notes: string | null;
  visits: number;
  lastVisit: string | null;
}

/** Somebody who waits for a table on a day that is full. */
export interface WaitlistEntry {
  id: string;
  date: string;
  /** The earliest and the latest start the guest would take. */
  timeFrom: string;
  timeTo: string;
  partySize: number;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  status: 'waiting' | 'offered';
  /** The guest did not answer the last offer. */
  missedOffer: boolean;
  /** The free start that fits best, and all that can be offered. */
  fitsAt: string | null;
  freeTimes: string[];
  /** Of the free times those with enough seats and no table for the party: staff pick the tables. */
  seatsOnly: string[];
  offer: { time: string; until: string } | null;
}

/** A day with hours of its own, or a closed one (`hours` empty). */
export interface SpecialDay {
  id: string;
  startDate: string;
  endDate: string;
  hours: { name?: string; startTime: string; endTime: string }[] | null;
  note: string | null;
}

export interface Reservation extends UpcomingReservation {
  guestId?: string | null;
  tableId?: string | null;
  combinedTableIds?: string[] | null;
  durationMinutes?: number | null;
  createdAt?: string;
  updatedAt?: string;
  /** Cancelled out of a request: the restaurant turned it down. */
  declined?: boolean;
  /** Cancelled out of a request by the guest, or it ran out unconfirmed. */
  withdrawn?: boolean;
  /** When the party sat down (ISO instant); null or absent from an older server. */
  seatedAt?: string | null;
  /** When the visit was completed (ISO instant). */
  completedAt?: string | null;
  /** When the restaurant declined the request (ISO instant). */
  declinedAt?: string | null;
  /** What the guest answered to the restaurant's own questions. */
  customFields?: { id?: string; label: string; value: string }[] | null;
}

/**
 * A cancelled request the restaurant turned down. The server says so in
 * `declined`; one that sends only `declinedAt` is read from that.
 */
export function isDeclined(r: { status: string; declined?: boolean; declinedAt?: string | null }): boolean {
  if (r.status !== 'cancelled') return false;
  if (typeof r.declined === 'boolean') return r.declined;
  return !!r.declinedAt;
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
  tags?: string[] | null;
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

/** An area of the restaurant, as GET /api/admin/areas sends it. */
export type Area = Elem<ResponseOf<'GET /api/admin/areas'>>;

export interface Restaurant {
  id: string;
  name: string;
  /** Brand colour of the booking page, `#rrggbb`. */
  primaryColor?: string | null;
  /** From so many no-shows on staff are warned. */
  noShowWarnAfter?: number;
  /** No-show protection: whether guests can pay here, and from how many persons on they have to. */
  guestPayments?: 'off' | 'none' | 'unusable' | 'ready';
  guaranteeMode?: 'off' | 'card' | 'deposit';
  guaranteeFromPartySize?: number;
  floorPlanElements: FloorPlanElement[] | null;
}

/** Which tables are free for a slot (GET /api/admin/tables/availability). */
export type AvailabilityResponse = ResponseOf<'GET /api/admin/tables/availability'>;
export type AvailabilityTable = Elem<AvailabilityResponse['tables']>;
export type AvailabilityCombination = Elem<AvailabilityResponse['combinations']>;

export type Tag = Elem<ResponseOf<'GET /api/admin/tags'>>;

/** One shift of the opening hours; dayOfWeek 0 is Monday, the end may pass midnight ("26:00"). */
export type Shift = Elem<ResponseOf<'GET /api/admin/shifts'>>;

export interface Guest {
  id: string;
  restaurantId?: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  /** Missing from the answer to a lookup by address (`?email=`). */
  notes?: string | null;
  noShowCount: number;
  reservationCount: number;
  createdAt?: string;
  updatedAt?: string;
}

/** One guest with their visits and loyalty card (GET /api/admin/guests/:id). */
export interface GuestDetail extends Omit<Guest, 'reservationCount'> {
  /** The guest's visits; without guest, request flags and table area. */
  reservations: (Omit<Reservation, 'guest' | 'declined' | 'withdrawn' | 'table' | 'payment' | 'changeRequest'> & {
    table: { id: string; name: string } | null;
  })[];
  loyaltyCard: {
    id: string;
    cardNumber: string;
    status: string;
    stampCount: number;
    pointsBalance: number;
    redeemedCount: number;
    program: {
      id: string;
      mode: 'stamp' | 'points';
      stampsRequired: number;
      rewardTitle: string;
      /** The programme's own words for what it counts. */
      unitNameSingular?: string | null;
      unitNamePlural?: string | null;
    };
  } | null;
}

/**
 * A new reservation (POST /api/admin/reservations). A caller needs a name and
 * an e-mail address or a phone number. A walk-in (`source: 'walkin'`) is
 * anonymous: no address, the server books it on the restaurant's shared
 * walk-in guest. `notifyGuest: false`: no confirmation mail to the guest.
 */
export type CreateReservationInput = BodyOf<'POST /api/admin/reservations'>;

/** The answer to a new reservation: the row with its guest, no table object. */
export type CreatedReservation = Omit<Reservation, 'table' | 'declined' | 'withdrawn' | 'payment' | 'changeRequest'> & {
  /** The same entry came twice within seconds; this is the first one. */
  duplicate?: boolean;
};

/** The answer to a change: the row without guest and table objects. */
export type UpdatedReservation = Omit<Reservation, 'table' | 'guest'> & {
  guestNotified?: GuestNotified;
  declined?: boolean;
  /** The change ended the offer of a table from the waitlist. */
  offerEnded?: boolean;
};

/**
 * What the guest was told by e-mail after a change. `unconfirmed`: a
 * confirmed reservation went back to an open request (S2CE-1).
 */
export type GuestNotified = 'confirmed' | 'declined' | 'cancelled' | 'changed' | 'reopened' | 'unconfirmed' | null;

/**
 * A change of a reservation (PATCH /api/admin/reservations/:id). With
 * `tableId`, `combinedTableIds` names every table of a combination.
 * `notifyGuest: false`: do not mail the guest about this change.
 */
export type UpdateReservationInput = BodyOf<'PATCH /api/admin/reservations/[id]'>;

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

export type ResourceCategory = Elem<ResponseOf<'GET /api/admin/resource-categories'>>;

/** An activity with its live status on the floor plan (GET /api/admin/resources). */
export type Resource = Elem<ResponseOf<'GET /api/admin/resources'>>;

/**
 * What the app's activity form sends for a new activity
 * (POST /api/admin/resources): the fields of the web admin's form, every one
 * of them always. Written by hand, not taken from the route, so that
 * `api-contract.ts` can hold it against the route's schema: a key the
 * schema renames or drops fails the type check there (S4VST-01), where the
 * schema itself, with all keys optional, would accept the old key silently.
 */
export interface ResourceInput {
  name: string;
  categoryId: string | null;
  description: string;
  quantity: number;
  maxPartySize: number;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  slotIntervalMinutes: number;
  bufferMinutes: number;
  minAdvanceHours: number;
  maxAdvanceDays: number;
  cancellationHours: number;
  taxRate: number;
  priceMode: ResourcePriceMode;
  priceCents: number;
  confirmationMode: 'instant' | 'request';
  isActive: boolean;
  isOnlineBookable: boolean;
}
/** A change of an activity (PUT /api/admin/resources/:id); a missing key stays as it is. */
export type ResourceUpdate = Partial<ResourceInput>;

export interface ResourceBookingGuest {
  id: string;
  firstName: string | null;
  lastName: string | null;
  /** Only for a device that may see contact data (`guests.read`). */
  email?: string | null;
  phone?: string | null;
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
  source: 'online' | 'phone' | 'walkin' | 'google' | 'directory' | 'api';
  createdAt: string;
  updatedAt: string;
  resource: { id: string; name: string } | null;
  guest: ResourceBookingGuest | null;
  /** A mail can reach the guest: cancelling or deleting tells them. */
  guestHasEmail?: boolean;
  /** Open because the guest still has to pay, not because nobody answered. */
  waitingFor?: 'payment' | null;
  payment?: PaymentBrief | null;
}

/**
 * Staff enter an activity booking (POST /api/admin/resource-bookings).
 * `startsAt` is "YYYY-MM-DDTHH:MM" in restaurant time; `force: true`
 * enters it although no unit is free.
 */
export type CreateResourceBookingInput = BodyOf<'POST /api/admin/resource-bookings'>;

export function bookingStateLabel(b: Pick<ResourceBooking, 'status' | 'waitingFor'>) {
  return b.status === 'pending' && b.waitingFor === 'payment' ? 'Wartet auf Zahlung' : statusLabel(b.status);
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

/** How a voucher stands, for who takes it at the table. Cents. */
export interface VoucherAtTill {
  /** As it is printed: "K7QM-2XPA-9RTC". */
  code: string;
  value: number;
  balance: number;
  validUntil: string;
  expired: boolean;
  /** The bank is asking about the purchase: nothing can be taken. */
  frozen: boolean;
  /** The buyer withdrew from the purchase. */
  withdrawn: boolean;
  /** Redemptions that can still be taken back, the newest first. */
  today: { entry: number; amount: number; at: string }[];
}

export interface VoucherRedeemed {
  /** Names the redemption, to take it back. */
  entry: number;
  redeemed: number;
  balance: number;
  /** What the guest still has to pay. */
  open: number;
}

/** Whose ticket was read at the door of an event. Also in the answer to a refused one. */
export interface TicketFacts {
  signup: { id: string; firstName: string; lastName: string; partySize: number; notes: string | null };
  event: { id: string; title: string; startsAt: string };
}

export const api = {
  /** What there is to do with vouchers in this restaurant; the rest of the answer the app has from its session. */
  me: () => request<{ vouchers?: 'none' | 'past' | 'live' }>('/api/admin/me', { silent: true }),
  /** Needs `vouchers.redeem`. A POST, so the code stands in no log. */
  lookUpVoucher: (code: string) =>
    request<VoucherAtTill>('/api/admin/vouchers/lookup', { method: 'POST', readOnly: true, body: JSON.stringify({ code }) }),
  /** Takes the smaller of the bill and what is left. The same `actionId` is done once. */
  redeemVoucher: (input: { code: string; bill: number; actionId: string; acceptExpired?: boolean }) =>
    request<VoucherRedeemed>('/api/admin/vouchers/redeem', { method: 'POST', body: JSON.stringify(input) }),
  /** Until four in the morning after it. */
  undoRedemption: (entry: number) =>
    request<unknown>('/api/admin/vouchers/redeem', { method: 'DELETE', body: JSON.stringify({ entry }) }),
  /** The code from a guest's mail at the door of an event; `undo` takes the mark back. Needs `events.signups.manage`. */
  checkInTicket: (code: string, undo = false) =>
    request<TicketFacts & { already: string | null; payment: string | null }>('/api/admin/events/check-in', {
      method: 'POST',
      body: JSON.stringify({ code, undo }),
    }),
  /**
   * Cheapest way to ask whether the server is there. Any HTTP answer counts;
   * the offline banner uses it to notice that the connection is back.
   */
  ping: () => request<{ ok: boolean }>('/api/health', { anonymous: true, retries: 0, timeoutMs: 6000 }),
  dashboard: () => request<DashboardSummary>('/api/admin/dashboard'),
  upcoming: (limit = 10, includeToday = false) =>
    request<UpcomingReservation[]>(
      `/api/admin/reservations/upcoming?limit=${limit}${includeToday ? '&includeToday=true' : ''}`,
    ),
  /**
   * The coming reservations page by page (at most 50 rows each). A newer
   * server answers `{ reservations, total, openRequests }`; an older one
   * answers the first rows as a bare list and ignores `offset`, so nothing
   * but the first page can be asked of it.
   */
  upcomingPage: async (limit = 50, offset = 0, includeToday = true): Promise<UpcomingPage> => {
    const raw = await request<
      UpcomingReservation[] | { reservations?: UpcomingReservation[]; total?: number; openRequests?: number }
    >(
      `/api/admin/reservations/upcoming?limit=${limit}&offset=${offset}${
        includeToday ? '&includeToday=true' : ''
      }&meta=1`,
    );
    if (Array.isArray(raw)) return { reservations: raw };
    return {
      reservations: raw.reservations ?? [],
      total: typeof raw.total === 'number' ? raw.total : undefined,
      openRequests: typeof raw.openRequests === 'number' ? raw.openRequests : undefined,
    };
  },
  /**
   * Everything that waits for an answer of the restaurant, from today on, the
   * earliest visit first: requests, and guests who want to change their
   * visit. Start, the tab and "Offen" of the list count these rows. A device
   * that only sees the day plan gets today's.
   */
  openRequests: () => request<Reservation[]>('/api/admin/reservations?requests=all'),
  /**
   * The reservations of one day. `withSeated` (for today only): the parties
   * that were seated on an earlier day and are still at their tables come
   * first; each row has its `date`. An older server ignores the parameter
   * and answers the day alone.
   */
  reservationsByDate: (date: string, opts: { withSeated?: boolean } = {}) =>
    request<Reservation[]>(`/api/admin/reservations?date=${date}${opts.withSeated ? '&include=seated' : ''}`),
  reservation: (id: string) =>
    request<Reservation>(`/api/admin/reservations/${id}`),
  createReservation: (input: CreateReservationInput) =>
    request<CreatedReservation>('/api/admin/reservations', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateReservation: (id: string, input: UpdateReservationInput) =>
    request<UpdatedReservation>(`/api/admin/reservations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  /** Yes or no to the change a guest asked for. Needs `reservations.update`. */
  answerChangeRequest: (id: string, answer: 'accept' | 'decline') =>
    // `waitingFor` after a yes: the guest first has to leave a card or a deposit.
    request<{ status: string; waitingFor?: Reservation['waitingFor'] }>(`/api/admin/reservations/${id}/change-request`, {
      method: 'POST',
      body: JSON.stringify({ answer }),
    }),
  /** Take the table offered from the waitlist for a guest who said yes on the phone. Needs `reservations.status`. */
  acceptOffer: (id: string) =>
    request<{ id: string }>(`/api/admin/reservations/${id}/accept-offer`, { method: 'POST' }),
  /** The deposit was taken off the bill, or not. Needs `reservations.status`. */
  markDeducted: (id: string, deducted: boolean) =>
    request<{ payment: PaymentBrief | null }>(`/api/admin/reservations/${id}/payment`, {
      method: 'POST',
      body: JSON.stringify({ deducted }),
    }),
  /** Who waits for a table that day. */
  waitlist: (date: string) =>
    request<{ enabled: boolean; entries: WaitlistEntry[] }>(`/api/admin/waitlist?date=${date}`),
  /**
   * Offer a free table at `time`; the guest gets a mail. `tableIds` for a time
   * of `seatsOnly`: the tables to hold, empty for none. Needs `reservations.create`.
   */
  offerWaitlistTable: (id: string, time: string, tableIds?: string[]) =>
    request<{ time: string; until: string | null }>(`/api/admin/waitlist/${id}/offer`, {
      method: 'POST',
      body: JSON.stringify({ time, tableIds }),
    }),
  /** Take the offer back; the guest waits again. Needs `reservations.cancel`. */
  endWaitlistOffer: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/waitlist/${id}/offer`, { method: 'DELETE' }),
  /** Needs `reservations.update`. */
  removeFromWaitlist: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/waitlist/${id}`, { method: 'DELETE' }),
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
  /**
   * Which tables are free for a slot. `exclude` is the reservation that is
   * being edited: its own table does not count as taken.
   */
  tableAvailability: (date: string, time: string, partySize: number, exclude?: string) =>
    request<AvailabilityResponse>(
      `/api/admin/tables/availability?date=${date}&time=${time}&partySize=${partySize}${
        exclude ? `&exclude=${exclude}` : ''
      }`,
    ),
  tags: () => request<Tag[]>('/api/admin/tags'),
  /** Opening hours, one row per shift. Needs `settings.read`. */
  shifts: () => request<Shift[]>('/api/admin/shifts'),
  /** Closed days and days with hours of their own that touch the range. Needs `settings.read`. */
  specialDays: (from: string, to: string) =>
    request<SpecialDay[]>(`/api/admin/shifts/closures?from=${from}&to=${to}`),
  /**
   * Change a table's status. The body carries the status and nothing else:
   * that is what `tables.set_status` allows. Any other field (a name, a
   * position) needs `tables.manage` or `floorplan.edit`, which the app does
   * not use: tables are set up in the dashboard.
   */
  setTableStatus: async (id: string, status: TableStatus) => {
    const raw = await request<any>(`/api/admin/tables/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
    return {
      ...normalizeTable(raw),
      completedVisits: Array.isArray(raw?.completedVisits) ? (raw.completedVisits as CompletedVisit[]) : [],
    };
  },
  guests: () => request<Guest[]>('/api/admin/guests'),
  /** The few guests that match what is being typed: a name, a number or an address. */
  findGuests: (text: string) =>
    request<FoundGuest[]>(`/api/admin/guests?q=${encodeURIComponent(text)}`, { silent: true, retries: 0 }),
  guest: (id: string) => request<GuestDetail>(`/api/admin/guests/${id}`),
  /** Needs `guests.update`. */
  updateGuest: (id: string, input: { notes?: string | null }) =>
    request<Guest>(`/api/admin/guests/${id}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  loyaltyScan: (qrToken: string) =>
    request<LoyaltyScanResult>('/api/admin/loyalty/scan', {
      method: 'POST',
      body: JSON.stringify({ qrToken }),
    }),
  /** The same card again by its printed number, to refresh it after a write. */
  loyaltyCardByNumber: (cardNumber: string) =>
    request<LoyaltyScanResult>('/api/admin/loyalty/scan', {
      method: 'POST',
      body: JSON.stringify({ code: cardNumber }),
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
  /**
   * Redeem the programme's main reward on a card. The server checks the
   * balance, books the redemption and decides whether the balance goes
   * down (a setting of the programme). Needs `loyalty.redeem`.
   */
  loyaltyRedeem: (cardId: string, rewardId: string | null = null) =>
    request<{
      stampCount: number;
      pointsBalance: number;
      redeemedCount: number;
      appliedDelta: number;
      reward: { id: string | null; title: string };
    }>(`/api/admin/loyalty/cards/${cardId}/redeem`, {
      method: 'POST',
      body: JSON.stringify({ rewardId, idempotencyKey: `${cardId}-${rewardId ?? 'main'}-${Date.now()}` }),
    }),
  /** The restaurant's loyalty programme. Needs `loyalty.read`. */
  loyaltyProgram: () => request<LoyaltyProgram>('/api/admin/loyalty/program'),
  resources: () => request<Resource[]>('/api/admin/resources'),
  /** A new activity. Needs `resources.manage`. */
  createResource: (input: ResourceInput) =>
    request<ResponseOf<'POST /api/admin/resources'>>('/api/admin/resources', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  /** Changes the keys sent, leaves the others. Needs `resources.manage`. */
  updateResource: (id: string, input: ResourceUpdate) =>
    request<ResponseOf<'PUT /api/admin/resources/[id]'>>(`/api/admin/resources/${id}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  resourceCategories: () =>
    request<ResourceCategory[]>('/api/admin/resource-categories'),
  resourceBookings: async (opts: { from?: string; limit?: number } = {}) => {
    const params = new URLSearchParams();
    if (opts.from) params.set('from', opts.from);
    if (opts.limit) params.set('limit', String(opts.limit));
    const qs = params.toString();
    // The server answers `{ bookings, total, limit, offset, openRequests }`;
    // an older one answered with the list itself.
    const raw = await request<ResourceBooking[] | { bookings?: ResourceBooking[] }>(
      `/api/admin/resource-bookings${qs ? `?${qs}` : ''}`,
    );
    return Array.isArray(raw) ? raw : (raw.bookings ?? []);
  },
  /**
   * Staff enter an activity booking; it is confirmed at once. 409
   * `RESOURCE_FULL` when no unit is free (`force: true` enters it anyway),
   * 409 `RESOURCE_INACTIVE` for an activity that is switched off. Needs
   * `resources.bookings.update`.
   */
  createResourceBooking: (input: CreateResourceBookingInput) =>
    request<ResourceBooking & { warnings?: { code: string; message: string }[]; guestNotified?: boolean }>(
      '/api/admin/resource-bookings',
      { method: 'POST', body: JSON.stringify(input) },
    ),
  updateResourceBooking: (
    id: string,
    input: {
      status?: ResourceBookingStatus;
      notes?: string;
      partySize?: number;
      force?: boolean;
      /** Cancelling after the deadline: the restaurant keeps what was paid. */
      keepPayment?: boolean;
    },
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

export interface LoyaltyProgram {
  id: string;
  mode: 'stamp' | 'points';
  stampsRequired: number;
  /** Points the main reward costs (points mode). */
  rewardPointsCost: number;
  pointsPerVisit: number;
  rewardTitle: string;
  /** False: a redemption is only recorded, the balance stays. */
  rewardResetsProgress: boolean;
}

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
    /** What one visit is worth; a credit is one visit per call. */
    visitAmount?: number;
    /** The programme's own word for its points ("Seemeile", "Seemeilen"). */
    unitNameSingular?: string | null;
    unitNamePlural?: string | null;
  };
  guest: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
  };
  /**
   * What the card can redeem right now, with the reason when it cannot.
   * Missing from the answer of an older server.
   */
  rewards?: LoyaltyReward[];
}

export interface LoyaltyReward {
  /** null: the main reward of the programme. */
  id: string | null;
  title: string;
  description: string | null;
  cost: number;
  /** How much the balance goes down on redemption. */
  deducts: number;
  /** `main`: the programme's reward; the others come from its list. */
  kind?: string;
  /**
   * One German line that says what the reward needs and what redeeming
   * does, in the programme's unit: "Kostet 100 Seemeilen", "Ab 100
   * Seemeilen, das Guthaben bleibt". Missing from an older server.
   */
  terms?: string;
  couponCode: string | null;
  available: boolean;
  /** Why it cannot be redeemed, in German. */
  reason: string | null;
}

/**
 * The one German word per reservation status, used on every screen and for
 * activity bookings too. The verbs on the buttons match: "Absagen" leads to
 * "Abgesagt", "Besuch abschließen" to "Abgeschlossen".
 */
/** "1 Person", "4 Personen": for text and for what a screen reader says (S2P2-03). */
export function partyLabel(n: number): string {
  return n === 1 ? '1 Person' : `${n} Personen`;
}

export function statusLabel(s: ReservationStatus | ResourceBookingStatus | string) {
  switch (s) {
    case 'confirmed':
      return 'Bestätigt';
    case 'pending':
      return 'Offen';
    case 'seated':
      return 'Am Tisch';
    case 'cancelled':
      return 'Abgesagt';
    case 'no_show':
      return 'No-Show';
    case 'completed':
      return 'Abgeschlossen';
    default:
      return String(s);
  }
}

export function sourceLabel(s: string | null | undefined) {
  switch (s) {
    case 'walkin':
      return 'Walk-in';
    case 'phone':
      return 'Telefon';
    case 'online':
      return 'Online';
    case 'google':
      return 'Google';
    case 'directory':
      return 'Verzeichnis';
    case 'api':
      return 'Schnittstelle';
    default:
      return s ?? '';
  }
}

/**
 * A guest's e-mail address, or null when it is one the server made up:
 * guests entered with a phone number only and walk-ins are stored under
 * `platzeo.invalid`, older walk-ins under `walkin.platzeo.de`. Those are
 * never shown and never searched.
 */
export function realEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  return /@(platzeo\.invalid|walkin\.platzeo\.de)$/i.test(email.trim()) ? null : email;
}

export function guestName(
  guest: { firstName?: string | null; lastName?: string | null } | null | undefined,
  fallback = 'Gast',
) {
  const name = `${guest?.firstName ?? ''} ${guest?.lastName ?? ''}`.trim();
  return name || fallback;
}

export function tableLabel(name: string | null | undefined) {
  if (!name) return '';
  return /^tisch/i.test(name) ? name : `Tisch ${name}`;
}

/** How many tables are in each status. */
export function countTableStatuses(tables: Table[]): Record<TableStatus, number> {
  const c: Record<TableStatus, number> = { free: 0, reserved: 0, occupied: 0, maintenance: 0 };
  for (const t of tables) if (t.status in c) c[t.status]++;
  return c;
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
      return 'Gesperrt';
    default:
      return String(s);
  }
}
