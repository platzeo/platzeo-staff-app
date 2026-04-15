import { useEffect, useState } from 'react';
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
import { Sheet } from '../ui/sheet';
import { Button } from '../ui/button';
import {
  api,
  Reservation,
  ReservationStatus,
  statusLabel,
} from '../../lib/api';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

interface ReservationDetailSheetProps {
  reservationId: string | null;
  visible: boolean;
  onClose: () => void;
  onChanged?: () => void;
}

const statusColors: Record<string, string> = {
  confirmed: colors.statusConfirmed,
  pending: colors.statusPending,
  seated: colors.statusSeated,
  cancelled: colors.statusCancelled,
  no_show: colors.statusNoShow,
  completed: colors.statusCompleted,
};

export function ReservationDetailSheet({
  reservationId,
  visible,
  onClose,
  onChanged,
}: ReservationDetailSheetProps) {
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState<ReservationStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !reservationId) {
      setReservation(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const r = await api.reservation(reservationId);
        if (!cancelled) setReservation(r);
      } catch (e: any) {
        if (!cancelled) setError(e.message || 'Fehler beim Laden');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reservationId, visible]);

  async function transition(status: ReservationStatus, confirmText?: string) {
    if (!reservation) return;
    const doIt = async () => {
      setWorking(status);
      setError(null);
      try {
        const updated = await api.updateReservation(reservation.id, { status });
        setReservation(updated);
        onChanged?.();
      } catch (e: any) {
        setError(e.message || 'Aktion fehlgeschlagen');
      } finally {
        setWorking(null);
      }
    };
    if (confirmText) {
      Alert.alert('Bestätigen', confirmText, [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'OK', style: 'destructive', onPress: doIt },
      ]);
    } else {
      doIt();
    }
  }

  const guestName = reservation?.guest
    ? `${reservation.guest.firstName ?? ''} ${reservation.guest.lastName ?? ''}`.trim() ||
      'Gast'
    : 'Gast unbekannt';

  const accent = reservation
    ? statusColors[reservation.status] ?? colors.onSurfaceVariant
    : colors.onSurfaceVariant;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={reservation ? guestName : loading ? 'Wird geladen…' : 'Reservierung'}
      subtitle={
        reservation
          ? `${formatDate(reservation.date)} · ${fmtTime(reservation.time)} · ${reservation.partySize} Pers.`
          : undefined
      }
      footer={reservation ? renderFooter(reservation, working, transition) : undefined}
    >
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {loading && !reservation ? (
        <View style={styles.loadingBox}>
          <Text style={styles.muted}>Wird geladen…</Text>
        </View>
      ) : null}

      {reservation ? (
        <View style={{ gap: spacing.md }}>
          <View style={[styles.statusPill, { backgroundColor: accent + '15' }]}>
            <View style={[styles.dot, { backgroundColor: accent }]} />
            <Text style={[styles.statusText, { color: accent }]}>
              {statusLabel(reservation.status)}
            </Text>
            {reservation.source ? (
              <Text style={styles.sourceText}>
                {' '}
                · {sourceLabel(reservation.source)}
              </Text>
            ) : null}
          </View>

          <InfoRow
            icon={Calendar}
            label="Datum"
            value={formatDate(reservation.date, true)}
          />
          <InfoRow icon={Clock} label="Uhrzeit" value={fmtTime(reservation.time)} />
          <InfoRow
            icon={Users}
            label="Personen"
            value={`${reservation.partySize}`}
          />
          <InfoRow
            icon={MapPin}
            label="Tisch"
            value={reservation.table?.name ?? 'Nicht zugewiesen'}
            hint={reservation.table?.area ?? undefined}
          />
          {reservation.guest?.email ? (
            <InfoRow
              icon={Mail}
              label="E-Mail"
              value={reservation.guest.email}
            />
          ) : null}
          {reservation.guest?.phone ? (
            <InfoRow
              icon={Phone}
              label="Telefon"
              value={reservation.guest.phone}
            />
          ) : null}
          {reservation.occasion ? (
            <InfoRow
              icon={Sparkles}
              label="Anlass"
              value={reservation.occasion}
            />
          ) : null}
          {reservation.notes ? (
            <InfoRow icon={FileText} label="Notizen" value={reservation.notes} />
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}

function renderFooter(
  r: Reservation,
  working: ReservationStatus | null,
  transition: (status: ReservationStatus, confirmText?: string) => void,
) {
  const busy = working !== null;

  if (r.status === 'pending') {
    return (
      <View style={styles.actionRow}>
        <Button
          onPress={() => transition('cancelled', 'Reservierung wirklich absagen?')}
          variant="destructive"
          loading={working === 'cancelled'}
          disabled={busy && working !== 'cancelled'}
          style={{ flex: 1 }}
        >
          Absagen
        </Button>
        <Button
          onPress={() => transition('confirmed')}
          variant="primary"
          loading={working === 'confirmed'}
          disabled={busy && working !== 'confirmed'}
          style={{ flex: 1 }}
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
        >
          Gast gesetzt
        </Button>
        <View style={styles.actionRow}>
          <Button
            onPress={() =>
              transition('no_show', 'Als No-Show markieren?')
            }
            variant="secondary"
            loading={working === 'no_show'}
            disabled={busy && working !== 'no_show'}
            style={{ flex: 1 }}
          >
            No-Show
          </Button>
          <Button
            onPress={() => transition('cancelled', 'Reservierung absagen?')}
            variant="destructive"
            loading={working === 'cancelled'}
            disabled={busy && working !== 'cancelled'}
            style={{ flex: 1 }}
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
  icon: any;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.iconWrap}>
        <Icon size={16} color={colors.onSurfaceVariant} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowValue}>{value}</Text>
        {hint ? <Text style={styles.muted}>{hint}</Text> : null}
      </View>
    </View>
  );
}

function fmtTime(time: string) {
  return time?.substring(0, 5) ?? '';
}

function formatDate(date: string, long = false) {
  const d = new Date(date + 'T12:00:00');
  return d.toLocaleDateString('de-DE', {
    weekday: long ? 'long' : 'short',
    day: '2-digit',
    month: long ? 'long' : '2-digit',
    year: long ? 'numeric' : undefined,
  });
}

function sourceLabel(s: string) {
  switch (s) {
    case 'walkin':
      return 'Walk-in';
    case 'phone':
      return 'Telefon';
    case 'online':
      return 'Online';
    case 'google':
      return 'Google';
    case 'api':
      return 'API';
    default:
      return s;
  }
}

const styles = StyleSheet.create({
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.xs,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  sourceText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  rowLabel: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  rowValue: {
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurface,
    marginTop: 2,
  },
  muted: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  loadingBox: {
    padding: spacing.lg,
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
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
