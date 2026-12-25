import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { CalendarDays, Plus, Printer, SearchX } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { UpcomingList } from '../../components/dashboard/upcoming-list';
import { ReservationDetailSheet } from '../../components/reservations/reservation-detail-sheet';
import { DayFact } from '../../components/reservations/day-fact';
import { WaitlistDay } from '../../components/reservations/waitlist-day';
import { NewReservationModal } from '../../components/reservations/new-reservation-modal';
import { Button } from '../../components/ui/button';
import { FilterTabs } from '../../components/ui/filter-tabs';
import { IconButton } from '../../components/ui/icon-button';
import { Screen, ScreenScroll, useContentInsets } from '../../components/ui/screen';
import { SearchBox } from '../../components/ui/search-box';
import { ErrorState, NoAccessState } from '../../components/ui/states';
import { TwoPane } from '../../components/ui/two-pane';
import { api, realEmail, statusLabel, UpcomingReservation } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { addDays, formatDateFull, todayISO } from '../../lib/dates';
import { peekPendingReservation, setPendingReservation, useAppEvent } from '../../lib/events';
import { useLayout } from '../../lib/layout';
import { PERMISSION } from '../../lib/permissions';
import { printReservationList } from '../../lib/print';
import { useReservationActions } from '../../lib/reservation-actions';
import { needsAnswer } from '../../lib/reservation-state';
import { loadToday } from '../../lib/day-cache';
import { useTabBack } from '../../lib/back';
import { messageFor } from '../../lib/errors';
import { toast } from '../../lib/toast';
import { useQuery } from '../../lib/use-query';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';

type Scope = 'today' | 'upcoming' | 'yesterday';
type StatusFilter =
  | 'all'
  | 'pending'
  | 'confirmed'
  | 'seated'
  | 'completed'
  | 'cancelled'
  | 'no_show';

const STATUSES: StatusFilter[] = ['all', 'pending', 'confirmed', 'seated', 'completed', 'cancelled', 'no_show'];

const SCOPES: { value: Scope; label: string }[] = [
  { value: 'today', label: 'Heute' },
  { value: 'upcoming', label: 'Demnächst' },
  { value: 'yesterday', label: 'Gestern' },
];

const SCOPE_TITLE: Record<Scope, string> = {
  today: 'Reservierungen heute',
  upcoming: 'Anstehende Reservierungen',
  yesterday: 'Reservierungen gestern',
};

/** Rows per request of "Demnächst"; the server hands out at most 50. */
const PAGE = 50;

interface ListData {
  rows: UpcomingReservation[];
  /**
   * "Demnächst": how many rows the list has on the server. Undefined for
   * the day lists, which are complete, and for an older server.
   */
  total?: number;
  /** "Demnächst": every request that waits for an answer, whatever page it is on. */
  open?: UpcomingReservation[];
  /** "Demnächst" from an older server: the first rows, and no way to ask for more. */
  firstRowsOnly?: boolean;
}

function matches(r: UpcomingReservation, q: string) {
  const name = `${r.guest?.firstName ?? ''} ${r.guest?.lastName ?? ''}`.toLowerCase();
  const email = realEmail(r.guest?.email)?.toLowerCase() ?? '';
  const phone = r.guest?.phone ?? '';
  const tbl = r.table?.name?.toLowerCase() ?? '';
  return name.includes(q) || email.includes(q) || phone.includes(q) || tbl.includes(q);
}

export default function ReservationsScreen() {
  const sides = useContentInsets();
  const styles = useStyles(makeStyles);
  const { compactHeight, twoPane } = useLayout();
  const { can, restaurant } = useAuth();
  const restaurantId = restaurant?.id ?? '';
  const mayRead = can(PERMISSION.reservationsRead);
  // Without this the server only hands out today's plan.
  const allDays = can(PERMISSION.reservationsReadAll);
  const mayCreate = can(PERMISSION.reservationsCreate);
  const seesContacts = can(PERMISSION.guestsRead);

  const [scopeChoice, setScope] = useState<Scope>('today');
  const scope: Scope = allDays ? scopeChoice : 'today';
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  useTabBack('start');

  // platzeo-staff://reservation/<id>: the wanted reservation waits in
  // lib/events.ts and is opened when this screen comes into view.
  // The id is only looked at here and dropped a little later: after a login
  // the router can mount this screen twice in a row, and the second
  // instance must still find it.
  const openPending = useCallback(() => {
    const id = peekPendingReservation();
    if (!id) return;
    setNewOpen(false);
    setDetailId(id);
    setTimeout(() => {
      if (peekPendingReservation() === id) setPendingReservation(null);
    }, 15_000);
  }, []);
  useFocusEffect(openPending);
  useAppEvent('open-reservation', openPending);

  // "Demnächst" is loaded page by page. A reload (a poll, a change from the
  // event stream, a write) loads as many rows as are on screen.
  const wanted = useRef(PAGE);
  const [loadingMore, setLoadingMore] = useState(false);

  const query = useQuery<ListData>(
    async () => {
      const today = todayISO();
      // "Heute" starts with the parties still seated from an earlier day.
      if (scope === 'today') return { rows: await loadToday(restaurantId) };
      if (scope === 'yesterday') return { rows: await api.reservationsByDate(addDays(today, -1)) };
      const [first, open] = await Promise.all([api.upcomingPage(PAGE, 0, true), api.openRequests()]);
      // The coming reservations do not say who wants to change a visit.
      const answers = new Map(open.map((r) => [r.id, r]));
      const known = (list: UpcomingReservation[]) => list.map((r) => answers.get(r.id) ?? r);
      if (first.total === undefined) {
        return { rows: known(first.reservations), open, firstRowsOnly: first.reservations.length >= PAGE };
      }
      const rows = known(first.reservations);
      let total = first.total;
      while (rows.length < Math.min(wanted.current, total)) {
        const next = await api.upcomingPage(PAGE, rows.length, true);
        if (!next.reservations.length) break;
        rows.push(...known(next.reservations));
        total = next.total ?? total;
      }
      return { rows, total, open };
    },
    [scope, restaurantId],
    { refreshMs: 60_000, live: ['reservation'], enabled: mayRead },
  );
  const { reload, setData } = query;
  useAppEvent('reservations-changed', reload);
  const actions = useReservationActions();
  const items = useMemo(() => query.data?.rows ?? [], [query.data]);
  const total = scope === 'upcoming' ? query.data?.total : undefined;
  const open = scope === 'upcoming' ? query.data?.open : undefined;
  const firstRowsOnly = scope === 'upcoming' && !!query.data?.firstRowsOnly;
  /** Rows of "Demnächst" that are on the server and not on screen yet. */
  const more = total !== undefined && items.length < total;

  async function loadMore() {
    if (loadingMore || total === undefined) return;
    setLoadingMore(true);
    try {
      const next = await api.upcomingPage(PAGE, items.length, true);
      wanted.current = items.length + next.reservations.length;
      setData((prev) => {
        const have = prev?.rows ?? [];
        const known = new Set(have.map((r) => r.id));
        return {
          ...prev,
          rows: [...have, ...next.reservations.filter((r) => !known.has(r.id))],
          total: next.total ?? prev?.total,
        };
      });
    } catch (err) {
      toast.error(messageFor(err, 'Die weiteren Reservierungen konnten nicht geladen werden.'));
    } finally {
      setLoadingMore(false);
    }
  }

  const q = search.trim().toLowerCase();
  const searched = useMemo(() => (q ? items.filter((r) => matches(r, q)) : items), [items, q]);
  // The open requests of "Demnächst" come from their own answer, so the
  // rows match the number even when a request is on a page not loaded yet.
  const openSearched = useMemo(
    () => (open ? (q ? open.filter((r) => matches(r, q)) : open) : null),
    [open, q],
  );

  const counts = useMemo(() => {
    const c: Record<string, number | undefined> = { all: searched.length };
    for (const r of searched) {
      if (r.status !== 'pending') c[r.status] = (c[r.status] ?? 0) + 1;
      if (needsAnswer(r)) c.pending = (c.pending ?? 0) + 1;
    }
    if (openSearched) c.pending = openSearched.length;
    if (more || firstRowsOnly) {
      // Counted in the rows on screen, these would be too low.
      for (const s of STATUSES) if (s !== 'all' && s !== 'pending') c[s] = undefined;
      c.all = q ? undefined : total;
    }
    return c;
  }, [searched, openSearched, more, firstRowsOnly, total, q]);

  const filtered = useMemo(
    () =>
      statusFilter === 'all'
        ? searched
        : statusFilter === 'pending'
          ? (openSearched ?? searched.filter(needsAnswer))
          : searched.filter((r) => r.status === statusFilter),
    [searched, openSearched, statusFilter],
  );

  // What says that the list goes on. Not under the open requests: those are
  // all there.
  const showsCut = (more || firstRowsOnly) && !(statusFilter === 'pending' && openSearched);

  const narrowed = search.trim() !== '' || statusFilter !== 'all';

  function openNew() {
    setDetailId(null);
    setNewOpen(true);
  }

  const toolbar = (
    <View style={[styles.toolbar, compactHeight ? null : sides]}>
      <SearchBox
        value={search}
        onChangeText={setSearch}
        placeholder={
          seesContacts
            ? ['Name, E-Mail, Telefon, Tisch', 'Name, Telefon, Tisch', 'Gast oder Tisch', 'Suchen']
            : ['Name oder Tisch', 'Suchen']
        }
        label="Reservierungen durchsuchen"
        testID="reservations-search"
      />
      {mayCreate ? (
        <IconButton icon={Plus} tone="primary" label="Neue Reservierung" testID="new-reservation" onPress={openNew} />
      ) : null}
    </View>
  );

  const filters = (
    <>
      {allDays ? (
        <FilterTabs<Scope> testID="scope" value={scope} onChange={setScope} options={SCOPES} flush={compactHeight} />
      ) : null}
      <FilterTabs<StatusFilter>
        testID="status"
        value={statusFilter}
        onChange={setStatusFilter}
        flush={compactHeight}
        options={STATUSES.map((s) => ({
          value: s,
          label: s === 'all' ? 'Alle' : statusLabel(s),
          count: query.status === 'ready' ? (s in counts ? counts[s] : 0) : undefined,
        }))}
      />
    </>
  );

  if (!mayRead) {
    return (
      <Screen>
        <ScreenHeader title="Reservierungen" />
        <NoAccessState what="die Reservierungen" />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader
        title="Reservierungen"
        subtitle={allDays ? undefined : `Heute, ${formatDateFull(todayISO())}`}
        action={
          query.status === 'ready' && filtered.length > 0 ? (
            <IconButton
              icon={Printer}
              label="Liste drucken"
              testID="print-reservations"
              onPress={() =>
                printReservationList({
                  title: SCOPE_TITLE[scope],
                  restaurant: restaurant?.name ?? '',
                  date: scope === 'today' ? todayISO() : scope === 'yesterday' ? addDays(todayISO(), -1) : null,
                  reservations: filtered,
                })
              }
            />
          ) : undefined
        }
      />

      <TwoPane
        placeholder={{
          icon: CalendarDays,
          title: 'Keine Reservierung gewählt',
          hint: 'Tippen Sie links auf eine Reservierung. Gast, Tisch und die möglichen Schritte erscheinen hier.',
        }}
        detail={
          <>
            <ReservationDetailSheet
              visible={!!detailId}
              reservationId={detailId}
              onClose={() => {
                // Closed by hand: a link that asked for it is done with.
                if (peekPendingReservation() === detailId) setPendingReservation(null);
                setDetailId(null);
              }}
              onChanged={reload}
            />
            <NewReservationModal visible={newOpen} onClose={() => setNewOpen(false)} onCreated={reload} />
          </>
        }
      >
        {compactHeight ? null : (
          <>
            {toolbar}
            {filters}
          </>
        )}

        <ScreenScroll refreshing={query.refreshing} onRefresh={query.refresh} testID="reservations-scroll">
          {compactHeight ? (
            <>
              {toolbar}
              {filters}
            </>
          ) : null}

          {scope === 'today' && !narrowed ? (
            <>
              <DayFact date={todayISO()} />
              <WaitlistDay date={todayISO()} />
            </>
          ) : null}

          {query.status === 'error' ? (
            <ErrorState message={query.error ?? ''} offline={query.offline} onRetry={query.refresh} />
          ) : (
            <UpcomingList
              items={filtered}
              loading={query.status === 'loading'}
              selectedId={twoPane ? detailId : null}
              swipe={{ allowed: actions.allowed, onAction: (r, status) => void actions.change(r, status) }}
              emptyIcon={narrowed ? SearchX : undefined}
              emptyText={
                narrowed
                  ? 'Keine Reservierung passt zu Ihrer Suche'
                  : scope === 'today'
                    ? 'Heute keine Reservierungen'
                    : scope === 'upcoming'
                      ? 'Keine anstehenden Reservierungen'
                      : 'Gestern gab es keine Reservierungen'
              }
              emptyHint={narrowed ? 'Ändern Sie den Suchbegriff oder den Statusfilter.' : undefined}
              emptyAction={
                narrowed ? (
                  <Button
                    variant="secondary"
                    testID="clear-filters"
                    onPress={() => {
                      setSearch('');
                      setStatusFilter('all');
                    }}
                  >
                    Filter zurücksetzen
                  </Button>
                ) : scope !== 'yesterday' && mayCreate ? (
                  <Button variant="secondary" onPress={openNew} testID="empty-new-reservation">
                    Reservierung anlegen
                  </Button>
                ) : scope === 'yesterday' ? (
                  <Button variant="secondary" onPress={() => setScope('today')} testID="empty-show-today">
                    Heute anzeigen
                  </Button>
                ) : undefined
              }
              onPressItem={(id) => {
                setNewOpen(false);
                setDetailId(id);
              }}
            />
          )}

          {query.status === 'ready' && showsCut ? (
            <View style={styles.more} testID="reservations-more">
              <Text style={styles.moreText} testID="reservations-loaded">
                {more
                  ? `${items.length} von ${total} Reservierungen geladen${
                      narrowed ? '. Suche und Filter gelten nur für die geladenen.' : ''
                    }`
                  : `Das sind die nächsten ${items.length} Reservierungen. Spätere finden Sie im Kalender.`}
              </Text>
              {more ? (
                <Button
                  variant="secondary"
                  loading={loadingMore}
                  onPress={loadMore}
                  style={{ alignSelf: 'center' }}
                  testID="reservations-load-more"
                >
                  Weitere laden
                </Button>
              ) : null}
            </View>
          ) : null}
        </ScreenScroll>
      </TwoPane>
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    toolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingTop: spacing.sm + 4,
      paddingBottom: spacing.xs,
    },
    more: {
      alignItems: 'center',
      gap: spacing.sm + 4,
      paddingTop: spacing.md,
    },
    moreText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
    },
  });
