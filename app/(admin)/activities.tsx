import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarClock, Clock, Gamepad2, Mail, Phone, Plus, SearchX, Users, Wallet, FileText } from 'lucide-react-native';
import { NewBookingModal } from '../../components/activities/new-booking-modal';
import { ResourceForm } from '../../components/activities/resource-form';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { formatBookingRange } from '../../components/floor-plan/activity-info-sheet';
import { DetailRow, StatusLine } from '../../components/floor-plan/sheet-parts';
import { Button } from '../../components/ui/button';
import { FilterTabs } from '../../components/ui/filter-tabs';
import { IconButton } from '../../components/ui/icon-button';
import { Screen, ScreenScroll } from '../../components/ui/screen';
import { Sheet } from '../../components/ui/sheet';
import { EmptyState, ErrorState, NoAccessState, SkeletonRows } from '../../components/ui/states';
import { TwoPane } from '../../components/ui/two-pane';
import {
  api,
  formatPriceCents,
  guestName,
  partyLabel,
  priceLabelFor,
  realEmail,
  Resource,
  ResourceBooking,
  ResourceBookingStatus,
  ResourceCategory,
  bookingStateLabel,
  statusLabel,
} from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { instantToISODate, todayISO } from '../../lib/dates';
import { ApiError, messageFor } from '../../lib/errors';
import { useAppEvent } from '../../lib/events';
import { haptics } from '../../lib/haptics';
import { useLayout } from '../../lib/layout';
import { onCancel, paymentWords } from '../../lib/payment-words';
import { PERMISSION } from '../../lib/permissions';
import { ask } from '../../lib/reservation-actions';
import { usePreferences } from '../../lib/preferences';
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
  const { twoPane } = useLayout();
  const { can } = useAuth();
  const seesBookings = can(PERMISSION.resourceBookingsRead);
  const seesResources = can(PERMISSION.resourcesRead);
  const [tabChoice, setTab] = useState<Tab>('bookings');
  // A device with only one of the two rights gets that list and no switch.
  const tab: Tab = !seesBookings ? 'resources' : !seesResources ? 'bookings' : tabChoice;
  const [dateFilter, setDateFilter] = useState<DateFilter>('today');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  // Entering a booking is a change to the bookings and needs the activities.
  const mayCreate = can(PERMISSION.resourceBookingsUpdate) && seesBookings && seesResources;
  // Creating and editing an activity: the right the web admin asks for (SB-04).
  const mayManage = can(PERMISSION.resourcesManage) && seesResources;
  // The activity in the form; null inside: a new one.
  const [editing, setEditing] = useState<{ resource: Resource | null } | null>(null);
  const openForm = (resource: Resource | null) => {
    setSelectedId(null);
    setNewOpen(false);
    setEditing({ resource });
  };

  const query = useQuery<ActivitiesData>(
    async () => {
      const [bookings, resources, categories] = await Promise.all([
        seesBookings ? api.resourceBookings({ limit: 200 }) : Promise.resolve([] as ResourceBooking[]),
        seesResources ? api.resources() : Promise.resolve([] as Resource[]),
        // Categories only add a word to each activity.
        seesResources
          ? api.resourceCategories().catch(() => [] as ResourceCategory[])
          : Promise.resolve([] as ResourceCategory[]),
      ]);
      return { bookings, resources, categories };
    },
    [seesBookings, seesResources],
    { refreshMs: 60_000, live: ['resource'], enabled: seesBookings || seesResources },
  );
  const { reload } = query;
  useAppEvent('bookings-changed', reload);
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

  // Where the next bookings are when today has none.
  const laterCount = useMemo(
    () => bookings.filter((b) => instantToISODate(b.startsAt) > today).length,
    [bookings, today],
  );

  if (!seesBookings && !seesResources) {
    return (
      <Screen>
        <ScreenHeader title="Aktivitäten" showBack backFallback="/(admin)/more" showAvatar={false} />
        <NoAccessState what="die Aktivitäten" />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader
        title="Aktivitäten"
        subtitle="Billard, Dart und andere Buchungen"
        showBack
        backFallback="/(admin)/more"
        showAvatar={false}
        action={
          tab === 'resources' && mayManage ? (
            <IconButton
              icon={Plus}
              tone="primary"
              label="Aktivität anlegen"
              testID="new-resource"
              onPress={() => openForm(null)}
            />
          ) : mayCreate && resources.some((r) => r.isActive) ? (
            <IconButton
              icon={Plus}
              tone="primary"
              label="Buchung aufnehmen"
              testID="new-booking"
              onPress={() => {
                setSelectedId(null);
                setEditing(null);
                setNewOpen(true);
              }}
            />
          ) : undefined
        }
      />

      <TwoPane
        placeholder={{
          icon: CalendarClock,
          title: 'Keine Buchung gewählt',
          hint: 'Tippen Sie links auf eine Buchung. Gast, Zeit und die möglichen Schritte erscheinen hier.',
        }}
        detail={
          <>
            <BookingSheet
              booking={selected}
              onClose={() => setSelectedId(null)}
              onUpdated={replaceBooking}
              onDeleted={(id) => {
                setSelectedId(null);
                removeBooking(id);
              }}
            />
            <ResourceForm
              visible={!!editing}
              resource={editing?.resource ?? null}
              categories={query.data?.categories ?? []}
              onClose={() => setEditing(null)}
              onSaved={() => void reload()}
            />
            <NewBookingModal
              visible={newOpen}
              resources={resources}
              onClose={() => setNewOpen(false)}
              onCreated={(created) => {
                // Show the new booking: its day, every status, selected.
                const day = instantToISODate(created.startsAt);
                setTab('bookings');
                setStatusFilter('all');
                setDateFilter(day === today ? 'today' : day > today ? 'upcoming' : 'past');
                reload().then(() => setSelectedId(created.id));
              }}
            />
          </>
        }
      >
      {seesBookings && seesResources ? (
        <FilterTabs<Tab>
          testID="activities-tab"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'bookings', label: 'Buchungen' },
            { value: 'resources', label: 'Angebot', count: ready ? resources.length : undefined },
          ]}
        />
      ) : null}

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
            <BookingList
              bookings={visibleBookings}
              selectedId={twoPane ? selectedId : null}
              onSelect={(id) => {
                haptics.selection();
                setNewOpen(false);
                setEditing(null);
                setSelectedId(id);
              }}
            />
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
              hint={
                statusFilter === 'all' && dateFilter === 'today' && laterCount > 0
                  ? laterCount === 1
                    ? 'Für die nächsten Tage gibt es eine Buchung.'
                    : `Für die nächsten Tage gibt es ${laterCount} Buchungen.`
                  : undefined
              }
              action={
                statusFilter !== 'all' ? (
                  <Button variant="secondary" onPress={() => setStatusFilter('all')} testID="clear-filters">
                    Alle Status zeigen
                  </Button>
                ) : mayCreate && dateFilter !== 'past' ? (
                  <Button variant="secondary" onPress={() => setNewOpen(true)} testID="empty-new-booking">
                    Buchung aufnehmen
                  </Button>
                ) : dateFilter === 'today' ? (
                  <Button variant="secondary" onPress={() => setDateFilter('upcoming')} testID="empty-show-upcoming">
                    Kommende Buchungen zeigen
                  </Button>
                ) : (
                  <Button variant="secondary" onPress={() => setDateFilter('today')} testID="empty-show-today">
                    Heute zeigen
                  </Button>
                )
              }
            />
          )
        ) : null}

        {ready && tab === 'resources' ? (
          sortedResources.length ? (
            <ResourceList
              resources={sortedResources}
              categories={query.data?.categories ?? []}
              selectedId={twoPane ? (editing?.resource?.id ?? null) : null}
              onSelect={mayManage ? (r) => openForm(r) : undefined}
            />
          ) : (
            <EmptyState
              icon={Gamepad2}
              title="Noch keine Aktivitäten angelegt"
              hint={
                mayManage
                  ? 'Legen Sie hier oder im Platzeo-Dashboard an, was Gäste buchen können, etwa einen Billardtisch.'
                  : 'Aktivitäten richten Sie im Platzeo-Dashboard im Browser ein. Danach erscheinen sie hier.'
              }
              action={
                mayManage ? (
                  <Button variant="secondary" onPress={() => openForm(null)} testID="empty-new-resource">
                    Aktivität anlegen
                  </Button>
                ) : (
                  <Button variant="secondary" onPress={query.refresh} testID="empty-refresh">
                    Erneut laden
                  </Button>
                )
              }
            />
          )
        ) : null}
      </ScreenScroll>

      </TwoPane>
    </Screen>
  );
}

// ── Booking list ───────────────────────────────────────────────────

function BookingList({
  bookings,
  selectedId,
  onSelect,
}: {
  bookings: ResourceBooking[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const compact = usePreferences().density === 'compact';
  return (
    <View style={[styles.list, compact && styles.listCompact]}>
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
            accessibilityState={{ selected: b.id === selectedId }}
            accessibilityLabel={`${title}, ${when}, ${who}, ${partyLabel(b.partySize)}, ${bookingStateLabel(b)}`}
            testID={`booking-${b.id}`}
            style={({ pressed }) => [
              styles.item,
              b.id === selectedId && { backgroundColor: colors.surfaceContainerHigh },
              pressed && { backgroundColor: colors.surfaceContainerLow },
            ]}
          >
            <View style={[styles.ribbon, { backgroundColor: accent }]} />
            <View style={[styles.itemBody, compact && styles.itemBodyCompact]}>
              <View style={styles.itemTop}>
                <Text style={styles.itemTitle} numberOfLines={1}>
                  {title}
                </Text>
                <Text style={[styles.itemStatus, { color: accent }]}>{bookingStateLabel(b)}</Text>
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
  const { can } = useAuth();
  const mayUpdate = can(PERMISSION.resourceBookingsUpdate);
  const mayDelete = can(PERMISSION.resourceBookingsDelete);
  const [working, setWorking] = useState<string | null>(null);

  async function setStatus(status: ResourceBookingStatus, force = false, keepPayment?: boolean) {
    if (!booking) return;
    setWorking(status);
    try {
      const updated = await api.updateResourceBooking(booking.id, { status, force: force || undefined, keepPayment });
      // The answer has no resource and guest objects; keep the ones we have.
      onUpdated({ ...booking, ...updated, resource: booking.resource, guest: booking.guest });
      haptics.success();
      toast.success(
        // The yes is given, the booking is not confirmed before the guest has paid.
        status === 'confirmed' && updated.waitingFor === 'payment'
          ? 'Zugesagt. Der Gast hat per E-Mail einen Link zum Bezahlen bekommen.'
          : DONE_MESSAGE[status],
      );
    } catch (e) {
      if (e instanceof ApiError && e.code === 'RESOURCE_FULL' && !force) {
        // Bringing a cancelled booking back while its place is taken: staff
        // may know that the other guests have left.
        Alert.alert('Trotzdem zurückholen?', `${e.message} Sie können die Buchung trotzdem wieder eintragen.`, [
          { text: 'Abbrechen', style: 'cancel' },
          { text: 'Zurückholen', onPress: () => void setStatus(status, true) },
        ]);
        return;
      }
      haptics.warning();
      toast.error(messageFor(e, 'Die Buchung konnte nicht geändert werden.'));
    } finally {
      setWorking(null);
    }
  }

  function confirmThen(title: string, action: string, run: () => void) {
    if (!booking) return;
    // The server mails the guest when a booking is cancelled or deleted.
    const mail = booking.guestHasEmail && action !== 'No-Show' ? ' Der Gast wird per E-Mail informiert.' : '';
    Alert.alert(title, `${booking.resource?.name ?? 'Aktivität'}, ${guestName(booking.guest)}.${mail}`, [
      { text: 'Abbrechen', style: 'cancel' },
      { text: action, style: 'destructive', onPress: run },
    ]);
  }

  /** Cancelling a paid booking gives the money back; after the deadline the restaurant decides. */
  async function cancelBooking() {
    if (!booking) return;
    const money = onCancel(booking.payment);
    if (!money) return confirmThen('Buchung absagen?', 'Absagen', () => void setStatus('cancelled'));
    const text = `${booking.resource?.name ?? 'Aktivität'}, ${guestName(booking.guest)}.\n${money.text}`;
    if (!money.mayKeep) {
      const yes = await ask('Buchung absagen?', text, 'Nicht absagen', [{ text: 'Absagen', value: true }]);
      return yes ? setStatus('cancelled') : undefined;
    }
    const answer = await ask('Buchung absagen?', text, 'Nicht absagen', [
      { text: 'Zurückgeben', value: 'back' },
      { text: 'Behalten', value: 'keep' },
    ]);
    return answer ? setStatus('cancelled', false, answer === 'keep') : undefined;
  }

  async function remove() {
    if (!booking) return;
    setWorking('delete');
    try {
      await api.deleteResourceBooking(booking.id);
      haptics.success();
      toast.success('Buchung gelöscht.');
      onDeleted(booking.id);
    } catch (e) {
      haptics.warning();
      toast.error(messageFor(e, 'Die Buchung konnte nicht gelöscht werden.'));
    } finally {
      setWorking(null);
    }
  }

  const busy = working !== null;
  const status = booking?.status;
  const open = status === 'pending' || status === 'confirmed';
  /** Nothing to confirm: only the guest can go on, or the restaurant cancels. */
  const paying = status === 'pending' && booking?.waitingFor === 'payment';

  return (
    <Sheet
      visible={!!booking}
      onClose={onClose}
      testID="booking-sheet"
      title={booking?.resource?.name ?? 'Aktivität'}
      subtitle={booking ? formatBookingRange(booking.startsAt, booking.endsAt) : undefined}
      footer={
        booking && !mayUpdate && !mayDelete ? (
          <Text style={styles.readOnly} testID="booking-readonly">
            Dieses Gerät kann Buchungen ansehen, aber nicht ändern.
          </Text>
        ) : booking ? (
          <View style={{ gap: spacing.sm }}>
            {!mayUpdate || paying ? null : status === 'pending' ? (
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
            {mayUpdate && status === 'confirmed' ? (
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
            {!mayUpdate ? null : open ? (
              <View style={styles.actionRow}>
                {paying ? null : (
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
                )}
                <Button
                  variant="destructive"
                  style={{ flex: 1 }}
                  onPress={() => void cancelBooking()}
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
            {/* Deleting for good is a manager's right; a host cancels instead. */}
            {mayDelete ? (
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
            ) : null}
          </View>
        ) : undefined
      }
    >
      {booking ? (
        <View style={{ gap: spacing.sm + 4 }}>
          <StatusLine color={reservationStatusColor(colors, booking.status)} text={bookingStateLabel(booking)} />
          <DetailRow icon={Users} label="Gast" value={guestName(booking.guest)} />
          <DetailRow
            icon={Users}
            label="Personen"
            value={String(booking.partySize)}
          />
          <DetailRow icon={Clock} label="Zeit" value={formatBookingRange(booking.startsAt, booking.endsAt)} />
          {realEmail(booking.guest?.email) ? (
            <DetailRow icon={Mail} label="E-Mail" value={realEmail(booking.guest?.email) ?? ''} />
          ) : null}
          {booking.guest?.phone ? <DetailRow icon={Phone} label="Telefon" value={booking.guest.phone} /> : null}
          {booking.priceCents > 0 ? (
            <DetailRow icon={Wallet} label="Preis" value={formatPriceCents(booking.priceCents)} />
          ) : null}
          {booking.payment ? <DetailRow icon={Wallet} label="Zahlung" value={paymentWords(booking.payment)} /> : null}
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
  selectedId,
  onSelect,
}: {
  resources: Resource[];
  categories: ResourceCategory[];
  selectedId: string | null;
  /** Opens the activity for editing; absent: the list is read-only. */
  onSelect?: (r: Resource) => void;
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
          <Pressable
            key={r.id}
            disabled={!onSelect}
            onPress={() => {
              haptics.selection();
              onSelect?.(r);
            }}
            style={({ pressed }) => [
              styles.item,
              !r.isActive && { opacity: 0.6 },
              r.id === selectedId && { backgroundColor: colors.surfaceContainerHigh },
              pressed && { backgroundColor: colors.surfaceContainerLow },
            ]}
            accessibilityRole={onSelect ? 'button' : undefined}
            accessibilityState={onSelect ? { selected: r.id === selectedId } : undefined}
            accessibilityHint={onSelect ? 'Öffnet die Aktivität zum Bearbeiten' : undefined}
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
          </Pressable>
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
    listCompact: {
      gap: spacing.xs + 2,
    },
    itemBodyCompact: {
      paddingVertical: spacing.sm,
    },
    readOnly: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      paddingVertical: spacing.sm,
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
