import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../lib/auth-context';
import { api, DashboardSummary, guestName, UpcomingReservation } from '../../lib/api';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { formatDateFull, minutesUntil, todayISO } from '../../lib/dates';
import { useLayout } from '../../lib/layout';
import { useQuery } from '../../lib/use-query';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { StatusRibbon } from '../../components/dashboard/status-ribbon';
import { StatsGrid } from '../../components/dashboard/stats-grid';
import { QuickActions } from '../../components/dashboard/quick-actions';
import { UpcomingList } from '../../components/dashboard/upcoming-list';
import { FilterTabs } from '../../components/ui/filter-tabs';
import { ErrorState } from '../../components/ui/states';
import { Button } from '../../components/ui/button';
import { ReservationDetailSheet } from '../../components/reservations/reservation-detail-sheet';
import { WalkinModal } from '../../components/reservations/walkin-modal';
import { NewReservationModal } from '../../components/reservations/new-reservation-modal';

const REFRESH_MS = 45_000;
// A reservation from an earlier day stays on the list this long after its
// time: a late guest of a shift that runs past midnight is still expected.
const PREVIOUS_DAY_GRACE_MIN = 180;

type ListMode = 'upcoming' | 'seated';

interface DashboardData {
  summary: DashboardSummary;
  upcoming: UpcomingReservation[];
}

export default function DashboardScreen() {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { user, restaurant } = useAuth();
  const { wide, gutter, sideTabs } = useLayout();
  const insets = useSafeAreaInsets();

  const query = useQuery<DashboardData>(
    async () => {
      const [summary, upcoming] = await Promise.all([api.dashboard(), api.upcoming(25, true)]);
      return { summary, upcoming };
    },
    [],
    { refreshMs: REFRESH_MS },
  );
  const { data, status } = query;
  const loading = status === 'loading';
  const failed = status === 'error';

  const [detailId, setDetailId] = useState<string | null>(null);
  const [walkinOpen, setWalkinOpen] = useState(false);
  const [newResOpen, setNewResOpen] = useState(false);
  const [listMode, setListMode] = useState<ListMode>('upcoming');

  const today = todayISO();
  const upcoming = useMemo(() => data?.upcoming ?? [], [data]);
  const todayUpcoming = useMemo(() => upcoming.filter((r) => r.date === today), [upcoming, today]);

  // Real metrics computed from today's reservations.
  // We treat "active today" the same as the web dashboard: everything except
  // cancelled/no_show. seatedCovers = sum of partySize for currently-seated
  // reservations; expectedCovers = sum of partySize across active rows.
  const { seatedCovers, expectedCovers, activeReservations } = useMemo(() => {
    let seatedCovers = 0;
    let expectedCovers = 0;
    let activeReservations = 0;
    for (const r of todayUpcoming) {
      if (r.status === 'cancelled' || r.status === 'no_show') continue;
      activeReservations++;
      expectedCovers += r.partySize ?? 0;
      if (r.status === 'seated') seatedCovers += r.partySize ?? 0;
    }
    return { seatedCovers, expectedCovers, activeReservations };
  }, [todayUpcoming]);

  const pendingCount = useMemo(
    () => todayUpcoming.filter((r) => r.status === 'pending').length,
    [todayUpcoming],
  );

  const seatedList = useMemo(() => upcoming.filter((r) => r.status === 'seated'), [upcoming]);
  const upcomingList = useMemo(
    () =>
      upcoming.filter((r) => {
        if (r.status === 'seated' || r.status === 'completed') return false;
        // The server's list can still contain earlier days shortly after
        // midnight. Keep only what a running shift may still be waiting for.
        if (r.date < today) return minutesUntil(r.date, r.time) >= -PREVIOUS_DAY_GRACE_MIN;
        return true;
      }),
    [upcoming, today],
  );
  const displayList = listMode === 'seated' ? seatedList : upcomingList;

  const nextReservation = useMemo(() => {
    let best: { r: UpcomingReservation; inMinutes: number } | null = null;
    for (const r of upcoming) {
      if (r.status !== 'confirmed' && r.status !== 'pending') continue;
      const inMinutes = minutesUntil(r.date, r.time);
      if (inMinutes < 0 || inMinutes > 24 * 60) continue;
      if (!best || inMinutes < best.inMinutes) best = { r, inMinutes };
    }
    if (!best) return null;
    return {
      inMinutes: best.inMinutes,
      name: guestName(best.r.guest),
      partySize: best.r.partySize,
      tableName: best.r.table?.name ?? null,
    };
  }, [upcoming]);

  const heroState = loading ? 'loading' : failed ? 'unavailable' : 'ready';

  const hero = (
    <StatusRibbon
      state={heroState}
      seatedCovers={seatedCovers}
      expectedCovers={expectedCovers}
      nextReservation={nextReservation}
    />
  );

  const quick = (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Schnellzugriff</Text>
      <QuickActions
        compact={wide}
        onWalkin={() => setWalkinOpen(true)}
        onNewReservation={() => setNewResOpen(true)}
        onScanQr={() => router.push('/guest-checkin')}
      />
    </View>
  );

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={`Hallo, ${user?.firstName || 'Team'}`}
        subtitle={`${restaurant?.name ? `${restaurant.name} · ` : ''}${formatDateFull(today)}`}
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: gutter,
            paddingRight: gutter + insets.right,
            paddingLeft: gutter + (sideTabs ? 0 : insets.left),
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={query.refreshing}
            onRefresh={query.refresh}
            tintColor={colors.accent}
            colors={[colors.accent]}
            progressBackgroundColor={colors.surfaceContainerLowest}
          />
        }
        showsVerticalScrollIndicator={false}
        testID="dashboard-scroll"
      >
        {wide ? (
          <View style={styles.topRow}>
            <View style={styles.topLeft}>{hero}</View>
            <View style={styles.topRight}>{quick}</View>
          </View>
        ) : (
          <>
            {hero}
            {quick}
          </>
        )}

        <StatsGrid
          reservations={activeReservations}
          covers={expectedCovers}
          freeTables={data?.summary?.tables?.free}
          totalTables={data?.summary?.tables?.total}
          pending={pendingCount}
          loading={loading}
          unavailable={failed}
        />

        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { flex: 1 }]}>
              {listMode === 'seated' ? 'Aktuell im Haus' : 'Nächste Reservierungen'}
            </Text>
            <FilterTabs<ListMode>
              inline
              testID="list-mode"
              value={listMode}
              onChange={setListMode}
              options={[
                { value: 'upcoming', label: 'Nächste' },
                { value: 'seated', label: 'Im Haus' },
              ]}
            />
          </View>
          {failed ? (
            <ErrorState
              message={query.error ?? ''}
              offline={query.offline}
              onRetry={query.refresh}
            />
          ) : (
            <UpcomingList
              items={displayList}
              loading={loading}
              emptyText={
                listMode === 'seated' ? 'Aktuell sitzt niemand' : 'Keine anstehenden Reservierungen'
              }
              emptyHint={
                listMode === 'seated'
                  ? 'Gäste erscheinen hier, sobald sie an ihren Tisch gesetzt wurden.'
                  : 'Neue Reservierungen und Walk-ins können Sie direkt hier aufnehmen.'
              }
              emptyAction={
                listMode === 'seated' ? (
                  <Button variant="secondary" onPress={() => setWalkinOpen(true)} testID="empty-walkin">
                    Walk-in aufnehmen
                  </Button>
                ) : (
                  <Button variant="secondary" onPress={() => setNewResOpen(true)} testID="empty-new-reservation">
                    Reservierung anlegen
                  </Button>
                )
              }
              onPressItem={(id) => setDetailId(id)}
            />
          )}
        </View>
      </ScrollView>

      <ReservationDetailSheet
        visible={!!detailId}
        reservationId={detailId}
        onClose={() => setDetailId(null)}
        onChanged={query.reload}
      />
      <WalkinModal
        visible={walkinOpen}
        onClose={() => setWalkinOpen(false)}
        onCreated={query.reload}
      />
      <NewReservationModal
        visible={newResOpen}
        onClose={() => setNewResOpen(false)}
        onCreated={query.reload}
      />
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    content: {
      paddingVertical: spacing.lg,
      paddingBottom: spacing.xxl,
      gap: spacing.lg,
    },
    section: {
      gap: spacing.sm + 4,
    },
    topRow: {
      flexDirection: 'row',
      gap: spacing.lg,
      alignItems: 'stretch',
    },
    topLeft: {
      flex: 1.2,
      justifyContent: 'center',
    },
    topRight: {
      flex: 1,
    },
    sectionTitle: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.md,
      color: colors.onSurface,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
  });
