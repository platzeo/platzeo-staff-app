# Staff App - TODO

Tracking what's still missing. Organized by priority.

---

## P0 - Core shift workflow (blockers for real use)

### Dashboard / Start screen

- [x] **Walk-in modal** — `components/reservations/walkin-modal.tsx`.
- [x] **New Reservation modal** — `components/reservations/new-reservation-modal.tsx`.
- [x] **Reservation detail sheet** — `components/reservations/reservation-detail-sheet.tsx` (confirm / cancel / seat / no-show / reassign).
- [x] **Guest check-in QR scan** — `app/guest-checkin.tsx`.
- [x] **Live "next reservation" filter** — dashboard uses `api.upcoming(25, true)` with `includeToday=true`.
- [ ] **Table alerts section** — overtime / awaiting-bill / flagged tables. Section `F` in plan, not yet built.
- [x] **Auto-refresh** — dashboard polls every 45s (`REFRESH_MS`).

### Reservations tab

- [x] Real list with today/upcoming/past tabs, search, status filters.
- [x] Tap row → opens `ReservationDetailSheet`.
- [ ] Swipe actions: confirm / cancel / seat.

### Tables tab

- [x] List view grouped by area with status pills + colour ribbons.
- [x] Tap table → `TableInfoSheet` with status actions.
- [x] Floor-plan view (read-only) — `app/(admin)/tables-plan.tsx` with new polyline / door / area-shape / label rendering and area-tab filter.
- [ ] Drag-to-reassign (post-MVP).

### Calendar tab

- [x] Month view with reservation counts (heatmap), source `/api/admin/reservations/summary`.
- [x] Tap day → that day's list.

### Guests screen (reachable from More)

- [x] List with search across first/last name, e-mail, phone.
- [x] Tap guest → profile sheet with reservation history, notes, no-show count.

### Settings screen (reachable from More)

- [x] Account / restaurant / device / session / app / server info — `app/(admin)/settings.tsx`.

### Aktivitäten (Resources) screen (reachable from More)

- [x] Bookings list with today/upcoming/past + status filters — tap row changes status, long-press deletes.
- [x] Resources read-only browse with pricing / duration / online-bookable badges.
- [ ] Create / edit resources from mobile (admin task — done in web).
- [ ] Walk-in resource booking flow (analogous to walk-in reservation).

---

## P1 - Polish & UX

- [ ] **Empty states** with action CTAs on each screen.
- [ ] **Error toasts** — standardize feedback (currently inline red boxes).
- [ ] **Offline banner** — show when last fetch failed, allow retry.
- [ ] **Loading skeletons** instead of "-" placeholders in `StatsGrid` / `StatusRibbon`.
- [ ] **Haptic feedback** on quick actions and tab switches (`expo-haptics`).
- [ ] **Settings: editable preferences** — notifications, theme, language, dev API base URL override.
- [ ] **Theme variants** — multi-tenant primary colour override (design system supports it via `--color-primary`).
- [ ] **Status bar tint** on scan screen (currently light content on dark overlay — verify).
- [ ] **Tab bar badge** on Reservierungen for pending count.
- [x] **Deep linking (login)** — `platzeo-staff://login?token=<hex64>` opens `app/login.tsx`, which reads `token` via `useLocalSearchParams()` and runs the QR exchange automatically.
- [ ] **Deep linking (reservation)** — `platzeo-staff://reservation/:id` to jump straight to detail.

---

## P2 - Infrastructure

- [x] **Session handling** — no refresh token; the QR exchange issues a 365-day bearer that is re-validated against `GET /api/admin/staff-app/session` on cold start and whenever the app returns to the foreground (throttled to once a minute, `lib/auth-context.tsx`). Only a 401 (or 403 + `locked: true`) clears the stored session; 5xx/429/network errors fall back to the cached session, which is refused after 24h without server contact (`MAX_OFFLINE_MS` in `lib/auth.ts`). Any API call that gets 401/locked wipes the session and notifies the `AuthProvider` via `setSessionLostHandler` so the route guards redirect to `/login`. There is no automatic renewal: after 365 days staff re-scan a QR code.
- [ ] **Android package id** — `app.json` / `build.gradle` still use `com.anonymous.platzeostaff`. Changing it means a new app identity on the device (already-installed APKs would not update in place and the release keystore/upload pairing would need to be redone), so it stays as-is until we deliberately migrate with a fresh install on all tablets.
- [ ] **Push notifications** — new reservation, cancellation, guest arrival (requires `expo-notifications` + server hooks).
- [ ] **Realtime updates** — SSE or WebSocket for shift-time changes instead of polling.
- [ ] **API error mapping** — translate server error codes to German user-facing messages centrally.
- [ ] **Retry + timeout** on all `api.ts` requests (currently unbounded except `auth.ts`).
- [ ] **Analytics / telemetry** — track which quick actions staff actually use.
- [ ] **CI / EAS build** config for iOS and Android distribution.
- [ ] **Type-safe API client generation** from web's route handlers (currently manual types in `lib/api.ts`).

---

## P3 - Nice to have

- [ ] **Tablet layout** — two-pane view on iPad / large tablets (list + detail side-by-side). Dashboard already has a `isTablet` split; extend to other screens.
- [ ] **Dark mode** — design system defines `inverse_surface`; would need a full second palette.
- [ ] **Print receipts / QR codes** via `expo-print`.
- [ ] **Voice notes on guest profiles** (accessibility + speed).
- [ ] **Shift handover summary** — end-of-shift digest screen.
- [ ] **Floor-plan fit-to-content / pan + zoom** — currently maps world units 0–100 to canvas; new editor allows out-of-range coords. Would need pan/zoom to support fully.

---

## Known technical debt

- `UpcomingList` in `dashboard.tsx` filters today client-side — move to server.
- `StubScreen` is no longer referenced by any screen — safe to delete.
- Old unused `sidebar.tsx` still exists — remove once we're sure we won't revive it.
