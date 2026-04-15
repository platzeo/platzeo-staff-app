import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Plus, Search } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { UpcomingList } from '../../components/dashboard/upcoming-list';
import { ReservationDetailSheet } from '../../components/reservations/reservation-detail-sheet';
import { NewReservationModal } from '../../components/reservations/new-reservation-modal';
import { api, UpcomingReservation } from '../../lib/api';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

type Filter = 'today' | 'upcoming' | 'past';
type StatusFilter =
  | 'all'
  | 'pending'
  | 'confirmed'
  | 'seated'
  | 'cancelled'
  | 'no_show'
  | 'completed';

function todayISO() {
  return new Date().toISOString().split('T')[0];
}

function addDays(iso: string, days: number) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

export default function ReservationsScreen() {
  const [filter, setFilter] = useState<Filter>('today');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<UpcomingReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      if (filter === 'today') {
        const list = await api.reservationsByDate(todayISO());
        setItems(list);
      } else if (filter === 'upcoming') {
        const list = await api.upcoming(50, true);
        setItems(list);
      } else {
        // past: approximate via yesterday's date (real impl would need range endpoint)
        const list = await api.reservationsByDate(addDays(todayISO(), -1));
        setItems(list);
      }
    } catch (e: any) {
      setError(e.message || 'Fehler beim Laden');
    }
  }, [filter]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      const name = `${r.guest?.firstName ?? ''} ${r.guest?.lastName ?? ''}`
        .toLowerCase();
      const email = r.guest?.email?.toLowerCase() ?? '';
      const phone = r.guest?.phone ?? '';
      const tbl = r.table?.name?.toLowerCase() ?? '';
      return (
        name.includes(q) ||
        email.includes(q) ||
        phone.includes(q) ||
        tbl.includes(q)
      );
    });
  }, [items, statusFilter, search]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  return (
    <View style={styles.root}>
      <ScreenHeader title="Reservierungen" />

      <View style={styles.toolbar}>
        <View style={styles.searchBox}>
          <Search size={16} color={colors.onSurfaceVariant} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Name, E-Mail, Telefon…"
            placeholderTextColor={colors.outline}
            style={styles.searchInput}
          />
        </View>
        <Pressable
          onPress={() => setNewOpen(true)}
          style={({ pressed }) => [styles.fab, pressed && { opacity: 0.85 }]}
        >
          <Plus size={20} color={colors.onPrimary} />
        </Pressable>
      </View>

      <View style={styles.tabRow}>
        {(['today', 'upcoming', 'past'] as Filter[]).map((f) => (
          <Pressable
            key={f}
            onPress={() => setFilter(f)}
            style={({ pressed }) => [
              styles.tab,
              filter === f && styles.tabActive,
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text
              style={[styles.tabText, filter === f && styles.tabTextActive]}
            >
              {f === 'today' ? 'Heute' : f === 'upcoming' ? 'Demnächst' : 'Gestern'}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.statusScroll}
        contentContainerStyle={styles.statusRow}
      >
        {(
          [
            'all',
            'pending',
            'confirmed',
            'seated',
            'completed',
            'cancelled',
            'no_show',
          ] as StatusFilter[]
        ).map((s) => (
          <Pressable
            key={s}
            onPress={() => setStatusFilter(s)}
            style={({ pressed }) => [
              styles.chip,
              statusFilter === s && styles.chipActive,
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text
              style={[
                styles.chipText,
                statusFilter === s && styles.chipTextActive,
              ]}
            >
              {statusFilterLabel(s)}
            </Text>
          </Pressable>
        ))}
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
        <UpcomingList
          items={filtered}
          loading={loading && !items.length}
          onPressItem={(id) => setDetailId(id)}
        />
      </ScrollView>

      <ReservationDetailSheet
        visible={!!detailId}
        reservationId={detailId}
        onClose={() => setDetailId(null)}
        onChanged={() => load()}
      />
      <NewReservationModal
        visible={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={() => load()}
      />
    </View>
  );
}

function statusFilterLabel(s: StatusFilter) {
  switch (s) {
    case 'all':
      return 'Alle';
    case 'pending':
      return 'Offen';
    case 'confirmed':
      return 'Bestätigt';
    case 'seated':
      return 'Sitzt';
    case 'completed':
      return 'Fertig';
    case 'cancelled':
      return 'Abgesagt';
    case 'no_show':
      return 'No-Show';
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 40,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurface,
    padding: 0,
  },
  fab: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  tab: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
  },
  tabActive: {
    backgroundColor: colors.primary,
  },
  tabText: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.xs,
    color: colors.onSurface,
  },
  tabTextActive: {
    color: colors.onPrimary,
  },
  statusScroll: {
    flexGrow: 0,
    maxHeight: 36,
  },
  statusRow: {
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    alignItems: 'center',
  },
  chip: {
    height: 28,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: 'transparent',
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
    gap: spacing.md,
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
