import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LayoutDashboard } from 'lucide-react-native';
import { useAuth } from '../../lib/auth-context';
import {
  api,
  Area,
  DashboardSummary,
  guestName,
  Reservation,
  Table,
  Tag,
  UpcomingReservation,
} from '../../lib/api';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { formatDateFull, minutesUntil, todayISO } from '../../lib/dates';
import { useTabBack } from '../../lib/back';
import { useAppEvent } from '../../lib/events';
import { useLayout } from '../../lib/layout';
import { PERMISSION } from '../../lib/permissions';
import { useReservationActions } from '../../lib/reservation-actions';
import { waitsForGuest } from '../../lib/reservation-state';
import { loadToday, orNull } from '../../lib/day-cache';
import { useTableStatus } from '../../lib/table-actions';
import { tableAlerts, type TableAlert, type TableAlertKind } from '../../lib/table-alerts';
import { useQuery } from '../../lib/use-query';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { StatusRibbon } from '../../components/dashboard/status-ribbon';
import { StatsGrid } from '../../components/dashboard/stats-grid';
import { hasQuickActions, QuickActions } from '../../components/dashboard/quick-actions';
import { UpcomingList } from '../../components/dashboard/upcoming-list';
import { TableInfoSheet } from '../../components/floor-plan/table-info-sheet';
import { FilterTabs } from '../../components/ui/filter-tabs';
import { FontScaleRemount } from '../../components/ui/font-scale-remount';
import { ErrorState, NoAccessState } from '../../components/ui/states';
import { Button } from '../../components/ui/button';
import { TwoPane } from '../../components/ui/two-pane';
import { DayFact } from '../../components/reservations/day-fact';
import { ReservationDetailSheet } from '../../components/reservations/reservation-detail-sheet';
import { WalkinModal } from '../../components/reservations/walkin-modal';
import { NewReservationModal } from '../../components/reservations/new-reservation-modal';

const REFRESH_MS = 45_000;
// A reservation from an earlier day stays on the list this long after its
// time: a late guest of a shift that runs past midnight is still expected.
const PREVIOUS_DAY_GRACE_MIN = 180;

type ListMode = 'upcoming' | 'seated';

interface DashboardData {
  /** Null without a connection: the day comes from the device then (lib/day-cache.ts). */
  summary: DashboardSummary | null;
  /**
   * Today's reservations, filtered by the server, and before them the
   * parties seated on an earlier day that are still at their tables.
   */
  today: Reservation[];
  /** The next reservations, today's and later days'. */
  upcoming: UpcomingReservation[];
  /** What waits for an answer of the restaurant, from today on. Undefined without a connection. */
  openRequests: number | undefined;
  tables: Table[];
  areas: Area[];
  tags: Tag[];
}

/** What is open in the detail pane (tablet) or as a sheet (phone). */
type Detail =
  | { kind: 'reservation'; id: string }
  | { kind: 'table'; id: string }
  | { kind: 'walkin' }
  | { kind: 'new' }
  | null;

export default function DashboardScreen() {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { user, restaurant, can } = useAuth();
  const restaurantId = restaurant?.id ?? '';
  const { wide, gutter, sideTabs, twoPane } = useLayout();
  const insets = useSafeAreaInsets();

  const mayRead = can(PERMISSION.reservationsRead);
  const allDays = can(PERMISSION.reservationsReadAll);
  const seesTables = can(PERMISSION.tablesRead);
  const mayCreate = can(PERMISSION.reservationsCreate);
  const mayScan = can(PERMISSION.loyaltyScan) || can(PERMISSION.reservationsStatus);

  const query = useQuery<DashboardData>(
    async () => {
      const [todays, summary, coming, open, tables, areas, tags] = await Promise.all([
        loadToday(restaurantId),
        orNull(api.dashboard()),
        // A device that only sees today's plan gets nothing else here.
        allDays ? orNull(api.upcoming(25, true)) : Promise.resolve(null),
        // Not counted in the list above, which is cut after 25 rows.
        orNull(api.openRequests()),
        // Tables, areas and tags feed "Tische im Blick" and the table
        // sheet; Start works without them.
        seesTables ? api.tables().catch(() => [] as Table[]) : Promise.resolve([] as Table[]),
        seesTables ? api.areas().catch(() => [] as Area[]) : Promise.resolve([] as Area[]),
        seesTables ? api.tags().catch(() => [] as Tag[]) : Promise.resolve([] as Tag[]),
      ]);
      // The coming reservations do not say who wants to change a visit.
      const answers = new Map((open ?? []).map((r) => [r.id, r]));
      const upcoming = (coming ?? todays).map((r) => answers.get(r.id) ?? r);
      return { summary, today: todays, upcoming, openRequests: open?.length, tables, areas, tags };
    },
    [allDays, seesTables, restaurantId],
    { refreshMs: REFRESH_MS, live: seesTables ? ['reservation', 'table'] : ['reservation'], enabled: mayRead },
  );
  const { data, status, reload } = query;
  const loading = status === 'loading';
  const failed = status === 'error';
  useAppEvent('reservations-changed', reload);
  useAppEvent('tables-changed', reload);

  // Back on Start leaves the app; it does not walk back through the tabs.
  useTabBack('background');
  const [detail, setDetail] = useState<Detail>(null);
  const [listMode, setListMode] = useState<ListMode>('upcoming');
  const closeDetail = useCallback(() => setDetail(null), []);
  const actions = useReservationActions();

  const today = todayISO();
  const upcoming = useMemo(() => data?.upcoming ?? [], [data]);
  const todays = useMemo(() => data?.today ?? [], [data]);
  const tables = useMemo(() => data?.tables ?? [], [data]);

  // Today's numbers come from today's list, which the server filtered.
  // "Active" means everything except cancelled and no-show, like on the web
  // dashboard. A party that has been sitting since the evening before is in
  // the list and counts: it is in the house, and "N von M Gästen sind da"
  // must not have N above M.
  const { seatedCovers, expectedCovers, activeReservations } = useMemo(() => {
    let seated = 0;
    let expectedCovers = 0;
    let activeReservations = 0;
    for (const r of todays) {
      if (r.status === 'cancelled' || r.status === 'no_show') continue;
      activeReservations++;
      expectedCovers += r.partySize ?? 0;
      if (r.status === 'seated') seated += r.partySize ?? 0;
    }
    // The server's count of everybody seated, when it sends one.
    const inHouse = data?.summary?.inHouse?.covers;
    const seatedCovers = typeof inHouse === 'number' ? inHouse : seated;
    return { seatedCovers, expectedCovers: Math.max(expectedCovers, seatedCovers), activeReservations };
  }, [todays, data]);

  // The same number as on the Reservierungen tab: requests from today on.
  const pendingCount = data?.openRequests;

  const seatedList = useMemo(
    () =>
      todays
        .filter((r) => r.status === 'seated')
        .sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date))),
    [todays],
  );
  const upcomingList = useMemo(
    () =>
      upcoming
        .filter((r) => {
          if (r.status === 'seated' || r.status === 'completed') return false;
          // A today-only device gets the whole day; drop what is over.
          if (!allDays && (r.status === 'cancelled' || r.status === 'no_show')) return false;
          // The server's list can still contain earlier days shortly after
          // midnight. Keep only what a running shift may still be waiting for.
          if (r.date < today) return minutesUntil(r.date, r.time) >= -PREVIOUS_DAY_GRACE_MIN;
          return true;
        })
        .sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date))),
    [upcoming, today, allDays],
  );
  const displayList = listMode === 'seated' ? seatedList : upcomingList;

  const nextReservation = useMemo(() => {
    let best: { r: UpcomingReservation; inMinutes: number } | null = null;
    for (const r of upcoming) {
      if ((r.status !== 'confirmed' && r.status !== 'pending') || waitsForGuest(r)) continue;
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

  // "Seit 20 Min. überfällig" depends on the clock, not only on the data,
  // and with the event stream open the data is loaded far less often.
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setMinute((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const alerts = useMemo(() => tableAlerts(todays, tables), [todays, tables, minute]);

  const { setData } = query;
  const { changeStatus, working: tableWorking } = useTableStatus(
    useCallback(
      (updated: Table) =>
        setData((prev) =>
          prev
            ? { ...prev, tables: prev.tables.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)) }
            : (prev as never),
        ),
      [setData],
    ),
  );

  const selectedTable = detail?.kind === 'table' ? (tables.find((t) => t.id === detail.id) ?? null) : null;
  const selectedReservationId = detail?.kind === 'reservation' ? detail.id : null;

  const heroState = loading ? 'loading' : failed ? 'unavailable' : 'ready';

  const hero = (
    <StatusRibbon
      state={heroState}
      seatedCovers={seatedCovers}
      expectedCovers={expectedCovers}
      nextReservation={nextReservation}
    />
  );

  const quickProps = {
    onWalkin: mayCreate ? () => setDetail({ kind: 'walkin' }) : undefined,
    onNewReservation: mayCreate ? () => setDetail({ kind: 'new' }) : undefined,
    onFindGuest: can(PERMISSION.guestsRead) ? () => router.push('/(admin)/guests') : undefined,
    onScanQr: mayScan ? () => router.push('/guest-checkin') : undefined,
  };
  const showQuick = hasQuickActions(quickProps);

  const quick = showQuick ? (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Schnellzugriff</Text>
      <QuickActions compact={wide} {...quickProps} />
    </View>
  ) : null;

  if (!mayRead) {
    return (
      <View style={styles.root}>
        <ScreenHeader title={`Hallo, ${user?.firstName || 'Team'}`} subtitle={restaurant?.name} />
        <NoAccessState what="den Tagesplan" />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <FontScaleRemount>
      <ScreenHeader
        title={`Hallo, ${user?.firstName || 'Team'}`}
        subtitle={`${restaurant?.name ? `${restaurant.name} · ` : ''}${formatDateFull(today)}`}
      />

      <TwoPane
        split="main"
        placeholder={{
          icon: LayoutDashboard,
          title: 'Nichts ausgewählt',
          hint: mayCreate
            ? 'Tippen Sie auf eine Reservierung oder einen Hinweis, oder nehmen Sie einen Walk-in auf. Die Details erscheinen hier.'
            : 'Tippen Sie auf eine Reservierung oder einen Hinweis. Die Details erscheinen hier.',
        }}
        detail={
          <>
            <TableInfoSheet
              table={selectedTable}
              tables={tables}
              reservations={todays}
              areas={data?.areas ?? []}
              tags={data?.tags ?? []}
              onClose={closeDetail}
              onChangeStatus={changeStatus}
              working={tableWorking}
              onOpenReservation={(id) => setDetail({ kind: 'reservation', id })}
            />
            <ReservationDetailSheet
              visible={!!selectedReservationId}
              reservationId={selectedReservationId}
              onClose={closeDetail}
              onChanged={reload}
            />
            <WalkinModal visible={detail?.kind === 'walkin'} onClose={closeDetail} onCreated={reload} />
            <NewReservationModal visible={detail?.kind === 'new'} onClose={closeDetail} onCreated={reload} />
          </>
        }
      >
        <ScrollView
          contentContainerStyle={[
            styles.content,
            {
              paddingRight: gutter + (twoPane ? 0 : insets.right),
              paddingLeft: gutter + (sideTabs ? 0 : insets.left),
              paddingBottom: spacing.xxl + (sideTabs ? insets.bottom : 0),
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
          <DayFact date={today} />

          {wide && quick ? (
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
            freeTables={seesTables ? data?.summary?.tables?.free : undefined}
            totalTables={seesTables ? data?.summary?.tables?.total : undefined}
            showTables={seesTables}
            pending={pendingCount}
            loading={loading}
            unavailable={failed}
          />

          {status === 'ready' && (seesTables || alerts.length > 0) ? (
            <View style={styles.section} testID="table-alerts">
              <Text style={styles.sectionTitle}>Tische im Blick</Text>
              {alerts.length ? (
                <View style={styles.alertList}>
                  {alerts.map((a) => (
                    <AlertRow
                      key={a.key}
                      alert={a}
                      selected={
                        twoPane &&
                        ((detail?.kind === 'reservation' && detail.id === a.reservationId) ||
                          (detail?.kind === 'table' && detail.id === a.tableId && !a.reservationId))
                      }
                      onPress={() => {
                        if (a.reservationId) setDetail({ kind: 'reservation', id: a.reservationId });
                        else if (a.tableId) setDetail({ kind: 'table', id: a.tableId });
                      }}
                    />
                  ))}
                </View>
              ) : (
                <Text style={styles.quiet} testID="table-alerts-none">
                  Nichts Auffälliges: kein Tisch über der Zeit, kein Gast überfällig, kein Tisch gesperrt.
                </Text>
              )}
            </View>
          ) : null}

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
              <ErrorState message={query.error ?? ''} offline={query.offline} onRetry={query.refresh} />
            ) : (
              <UpcomingList
                items={displayList}
                loading={loading}
                selectedId={twoPane ? selectedReservationId : null}
                swipe={{ allowed: actions.allowed, onAction: (r, next) => void actions.change(r, next) }}
                emptyText={listMode === 'seated' ? 'Aktuell sitzt niemand' : 'Keine anstehenden Reservierungen'}
                emptyHint={
                  listMode === 'seated'
                    ? 'Gäste erscheinen hier, sobald sie an ihren Tisch gesetzt wurden.'
                    : mayCreate
                      ? 'Neue Reservierungen und Walk-ins können Sie direkt hier aufnehmen.'
                      : undefined
                }
                emptyAction={
                  !mayCreate ? (
                    listMode === 'seated' ? (
                      <Button variant="secondary" onPress={() => setListMode('upcoming')} testID="empty-show-upcoming">
                        Nächste Reservierungen zeigen
                      </Button>
                    ) : undefined
                  ) : listMode === 'seated' ? (
                    <Button variant="secondary" onPress={() => setDetail({ kind: 'walkin' })} testID="empty-walkin">
                      Walk-in aufnehmen
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      onPress={() => setDetail({ kind: 'new' })}
                      testID="empty-new-reservation"
                    >
                      Reservierung anlegen
                    </Button>
                  )
                }
                onPressItem={(id) => setDetail({ kind: 'reservation', id })}
              />
            )}
          </View>
        </ScrollView>
      </TwoPane>
      </FontScaleRemount>
    </View>
  );
}

const ALERT_WORD: Record<TableAlertKind, string> = {
  needed: 'Tisch wird gebraucht',
  overtime: 'Über der Zeit',
  late: 'Überfällig',
  blocked: 'Gesperrt',
};

function AlertRow({ alert, selected, onPress }: { alert: TableAlert; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const accent =
    alert.kind === 'blocked'
      ? colors.statusCancelled
      : alert.kind === 'needed'
        ? colors.statusPending
        : colors.error;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${ALERT_WORD[alert.kind]}: ${alert.title}. ${alert.detail}`}
      testID={`alert-${alert.key}`}
      style={({ pressed }) => [
        styles.alert,
        selected && { backgroundColor: colors.surfaceContainerHigh },
        pressed && { backgroundColor: colors.surfaceContainerLow },
      ]}
    >
      <View style={[styles.alertRibbon, { backgroundColor: accent }]} />
      <View style={styles.alertBody}>
        <Text style={[styles.alertKind, { color: accent }]}>{ALERT_WORD[alert.kind]}</Text>
        <Text style={styles.alertTitle}>{alert.title}</Text>
        <Text style={styles.alertDetail}>{alert.detail}</Text>
      </View>
    </Pressable>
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
    quiet: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurfaceVariant,
    },
    alertList: {
      gap: spacing.sm,
    },
    alert: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      overflow: 'hidden',
    },
    alertRibbon: {
      width: 4,
    },
    alertBody: {
      flex: 1,
      paddingVertical: spacing.sm + 4,
      paddingHorizontal: spacing.md,
      gap: 2,
    },
    alertKind: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.xs,
    },
    alertTitle: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    alertDetail: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      lineHeight: 18,
      color: colors.onSurfaceVariant,
    },
  });
