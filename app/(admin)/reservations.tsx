import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { CalendarDays, Plus, Printer, SearchX } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { UpcomingList } from '../../components/dashboard/upcoming-list';
import { ReservationDetailSheet } from '../../components/reservations/reservation-detail-sheet';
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
import { useQuery } from '../../lib/use-query';
import { spacing } from '../../lib/theme';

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

export default function ReservationsScreen() {
  const sides = useContentInsets();
  const { compactHeight, twoPane } = useLayout();
  const { can, restaurant } = useAuth();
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

  const query = useQuery<UpcomingReservation[]>(
    () => {
      const today = todayISO();
      if (scope === 'today') return api.reservationsByDate(today);
      if (scope === 'upcoming') return api.upcoming(50, true);
      return api.reservationsByDate(addDays(today, -1));
    },
    [scope],
    { refreshMs: 60_000, live: ['reservation'], enabled: mayRead },
  );
  const { reload } = query;
  useAppEvent('reservations-changed', reload);
  const actions = useReservationActions();
  const items = useMemo(() => query.data ?? [], [query.data]);

  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((r) => {
      const name = `${r.guest?.firstName ?? ''} ${r.guest?.lastName ?? ''}`.toLowerCase();
      const email = realEmail(r.guest?.email)?.toLowerCase() ?? '';
      const phone = r.guest?.phone ?? '';
      const tbl = r.table?.name?.toLowerCase() ?? '';
      return name.includes(q) || email.includes(q) || phone.includes(q) || tbl.includes(q);
    });
  }, [items, search]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: searched.length };
    for (const r of searched) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [searched]);

  const filtered = useMemo(
    () => (statusFilter === 'all' ? searched : searched.filter((r) => r.status === statusFilter)),
    [searched, statusFilter],
  );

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
        placeholder={seesContacts ? 'Name, E-Mail, Telefon, Tisch' : 'Name oder Tisch'}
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
          count: query.status === 'ready' ? (counts[s] ?? 0) : undefined,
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
        </ScreenScroll>
      </TwoPane>
    </Screen>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.sm + 4,
    paddingBottom: spacing.xs,
  },
});
