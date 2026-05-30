import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { api, DashboardSummary, UpcomingReservation } from '../../lib/api';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { StatusRibbon } from '../../components/dashboard/status-ribbon';
import { StatsGrid } from '../../components/dashboard/stats-grid';
import { QuickActions } from '../../components/dashboard/quick-actions';
import { UpcomingList } from '../../components/dashboard/upcoming-list';
import { ReservationDetailSheet } from '../../components/reservations/reservation-detail-sheet';
import { WalkinModal } from '../../components/reservations/walkin-modal';
import { NewReservationModal } from '../../components/reservations/new-reservation-modal';

const REFRESH_MS = 45_000;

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

function todayISO() {
  return new Date().toISOString().split('T')[0];
}

export default function DashboardScreen() {
  const { user, restaurant } = useAuth();
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [upcoming, setUpcoming] = useState<UpcomingReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [walkinOpen, setWalkinOpen] = useState(false);
  const [newResOpen, setNewResOpen] = useState(false);
  const [listMode, setListMode] = useState<'upcoming' | 'seated'>('upcoming');

  const loadRef = useRef<() => void>(() => {});

  const load = useCallback(async () => {
    setError(null);
    try {
      const [s, u] = await Promise.all([
        api.dashboard(),
        api.upcoming(25, true),
      ]);
      setSummary(s);
      setUpcoming(u);
    } catch (e: any) {
      setError(e.message || 'Konnte Daten nicht laden.');
    }
  }, []);

  loadRef.current = load;

  useEffect(() => {
    (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  useEffect(() => {
    const id = setInterval(() => {
      loadRef.current();
    }, REFRESH_MS);
    return () => clearInterval(id);
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const today = todayISO();
  const todayUpcoming = useMemo(
    () => upcoming.filter((r) => r.date === today),
    [upcoming, today],
  );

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

  const freeTables = summary?.tables?.free ?? 0;
  const totalTables = summary?.tables?.total ?? 0;
  const pendingCount = useMemo(
    () => todayUpcoming.filter((r) => r.status === 'pending').length,
    [todayUpcoming],
  );

  const seatedList = useMemo(
    () => upcoming.filter((r) => r.status === 'seated'),
    [upcoming],
  );
  const upcomingList = useMemo(
    () =>
      upcoming.filter(
        (r) => r.status !== 'seated' && r.status !== 'completed',
      ),
    [upcoming],
  );
  const displayList = listMode === 'seated' ? seatedList : upcomingList;

  const next = todayUpcoming.find((r) => {
    const m = minutesUntilNext(r.time);
    return m !== null && m >= 0 && r.status !== 'seated' && r.status !== 'completed';
  });
  const nextInMin = next ? minutesUntilNext(next.time) : null;
  const nextReservation =
    next && nextInMin !== null && nextInMin >= 0
      ? {
          inMinutes: nextInMin,
          name: next.guest
            ? `${next.guest.firstName ?? ''} ${next.guest.lastName ?? ''}`.trim() ||
              'Gast'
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
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {isTablet ? (
          <View style={styles.topRow}>
            <View style={styles.topLeft}>
              <StatusRibbon
                seatedCovers={seatedCovers}
                expectedCovers={expectedCovers}
                nextReservation={nextReservation}
              />
            </View>
            <View style={styles.topRight}>
              <Text style={styles.sectionLabel}>SCHNELLZUGRIFF</Text>
              <QuickActions
                compact
                onWalkin={() => setWalkinOpen(true)}
                onNewReservation={() => setNewResOpen(true)}
                onScanQr={() => router.push('/guest-checkin')}
              />
            </View>
          </View>
        ) : (
          <>
            <StatusRibbon
              seatedCovers={seatedCovers}
              expectedCovers={expectedCovers}
              nextReservation={nextReservation}
            />
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>SCHNELLZUGRIFF</Text>
              <QuickActions
                onWalkin={() => setWalkinOpen(true)}
                onNewReservation={() => setNewResOpen(true)}
                onScanQr={() => router.push('/guest-checkin')}
              />
            </View>
          </>
        )}

        <StatsGrid
          reservations={activeReservations}
          covers={expectedCovers}
          freeTables={freeTables}
          totalTables={totalTables}
          pending={pendingCount}
          loading={loading && !summary}
        />

        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionLabel}>
              {listMode === 'seated' ? 'AKTUELL IM HAUS' : 'NÄCHSTE RESERVIERUNGEN'}
            </Text>
            <View style={styles.toggleRow}>
              <Pressable
                onPress={() => setListMode('upcoming')}
                style={({ pressed }) => [
                  styles.toggleChip,
                  listMode === 'upcoming' && styles.toggleChipActive,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text
                  style={[
                    styles.toggleText,
                    listMode === 'upcoming' && styles.toggleTextActive,
                  ]}
                >
                  Nächste
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setListMode('seated')}
                style={({ pressed }) => [
                  styles.toggleChip,
                  listMode === 'seated' && styles.toggleChipActive,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text
                  style={[
                    styles.toggleText,
                    listMode === 'seated' && styles.toggleTextActive,
                  ]}
                >
                  Im Haus
                </Text>
              </Pressable>
            </View>
          </View>
          <UpcomingList
            items={displayList}
            loading={loading && !upcoming.length}
            emptyText={
              listMode === 'seated'
                ? 'Aktuell sitzt niemand'
                : 'Keine anstehenden Reservierungen'
            }
            onPressItem={(id) => setDetailId(id)}
          />
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
      </ScrollView>

      <ReservationDetailSheet
        visible={!!detailId}
        reservationId={detailId}
        onClose={() => setDetailId(null)}
        onChanged={() => {
          load();
        }}
      />
      <WalkinModal
        visible={walkinOpen}
        onClose={() => setWalkinOpen(false)}
        onCreated={() => load()}
      />
      <NewReservationModal
        visible={newResOpen}
        onClose={() => setNewResOpen(false)}
        onCreated={() => load()}
      />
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
    gap: spacing.sm + 4,
  },
  sectionLabel: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  toggleRow: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.full,
    padding: 2,
    gap: 2,
  },
  toggleChip: {
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
  },
  toggleChipActive: {
    backgroundColor: colors.primary,
  },
  toggleText: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 0.3,
  },
  toggleTextActive: {
    color: colors.onPrimary,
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
