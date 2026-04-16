# Staff App - TODO

Tracking what's still missing. Organized by priority.

---

## P0 - Core shift workflow (blockers for real use)

### Dashboard / Start screen

- [ ] **Walk-in modal** - wire `QuickActions` → opens a sheet to create a walk-in reservation (guest name, party size, table). Web equivalent: `components/admin/walkin-modal.tsx`.
- [ ] **New Reservation modal** - wire `QuickActions` → opens create-reservation flow (date/time/party/guest). Web equivalent: `components/admin/new-reservation-modal.tsx`.
- [ ] **Reservation detail sheet** - tapping a row in `UpcomingList` should open a detail view (confirm, cancel, seat, no-show, reassign table). Web equivalent: `components/admin/reservation-detail.tsx`.
- [ ] **Guest check-in QR scan** - `QuickActions` "QR scannen" → camera screen for scanning guest-facing check-in codes (distinct from staff login scan).
- [ ] **Live "next reservation" filter** - server-side endpoint to return only today's upcoming rows (`/api/admin/reservations/upcoming` currently returns `date > today`, so today's are excluded). Add `?includeToday=true` or new endpoint.
- [ ] **Table alerts section** - render conditional alerts when tables are overtime / awaiting bill / flagged (section `F` in plan, not yet built).
- [ ] **Auto-refresh** - dashboard refetches every 30–60s during a shift. Currently only pull-to-refresh.

### Reservations tab

- [ ] Replace stub with real list: filter by today / upcoming / past, search, status filters.
- [ ] Tap row → opens same detail sheet as dashboard.
- [ ] Swipe actions: confirm / cancel / seat.

### Tables tab

- [ ] Replace stub with floor-plan grid or list view showing table status (free / reserved / occupied / maintenance) with color-coded status ribbons.
- [ ] Tap table → details + actions (seat guest, mark free, mark maintenance).
- [ ] Drag-to-reassign (nice-to-have, post-MVP).

### Calendar tab

- [ ] Replace stub with month view showing reservation counts per day (heatmap) - data source `/api/admin/reservations/summary?year=&month=`.
- [ ] Tap day → show that day's reservation list.

### Guests screen (reachable from More)

- [ ] List with search (first name, last name, phone, email).
- [ ] Tap guest → profile with reservation history, notes, tags.

---

## P1 - Polish & UX

- [ ] **Empty states** with action CTAs on each screen.
- [ ] **Error toasts** - standardize error feedback (currently an inline red box on dashboard only).
- [ ] **Offline banner** - show when last fetch failed, allow retry.
- [ ] **Loading skeletons** instead of "-" placeholders in `StatsGrid` / `StatusRibbon`.
- [ ] **Haptic feedback** on quick actions and tab switches (`expo-haptics`).
- [ ] **Settings screen** - notifications, theme, language, API base URL (dev-only).
- [ ] **Theme variants** - multi-tenant primary color override (design system supports it via `--color-primary`).
- [ ] **Status bar tint** on scan screen (currently light content on dark overlay - verify).
- [ ] **Tab bar badge** on Reservierungen for pending count.
- [ ] **Deep linking** - `platzeo-staff://reservation/:id` to jump straight to detail.

---

## P2 - Infrastructure

- [ ] **Session refresh / renewal** - current session token has no refresh logic; auto-reauth if server rejects.
- [ ] **Push notifications** - new reservation, cancellation, guest arrival (requires `expo-notifications` + server hooks).
- [ ] **Realtime updates** - SSE or WebSocket for shift-time changes instead of polling.
- [ ] **API error mapping** - translate server error codes to German user-facing messages centrally.
- [ ] **Retry + timeout** on all `api.ts` requests (currently unbounded).
- [ ] **Analytics / telemetry** - track which quick actions staff actually use.
- [ ] **CI / EAS build** config for iOS and Android distribution.
- [ ] **Type-safe API client generation** from web's route handlers (currently manual types in `lib/api.ts`).

---

## P3 - Nice to have

- [ ] **Tablet layout** - two-pane view on iPad / large tablets (list + detail side-by-side).
- [ ] **Dark mode** - design system defines `inverse_surface`; would need a full second palette.
- [ ] **Print receipts / QR codes** via `expo-print`.
- [ ] **Voice notes on guest profiles** (accessibility + speed).
- [ ] **Shift handover summary** - end-of-shift digest screen.

---

## Known technical debt

- `UpcomingList` in `dashboard.tsx` filters today client-side - move to server.
- `StatusRibbon` derives "seated" from `tables.occupied` count, not actual seated reservations - verify this is what we want vs. `reservations.seated`.
- `StubScreen` will be deleted once all four tab screens have real content.
- Old unused `sidebar.tsx` still exists - remove once we're sure we won't revive it.
