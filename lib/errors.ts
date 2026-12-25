/**
 * One place that turns a failed request into something staff can read.
 *
 * The server answers with `{ error, code }`: `code` is stable, `error` is a
 * German sentence that can be shown as it is and is often more exact than
 * the default of its code ("Tisch nicht gefunden"). The list of codes is
 * `.full-pass/reports/admin-api-error-codes.md`.
 *
 * So the order is: the codes this app has a sentence of its own for
 * (`OWN_SENTENCE`: where the app knows more than the server, or has to say
 * what to do next on this device), then the server's sentence, then the
 * default of the code (`CODES`), then the HTTP status.
 */
import { refusedMessage } from './permissions';

export type ErrorKind =
  | 'offline'
  | 'timeout'
  | 'unauthorized'
  | 'locked'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'validation'
  | 'rate_limited'
  | 'server'
  | 'unknown';

export class ApiError extends Error {
  kind: ErrorKind;
  status: number;
  /** Machine code from the server (`code` in the body), when it sent one. */
  code: string | null;
  /** True when the server rejected the request because this device is locked. */
  locked: boolean;
  /** Field errors of a 400 "Validation failed" answer, keyed by field. */
  fields: Record<string, string> | null;
  /** The answer of the server, for the few codes that carry more than a sentence. */
  body: Record<string, unknown> | null;
  /** What the runtime said about a failed request, for the diagnostics log. Never shown as the message. */
  detail: string | null;

  constructor(
    kind: ErrorKind,
    message: string,
    opts: {
      status?: number;
      code?: string | null;
      locked?: boolean;
      fields?: Record<string, string> | null;
      body?: Record<string, unknown> | null;
      detail?: string | null;
    } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = opts.status ?? 0;
    this.code = opts.code ?? null;
    this.locked = opts.locked ?? false;
    this.fields = opts.fields ?? null;
    this.body = opts.body ?? null;
    this.detail = opts.detail ?? null;
  }

  /** No answer from the server at all (no network, server down, timeout). */
  get isConnectionProblem() {
    return this.kind === 'offline' || this.kind === 'timeout';
  }
}

export const MESSAGES = {
  offline: 'Keine Verbindung zum Server. Bitte prüfen Sie das WLAN.',
  timeout: 'Der Server antwortet nicht. Bitte versuchen Sie es erneut.',
  unauthorized: 'Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an.',
  locked: 'Dieses Gerät wurde gesperrt. Bitte wenden Sie sich an Ihre Restaurantleitung.',
  forbidden: 'Dafür fehlt Ihnen die Berechtigung.',
  not_found: 'Der Eintrag wurde nicht gefunden. Möglicherweise wurde er inzwischen gelöscht.',
  conflict: 'Die Änderung passt nicht mehr zum aktuellen Stand. Bitte laden Sie neu.',
  validation: 'Bitte prüfen Sie Ihre Eingaben.',
  rate_limited: 'Zu viele Anfragen. Bitte warten Sie einen Moment.',
  server: 'Der Server meldet einen Fehler. Bitte versuchen Sie es gleich noch einmal.',
  unknown: 'Das hat nicht funktioniert. Bitte versuchen Sie es erneut.',
  /** Shown on the login screen after the server ended the session. */
  sessionEnded:
    'Die Sitzung dieses Geräts wurde beendet oder ist abgelaufen. Bitte melden Sie sich mit einem neuen QR-Code aus Platzeo im Browser an.',
  sessionExpired:
    'Die Sitzung dieses Geräts ist abgelaufen. Bitte melden Sie sich mit einem neuen QR-Code aus Platzeo im Browser an.',
  sessionSignedOut:
    'Dieses Gerät wurde abgemeldet. Bitte melden Sie sich mit einem neuen QR-Code aus Platzeo im Browser an.',
  sessionRemovedFromTeam:
    'Die Person, für die dieses Gerät angemeldet war, gehört nicht mehr zum Team des Restaurants. Bitte melden Sie das Gerät mit einem neuen QR-Code an.',
  /** A write that never left the device. */
  writeOffline: 'Nicht gespeichert: keine Verbindung zum Server. Bitte versuchen Sie es erneut, sobald die Verbindung steht.',
  /** A write that timed out may or may not have reached the server. */
  writeUncertain:
    'Der Server hat nicht geantwortet. Bitte prüfen Sie, ob die Änderung gespeichert wurde, bevor Sie es erneut versuchen.',
  loginCodeSpent:
    'Dieser Code ist abgelaufen oder wurde bereits verwendet. Bitte scannen Sie einen neuen QR-Code.',
  loginTimeout:
    'Der Server hat nicht rechtzeitig geantwortet. Bitte versuchen Sie es erneut. Falls der Code dann nicht mehr gilt, scannen Sie bitte einen neuen QR-Code.',
} as const;

/**
 * Codes for which the app's sentence wins over the server's: it names what
 * to do on this device, which the server's general sentence cannot.
 */
const OWN_SENTENCE: Record<string, string> = {
  UNAUTHENTICATED: MESSAGES.unauthorized,
  DEVICE_LOCKED: MESSAGES.locked,
  LOGIN_CODE_INVALID: MESSAGES.loginCodeSpent,
  NOT_A_MEMBER: MESSAGES.sessionRemovedFromTeam,
  NOT_FOUND: MESSAGES.not_found,
  RATE_LIMITED: MESSAGES.rate_limited,
  // The server's sentences name buttons of the web admin.
  OFFER_WAITS_FOR_GUEST:
    'Dieser Tisch ist einem Gast von der Warteliste angeboten und wartet auf dessen Antwort. Hat der Gast telefonisch zugesagt, öffnen Sie die Reservierung und nehmen Sie den Tisch für ihn an.',
  RESERVATION_AWAITS_PAYMENT:
    'Der Gast bezahlt gerade. Bis dahin können Sie diese Reservierung nur absagen.',
  GUEST_IS_PAYING: 'Der Gast bezahlt noch. Bis dahin können Sie nur absagen.',
  BOOKING_HAS_PAYMENT: 'Der Gast hat bezahlt. Bitte sagen Sie ab, dann ist auch das Geld geklärt.',
  CHANGE_REQUEST_NO_TABLE:
    'Zu dieser Zeit ist kein passender Tisch frei. Wenn Sie den Gast trotzdem unterbringen, ändern Sie die Reservierung selbst.',
  NO_RESTAURANT: 'Diesem Gerät ist kein Restaurant mehr zugeordnet. Bitte melden Sie sich neu an.',
  BILLING_PAUSED:
    'Das Abonnement des Restaurants ist pausiert. Neue Reservierungen und Walk-ins können erst wieder eingetragen werden, wenn ein Tarif aktiv ist. Bestehende Reservierungen bleiben bearbeitbar.',
  INTERNAL_ERROR: MESSAGES.server,
  INVALID_JSON: MESSAGES.unknown,
  INVALID_PATH: MESSAGES.unknown,
  MISSING_PARAMETER: MESSAGES.unknown,
  INVALID_PARAMETER: MESSAGES.unknown,
  STREAM_UNAVAILABLE: MESSAGES.server,
  TOO_MANY_STREAMS: MESSAGES.rate_limited,
};

/**
 * Every code a route the app calls can answer with, and the sentence shown
 * when the server sent none. Codes of routes the app never calls (team,
 * roles, webhooks, analytics, platform, uploads) are not listed: they fall
 * through to the server's sentence like any code that is added later.
 */
const CODES: Record<string, { kind: ErrorKind; message: string }> = {
  // Permission layer and tenant gate
  UNAUTHENTICATED: { kind: 'unauthorized', message: MESSAGES.unauthorized },
  FORBIDDEN: { kind: 'forbidden', message: MESSAGES.forbidden },
  NO_RESTAURANT: { kind: 'forbidden', message: OWN_SENTENCE.NO_RESTAURANT },
  TENANT_LOCKED: {
    kind: 'forbidden',
    message: 'Dieses Restaurant ist gesperrt. Bitte wenden Sie sich an den Platzeo-Support.',
  },
  RESTAURANT_ARCHIVED: {
    kind: 'forbidden',
    message: 'Dieses Restaurant ist archiviert. Neue Einträge sind nicht mehr möglich.',
  },
  BILLING_PAUSED: { kind: 'forbidden', message: OWN_SENTENCE.BILLING_PAUSED },
  LOYALTY_ADDON_REQUIRED: { kind: 'forbidden', message: 'Das Treueprogramm ist für dieses Restaurant nicht gebucht.' },
  NOT_FOUND: { kind: 'not_found', message: MESSAGES.not_found },
  // Any route
  INVALID_JSON: { kind: 'validation', message: MESSAGES.unknown },
  INVALID_PATH: { kind: 'validation', message: MESSAGES.unknown },
  VALIDATION_FAILED: { kind: 'validation', message: MESSAGES.validation },
  MISSING_PARAMETER: { kind: 'validation', message: MESSAGES.unknown },
  INVALID_PARAMETER: { kind: 'validation', message: MESSAGES.unknown },
  NO_CHANGES: { kind: 'validation', message: 'Es wurde nichts geändert.' },
  RATE_LIMITED: { kind: 'rate_limited', message: MESSAGES.rate_limited },
  MAIL_FAILED: {
    kind: 'server',
    message: 'Die E-Mail konnte nicht gesendet werden. Bitte versuchen Sie es später erneut.',
  },
  INTERNAL_ERROR: { kind: 'server', message: MESSAGES.server },
  // Login and session
  DEVICE_LOCKED: { kind: 'locked', message: MESSAGES.locked },
  LOGIN_CODE_INVALID: { kind: 'unauthorized', message: MESSAGES.loginCodeSpent },
  NOT_A_MEMBER: { kind: 'forbidden', message: MESSAGES.sessionRemovedFromTeam },
  // Reservations and tables
  INVALID_TABLE: { kind: 'validation', message: 'Dieser Tisch kann nicht gewählt werden.' },
  TABLE_NOT_AVAILABLE: { kind: 'conflict', message: 'Dieser Tisch ist zu dieser Zeit nicht frei.' },
  TABLE_OCCUPIED: {
    kind: 'conflict',
    message: 'An diesem Tisch sitzt noch eine Gruppe. Die Reservierung muss zuerst abgeschlossen werden.',
  },
  RESERVATION_CHANGED: { kind: 'conflict', message: 'Diese Reservierung wurde inzwischen geändert.' },
  RESERVATION_AWAITS_PAYMENT: {
    kind: 'conflict',
    message: 'Der Gast bezahlt gerade. Bis dahin können Sie diese Reservierung nur absagen.',
  },
  OFFER_WAITS_FOR_GUEST: { kind: 'conflict', message: 'Dieser Tisch ist einem Gast von der Warteliste angeboten.' },
  OFFER_EXPIRED: {
    kind: 'conflict',
    message: 'Die Zeit zum Annehmen ist abgelaufen. Der Gast steht wieder auf der Warteliste.',
  },
  WAITLIST_NO_TABLE: { kind: 'conflict', message: 'Inzwischen ist in dieser Zeit kein Tisch mehr frei.' },
  WAITLIST_PICK_TABLES: {
    kind: 'conflict',
    message: 'Es sind genug Plätze frei, aber kein Tisch, der für diese Gruppe passt. Bitte wählen Sie die Tische aus.',
  },
  WAITLIST_NO_QUOTA: { kind: 'conflict', message: 'Der Tarif lässt gerade keine weitere Online-Reservierung zu.' },
  CHANGE_REQUEST_GONE: {
    kind: 'conflict',
    message: 'Der Gast hat diese Änderung zurückgenommen, oder sie ist schon beantwortet.',
  },
  CHANGE_REQUEST_PAST: { kind: 'conflict', message: 'Die Zeit, die der Gast sich gewünscht hat, ist schon vorbei.' },
  CHANGE_REQUEST_NO_TABLE: { kind: 'conflict', message: 'Zu dieser Zeit ist kein passender Tisch frei.' },
  GUEST_IS_PAYING: { kind: 'conflict', message: 'Der Gast bezahlt noch. Bis dahin können Sie nur absagen.' },
  BOOKING_HAS_PAYMENT: {
    kind: 'conflict',
    message: 'Der Gast hat bezahlt. Bitte sagen Sie ab, dann ist auch das Geld geklärt.',
  },
  INVALID_STATUS_CHANGE: {
    kind: 'conflict',
    message: 'Dieser Schritt ist beim jetzigen Status der Reservierung nicht möglich. Bitte laden Sie neu.',
  },
  // Guests and loyalty
  EMAIL_TAKEN: { kind: 'conflict', message: 'Diese E-Mail-Adresse gehört bereits zu einem anderen Gast.' },
  GUEST_HAS_NO_EMAIL: { kind: 'validation', message: 'Für diesen Gast ist keine E-Mail-Adresse gespeichert.' },
  CARD_EXPIRED: { kind: 'conflict', message: 'Diese Treuekarte ist abgelaufen.' },
  // Activities and events
  RESOURCE_FULL: { kind: 'conflict', message: 'In dieser Zeit ist die Aktivität schon ausgebucht.' },
  RESOURCE_INACTIVE: {
    kind: 'conflict',
    message: 'Diese Aktivität ist deaktiviert und kann nicht gebucht werden.',
  },
  EVENT_FULL: { kind: 'conflict', message: 'So viele Plätze sind bei dieser Veranstaltung nicht mehr frei.' },
  // Event stream
  STREAM_UNAVAILABLE: { kind: 'server', message: MESSAGES.server },
  TOO_MANY_STREAMS: { kind: 'rate_limited', message: MESSAGES.rate_limited },
};

/**
 * Why the session route says a session is over (`reason` of its 401), as
 * the sentence for the login screen.
 */
export function sessionEndMessage(reason: unknown): string {
  switch (reason) {
    case 'expired':
      return MESSAGES.sessionExpired;
    case 'signed_out':
      return MESSAGES.sessionSignedOut;
    case 'removed_from_team':
      return MESSAGES.sessionRemovedFromTeam;
    default:
      return MESSAGES.sessionEnded;
  }
}

// Words that give an English sentence away. The admin API answers in German;
// a sentence from somewhere else (a gateway, a framework error page) is not
// shown and the code or the status decides instead.
const ENGLISH_HINT =
  /\b(the|is|are|not|required|invalid|failed|found|must|too|already|cannot|can't|unauthorized|forbidden|expired|error|missing|query|parameter|parameters|please|try|later|unknown|denied)\b/i;

function looksGerman(sentence: string) {
  if (/^HTTP \d+$/.test(sentence)) return false;
  return !ENGLISH_HINT.test(sentence);
}

function kindForStatus(status: number): ErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 400 || status === 422) return 'validation';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'server';
  return 'unknown';
}

/** Build the error for an HTTP answer that is not 2xx. */
export function errorFromResponse(status: number, body: unknown): ApiError {
  const data = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const serverSentence = typeof data.error === 'string' ? data.error.trim() : '';
  const code = typeof data.code === 'string' ? data.code : null;
  // A locked device: the session route keeps `locked: true`, every route
  // sends the code (403, or 409 on the login exchange).
  const locked =
    code === 'DEVICE_LOCKED' || (status === 403 && (data.locked === true || data.revoked === true));

  const known = code ? CODES[code] : undefined;
  let kind: ErrorKind = locked ? 'locked' : (known?.kind ?? kindForStatus(status));
  let message: string | undefined;
  const fromServer = serverSentence && status < 500 && looksGerman(serverSentence) ? serverSentence : undefined;

  if (locked) message = MESSAGES.locked;
  // A missing permission: say which one, when the server names it.
  if (!message && code === 'FORBIDDEN') message = refusedMessage(data.permission) ?? undefined;
  if (!message && code) message = OWN_SENTENCE[code];
  // The server's sentence is the most exact one: it names the table, the
  // field, or what an archived restaurant can still do.
  if (!message) message = fromServer;
  if (!message) message = known?.message;
  if (!message) message = MESSAGES[kind];
  if (message === MESSAGES.locked) kind = 'locked';

  let fields: Record<string, string> | null = null;
  if (data.errors && typeof data.errors === 'object') {
    fields = {};
    for (const [key, value] of Object.entries(data.errors as Record<string, unknown>)) {
      const first = Array.isArray(value) ? value[0] : value;
      if (typeof first === 'string') fields[key] = first;
    }
  }

  return new ApiError(kind, message, { status, code, locked, fields, body: data });
}

/** Build the error for a request that got no HTTP answer. */
export function errorFromFailure(cause: unknown, timedOut: boolean): ApiError {
  const name = (cause as { name?: string } | null)?.name;
  const raw = (cause as { message?: string } | null)?.message;
  const detail = [name, raw].filter(Boolean).join(': ') || null;
  if (timedOut) return new ApiError('timeout', MESSAGES.timeout, { detail: 'no answer within the time limit' });
  // Aborted without our timer: something else cancelled the request.
  if (name === 'AbortError') return new ApiError('timeout', MESSAGES.timeout, { detail });
  return new ApiError('offline', MESSAGES.offline, { detail });
}

/**
 * The sentence to show for anything that was thrown. Never returns a raw
 * runtime message such as "Aborted" or "Network request failed".
 */
export function messageFor(err: unknown, fallback: string = MESSAGES.unknown): string {
  if (err instanceof ApiError) return err.message;
  const name = (err as { name?: string } | null)?.name;
  if (name === 'AbortError') return MESSAGES.timeout;
  const raw = (err as { message?: string } | null)?.message ?? '';
  if (/network request failed|failed to fetch|aborted/i.test(raw)) return MESSAGES.offline;
  if (name === 'DeviceLockedError') return MESSAGES.locked;
  return fallback;
}
