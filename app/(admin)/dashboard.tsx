import { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAuth } from '../../lib/auth-context';
import { api, DashboardSummary, UpcomingReservation } from '../../lib/api';
import { colors, fonts, fontSize, spacing } from '../../lib/theme';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { StatusRibbon } from '../../components/dashboard/status-ribbon';
import { QuickActions } from '../../components/dashboard/quick-actions';
import { StatsGrid } from '../../components/dashboard/stats-grid';
import { UpcomingList } from '../../components/dashboard/upcoming-list';

function parseTimeToMinutes(time?: string) {
  if (!time) return 0;
  const [h, m] = time.split(':').map(Number);
  return h * 60 + (m ?? 0);
}

function minutesUntilNext(time?: string) {
  if (!time) return null;
  const now = new Date();
  const target = parseTimeToMinutes(time);
  const curr = now.getHours() * 60 + now.getMinutes();
  return target - curr;
}

function todayString() {
  const d = new Date();
  return d.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  });
}

export default function DashboardScreen() {
  const { user, restaurant } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [upcoming, setUpcoming] = useState<UpcomingReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [s, u] = await Promise.all([api.dashboard(), api.upcoming(6)]);
      setSummary(s);
      setUpcoming(u);
    } catch (e: any) {
      setError(e.message || 'Konnte Daten nicht laden.');
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const seated = summary?.tables
    ? summary.tables.occupied
    : 0;
  const capacity = summary?.tables?.total ?? 0;

  // Find next upcoming reservation today (naive — would need server filter by date)
  const todayUpcoming = upcoming.filter((r) => {
    const today = new Date().toISOString().split('T')[0];
    return r.date === today;
  });

  const next = todayUpcoming[0];
  const nextInMin = next ? minutesUntilNext(next.time) : null;
  const nextReservation = next && nextInMin !== null && nextInMin >= 0
    ? {
        inMinutes: nextInMin,
        name: next.guest
          ? `${next.guest.firstName ?? ''} ${next.guest.lastName ?? ''}`.trim() || 'Gast'
          : 'Gast',
        partySize: next.partySize,
        tableName: next.table?.name ?? null,
      }
    : null;

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={`Hallo, ${user?.firstName || 'Team'}`}
        subtitle={`${restaurant?.name ?? ''} · ${todayString()}`}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero status ribbon */}
        <StatusRibbon
          seated={seated}
          capacity={capacity}
          nextReservation={nextReservation}
        />

        {/* Quick actions */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>SCHNELLZUGRIFF</Text>
          <QuickActions />
        </View>

        {/* Today's stats */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>HEUTE</Text>
          <StatsGrid
            loading={loading}
            total={summary?.reservations.total}
            pending={summary?.reservations.pending}
            confirmed={summary?.reservations.confirmed}
            totalCovers={summary?.reservations.totalCovers}
          />
        </View>

        {/* Upcoming */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>NÄCHSTE RESERVIERUNGEN</Text>
          <UpcomingList items={upcoming} loading={loading && !upcoming.length} />
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  section: {
    gap: spacing.sm + 4,
  },
  sectionLabel: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  errorBox: {
    backgroundColor: colors.errorContainer,
    borderRadius: 8,
    padding: spacing.sm + 4,
  },
  errorText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onErrorContainer,
  },
});
