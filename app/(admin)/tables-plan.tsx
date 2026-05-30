import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { FloorPlanView } from '../../components/floor-plan/floor-plan-view';
import { TableInfoSheet } from '../../components/floor-plan/table-info-sheet';
import { ActivityInfoSheet } from '../../components/floor-plan/activity-info-sheet';
import {
  api,
  Area,
  FloorPlanElement,
  Reservation,
  Resource,
  ResourceBooking,
  Table,
  TableStatus,
} from '../../lib/api';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

const STATUS_LABELS: Record<TableStatus, string> = {
  free: 'Frei',
  reserved: 'Reserviert',
  occupied: 'Besetzt',
  maintenance: 'Gesperrt',
};

const STATUS_DOT: Record<TableStatus, string> = {
  free: colors.statusConfirmed,
  reserved: colors.statusPending,
  occupied: colors.statusSeated,
  maintenance: colors.error,
};

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

export default function TablesPlanScreen() {
  const [tables, setTables] = useState<Table[]>([]);
  const [elements, setElements] = useState<FloorPlanElement[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [activities, setActivities] = useState<Resource[]>([]);
  const [resourceBookings, setResourceBookings] = useState<ResourceBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [activeAreaId, setActiveAreaId] = useState<string>('all');
  const [working, setWorking] = useState(false);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [t, r, reservs, a, res, rb] = await Promise.all([
        api.tables(),
        api.restaurant(),
        api.reservationsByDate(todayISO()),
        api.areas().catch(() => [] as Area[]),
        api.resources().catch(() => [] as Resource[]),
        api.resourceBookings({ limit: 200 }).catch(() => [] as ResourceBooking[]),
      ]);
      setTables(t);
      setElements(r.floorPlanElements ?? []);
      setReservations(reservs);
      setAreas(a);
      setActivities(res);
      setResourceBookings(rb);
    } catch (e: any) {
      setError(e.message || 'Fehler beim Laden');
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  // 10s polling - paused when app is backgrounded
  useEffect(() => {
    const start = () => {
      if (pollRef.current) return;
      pollRef.current = setInterval(() => {
        load();
      }, 10_000);
    };
    const stop = () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
    start();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') start();
      else stop();
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [load]);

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

  async function onChangeStatus(id: string, status: TableStatus) {
    setWorking(true);
    try {
      const updated = await api.updateTable(id, { status });
      setTables((prev) => prev.map((t) => (t.id === id ? updated : t)));
    } catch (e: any) {
      Alert.alert('Fehler', e.message || 'Aktion fehlgeschlagen');
    } finally {
      setWorking(false);
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const counts = useMemo(() => {
    const c: Record<TableStatus, number> = {
      free: 0,
      reserved: 0,
      occupied: 0,
      maintenance: 0,
    };
    for (const t of tables) c[t.status]++;
    return c;
  }, [tables]);

  const areaOptions = useMemo(
    () => [
      { id: 'all', name: 'Alle', color: null as string | null },
      ...areas.map((a) => ({ id: a.id, name: a.name, color: a.color })),
    ],
    [areas],
  );

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.headerSafe}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [
              styles.backBtn,
              pressed && { opacity: 0.7 },
            ]}
            hitSlop={10}
          >
            <ArrowLeft size={20} color={colors.onSurface} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Raumplan</Text>
            <Text style={styles.subtitle}>
              {counts.free} frei · {counts.occupied} besetzt · {counts.reserved}{' '}
              reserviert
            </Text>
          </View>
        </View>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {areaOptions.length > 1 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.areaTabs}
          >
            {areaOptions.map((a) => {
              const active = activeAreaId === a.id;
              return (
                <Pressable
                  key={a.id}
                  onPress={() => setActiveAreaId(a.id)}
                  style={({ pressed }) => [
                    styles.areaTab,
                    active && styles.areaTabActive,
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  {a.color ? (
                    <View
                      style={[styles.areaTabDot, { backgroundColor: a.color }]}
                    />
                  ) : null}
                  <Text
                    style={[
                      styles.areaTabText,
                      active && styles.areaTabTextActive,
                    ]}
                  >
                    {a.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        <View style={styles.legend}>
          {(Object.keys(STATUS_LABELS) as TableStatus[]).map((s) => (
            <View key={s} style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: STATUS_DOT[s] }]} />
              <Text style={styles.legendText}>
                {STATUS_LABELS[s]} · {counts[s]}
              </Text>
            </View>
          ))}
        </View>

        {loading && !tables.length ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          <FloorPlanView
            tables={tables}
            elements={elements}
            areas={areas}
            activities={placedActivities}
            activeAreaId={activeAreaId}
            selectedTableId={selectedId}
            selectedActivityId={selectedActivityId}
            onSelectTable={(t) => {
              setSelectedActivityId(null);
              setSelectedId(t.id);
            }}
            onSelectActivity={(r) => {
              setSelectedId(null);
              setSelectedActivityId(r.id);
            }}
          />
        )}
      </ScrollView>

      <TableInfoSheet
        table={selected}
        tables={tables}
        reservations={reservations}
        areas={areas}
        onClose={() => setSelectedId(null)}
        onChangeStatus={onChangeStatus}
        working={working}
      />

      <ActivityInfoSheet
        activity={selectedActivity}
        bookings={resourceBookings}
        onClose={() => setSelectedActivityId(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  headerSafe: {
    backgroundColor: colors.surfaceBright,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceContainerLow,
  },
  title: {
    fontFamily: fonts.displaySemibold,
    fontSize: fontSize.xl,
    color: colors.onSurface,
  },
  subtitle: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  areaTabs: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingRight: spacing.sm,
  },
  areaTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    height: 30,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
  },
  areaTabActive: {
    backgroundColor: colors.primary,
  },
  areaTabDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  areaTabText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  areaTabTextActive: {
    color: colors.onPrimary,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontFamily: fonts.sansMedium,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  loadingBox: {
    paddingVertical: spacing.xxl,
    alignItems: 'center',
  },
  errorBox: {
    backgroundColor: colors.errorContainer,
    padding: spacing.sm + 4,
    borderRadius: borderRadius.sm,
  },
  errorText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onErrorContainer,
  },
});
