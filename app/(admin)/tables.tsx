import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { LayoutGrid } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { TableInfoSheet } from '../../components/floor-plan/table-info-sheet';
import {
  api,
  Area,
  Reservation,
  Table,
  TableStatus,
  tableStatusLabel,
} from '../../lib/api';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

const STATUS_COLOR: Record<TableStatus, string> = {
  free: colors.statusConfirmed,
  reserved: colors.statusPending,
  occupied: colors.statusSeated,
  maintenance: colors.statusCancelled,
};

type Filter = 'all' | TableStatus;

export default function TablesScreen() {
  const [tables, setTables] = useState<Table[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = useMemo(
    () => tables.find((t) => t.id === selectedId) ?? null,
    [selectedId, tables],
  );

  const load = useCallback(async () => {
    setError(null);
    try {
      const [t, r, a] = await Promise.all([
        api.tables(),
        api.reservationsByDate(todayISO()),
        api.areas().catch(() => [] as Area[]),
      ]);
      setTables(t);
      setReservations(r);
      setAreas(a);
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

  const grouped = useMemo(() => {
    const filtered =
      filter === 'all' ? tables : tables.filter((t) => t.status === filter);
    const byArea: Record<string, Table[]> = {};
    for (const t of filtered) {
      const key = t.area ?? 'Allgemein';
      if (!byArea[key]) byArea[key] = [];
      byArea[key].push(t);
    }
    return Object.entries(byArea).sort(([a], [b]) => a.localeCompare(b));
  }, [tables, filter]);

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

  async function changeStatus(id: string, status: TableStatus) {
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

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Tische"
        subtitle={`${counts.free} frei · ${counts.occupied} besetzt · ${counts.reserved} reserviert`}
        action={
          <Pressable
            onPress={() => router.push('/(admin)/tables-plan')}
            style={({ pressed }) => [
              styles.planBtn,
              pressed && { opacity: 0.75 },
            ]}
            hitSlop={8}
          >
            <LayoutGrid size={18} color={colors.onSurface} />
          </Pressable>
        }
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {(['all', 'free', 'reserved', 'occupied', 'maintenance'] as Filter[]).map(
          (f) => (
            <Pressable
              key={f}
              onPress={() => setFilter(f)}
              style={({ pressed }) => [
                styles.chip,
                filter === f && styles.chipActive,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text
                style={[styles.chipText, filter === f && styles.chipTextActive]}
              >
                {f === 'all' ? 'Alle' : tableStatusLabel(f)}
              </Text>
            </Pressable>
          ),
        )}
      </ScrollView>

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

        {loading && !tables.length ? (
          <Text style={styles.muted}>Wird geladen…</Text>
        ) : null}

        {!loading && !tables.length ? (
          <Text style={styles.muted}>Keine Tische angelegt</Text>
        ) : null}

        {grouped.map(([area, list]) => (
          <View key={area} style={{ gap: spacing.sm }}>
            <Text style={styles.areaLabel}>{area.toUpperCase()}</Text>
            <View style={styles.grid}>
              {list.map((t) => {
                const accent = STATUS_COLOR[t.status];
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => setSelectedId(t.id)}
                    style={({ pressed }) => [
                      styles.card,
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <View style={[styles.accent, { backgroundColor: accent }]} />
                    <View style={styles.cardBody}>
                      <Text style={styles.cardName}>{t.name}</Text>
                      <Text style={styles.cardMeta}>
                        {t.minCapacity}–{t.maxCapacity} Pers.
                      </Text>
                      <View
                        style={[
                          styles.statusPill,
                          { backgroundColor: accent + '18' },
                        ]}
                      >
                        <Text style={[styles.statusText, { color: accent }]}>
                          {tableStatusLabel(t.status)}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>

      <TableInfoSheet
        table={selected}
        tables={tables}
        reservations={reservations}
        areas={areas}
        onClose={() => setSelectedId(null)}
        onChangeStatus={changeStatus}
        working={working}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  filterRow: {
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  chipActive: {
    backgroundColor: colors.onSurface,
    borderColor: colors.onSurface,
  },
  chipText: {
    fontFamily: fonts.sansMedium,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  chipTextActive: {
    color: colors.surface,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  areaLabel: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 1,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm + 4,
  },
  card: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  accent: {
    width: 4,
    alignSelf: 'stretch',
  },
  cardBody: {
    flex: 1,
    padding: spacing.md,
    gap: 4,
  },
  cardName: {
    fontFamily: fonts.displayBold,
    fontSize: fontSize.lg,
    color: colors.onSurface,
    letterSpacing: -0.3,
  },
  cardMeta: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
  },
  statusPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
    marginTop: 4,
  },
  statusText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  muted: {
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
    paddingVertical: spacing.lg,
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
  planBtn: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceContainerLow,
  },
});
