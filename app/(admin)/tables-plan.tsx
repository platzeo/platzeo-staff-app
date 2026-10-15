import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LayoutGrid, RefreshCw } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { FloorPlanView, type PartyDrag } from '../../components/floor-plan/floor-plan-view';
import { TableInfoSheet } from '../../components/floor-plan/table-info-sheet';
import { ActivityInfoSheet } from '../../components/floor-plan/activity-info-sheet';
import { FilterTabs } from '../../components/ui/filter-tabs';
import { IconButton } from '../../components/ui/icon-button';
import { Screen, useContentInsets } from '../../components/ui/screen';
import { ErrorState, NoAccessState, Skeleton } from '../../components/ui/states';
import { TwoPane } from '../../components/ui/two-pane';
import { ReservationDetailSheet } from '../../components/reservations/reservation-detail-sheet';
import {
  api,
  Area,
  countTableStatuses,
  FloorPlanElement,
  Reservation,
  Resource,
  ResourceBooking,
  Table,
  TableStatus,
  Tag,
  tableLabel,
  tableStatusLabel,
} from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { useAppEvent } from '../../lib/events';
import { useLayout } from '../../lib/layout';
import { PERMISSION } from '../../lib/permissions';
import { useTableStatus } from '../../lib/table-actions';
import { movableParty } from '../../lib/table-party';
import { usePartyMove } from '../../lib/party-move';
import { useQuery } from '../../lib/use-query';
import { borderRadius, fonts, fontSize, spacing, tableStatusColor, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { todayISO } from '../../lib/dates';

const STATUSES: TableStatus[] = ['free', 'reserved', 'occupied', 'maintenance'];

interface PlanData {
  tables: Table[];
  elements: FloorPlanElement[];
  reservations: Reservation[];
  areas: Area[];
  activities: Resource[];
  bookings: ResourceBooking[];
  tags: Tag[];
}

export default function TablesPlanScreen() {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const sides = useContentInsets();
  const insets = useSafeAreaInsets();
  const { compactHeight, twoPane } = useLayout();
  const { can } = useAuth();
  const mayRead = can(PERMISSION.tablesRead);
  const seesActivities = can(PERMISSION.resourcesRead);
  const seesBookings = can(PERMISSION.resourceBookingsRead);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [reservationId, setReservationId] = useState<string | null>(null);
  const [activeAreaId, setActiveAreaId] = useState<string>('all');

  const query = useQuery<PlanData>(
    async () => {
      const [tables, restaurant, reservations, areas, activities, bookings, tags] = await Promise.all([
        api.tables(),
        api.restaurant(),
        // With the parties that have been sitting since an earlier day.
        api.reservationsByDate(todayISO(), { withSeated: true }),
        // The plan is useful without these four; they add detail.
        api.areas().catch(() => [] as Area[]),
        // Not asked for at all when the device may not see them.
        seesActivities ? api.resources().catch(() => [] as Resource[]) : Promise.resolve([] as Resource[]),
        seesBookings
          ? api.resourceBookings({ limit: 200 }).catch(() => [] as ResourceBooking[])
          : Promise.resolve([] as ResourceBooking[]),
        api.tags().catch(() => [] as Tag[]),
      ]);
      return {
        tables,
        elements: restaurant.floorPlanElements ?? [],
        reservations,
        areas,
        activities,
        bookings,
        tags,
      };
    },
    [seesActivities, seesBookings],
    {
      refreshMs: 10_000,
      live: seesActivities || seesBookings ? ['reservation', 'table', 'resource'] : ['reservation', 'table'],
      enabled: mayRead,
    },
  );
  const data = query.data;
  const { reload, setData } = query;
  useAppEvent('reservations-changed', reload);
  useAppEvent('tables-changed', reload);
  useAppEvent('bookings-changed', reload);
  const tables = useMemo(() => data?.tables ?? [], [data]);
  const activities = useMemo(() => data?.activities ?? [], [data]);

  const selected = useMemo(
    () => tables.find((t) => t.id === selectedId) ?? null,
    [selectedId, tables],
  );
  const selectedActivity = useMemo(
    () => activities.find((r) => r.id === selectedActivityId) ?? null,
    [selectedActivityId, activities],
  );
  const placedActivities = useMemo(
    () => activities.filter((r) => r.posX != null && r.posY != null),
    [activities],
  );

  const { changeStatus: onChangeStatus, working } = useTableStatus(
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

  // Dragging a party to another table changes the reservation's tables,
  // which "Zeit, Tisch oder Notizen ändern" needs the same right for.
  const mayMove = can(PERMISSION.reservationsUpdate);
  const { move } = usePartyMove(tables, reload);
  const reservations = data?.reservations;
  const partyDrag = useMemo<PartyDrag | undefined>(
    () =>
      mayMove
        ? {
            partyFor: (t) => movableParty(t.id, reservations ?? []),
            onDrop: move,
          }
        : undefined,
    [mayMove, reservations, move],
  );

  const counts = useMemo(() => countTableStatuses(tables), [tables]);
  const ready = query.status === 'ready';

  const areaOptions = useMemo(
    () => [{ value: 'all', label: 'Alle Bereiche' }, ...(data?.areas ?? []).map((a) => ({ value: a.id, label: a.name }))],
    [data],
  );

  if (!mayRead) {
    return (
      <Screen>
        <ScreenHeader title="Raumplan" showBack backFallback="/(admin)/dashboard" showAvatar={false} />
        <NoAccessState what="den Raumplan" />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader
        title="Raumplan"
        subtitle={
          ready
            ? `${counts.free} frei · ${counts.occupied} besetzt · ${counts.reserved} reserviert`
            : undefined
        }
        showBack
        backFallback="/(admin)/tables"
        showAvatar={false}
        action={
          <IconButton
            icon={RefreshCw}
            label="Aktualisieren"
            testID="plan-refresh"
            onPress={query.refresh}
            disabled={query.refreshing}
          />
        }
      />

      <TwoPane
        split="main"
        placeholder={{
          icon: LayoutGrid,
          title: 'Nichts ausgewählt',
          hint: 'Tippen Sie im Plan auf einen Tisch oder eine Aktivität. Die Details erscheinen hier.',
        }}
        detail={
          <>
            <TableInfoSheet
              table={selected}
              tables={tables}
              reservations={data?.reservations ?? []}
              areas={data?.areas ?? []}
              tags={data?.tags ?? []}
              onClose={() => {
                setReservationId(null);
                setSelectedId(null);
              }}
              onChangeStatus={onChangeStatus}
              working={working}
              onOpenReservation={setReservationId}
            />
            <ActivityInfoSheet
              activity={selectedActivity}
              bookings={data?.bookings ?? []}
              onClose={() => setSelectedActivityId(null)}
            />
            <ReservationDetailSheet
              visible={!!reservationId}
              reservationId={reservationId}
              onClose={() => setReservationId(null)}
              onChanged={reload}
              stacked
            />
          </>
        }
      >
      {areaOptions.length > 2 ? (
        <FilterTabs testID="plan-area" value={activeAreaId} onChange={setActiveAreaId} options={areaOptions} />
      ) : null}

      {/* What the colours mean, with the number of tables in each state. */}
      {ready && !compactHeight ? (
        <View style={[styles.legend, sides]} accessibilityRole="summary">
          {STATUSES.map((s) => (
            <View key={s} style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: tableStatusColor(colors, s) }]} />
              <Text style={styles.legendText}>
                {tableStatusLabel(s)} {counts[s]}
              </Text>
            </View>
          ))}
          {partyDrag ? (
            <Text style={styles.legendHint}>Zum Umsetzen eine Gruppe gedrückt halten und auf einen anderen Tisch ziehen.</Text>
          ) : null}
        </View>
      ) : null}

      <View
        style={[
          styles.planWrap,
          sides,
          { paddingBottom: Math.max(insets.bottom, spacing.sm) + (compactHeight ? 0 : spacing.sm) },
        ]}
      >
        {query.status === 'loading' ? (
          <View style={styles.placeholder} accessible accessibilityLabel="Wird geladen" testID="loading">
            <Skeleton width="60%" height={18} />
            <Skeleton width="40%" height={18} />
          </View>
        ) : query.status === 'error' ? (
          <ErrorState message={query.error ?? ''} offline={query.offline} onRetry={query.refresh} />
        ) : (
          <FloorPlanView
            tables={tables}
            elements={data?.elements ?? []}
            areas={data?.areas ?? []}
            activities={placedActivities}
            activeAreaId={activeAreaId}
            partyDrag={partyDrag}
            selectedTableId={selectedId}
            selectedActivityId={selectedActivityId}
            onSelectTable={(t) => {
              setSelectedActivityId(null);
              setReservationId(null);
              setSelectedId(t.id);
            }}
            onSelectActivity={(r) => {
              setSelectedId(null);
              setReservationId(null);
              setSelectedActivityId(r.id);
            }}
          />
        )}
      </View>

      </TwoPane>
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    legend: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: spacing.md,
      rowGap: 4,
      paddingTop: spacing.xs,
      paddingBottom: spacing.sm,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    legendText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    legendHint: {
      flexBasis: '100%',
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    planWrap: {
      flex: 1,
      paddingTop: spacing.xs,
    },
    placeholder: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.md,
      borderRadius: borderRadius.md,
      backgroundColor: colors.planCanvas,
    },
  });
