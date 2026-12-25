/**
 * The app's view of the API held against what the routes really send and
 * accept (SB-21).
 *
 * `api-generated.ts` is written by `web/scripts/staff-api-types.mjs` from
 * the route handlers. This file is types only and imported by nobody; the
 * type check (`npx tsc --noEmit`) reads it like every other file, so a route
 * that renames, drops or retypes a field the app reads, or stops accepting a
 * field the app sends, fails the type check here:
 *
 * - `Reads<Route, AppType>`: every key the app type names (also the
 *   optional ones, at any depth) exists in the route's answer, and the
 *   answer fits the app type.
 * - `Sends<Route, AppInput>`: what the app sends fits the route's zod schema
 *   and names no key the schema does not know (zod would drop it silently).
 *
 * The error names the field, e.g. `Type '"table.area"' does not satisfy the
 * constraint 'never'`.
 */
import type { BodyOf, ResponseOf, RouteKey } from './api-generated';
import type * as A from './api';
import type { PushPreferences } from './push';

type Strip<T> = Exclude<T, null | undefined>;
type Item<T> = T extends readonly (infer U)[] ? U : T;
type Obj<T> = Item<Strip<T>> extends infer O ? (O extends object ? Strip<O> : never) : never;
type AllKeys<T> = T extends unknown ? keyof T : never;
type At<T, K extends PropertyKey> = T extends unknown ? (K extends keyof T ? T[K] : never) : never;

/** The paths of keys `App` names that no variant of `Server` has. */
export type UnknownKeys<App, Server, P extends string = ''> = [Obj<App>] extends [never]
  ? never
  : {
      [K in keyof Obj<App> & string]-?: K extends AllKeys<Obj<Server>>
        ? UnknownKeys<Obj<App>[K], At<Obj<Server>, K>, `${P}${K}.`>
        : `${P}${K}`;
    }[keyof Obj<App> & string];

/** What is wrong with the app's view of a route's answer: key paths, or a sentence. */
type ReadProblems<K extends RouteKey, App> =
  | UnknownKeys<App, ResponseOf<K>>
  | ([ResponseOf<K>] extends [App] ? never : `${K}: the answer does not fit the app's type`);
/** What is wrong with what the app sends to a route. */
type SendProblems<K extends RouteKey, App> =
  | UnknownKeys<App, BodyOf<K>>
  | ([App] extends [BodyOf<K>] ? never : `${K}: the route's schema does not accept what the app sends`);

/** Fails the type check, naming the problem, unless there is none. */
type None<T extends never> = T;
type Reads<K extends RouteKey, App> = ReadProblems<K, App>;
type Sends<K extends RouteKey, App> = SendProblems<K, App>;

/** A table as the server sends it, before `normalizeTable` turns `area` into its name. */
type RawTable = Omit<A.Table, 'area' | 'positionX' | 'positionY'> & { area: { id: string; name: string } | null };

/** One line per call of the app (lib/api.ts, lib/auth.ts, lib/push.ts). */
export interface Contract {
  ping: None<Reads<'GET /api/health', { ok: boolean }>>;
  dashboard: None<Reads<'GET /api/admin/dashboard', A.DashboardSummary>>;
  reservationsByDate: None<Reads<'GET /api/admin/reservations', A.Reservation[]>>;
  createReservation: None<Reads<'POST /api/admin/reservations', A.CreatedReservation>>;
  createReservationBody: None<Sends<'POST /api/admin/reservations', A.CreateReservationInput>>;
  reservation: None<Reads<'GET /api/admin/reservations/[id]', A.Reservation>>;
  updateReservation: None<
    // The route builds `guestNotified` in a ternary and `status` of an ended offer in a literal: both widen to a string.
    Reads<
      'PATCH /api/admin/reservations/[id]',
      Omit<A.UpdatedReservation, 'guestNotified' | 'status'> & { guestNotified?: string | null; status: string }
    >
  >;
  updateReservationBody: None<Sends<'PATCH /api/admin/reservations/[id]', A.UpdateReservationInput>>;
  upcoming: None<
    Reads<
      'GET /api/admin/reservations/upcoming',
      A.UpcomingReservation[] | { reservations?: A.UpcomingReservation[]; total?: number; openRequests?: number }
    >
  >;
  answerChangeRequest: None<
    Reads<'POST /api/admin/reservations/[id]/change-request', { status: string; waitingFor?: A.Reservation['waitingFor'] }>
  >;
  me: None<Reads<'GET /api/admin/me', { vouchers?: 'none' | 'past' | 'live' }>>;
  lookUpVoucher: None<Reads<'POST /api/admin/vouchers/lookup', A.VoucherAtTill>>;
  redeemVoucher: None<Reads<'POST /api/admin/vouchers/redeem', A.VoucherRedeemed>>;
  redeemVoucherBody: None<
    Sends<'POST /api/admin/vouchers/redeem', { code: string; bill: number; actionId: string; acceptExpired?: boolean }>
  >;
  undoRedemptionBody: None<Sends<'DELETE /api/admin/vouchers/redeem', { entry: number }>>;
  checkInTicket: None<
    Reads<'POST /api/admin/events/check-in', A.TicketFacts & { already: string | null; payment: string | null }>
  >;
  answerChangeRequestBody: None<Sends<'POST /api/admin/reservations/[id]/change-request', { answer: 'accept' | 'decline' }>>;
  acceptOffer: None<Reads<'POST /api/admin/reservations/[id]/accept-offer', { id: string }>>;
  markDeducted: None<Reads<'POST /api/admin/reservations/[id]/payment', { payment: A.PaymentBrief | null }>>;
  markDeductedBody: None<Sends<'POST /api/admin/reservations/[id]/payment', { deducted: boolean }>>;
  waitlist: None<Reads<'GET /api/admin/waitlist', { enabled: boolean; entries: A.WaitlistEntry[] }>>;
  offerWaitlistTable: None<Reads<'POST /api/admin/waitlist/[id]/offer', { time: string; until: string | null }>>;
  endWaitlistOffer: None<Reads<'DELETE /api/admin/waitlist/[id]/offer', { ok: boolean }>>;
  removeFromWaitlist: None<Reads<'DELETE /api/admin/waitlist/[id]', { ok: boolean }>>;
  specialDays: None<Reads<'GET /api/admin/shifts/closures', A.SpecialDay[]>>;
  reservationSummary: None<Reads<'GET /api/admin/reservations/summary', Record<string, number>>>;
  tables: None<Reads<'GET /api/admin/tables', RawTable[]>>;
  setTableStatus: None<
    Reads<'PUT /api/admin/tables/[id]', Omit<RawTable, 'area'> & { completedVisits?: A.CompletedVisit[] }>
  >;
  tableAvailability: None<Reads<'GET /api/admin/tables/availability', A.AvailabilityResponse>>;
  areas: None<Reads<'GET /api/admin/areas', A.Area[]>>;
  restaurant: None<
    // The route types its answer as a Partial (restaurantForCaller): every key may be missing.
    Reads<'GET /api/admin/restaurant', Partial<Omit<A.Restaurant, 'floorPlanElements'> & { floorPlanElements: unknown }>>
  >;
  tags: None<Reads<'GET /api/admin/tags', A.Tag[]>>;
  shifts: None<Reads<'GET /api/admin/shifts', A.Shift[]>>;
  // One route, three answers (the list, `?q=`, `?email=`): only the names of the fields can be compared.
  guests: None<UnknownKeys<A.Guest[], ResponseOf<'GET /api/admin/guests'>>>;
  findGuests: None<UnknownKeys<A.FoundGuest[], ResponseOf<'GET /api/admin/guests'>>>;
  guest: None<Reads<'GET /api/admin/guests/[id]', A.GuestDetail>>;
  updateGuest: None<Reads<'PUT /api/admin/guests/[id]', Omit<A.Guest, 'reservationCount'>>>;
  updateGuestBody: None<Sends<'PUT /api/admin/guests/[id]', { notes?: string | null }>>;
  loyaltyScan: None<Reads<'POST /api/admin/loyalty/scan', A.LoyaltyScanResult>>;
  loyaltyScanBody: None<Sends<'POST /api/admin/loyalty/scan', { qrToken?: string; code?: string }>>;
  loyaltyAdjust: None<
    Reads<'POST /api/admin/loyalty/cards/[id]/adjust', { stampCount: number; pointsBalance: number; redeemedCount: number }>
  >;
  loyaltyAdjustBody: None<
    Sends<'POST /api/admin/loyalty/cards/[id]/adjust', { delta: number; type: 'earn' | 'redeem' | 'adjust'; note?: string }>
  >;
  loyaltyRedeem: None<
    Reads<
      'POST /api/admin/loyalty/cards/[id]/redeem',
      {
        stampCount: number;
        pointsBalance: number;
        redeemedCount: number;
        appliedDelta: number;
        reward: { id: string | null; title: string };
      }
    >
  >;
  loyaltyProgram: None<Reads<'GET /api/admin/loyalty/program', A.LoyaltyProgram>>;
  resources: None<Reads<'GET /api/admin/resources', A.Resource[]>>;
  createResource: None<Reads<'POST /api/admin/resources', Omit<A.Resource, 'floorStatus' | 'comingBookings'>>>;
  updateResource: None<Reads<'PUT /api/admin/resources/[id]', Omit<A.Resource, 'floorStatus' | 'comingBookings'>>>;
  createResourceBody: None<Sends<'POST /api/admin/resources', A.ResourceInput>>;
  updateResourceBody: None<Sends<'PUT /api/admin/resources/[id]', A.ResourceUpdate>>;
  resourceCategories: None<Reads<'GET /api/admin/resource-categories', A.ResourceCategory[]>>;
  resourceBookings: None<Reads<'GET /api/admin/resource-bookings', { bookings?: A.ResourceBooking[] }>>;
  createResourceBooking: None<
    Reads<
      'POST /api/admin/resource-bookings',
      Omit<A.ResourceBooking, 'payment'> & { warnings?: { code: string; message: string }[]; guestNotified?: boolean }
    >
  >;
  createResourceBookingBody: None<Sends<'POST /api/admin/resource-bookings', A.CreateResourceBookingInput>>;
  updateResourceBooking: None<
    Reads<'PATCH /api/admin/resource-bookings/[id]', Omit<A.ResourceBooking, 'resource' | 'guest' | 'guestHasEmail' | 'payment'>>
  >;
  updateResourceBookingBody: None<
    Sends<'PATCH /api/admin/resource-bookings/[id]', { status?: A.ResourceBookingStatus; force?: boolean; keepPayment?: boolean }>
  >;
  deleteResourceBooking: None<Reads<'DELETE /api/admin/resource-bookings/[id]', { success: boolean }>>;
  pushPreferences: None<Reads<'GET /api/admin/staff-app/push/preferences', { preferences?: PushPreferences }>>;
  setPushPreferences: None<Reads<'PATCH /api/admin/staff-app/push/preferences', { preferences?: PushPreferences }>>;
  pushToken: None<
    Reads<'GET /api/admin/staff-app/push/token', { registered?: boolean; canReceive?: boolean; serverConfigured?: boolean }>
  >;
}
