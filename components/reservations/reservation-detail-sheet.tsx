import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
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
import { Button } from '../ui/button';
import { ErrorState, Skeleton } from '../ui/states';
import {
  api,
  guestName,
  Reservation,
  ReservationStatus,
  sourceLabel,
  statusLabel,
  tableLabel,
} from '../../lib/api';
import { ApiError, messageFor } from '../../lib/errors';
import { toast } from '../../lib/toast';
import { formatDateFull, formatDateRelative, formatTime } from '../../lib/dates';
import { fonts, fontSize, reservationStatusColor, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

interface ReservationDetailSheetProps {
  reservationId: string | null;
  visible: boolean;
  onClose: () => void;
  onChanged?: () => void;
}

type Transition = (status: ReservationStatus) => void;

const DONE_MESSAGE: Partial<Record<ReservationStatus, string>> = {
  confirmed: 'Reservierung bestätigt.',
  seated: 'Gast ist am Tisch.',
  completed: 'Besuch abgeschlossen.',
  cancelled: 'Reservierung abgesagt.',
  no_show: 'Als No-Show markiert.',
};

export function ReservationDetailSheet({
  reservationId,
  visible,
  onClose,
  onChanged,
}: ReservationDetailSheetProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<{ message: string; offline: boolean } | null>(null);
  const [working, setWorking] = useState<ReservationStatus | null>(null);

  const load = useCallback(async (id: string, isCurrent: () => boolean) => {
    setLoading(true);
    setLoadError(null);
    try {
      const r = await api.reservation(id);
      if (isCurrent()) setReservation(r);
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
      return;
    }
    let cancelled = false;
    load(reservationId, () => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [reservationId, visible, load]);

  async function apply(status: ReservationStatus) {
    if (!reservation) return;
    setWorking(status);
    try {
      const updated = await api.updateReservation(reservation.id, { status });
      // The PATCH answer has no guest and table objects; keep the ones we have.
      setReservation((prev) => (prev ? { ...prev, ...updated, guest: prev.guest, table: prev.table } : prev));
      toast.success(DONE_MESSAGE[status] ?? 'Gespeichert.');
      onChanged?.();
    } catch (e) {
      toast.error(messageFor(e, 'Die Änderung konnte nicht gespeichert werden.'));
    } finally {
      setWorking(null);
    }
  }

  const transition: Transition = (status) => {
    if (!reservation) return;
    const who = `${guestName(reservation.guest)}, ${formatTime(reservation.time)} Uhr, ${reservation.partySize} Pers.`;
    if (status === 'cancelled') {
      Alert.alert('Reservierung absagen?', who, [
        { text: 'Nicht absagen', style: 'cancel' },
        { text: 'Absagen', style: 'destructive', onPress: () => apply(status) },
      ]);
    } else if (status === 'no_show') {
      Alert.alert('Als No-Show markieren?', who, [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'No-Show', style: 'destructive', onPress: () => apply(status) },
      ]);
    } else {
      apply(status);
    }
  };

  const name = reservation
    ? guestName(reservation.guest, reservation.guest ? 'Ohne Namen' : 'Gast unbekannt')
    : '';
  const accent = reservation ? reservationStatusColor(colors, reservation.status) : colors.outline;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      testID="reservation-sheet"
      title={reservation ? name : 'Reservierung'}
      subtitle={
        reservation
          ? `${formatDateRelative(reservation.date)} · ${formatTime(reservation.time)} Uhr · ${reservation.partySize} Pers.`
          : undefined
      }
      footer={reservation ? <Footer r={reservation} working={working} transition={transition} /> : undefined}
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
              {statusLabel(reservation.status)}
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
            hint={reservation.table?.area ?? undefined}
          />
          {reservation.guest?.email ? (
            <InfoRow icon={Mail} label="E-Mail" value={reservation.guest.email} />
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
  );
}

function Footer({
  r,
  working,
  transition,
}: {
  r: Reservation;
  working: ReservationStatus | null;
  transition: Transition;
}) {
  const styles = useStyles(makeStyles);
  const busy = working !== null;

  if (r.status === 'pending') {
    return (
      <View style={styles.actionRow}>
        <Button
          onPress={() => transition('cancelled')}
          variant="destructive"
          loading={working === 'cancelled'}
          disabled={busy && working !== 'cancelled'}
          style={{ flex: 1 }}
          testID="action-cancel"
        >
          Absagen
        </Button>
        <Button
          onPress={() => transition('confirmed')}
          variant="primary"
          loading={working === 'confirmed'}
          disabled={busy && working !== 'confirmed'}
          style={{ flex: 1 }}
          testID="action-confirm"
        >
          Bestätigen
        </Button>
      </View>
    );
  }
  if (r.status === 'confirmed') {
    return (
      <View style={{ gap: spacing.sm }}>
        <Button
          onPress={() => transition('seated')}
          variant="primary"
          loading={working === 'seated'}
          disabled={busy && working !== 'seated'}
          fullWidth
          testID="action-seat"
        >
          Gast an den Tisch setzen
        </Button>
        <View style={styles.actionRow}>
          <Button
            onPress={() => transition('no_show')}
            variant="secondary"
            loading={working === 'no_show'}
            disabled={busy && working !== 'no_show'}
            style={{ flex: 1 }}
            testID="action-noshow"
          >
            No-Show
          </Button>
          <Button
            onPress={() => transition('cancelled')}
            variant="destructive"
            loading={working === 'cancelled'}
            disabled={busy && working !== 'cancelled'}
            style={{ flex: 1 }}
            testID="action-cancel"
          >
            Absagen
          </Button>
        </View>
      </View>
    );
  }
  if (r.status === 'seated') {
    return (
      <Button
        onPress={() => transition('completed')}
        variant="primary"
        loading={working === 'completed'}
        disabled={busy}
        fullWidth
        testID="action-complete"
      >
        Besuch abschließen
      </Button>
    );
  }
  return null;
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
  });
