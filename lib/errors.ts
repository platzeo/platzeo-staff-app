/**
 * One place that turns a failed request into something staff can read.
 *
 * The server answers with `{ error, code? }`. Codes exist on the permission
 * layer only; many routes still send a bare English or German sentence. So
 * the order here is: code, then known English sentences, then a German
 * sentence from the server as it is, then the HTTP status.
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

  constructor(
    kind: ErrorKind,
    message: string,
    opts: { status?: number; code?: string | null; locked?: boolean; fields?: Record<string, string> | null } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = opts.status ?? 0;
    this.code = opts.code ?? null;
    this.locked = opts.locked ?? false;
    this.fields = opts.fields ?? null;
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
    'Die Sitzung dieses Geräts wurde beendet oder ist abgelaufen. Bitte melden Sie sich mit einem neuen QR-Code aus dem Dashboard an.',
  sessionExpired:
    'Die Sitzung dieses Geräts ist abgelaufen. Bitte melden Sie sich mit einem neuen QR-Code aus dem Dashboard an.',
  sessionSignedOut:
    'Dieses Gerät wurde abgemeldet. Bitte melden Sie sich mit einem neuen QR-Code aus dem Dashboard an.',
  sessionRemovedFromTeam:
    'Die Person, für die dieses Gerät angemeldet war, gehört nicht mehr zum Team des Restaurants. Bitte melden Sie das Gerät mit einem neuen QR-Code an.',
  /** A write that timed out may or may not have reached the server. */
  writeUncertain:
    'Der Server hat nicht geantwortet. Bitte prüfen Sie, ob die Änderung gespeichert wurde, bevor Sie es erneut versuchen.',
  loginCodeSpent:
    'Dieser Code ist abgelaufen oder wurde bereits verwendet. Bitte scannen Sie einen neuen QR-Code.',
  loginTimeout:
    'Der Server hat nicht rechtzeitig geantwortet. Bitte versuchen Sie es erneut. Falls der Code dann nicht mehr gilt, scannen Sie bitte einen neuen QR-Code.',
} as const;

const BY_CODE: Record<string, string> = {
  UNAUTHENTICATED: MESSAGES.unauthorized,
  FORBIDDEN: MESSAGES.forbidden,
  NOT_FOUND: MESSAGES.not_found,
  RATE_LIMITED: MESSAGES.rate_limited,
  NO_RESTAURANT: 'Diesem Gerät ist kein Restaurant mehr zugeordnet. Bitte melden Sie sich neu an.',
  TENANT_LOCKED: 'Dieses Restaurant ist gesperrt. Bitte wenden Sie sich an den Platzeo-Support.',
  BILLING_PAUSED:
    'Das Abonnement des Restaurants ist pausiert. Neue Reservierungen und Walk-ins können erst wieder eingetragen werden, wenn ein Tarif aktiv ist. Bestehende Reservierungen bleiben bearbeitbar.',
  LOYALTY_ADDON_REQUIRED: 'Das Treueprogramm ist für dieses Restaurant nicht gebucht.',
  DEVICE_LOCKED: MESSAGES.locked,
  RESTAURANT_ARCHIVED:
    'Dieses Restaurant ist archiviert. Neue Einträge sind nicht mehr möglich.',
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

/** English sentences the server still sends, lower-cased. */
const BY_SERVER_SENTENCE: Record<string, string> = {
  'validation failed': MESSAGES.validation,
  'invalid payload': MESSAGES.validation,
  'invalid table': 'Dieser Tisch kann nicht gewählt werden.',
  'invalid or expired token': MESSAGES.loginCodeSpent,
  'invalid token': MESSAGES.loginCodeSpent,
  'token is required': 'Bitte geben Sie einen Code ein.',
  'session expired': MESSAGES.unauthorized,
  'too many requests': MESSAGES.rate_limited,
  'rate limit exceeded. try again later.': MESSAGES.rate_limited,
  'device is locked': MESSAGES.locked,
  'device is locked. contact your manager.': MESSAGES.locked,
  'device is locked. unlock it before re-authenticating.': MESSAGES.locked,
  'device not found': 'Dieses Gerät ist dem Restaurant nicht mehr bekannt. Bitte melden Sie sich neu an.',
  'device fingerprint is required': MESSAGES.unknown,
  'device upsert failed': MESSAGES.server,
  'user not found': 'Das Konto zu diesem Code gibt es nicht mehr.',
  'no restaurant assigned': BY_CODE.NO_RESTAURANT,
  'no fields to update': 'Es wurde nichts geändert.',
  'no changes': 'Es wurde nichts geändert.',
  'guest has no email': 'Für diesen Gast ist keine E-Mail-Adresse hinterlegt.',
  unauthorized: MESSAGES.unauthorized,
  forbidden: MESSAGES.forbidden,
  'not found': MESSAGES.not_found,
  'internal server error': MESSAGES.server,
};

// Words that give an English sentence away. A German sentence from the
// server is shown as it is; an unknown English one falls back to the status.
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

  let kind = locked ? 'locked' : kindForStatus(status);
  let message: string | undefined;

  if (locked) message = MESSAGES.locked;
  // A missing permission: say which one, when the server names it.
  if (!message && code === 'FORBIDDEN') message = refusedMessage(data.permission) ?? undefined;
  // Refused because the restaurant is archived: the server's sentence says
  // what exactly cannot be done any more, so it goes first.
  if (!message && code === 'RESTAURANT_ARCHIVED' && serverSentence && looksGerman(serverSentence)) {
    message = serverSentence;
  }
  if (!message && code) message = BY_CODE[code];
  if (!message && serverSentence) message = BY_SERVER_SENTENCE[serverSentence.toLowerCase()];
  if (!message && serverSentence && status < 500 && looksGerman(serverSentence)) {
    message = serverSentence;
  }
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

  return new ApiError(kind, message, { status, code, locked, fields });
}

/** Build the error for a request that got no HTTP answer. */
export function errorFromFailure(cause: unknown, timedOut: boolean): ApiError {
  if (timedOut) return new ApiError('timeout', MESSAGES.timeout);
  const name = (cause as { name?: string } | null)?.name;
  if (name === 'AbortError') return new ApiError('timeout', MESSAGES.timeout);
  return new ApiError('offline', MESSAGES.offline);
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
