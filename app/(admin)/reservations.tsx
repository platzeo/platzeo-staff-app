import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Plus, SearchX } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { UpcomingList } from '../../components/dashboard/upcoming-list';
import { ReservationDetailSheet } from '../../components/reservations/reservation-detail-sheet';
import { NewReservationModal } from '../../components/reservations/new-reservation-modal';
import { Button } from '../../components/ui/button';
import { FilterTabs } from '../../components/ui/filter-tabs';
import { IconButton } from '../../components/ui/icon-button';
import { Screen, ScreenScroll, useContentInsets } from '../../components/ui/screen';
import { SearchBox } from '../../components/ui/search-box';
import { ErrorState } from '../../components/ui/states';
import { api, statusLabel, UpcomingReservation } from '../../lib/api';
import { addDays, todayISO } from '../../lib/dates';
import { useLayout } from '../../lib/layout';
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

export default function ReservationsScreen() {
  const sides = useContentInsets();
  const { compactHeight } = useLayout();
  const [scope, setScope] = useState<Scope>('today');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  const query = useQuery<UpcomingReservation[]>(
    () => {
      const today = todayISO();
      if (scope === 'today') return api.reservationsByDate(today);
      if (scope === 'upcoming') return api.upcoming(50, true);
      return api.reservationsByDate(addDays(today, -1));
    },
    [scope],
    { refreshMs: 60_000 },
  );
  const items = useMemo(() => query.data ?? [], [query.data]);

  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((r) => {
      const name = `${r.guest?.firstName ?? ''} ${r.guest?.lastName ?? ''}`.toLowerCase();
      const email = r.guest?.email?.toLowerCase() ?? '';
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

  const toolbar = (
    <View style={[styles.toolbar, compactHeight ? null : sides]}>
      <SearchBox
        value={search}
        onChangeText={setSearch}
        placeholder="Name, E-Mail, Telefon, Tisch"
        label="Reservierungen durchsuchen"
        testID="reservations-search"
      />
      <IconButton
        icon={Plus}
        tone="primary"
        label="Neue Reservierung"
        testID="new-reservation"
        onPress={() => setNewOpen(true)}
      />
    </View>
  );

  const filters = (
    <>
      <FilterTabs<Scope>
        testID="scope"
        value={scope}
        onChange={setScope}
        options={SCOPES}
        flush={compactHeight}
      />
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

  return (
    <Screen>
      <ScreenHeader title="Reservierungen" />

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
              ) : scope !== 'yesterday' ? (
                <Button variant="secondary" onPress={() => setNewOpen(true)} testID="empty-new-reservation">
                  Reservierung anlegen
                </Button>
              ) : undefined
            }
            onPressItem={setDetailId}
          />
        )}
      </ScreenScroll>

      <ReservationDetailSheet
        visible={!!detailId}
        reservationId={detailId}
        onClose={() => setDetailId(null)}
        onChanged={query.reload}
      />
      <NewReservationModal
        visible={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={query.reload}
      />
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
