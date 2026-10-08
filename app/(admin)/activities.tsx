import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarClock, Clock, Gamepad2, Mail, Phone, SearchX, Users, Wallet, FileText } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { formatBookingRange } from '../../components/floor-plan/activity-info-sheet';
import { DetailRow, StatusLine } from '../../components/floor-plan/sheet-parts';
import { Button } from '../../components/ui/button';
import { FilterTabs } from '../../components/ui/filter-tabs';
import { Screen, ScreenScroll } from '../../components/ui/screen';
import { Sheet } from '../../components/ui/sheet';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/states';
import {
  api,
  formatPriceCents,
  guestName,
  priceLabelFor,
  Resource,
  ResourceBooking,
  ResourceBookingStatus,
  ResourceCategory,
  statusLabel,
} from '../../lib/api';
import { instantToISODate, todayISO } from '../../lib/dates';
import { messageFor } from '../../lib/errors';
import { toast } from '../../lib/toast';
import { useQuery } from '../../lib/use-query';
import { borderRadius, fonts, fontSize, reservationStatusColor, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

type Tab = 'bookings' | 'resources';
type DateFilter = 'today' | 'upcoming' | 'past';
type StatusFilter = 'all' | ResourceBookingStatus;

const STATUS_OPTIONS: ResourceBookingStatus[] = ['pending', 'confirmed', 'completed', 'cancelled', 'no_show'];

interface ActivitiesData {
  bookings: ResourceBooking[];
  resources: Resource[];
  categories: ResourceCategory[];
}

export default function ActivitiesScreen() {
  const [tab, setTab] = useState<Tab>('bookings');
  const [dateFilter, setDateFilter] = useState<DateFilter>('today');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const query = useQuery<ActivitiesData>(
    async () => {
      const [bookings, resources, categories] = await Promise.all([
        api.resourceBookings({ limit: 200 }),
        api.resources(),
        // Categories only add a word to each activity.
        api.resourceCategories().catch(() => [] as ResourceCategory[]),
      ]);
      return { bookings, resources, categories };
    },
    [],
    { refreshMs: 60_000 },
  );
  const bookings = useMemo(() => query.data?.bookings ?? [], [query.data]);
  const resources = useMemo(() => query.data?.resources ?? [], [query.data]);
  const selected = useMemo(() => bookings.find((b) => b.id === selectedId) ?? null, [bookings, selectedId]);

  const today = todayISO();

  const inScope = useMemo(
    () =>
      bookings.filter((b) => {
        const day = instantToISODate(b.startsAt);
        if (dateFilter === 'today') return day === today;
        if (dateFilter === 'upcoming') return day > today;
        return day < today;
      }),
    [bookings, dateFilter, today],
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: inScope.length };
    for (const b of inScope) c[b.status] = (c[b.status] ?? 0) + 1;
    return c;
  }, [inScope]);

  const visibleBookings = useMemo(() => {
    const list = statusFilter === 'all' ? inScope : inScope.filter((b) => b.status === statusFilter);
    return [...list].sort((a, b) =>
      dateFilter === 'past' ? b.startsAt.localeCompare(a.startsAt) : a.startsAt.localeCompare(b.startsAt),
    );
  }, [inScope, statusFilter, dateFilter]);

  const sortedResources = useMemo(
    () =>
      [...resources].sort((a, b) => {
        const order = a.sortOrder - b.sortOrder;
        return order !== 0 ? order : a.name.localeCompare(b.name, 'de');
      }),
    [resources],
  );

  function replaceBooking(updated: ResourceBooking) {
    query.setData((prev) =>
      prev
        ? { ...prev, bookings: prev.bookings.map((x) => (x.id === updated.id ? { ...x, ...updated } : x)) }
        : (prev as never),
    );
  }

  function removeBooking(id: string) {
    query.setData((prev) =>
      prev ? { ...prev, bookings: prev.bookings.filter((x) => x.id !== id) } : (prev as never),
    );
  }

  const ready = query.status === 'ready';

  return (
    <Screen>
      <ScreenHeader
        title="Aktivitäten"
        subtitle="Billard, Dart und andere Buchungen"
        showBack
        backFallback="/(admin)/more"
        showAvatar={false}
      />

      <FilterTabs<Tab>
        testID="activities-tab"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'bookings', label: 'Buchungen' },
          { value: 'resources', label: 'Angebot', count: ready ? resources.length : undefined },
        ]}
      />

      {tab === 'bookings' ? (
        <>
          <FilterTabs<DateFilter>
            testID="activities-scope"
            value={dateFilter}
            onChange={setDateFilter}
            options={[
              { value: 'today', label: 'Heute' },
              { value: 'upcoming', label: 'Demnächst' },
              { value: 'past', label: 'Vergangen' },
            ]}
          />
          <FilterTabs<StatusFilter>
            testID="activities-status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={(['all', ...STATUS_OPTIONS] as StatusFilter[]).map((s) => ({
              value: s,
              label: s === 'all' ? 'Alle' : statusLabel(s),
              count: ready ? (counts[s] ?? 0) : undefined,
            }))}
          />
        </>
      ) : null}

      <ScreenScroll refreshing={query.refreshing} onRefresh={query.refresh} testID="activities-scroll">
        {query.status === 'loading' ? <SkeletonRows count={4} /> : null}

        {query.status === 'error' ? (
          <ErrorState message={query.error ?? ''} offline={query.offline} onRetry={query.refresh} />
        ) : null}

        {ready && tab === 'bookings' ? (
          visibleBookings.length ? (
            <BookingList bookings={visibleBookings} onSelect={setSelectedId} />
          ) : (
            <EmptyState
              icon={statusFilter === 'all' ? CalendarClock : SearchX}
              title={
                statusFilter !== 'all'
                  ? `Keine Buchung mit dem Status „${statusLabel(statusFilter)}“`
                  : dateFilter === 'today'
                    ? 'Heute keine Buchungen'
                    : dateFilter === 'upcoming'
                      ? 'Keine kommenden Buchungen'
                      : 'Keine vergangenen Buchungen'
              }
              action={
                statusFilter !== 'all' ? (
                  <Button variant="secondary" onPress={() => setStatusFilter('all')} testID="clear-filters">
                    Alle Status zeigen
                  </Button>
                ) : undefined
              }
            />
          )
        ) : null}

        {ready && tab === 'resources' ? (
          sortedResources.length ? (
            <ResourceList resources={sortedResources} categories={query.data?.categories ?? []} />
          ) : (
            <EmptyState
              icon={Gamepad2}
              title="Noch keine Aktivitäten angelegt"
              hint="Aktivitäten richten Sie im Platzeo-Dashboard im Browser ein."
            />
          )
        ) : null}
      </ScreenScroll>

      <BookingSheet
        booking={selected}
        onClose={() => setSelectedId(null)}
        onUpdated={replaceBooking}
        onDeleted={(id) => {
          setSelectedId(null);
          removeBooking(id);
        }}
      />
    </Screen>
  );
}

// ── Booking list ───────────────────────────────────────────────────

function BookingList({
  bookings,
  onSelect,
}: {
  bookings: ResourceBooking[];
  onSelect: (id: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.list}>
      {bookings.map((b) => {
        const accent = reservationStatusColor(colors, b.status);
        const title = b.resource?.name ?? 'Aktivität';
        const when = formatBookingRange(b.startsAt, b.endsAt);
        const who = guestName(b.guest);
        return (
          <Pressable
            key={b.id}
            onPress={() => onSelect(b.id)}
            accessibilityRole="button"
            accessibilityLabel={`${title}, ${when}, ${who}, ${b.partySize} Personen, ${statusLabel(b.status)}`}
            testID={`booking-${b.id}`}
            style={({ pressed }) => [styles.item, pressed && { backgroundColor: colors.surfaceContainerLow }]}
          >
            <View style={[styles.ribbon, { backgroundColor: accent }]} />
            <View style={styles.itemBody}>
              <View style={styles.itemTop}>
                <Text style={styles.itemTitle} numberOfLines={1}>
                  {title}
                </Text>
                <Text style={[styles.itemStatus, { color: accent }]}>{statusLabel(b.status)}</Text>
              </View>
              <Text style={styles.itemMeta}>{when}</Text>
              <Text style={styles.itemMeta} numberOfLines={1}>
                {who}
                {'  ·  '}
                {b.partySize === 1 ? '1 Person' : `${b.partySize} Personen`}
                {b.priceCents > 0 ? `  ·  ${formatPriceCents(b.priceCents)}` : ''}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

// ── Booking detail ─────────────────────────────────────────────────

const DONE_MESSAGE: Record<ResourceBookingStatus, string> = {
  pending: 'Buchung ist wieder offen.',
  confirmed: 'Buchung bestätigt.',
  completed: 'Buchung abgeschlossen.',
  cancelled: 'Buchung abgesagt.',
  no_show: 'Als No-Show markiert.',
};

function BookingSheet({
  booking,
  onClose,
  onUpdated,
  onDeleted,
}: {
  booking: ResourceBooking | null;
  onClose: () => void;
  onUpdated: (b: ResourceBooking) => void;
  onDeleted: (id: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [working, setWorking] = useState<string | null>(null);

  async function setStatus(status: ResourceBookingStatus) {
    if (!booking) return;
    setWorking(status);
    try {
      const updated = await api.updateResourceBooking(booking.id, { status });
      // The answer has no resource and guest objects; keep the ones we have.
      onUpdated({ ...booking, ...updated, resource: booking.resource, guest: booking.guest });
      toast.success(DONE_MESSAGE[status]);
    } catch (e) {
      toast.error(messageFor(e, 'Die Buchung konnte nicht geändert werden.'));
    } finally {
      setWorking(null);
    }
  }

  function confirmThen(title: string, action: string, run: () => void) {
    if (!booking) return;
    Alert.alert(title, `${booking.resource?.name ?? 'Aktivität'}, ${guestName(booking.guest)}`, [
      { text: 'Abbrechen', style: 'cancel' },
      { text: action, style: 'destructive', onPress: run },
    ]);
  }

  async function remove() {
    if (!booking) return;
    setWorking('delete');
    try {
      await api.deleteResourceBooking(booking.id);
      toast.success('Buchung gelöscht.');
      onDeleted(booking.id);
    } catch (e) {
      toast.error(messageFor(e, 'Die Buchung konnte nicht gelöscht werden.'));
    } finally {
      setWorking(null);
    }
  }

  const busy = working !== null;
  const status = booking?.status;
  const open = status === 'pending' || status === 'confirmed';

  return (
    <Sheet
      visible={!!booking}
      onClose={onClose}
      testID="booking-sheet"
      title={booking?.resource?.name ?? 'Aktivität'}
      subtitle={booking ? formatBookingRange(booking.startsAt, booking.endsAt) : undefined}
      footer={
        booking ? (
          <View style={{ gap: spacing.sm }}>
            {status === 'pending' ? (
              <Button
                fullWidth
                onPress={() => setStatus('confirmed')}
                loading={working === 'confirmed'}
                disabled={busy}
                testID="booking-confirm"
              >
                Bestätigen
              </Button>
            ) : null}
            {status === 'confirmed' ? (
              <Button
                fullWidth
                onPress={() => setStatus('completed')}
                loading={working === 'completed'}
                disabled={busy}
                testID="booking-complete"
              >
                Abschließen
              </Button>
            ) : null}
            {open ? (
              <View style={styles.actionRow}>
                <Button
                  variant="secondary"
                  style={{ flex: 1 }}
                  onPress={() => confirmThen('Als No-Show markieren?', 'No-Show', () => setStatus('no_show'))}
                  loading={working === 'no_show'}
                  disabled={busy}
                  testID="booking-noshow"
                >
                  No-Show
                </Button>
                <Button
                  variant="destructive"
                  style={{ flex: 1 }}
                  onPress={() => confirmThen('Buchung absagen?', 'Absagen', () => setStatus('cancelled'))}
                  loading={working === 'cancelled'}
                  disabled={busy}
                  testID="booking-cancel"
                >
                  Absagen
                </Button>
              </View>
            ) : (
              <Button
                variant="secondary"
                fullWidth
                onPress={() => setStatus('confirmed')}
                loading={working === 'confirmed'}
                disabled={busy}
                testID="booking-reopen"
              >
                Wieder auf „Bestätigt“ setzen
              </Button>
            )}
            <Button
              variant="ghost"
              fullWidth
              onPress={() => confirmThen('Buchung endgültig löschen?', 'Löschen', remove)}
              loading={working === 'delete'}
              disabled={busy}
              testID="booking-delete"
            >
              Buchung löschen
            </Button>
          </View>
        ) : undefined
      }
    >
      {booking ? (
        <View style={{ gap: spacing.sm + 4 }}>
          <StatusLine color={reservationStatusColor(colors, booking.status)} text={statusLabel(booking.status)} />
          <DetailRow icon={Users} label="Gast" value={guestName(booking.guest)} />
          <DetailRow
            icon={Users}
            label="Personen"
            value={String(booking.partySize)}
          />
          <DetailRow icon={Clock} label="Zeit" value={formatBookingRange(booking.startsAt, booking.endsAt)} />
          {booking.guest?.email ? <DetailRow icon={Mail} label="E-Mail" value={booking.guest.email} /> : null}
          {booking.guest?.phone ? <DetailRow icon={Phone} label="Telefon" value={booking.guest.phone} /> : null}
          {booking.priceCents > 0 ? (
            <DetailRow icon={Wallet} label="Preis" value={formatPriceCents(booking.priceCents)} />
          ) : null}
          {booking.notes ? <DetailRow icon={FileText} label="Notizen" value={booking.notes} /> : null}
        </View>
      ) : null}
    </Sheet>
  );
}

// ── What can be booked ─────────────────────────────────────────────

function ResourceList({
  resources,
  categories,
}: {
  resources: Resource[];
  categories: ResourceCategory[];
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.list}>
      {resources.map((r) => {
        const cat = categories.find((c) => c.id === r.categoryId);
        const price = priceLabelFor(r.priceMode, r.priceCents);
        const facts = [
          cat?.name,
          r.quantity > 1 ? `${r.quantity} Stück` : null,
          `bis ${r.maxPartySize} Personen`,
          `${r.minDurationMinutes}–${r.maxDurationMinutes} Minuten`,
          price ?? 'kostenlos',
        ].filter(Boolean);
        const booking = [
          r.isOnlineBookable ? 'Online buchbar' : 'Nur im Haus buchbar',
          r.confirmationMode === 'request' ? 'auf Anfrage' : 'sofort bestätigt',
        ];
        return (
          <View
            key={r.id}
            style={[styles.item, !r.isActive && { opacity: 0.6 }]}
            accessible
            accessibilityLabel={`${r.name}${r.isActive ? '' : ', nicht aktiv'}, ${facts.join(', ')}`}
            testID={`resource-${r.id}`}
          >
            <View style={[styles.ribbon, { backgroundColor: r.isActive ? colors.statusConfirmed : colors.statusCancelled }]} />
            <View style={styles.itemBody}>
              <View style={styles.itemTop}>
                <Text style={styles.itemTitle} numberOfLines={1}>
                  {r.name}
                </Text>
                {!r.isActive ? <Text style={[styles.itemStatus, { color: colors.outline }]}>Nicht aktiv</Text> : null}
              </View>
              {r.description ? (
                <Text style={styles.itemMeta} numberOfLines={2}>
                  {r.description}
                </Text>
              ) : null}
              <Text style={styles.itemMeta}>{facts.join('  ·  ')}</Text>
              <Text style={styles.itemMeta}>{booking.join(', ')}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    list: {
      gap: spacing.sm + 4,
    },
    item: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      overflow: 'hidden',
    },
    ribbon: {
      width: 4,
    },
    itemBody: {
      flex: 1,
      padding: spacing.md,
      gap: 3,
    },
    itemTop: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: spacing.sm,
    },
    itemTitle: {
      flex: 1,
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.md,
      color: colors.onSurface,
    },
    itemStatus: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.xs,
    },
    itemMeta: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      lineHeight: 18,
      color: colors.onSurfaceVariant,
    },
    actionRow: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
  });
