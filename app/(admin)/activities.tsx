import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import {
  CalendarClock,
  ChevronLeft,
  Clock,
  Gamepad2,
  Tag,
  Trash2,
  Users,
} from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import {
  api,
  formatPriceCents,
  priceLabelFor,
  Resource,
  ResourceBooking,
  ResourceBookingStatus,
  ResourceCategory,
  resourceBookingStatusLabel,
} from '../../lib/api';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

type Tab = 'bookings' | 'resources';
type DateFilter = 'today' | 'upcoming' | 'past';
type StatusFilter = 'all' | ResourceBookingStatus;

const STATUS_COLOR: Record<ResourceBookingStatus, string> = {
  pending: colors.statusPending,
  confirmed: colors.statusConfirmed,
  completed: colors.statusCompleted,
  cancelled: colors.statusCancelled,
  no_show: colors.statusNoShow,
};

const STATUS_OPTIONS: ResourceBookingStatus[] = [
  'pending',
  'confirmed',
  'completed',
  'cancelled',
  'no_show',
];

function todayBounds() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

function formatRange(startsAt: string, endsAt: string) {
  const s = new Date(startsAt);
  const e = new Date(endsAt);
  const sameDay =
    s.getFullYear() === e.getFullYear() &&
    s.getMonth() === e.getMonth() &&
    s.getDate() === e.getDate();
  const dateStr = s.toLocaleDateString('de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  });
  const timeOpts: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
  };
  if (sameDay) {
    return `${dateStr} · ${s.toLocaleTimeString('de-DE', timeOpts)}–${e.toLocaleTimeString('de-DE', timeOpts)}`;
  }
  return `${dateStr} ${s.toLocaleTimeString('de-DE', timeOpts)} → ${e.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })} ${e.toLocaleTimeString('de-DE', timeOpts)}`;
}

export default function ActivitiesScreen() {
  const [tab, setTab] = useState<Tab>('bookings');
  const [dateFilter, setDateFilter] = useState<DateFilter>('today');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [bookings, setBookings] = useState<ResourceBooking[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [categories, setCategories] = useState<ResourceCategory[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [b, r, c] = await Promise.all([
        api.resourceBookings({ limit: 200 }),
        api.resources().catch(() => [] as Resource[]),
        api.resourceCategories().catch(() => [] as ResourceCategory[]),
      ]);
      setBookings(b);
      setResources(r);
      setCategories(c);
    } catch (e: any) {
      setError(e?.message || 'Fehler beim Laden');
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const filteredBookings = useMemo(() => {
    const { start, end } = todayBounds();
    return bookings.filter((b) => {
      const t = new Date(b.startsAt).getTime();
      if (Number.isNaN(t)) return false;
      if (dateFilter === 'today') {
        if (t < start.getTime() || t >= end.getTime()) return false;
      } else if (dateFilter === 'upcoming') {
        if (t < end.getTime()) return false;
      } else if (dateFilter === 'past') {
        if (t >= start.getTime()) return false;
      }
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      return true;
    });
  }, [bookings, dateFilter, statusFilter]);

  const sortedBookings = useMemo(() => {
    const copy = [...filteredBookings];
    if (dateFilter === 'past') {
      copy.sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    } else {
      copy.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    }
    return copy;
  }, [filteredBookings, dateFilter]);

  const sortedResources = useMemo(
    () =>
      [...resources].sort((a, b) => {
        const order = a.sortOrder - b.sortOrder;
        return order !== 0 ? order : a.name.localeCompare(b.name);
      }),
    [resources],
  );

  function changeStatus(b: ResourceBooking) {
    Alert.alert(
      'Status ändern',
      b.resource?.name ?? 'Aktivität',
      [
        ...STATUS_OPTIONS.map((s) => ({
          text: resourceBookingStatusLabel(s) + (b.status === s ? ' ✓' : ''),
          onPress: async () => {
            if (b.status === s) return;
            setWorking(b.id);
            try {
              const updated = await api.updateResourceBooking(b.id, { status: s });
              setBookings((prev) =>
                prev.map((x) => (x.id === b.id ? { ...x, ...updated } : x)),
              );
            } catch (e: any) {
              Alert.alert('Fehler', e?.message || 'Aktion fehlgeschlagen');
            } finally {
              setWorking(null);
            }
          },
        })),
        { text: 'Abbrechen', style: 'cancel' },
      ],
      { cancelable: true },
    );
  }

  function confirmDelete(b: ResourceBooking) {
    Alert.alert(
      'Buchung löschen?',
      `${b.resource?.name ?? 'Aktivität'} – ${b.guest ? `${b.guest.firstName ?? ''} ${b.guest.lastName ?? ''}`.trim() : 'Gast'}`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: async () => {
            setWorking(b.id);
            try {
              await api.deleteResourceBooking(b.id);
              setBookings((prev) => prev.filter((x) => x.id !== b.id));
            } catch (e: any) {
              Alert.alert('Fehler', e?.message || 'Löschen fehlgeschlagen');
            } finally {
              setWorking(null);
            }
          },
        },
      ],
      { cancelable: true },
    );
  }

  return (
    <View style={styles.root}>
      <ScreenHeader
        title="Aktivitäten"
        subtitle="Billard, Dart und andere Buchungen"
        showAvatar={false}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.back, pressed && { opacity: 0.6 }]}
        >
          <ChevronLeft size={18} color={colors.onSurfaceVariant} />
          <Text style={styles.backText}>Zurück</Text>
        </Pressable>

        <View style={styles.tabRow}>
          {(['bookings', 'resources'] as Tab[]).map((t) => (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={({ pressed }) => [
                styles.tab,
                tab === t && styles.tabActive,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
                {t === 'bookings' ? 'Buchungen' : 'Aktivitäten'}
              </Text>
            </Pressable>
          ))}
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {tab === 'bookings' ? (
          <>
            <View style={styles.subTabRow}>
              {(['today', 'upcoming', 'past'] as DateFilter[]).map((f) => (
                <Pressable
                  key={f}
                  onPress={() => setDateFilter(f)}
                  style={({ pressed }) => [
                    styles.subTab,
                    dateFilter === f && styles.subTabActive,
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Text
                    style={[
                      styles.subTabText,
                      dateFilter === f && styles.subTabTextActive,
                    ]}
                  >
                    {f === 'today'
                      ? 'Heute'
                      : f === 'upcoming'
                        ? 'Demnächst'
                        : 'Vergangen'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.statusRow}
            >
              {(['all', ...STATUS_OPTIONS] as StatusFilter[]).map((s) => (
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
                    {s === 'all' ? 'Alle' : resourceBookingStatusLabel(s)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            {loading && !bookings.length ? (
              <View style={styles.empty}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : sortedBookings.length === 0 ? (
              <View style={styles.empty}>
                <CalendarClock size={28} color={colors.outlineVariant} />
                <Text style={styles.emptyText}>
                  {dateFilter === 'today'
                    ? 'Heute keine Buchungen'
                    : dateFilter === 'upcoming'
                      ? 'Keine kommenden Buchungen'
                      : 'Keine vergangenen Buchungen'}
                </Text>
              </View>
            ) : (
              <View style={styles.list}>
                {sortedBookings.map((b) => {
                  const accent = STATUS_COLOR[b.status];
                  const guestName = b.guest
                    ? `${b.guest.firstName ?? ''} ${b.guest.lastName ?? ''}`.trim() ||
                      'Gast'
                    : 'Gast';
                  const isBusy = working === b.id;
                  return (
                    <Pressable
                      key={b.id}
                      onPress={() => changeStatus(b)}
                      onLongPress={() => confirmDelete(b)}
                      delayLongPress={400}
                      disabled={isBusy}
                      style={({ pressed }) => [
                        styles.bookingCard,
                        pressed && { opacity: 0.9 },
                        isBusy && { opacity: 0.5 },
                      ]}
                    >
                      <View style={[styles.accent, { backgroundColor: accent }]} />
                      <View style={styles.bookingBody}>
                        <View style={styles.bookingHeader}>
                          <Text style={styles.bookingTitle} numberOfLines={1}>
                            {b.resource?.name ?? 'Aktivität'}
                          </Text>
                          <View
                            style={[
                              styles.statusPill,
                              { backgroundColor: accent + '15' },
                            ]}
                          >
                            <Text style={[styles.statusText, { color: accent }]}>
                              {resourceBookingStatusLabel(b.status)}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.bookingGuest} numberOfLines={1}>
                          {guestName}
                          {b.guest?.email ? ` · ${b.guest.email}` : ''}
                        </Text>
                        <View style={styles.bookingMetaRow}>
                          <View style={styles.metaItem}>
                            <Clock size={12} color={colors.onSurfaceVariant} />
                            <Text style={styles.metaText}>
                              {formatRange(b.startsAt, b.endsAt)}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.bookingMetaRow}>
                          <View style={styles.metaItem}>
                            <Users size={12} color={colors.onSurfaceVariant} />
                            <Text style={styles.metaText}>
                              {b.partySize}{' '}
                              {b.partySize === 1 ? 'Person' : 'Personen'}
                            </Text>
                          </View>
                          {b.priceCents > 0 ? (
                            <Text style={styles.metaPrice}>
                              {formatPriceCents(b.priceCents)}
                            </Text>
                          ) : null}
                        </View>
                        {b.notes ? (
                          <Text style={styles.bookingNotes} numberOfLines={2}>
                            „{b.notes}"
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
                <Text style={styles.hint}>
                  Tippen ändert Status · Lange drücken löscht
                </Text>
              </View>
            )}
          </>
        ) : (
          <>
            {loading && !resources.length ? (
              <View style={styles.empty}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : sortedResources.length === 0 ? (
              <View style={styles.empty}>
                <Gamepad2 size={28} color={colors.outlineVariant} />
                <Text style={styles.emptyText}>
                  Noch keine Aktivitäten angelegt
                </Text>
                <Text style={styles.emptySub}>
                  Aktivitäten werden im Web-Dashboard verwaltet.
                </Text>
              </View>
            ) : (
              <View style={styles.list}>
                {sortedResources.map((r) => {
                  const cat = categories.find((c) => c.id === r.categoryId);
                  const priceLbl = priceLabelFor(r.priceMode, r.priceCents);
                  return (
                    <View key={r.id} style={styles.resourceCard}>
                      <View style={styles.resourceHeader}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.resourceName} numberOfLines={1}>
                            {r.name}
                          </Text>
                          <Text style={styles.resourceMeta} numberOfLines={1}>
                            {cat?.name ?? 'Ohne Kategorie'}
                            {r.quantity > 1 ? ` · ${r.quantity}× ` : ' · '}
                            max. {r.maxPartySize} Personen
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.activeBadge,
                            !r.isActive && styles.activeBadgeMuted,
                          ]}
                        >
                          <Text
                            style={[
                              styles.activeBadgeText,
                              !r.isActive && styles.activeBadgeTextMuted,
                            ]}
                          >
                            {r.isActive ? 'AKTIV' : 'INAKTIV'}
                          </Text>
                        </View>
                      </View>

                      {r.description ? (
                        <Text style={styles.resourceDescription} numberOfLines={2}>
                          {r.description}
                        </Text>
                      ) : null}

                      <View style={styles.resourceTags}>
                        <Tagline
                          icon={<Clock size={12} color={colors.onSurfaceVariant} />}
                          text={`${r.minDurationMinutes}–${r.maxDurationMinutes} min`}
                        />
                        <Tagline
                          icon={<Tag size={12} color={colors.onSurfaceVariant} />}
                          text={`Slot ${r.slotIntervalMinutes} min`}
                        />
                        {priceLbl ? (
                          <Tagline
                            highlight
                            icon={null}
                            text={priceLbl}
                          />
                        ) : null}
                        <Tagline
                          icon={null}
                          text={
                            r.confirmationMode === 'request'
                              ? 'Anfragemodus'
                              : 'Sofortbestätigung'
                          }
                        />
                        {!r.isOnlineBookable ? (
                          <Tagline icon={null} text="Nur intern" />
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Tagline({
  icon,
  text,
  highlight,
}: {
  icon: React.ReactNode;
  text: string;
  highlight?: boolean;
}) {
  return (
    <View
      style={[
        styles.tagline,
        highlight && { backgroundColor: colors.primaryContainer + '60' },
      ]}
    >
      {icon}
      <Text
        style={[
          styles.taglineText,
          highlight && { color: colors.onSurface, fontFamily: fonts.sansBold },
        ]}
      >
        {text}
      </Text>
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
    gap: spacing.md,
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingVertical: 6,
    paddingRight: spacing.sm,
  },
  backText: {
    fontFamily: fonts.sansMedium,
    fontSize: fontSize.sm,
    color: colors.onSurfaceVariant,
  },
  tabRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: colors.primary,
  },
  tabText: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
  tabTextActive: {
    color: colors.onPrimary,
  },
  subTabRow: {
    flexDirection: 'row',
    gap: spacing.xs + 2,
  },
  subTab: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
  },
  subTabActive: {
    backgroundColor: colors.onSurface,
  },
  subTabText: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.tiny,
    color: colors.onSurface,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  subTabTextActive: {
    color: colors.surface,
  },
  statusRow: {
    gap: spacing.xs + 2,
    paddingVertical: 4,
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
  list: {
    gap: spacing.sm + 4,
  },
  empty: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  emptyText: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.onSurface,
    textAlign: 'center',
  },
  emptySub: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  bookingCard: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
  },
  accent: {
    width: 4,
  },
  bookingBody: {
    flex: 1,
    padding: spacing.md,
    gap: 4,
  },
  bookingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  bookingTitle: {
    flex: 1,
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
  bookingGuest: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
  },
  bookingMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
    flexWrap: 'wrap',
    marginTop: 2,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
  },
  metaPrice: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.xs,
    color: colors.onSurface,
  },
  bookingNotes: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    fontStyle: 'italic',
    marginTop: 4,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
  },
  statusText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  hint: {
    fontFamily: fonts.sans,
    fontSize: fontSize.tiny,
    color: colors.outline,
    textAlign: 'center',
    marginTop: 4,
  },
  resourceCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  resourceHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  resourceName: {
    fontFamily: fonts.displaySemibold,
    fontSize: fontSize.md,
    color: colors.onSurface,
  },
  resourceMeta: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  resourceDescription: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    lineHeight: 18,
  },
  resourceTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
  },
  tagline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceContainerLow,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
  },
  taglineText: {
    fontFamily: fonts.sansMedium,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
  },
  activeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    backgroundColor: colors.statusConfirmed + '20',
  },
  activeBadgeMuted: {
    backgroundColor: colors.outlineVariant + '50',
  },
  activeBadgeText: {
    fontFamily: fonts.sansBold,
    fontSize: 10,
    color: colors.statusConfirmed,
    letterSpacing: 0.4,
  },
  activeBadgeTextMuted: {
    color: colors.onSurfaceVariant,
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
