import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Armchair, LayoutGrid, SearchX } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { TableInfoSheet } from '../../components/floor-plan/table-info-sheet';
import { Button } from '../../components/ui/button';
import { FilterTabs } from '../../components/ui/filter-tabs';
import { IconButton } from '../../components/ui/icon-button';
import { Screen, ScreenScroll } from '../../components/ui/screen';
import { EmptyState, ErrorState, NoAccessState, SkeletonCards } from '../../components/ui/states';
import { TwoPane } from '../../components/ui/two-pane';
import { ReservationDetailSheet } from '../../components/reservations/reservation-detail-sheet';
import {
  api,
  countTableStatuses,
  Area,
  Reservation,
  Table,
  TableStatus,
  Tag,
  tableLabel,
  tableStatusLabel,
} from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { useAppEvent } from '../../lib/events';
import { haptics } from '../../lib/haptics';
import { gridColumns, useLayout } from '../../lib/layout';
import { PERMISSION } from '../../lib/permissions';
import { useTableStatus } from '../../lib/table-actions';
import { useTabBack } from '../../lib/back';
import { useQuery } from '../../lib/use-query';
import { borderRadius, fonts, fontSize, spacing, tableStatusColor, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { todayISO } from '../../lib/dates';

type Filter = 'all' | TableStatus;

const FILTERS: Filter[] = ['all', 'free', 'reserved', 'occupied', 'maintenance'];
const GAP = spacing.sm + 4;

interface TablesData {
  tables: Table[];
  reservations: Reservation[];
  areas: Area[];
  tags: Tag[];
}

export default function TablesScreen() {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [filter, setFilter] = useState<Filter>('all');
  const { twoPane } = useLayout();
  const { can } = useAuth();
  const mayRead = can(PERMISSION.tablesRead);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useTabBack('start');
  const [reservationId, setReservationId] = useState<string | null>(null);
  // Width of the list, measured: card widths are computed from it so they
  // are right again after a rotation.
  const [listWidth, setListWidth] = useState(0);

  const query = useQuery<TablesData>(
    async () => {
      const [tables, reservations, areas, tags] = await Promise.all([
        api.tables(),
        // With the parties that have been sitting since an earlier day.
        api.reservationsByDate(todayISO(), { withSeated: true }),
        // Areas and tags only add names to the sheet.
        api.areas().catch(() => [] as Area[]),
        api.tags().catch(() => [] as Tag[]),
      ]);
      return { tables, reservations, areas, tags };
    },
    [],
    { refreshMs: 30_000, live: ['reservation', 'table'], enabled: mayRead },
  );
  const { reload, setData } = query;
  useAppEvent('reservations-changed', reload);
  useAppEvent('tables-changed', reload);
  const tables = useMemo(() => query.data?.tables ?? [], [query.data]);

  const selected = useMemo(
    () => tables.find((t) => t.id === selectedId) ?? null,
    [selectedId, tables],
  );

  const grouped = useMemo(() => {
    const filtered = filter === 'all' ? tables : tables.filter((t) => t.status === filter);
    const byArea: Record<string, Table[]> = {};
    for (const t of filtered) {
      const key = t.area ?? 'Ohne Bereich';
      if (!byArea[key]) byArea[key] = [];
      byArea[key].push(t);
    }
    return Object.entries(byArea).sort(([a], [b]) => a.localeCompare(b, 'de'));
  }, [tables, filter]);

  const counts = useMemo(() => countTableStatuses(tables), [tables]);

  const { changeStatus, working } = useTableStatus(
    useCallback(
      (updated: Table) =>
        setData((prev) =>
          prev
            ? { ...prev, tables: prev.tables.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)) }
            : { tables: [updated], reservations: [], areas: [], tags: [] },
        ),
      [setData],
    ),
  );

  const { itemWidth } = gridColumns(listWidth, 150, GAP, 6);
  const ready = query.status === 'ready';

  if (!mayRead) {
    return (
      <Screen>
        <ScreenHeader title="Tische" />
        <NoAccessState what="die Tische" />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader
        title="Tische"
        subtitle={
          ready
            ? `${counts.free} frei · ${counts.occupied} besetzt · ${counts.reserved} reserviert`
            : undefined
        }
        action={
          <IconButton
            icon={LayoutGrid}
            label="Raumplan anzeigen"
            testID="open-floor-plan"
            onPress={() => router.push('/(admin)/tables-plan')}
          />
        }
      />

      <TwoPane
        split="main"
        placeholder={{
          icon: Armchair,
          title: 'Kein Tisch gewählt',
          hint: 'Tippen Sie auf einen Tisch. Wer dort sitzt, wer als Nächstes kommt und der Status erscheinen hier.',
        }}
        detail={
          <>
            <TableInfoSheet
              table={selected}
              tables={tables}
              reservations={query.data?.reservations ?? []}
              areas={query.data?.areas ?? []}
              tags={query.data?.tags ?? []}
              onClose={() => {
                setReservationId(null);
                setSelectedId(null);
              }}
              onChangeStatus={changeStatus}
              working={working}
              onOpenReservation={setReservationId}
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
      <FilterTabs<Filter>
        testID="table-filter"
        value={filter}
        onChange={setFilter}
        options={FILTERS.map((f) => ({
          value: f,
          label: f === 'all' ? 'Alle' : tableStatusLabel(f),
          count: ready ? (f === 'all' ? tables.length : counts[f]) : undefined,
        }))}
      />

      <ScreenScroll refreshing={query.refreshing} onRefresh={query.refresh} testID="tables-scroll">
        <View
          style={styles.measure}
          onLayout={(e) => {
            const w = Math.round(e.nativeEvent.layout.width);
            if (w !== listWidth) setListWidth(w);
          }}
        />

        {query.status === 'loading' ? <SkeletonCards count={6} /> : null}

        {query.status === 'error' ? (
          <ErrorState message={query.error ?? ''} offline={query.offline} onRetry={query.refresh} />
        ) : null}

        {ready && !tables.length ? (
          <EmptyState
            icon={Armchair}
            title="Noch keine Tische angelegt"
            hint="Tische und Bereiche richten Sie im Platzeo-Dashboard im Browser ein. Danach erscheinen sie hier."
            action={
              <Button variant="secondary" onPress={query.refresh} testID="empty-refresh">
                Erneut laden
              </Button>
            }
          />
        ) : null}

        {ready && tables.length > 0 && !grouped.length ? (
          <EmptyState
            icon={SearchX}
            title={`Kein Tisch ist gerade „${tableStatusLabel(filter)}“`}
            action={
              <Button variant="secondary" onPress={() => setFilter('all')} testID="clear-filters">
                Alle Tische zeigen
              </Button>
            }
          />
        ) : null}

        {listWidth > 0 &&
          grouped.map(([area, list]) => (
            <View key={area} style={styles.area}>
              <Text style={styles.areaLabel} accessibilityRole="header">
                {area}
              </Text>
              <View style={styles.grid}>
                {list.map((t) => {
                  const accent = tableStatusColor(colors, t.status);
                  return (
                    <Pressable
                      key={t.id}
                      onPress={() => {
                        haptics.selection();
                        setReservationId(null);
                        setSelectedId(t.id);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: twoPane && t.id === selectedId }}
                      accessibilityLabel={`${tableLabel(t.name)}, ${t.minCapacity} bis ${t.maxCapacity} Personen, ${tableStatusLabel(t.status)}`}
                      testID={`table-card-${t.name}`}
                      style={({ pressed }) => [
                        styles.card,
                        { width: itemWidth },
                        twoPane && t.id === selectedId && { backgroundColor: colors.surfaceContainerHigh },
                        pressed && { opacity: 0.85 },
                      ]}
                    >
                      <View style={[styles.ribbon, { backgroundColor: accent }]} />
                      <View style={styles.cardBody}>
                        <Text style={styles.cardName} numberOfLines={1}>
                          {t.name}
                        </Text>
                        <Text style={styles.cardMeta}>
                          {t.minCapacity}–{t.maxCapacity} Pers.
                        </Text>
                        <Text style={[styles.cardStatus, { color: accent }]}>
                          {tableStatusLabel(t.status)}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
      </ScreenScroll>

      </TwoPane>
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    // Zero-height row that reports the width available to the grids.
    measure: {
      height: 0,
      marginBottom: -spacing.md,
    },
    area: {
      gap: spacing.sm,
    },
    areaLabel: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: GAP,
    },
    card: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      overflow: 'hidden',
    },
    ribbon: {
      width: 4,
    },
    cardBody: {
      flex: 1,
      padding: spacing.md,
      gap: 2,
    },
    cardName: {
      fontFamily: fonts.displaySemibold,
      fontSize: fontSize.lg,
      color: colors.onSurface,
    },
    cardMeta: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    cardStatus: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.xs,
      marginTop: 6,
    },
  });
