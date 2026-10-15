import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import {
  Calendar,
  Clock,
  Mail,
  MapPin,
  Phone,
  Users,
  FileText,
  Sparkles,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { Sheet } from '../ui/sheet';
import { EditReservationModal } from './edit-reservation-modal';
import { Button } from '../ui/button';
import { ErrorState, Skeleton } from '../ui/states';
import {
  api,
  guestName,
  isDeclined,
  realEmail,
  Reservation,
  ReservationStatus,
  sourceLabel,
  statusLabel,
  tableLabel,
} from '../../lib/api';
import { ApiError, messageFor } from '../../lib/errors';
import { appEvents } from '../../lib/events';
import { useAuth } from '../../lib/auth-context';
import { PERMISSION } from '../../lib/permissions';
import { useReservationActions, wayBack } from '../../lib/reservation-actions';
import { formatDateFull, formatDateRelative, formatTime } from '../../lib/dates';
import { fonts, fontSize, reservationStatusColor, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

interface ReservationDetailSheetProps {
  reservationId: string | null;
  visible: boolean;
  onClose: () => void;
  onChanged?: () => void;
  /** Lies on top of another sheet in the tablet's detail pane. */
  stacked?: boolean;
}

type Transition = (status: ReservationStatus) => void;

export function ReservationDetailSheet({
  reservationId,
  visible,
  onClose,
  onChanged,
  stacked,
}: ReservationDetailSheetProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [reservation, setReservation] = useState<Reservation | null>(null);
  // The name of the table's area: the reservation carries the area's id only.
  const [areaName, setAreaName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<{ message: string; offline: boolean } | null>(null);
  const actions = useReservationActions();
  const working = actions.working?.status ?? null;
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  // Date, time, party size, table and notes can be changed while the
  // reservation is still open.
  const mayEdit =
    can(PERMISSION.reservationsUpdate) &&
    !!reservation &&
    (reservation.status === 'pending' || reservation.status === 'confirmed' || reservation.status === 'seated');

  const load = useCallback(async (id: string, isCurrent: () => boolean) => {
    setLoading(true);
    setLoadError(null);
    try {
      const r = await api.reservation(id);
      if (isCurrent()) setReservation(r);
      const areaId = r.table?.areaId;
      // The plan is useful without the name; a failure leaves it out.
      const areas = areaId ? await api.areas().catch(() => []) : [];
      if (isCurrent()) setAreaName(areas.find((a) => a.id === areaId)?.name ?? null);
    } catch (e) {
      if (isCurrent()) {
        setLoadError({
          message: messageFor(e, 'Die Reservierung konnte nicht geladen werden.'),
          offline: e instanceof ApiError && e.isConnectionProblem,
        });
      }
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!visible || !reservationId) {
      setReservation(null);
      setLoadError(null);
      setEditing(false);
      return;
    }
    // Another row was picked while this one was shown (tablet): do not
    // leave the previous guest on screen under the new selection.
    setReservation((prev) => (prev && prev.id !== reservationId ? null : prev));
    let cancelled = false;
    load(reservationId, () => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [reservationId, visible, load]);

  // A swipe in the list next to the pane, or another screen, changed
  // something: show the new status here too.
  // Only while its screen is in front: a reservation left open in the pane
  // of another tab loads when that tab is looked at again.
  const focused = useIsFocused();
  const missedChange = useRef(false);
  useEffect(() => {
    if (!visible || !reservationId) return;
    if (!focused) {
      return appEvents.on('reservations-changed', () => {
        missedChange.current = true;
      });
    }
    if (missedChange.current) {
      missedChange.current = false;
      load(reservationId, () => true);
    }
    return appEvents.on('reservations-changed', () => {
      load(reservationId, () => true);
    });
  }, [visible, reservationId, load, focused]);

  const transition: Transition = (status) => {
    if (!reservation) return;
    actions.change(reservation, status).then((updated) => {
      if (!updated) return;
      // The PATCH answer has no guest and table objects; keep the ones we have.
      setReservation((prev) => (prev ? { ...prev, ...updated, guest: prev.guest, table: prev.table } : prev));
      onChanged?.();
    });
  };

  const name = reservation
    ? guestName(reservation.guest, reservation.guest ? 'Ohne Namen' : 'Gast unbekannt')
    : '';
  const accent = reservation ? reservationStatusColor(colors, reservation.status) : colors.outline;

  return (
    <>
    <Sheet
      visible={visible}
      onClose={onClose}
      testID="reservation-sheet"
      stacked={stacked}
      title={reservation ? name : 'Reservierung'}
      subtitle={
        reservation
          ? `${formatDateRelative(reservation.date)} · ${formatTime(reservation.time)} Uhr · ${reservation.partySize} Pers.`
          : undefined
      }
      footer={
        reservation ? (
          <View style={{ gap: spacing.sm }}>
            <Footer r={reservation} working={working} transition={transition} allowed={actions.allowed} />
            {mayEdit ? (
              <Button
                variant="ghost"
                fullWidth
                onPress={() => setEditing(true)}
                disabled={working !== null}
                testID="action-edit"
              >
                Zeit, Tisch oder Notizen ändern
              </Button>
            ) : null}
          </View>
        ) : undefined
      }
    >
      {loadError && !reservation ? (
        <ErrorState
          plain
          message={loadError.message}
          offline={loadError.offline}
          onRetry={reservationId ? () => load(reservationId, () => true) : undefined}
        />
      ) : null}

      {loading && !reservation ? (
        <View style={{ gap: spacing.md }} accessible accessibilityLabel="Wird geladen" testID="loading">
          <Skeleton width={120} height={14} />
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={styles.row}>
              <Skeleton width={20} height={20} radius={10} />
              <View style={{ flex: 1, gap: 6 }}>
                <Skeleton width={70} height={10} />
                <Skeleton width={i % 2 ? '45%' : '65%'} height={14} />
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {reservation ? (
        <View style={{ gap: spacing.md }}>
          <View style={styles.statusLine} testID="reservation-status">
            <View style={[styles.dot, { backgroundColor: accent }]} />
            <Text style={[styles.statusText, { color: accent }]}>
              {isDeclined(reservation) ? 'Abgelehnt' : statusLabel(reservation.status)}
            </Text>
            {reservation.source ? (
              <Text style={styles.sourceText}>
                {'  ·  '}
                {sourceLabel(reservation.source)}
              </Text>
            ) : null}
          </View>

          <InfoRow icon={Calendar} label="Datum" value={formatDateFull(reservation.date, true)} />
          <InfoRow icon={Clock} label="Uhrzeit" value={`${formatTime(reservation.time)} Uhr`} />
          <InfoRow icon={Users} label="Personen" value={`${reservation.partySize}`} />
          <InfoRow
            icon={MapPin}
            label="Tisch"
            value={reservation.table ? tableLabel(reservation.table.name) : 'Nicht zugewiesen'}
            hint={reservation.table ? (areaName ?? undefined) : undefined}
          />
          {realEmail(reservation.guest?.email) ? (
            <InfoRow icon={Mail} label="E-Mail" value={realEmail(reservation.guest?.email) ?? ''} />
          ) : null}
          {reservation.guest?.phone ? (
            <InfoRow icon={Phone} label="Telefon" value={reservation.guest.phone} />
          ) : null}
          {reservation.occasion ? (
            <InfoRow icon={Sparkles} label="Anlass" value={reservation.occasion} />
          ) : null}
          {reservation.notes ? (
            <InfoRow icon={FileText} label="Notizen" value={reservation.notes} />
          ) : null}
        </View>
      ) : null}
    </Sheet>
    <EditReservationModal
      reservation={reservation}
      visible={visible && editing}
      onClose={() => setEditing(false)}
      onSaved={() => {
        // The answer has no table object: read the reservation again.
        if (reservationId) load(reservationId, () => true);
        onChanged?.();
      }}
      stacked
    />
    </>
  );
}

function Footer({
  r,
  working,
  transition,
  allowed,
}: {
  r: Reservation;
  working: ReservationStatus | null;
  transition: Transition;
  /** May this device set that status? Buttons it may not use are left out. */
  allowed: (status: ReservationStatus) => boolean;
}) {
  const styles = useStyles(makeStyles);
  const busy = working !== null;
  const mayStatus = allowed('confirmed');
  const mayCancel = allowed('cancelled');

  const button = (
    status: ReservationStatus,
    label: string,
    variant: 'primary' | 'secondary' | 'destructive',
    testID: string,
    wide?: boolean,
  ) => (
    <Button
      key={status}
      onPress={() => transition(status)}
      variant={variant}
      loading={working === status}
      disabled={busy && working !== status}
      fullWidth={wide}
      style={wide ? undefined : { flex: 1 }}
      testID={testID}
    >
      {label}
    </Button>
  );

  // A status reached by mistake can be taken back. Bringing a cancelled
  // reservation back is offered only to who may cancel.
  const back = wayBack(r.status, r);
  const mayGoBack = !!back && mayStatus && (r.status !== 'cancelled' || mayCancel);
  const backButton =
    back && mayGoBack ? (
      <Button
        onPress={() => transition(back.to)}
        variant="ghost"
        loading={working === back.to}
        disabled={busy && working !== back.to}
        fullWidth
        testID="action-undo"
      >
        {back.label}
      </Button>
    ) : null;

  const open = r.status === 'pending' || r.status === 'confirmed' || r.status === 'seated';
  if (!open) return backButton;

  // Nothing this device may do with an open reservation: say so instead of
  // showing a sheet without buttons.
  const nothing = r.status === 'seated' ? !mayStatus : !mayStatus && !mayCancel;
  if (nothing) {
    return (
      <Text style={styles.readOnly} testID="reservation-readonly">
        Dieses Gerät kann Reservierungen ansehen, aber nicht ändern.
      </Text>
    );
  }

  if (r.status === 'pending') {
    return (
      <View style={styles.actionRow}>
        {mayCancel ? button('cancelled', 'Absagen', 'destructive', 'action-cancel') : null}
        {mayStatus ? button('confirmed', 'Bestätigen', 'primary', 'action-confirm') : null}
      </View>
    );
  }
  if (r.status === 'confirmed') {
    return (
      <View style={{ gap: spacing.sm }}>
        {mayStatus ? button('seated', 'Gast an den Tisch setzen', 'primary', 'action-seat', true) : null}
        <View style={styles.actionRow}>
          {mayStatus ? button('no_show', 'No-Show', 'secondary', 'action-noshow') : null}
          {mayCancel ? button('cancelled', 'Absagen', 'destructive', 'action-cancel') : null}
        </View>
      </View>
    );
  }
  return (
    <View style={{ gap: spacing.sm }}>
      {button('completed', 'Besuch abschließen', 'primary', 'action-complete', true)}
      {backButton}
    </View>
  );
}

function InfoRow({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}${hint ? `, ${hint}` : ''}`}>
      <View style={styles.iconWrap}>
        <Icon size={18} color={colors.onSurfaceVariant} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowValue}>{value}</Text>
        {hint ? <Text style={styles.muted}>{hint}</Text> : null}
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    statusLine: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      marginRight: spacing.sm,
    },
    statusText: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
    },
    sourceText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.md,
    },
    iconWrap: {
      width: 24,
      paddingTop: 2,
      alignItems: 'center',
    },
    rowLabel: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    rowValue: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.md,
      color: colors.onSurface,
      marginTop: 1,
    },
    muted: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
      marginTop: 1,
    },
    actionRow: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    readOnly: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      paddingVertical: spacing.sm,
    },
  });
