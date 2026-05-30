import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import {
  Armchair,
  CircleSlash,
  Clock,
  Link2,
  MapPin,
  Tag,
  UserCheck,
  Users,
  UtensilsCrossed,
} from 'lucide-react-native';
import { Sheet } from '../ui/sheet';
import type { Area, Reservation, Table, TableStatus } from '../../lib/api';
import { tableLabel, tableStatusLabel } from '../../lib/api';
import {
  borderRadius,
  colors,
  fonts,
  fontSize,
  spacing,
} from '../../lib/theme';
import { STATUS_COLOR, STATUS_TINT } from './floor-plan-view';

const STATUS_ORDER: TableStatus[] = ['free', 'reserved', 'occupied', 'maintenance'];

function currentHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes(),
  ).padStart(2, '0')}`;
}

interface TableInfoSheetProps {
  table: Table | null;
  tables: Table[];
  reservations: Reservation[];
  areas?: Area[];
  onClose: () => void;
  onChangeStatus: (tableId: string, status: TableStatus) => void;
  working?: boolean;
}

export function TableInfoSheet({
  table,
  tables,
  reservations,
  areas = [],
  onClose,
  onChangeStatus,
  working = false,
}: TableInfoSheetProps) {
  const areaName = useMemo(() => {
    if (!table) return null;
    if (table.area) return table.area;
    if (table.areaId) {
      const a = areas.find((x) => x.id === table.areaId);
      return a?.name ?? null;
    }
    return null;
  }, [table, areas]);
  const partition = useMemo(() => {
    if (!table) return { current: null as Reservation | null, next: null as Reservation | null };
    const now = currentHHMM();
    const forTable = reservations
      .filter(
        (r) =>
          r.table?.id === table.id ||
          r.tableId === table.id ||
          r.combinedTableIds?.includes(table.id),
      )
      .sort((a, b) => a.time.localeCompare(b.time));
    const current = forTable.find((r) => r.status === 'seated') ?? null;
    const next =
      forTable.find(
        (r) =>
          (r.status === 'confirmed' || r.status === 'pending') && r.time >= now,
      ) ?? null;
    return { current, next };
  }, [table, reservations]);

  const combinablePartners = useMemo(() => {
    if (!table?.combinableWith?.length) return [] as string[];
    return table.combinableWith
      .map((id) => tables.find((t) => t.id === id)?.name)
      .filter((n): n is string => Boolean(n));
  }, [table, tables]);

  return (
    <Sheet
      visible={!!table}
      onClose={onClose}
      title={table ? tableLabel(table.name) : ''}
      subtitle={areaName ?? undefined}
    >
      {table && (
        <View style={{ gap: spacing.lg }}>
          {/* Status chip + area */}
          <View style={styles.chipRow}>
            <View
              style={[
                styles.statusChip,
                {
                  backgroundColor: STATUS_TINT[table.status],
                  borderColor: STATUS_COLOR[table.status],
                },
              ]}
            >
              <View
                style={[
                  styles.dot,
                  { backgroundColor: STATUS_COLOR[table.status] },
                ]}
              />
              <Text
                style={[styles.chipText, { color: STATUS_COLOR[table.status] }]}
              >
                {tableStatusLabel(table.status)}
              </Text>
            </View>
            {areaName ? (
              <View style={styles.areaPill}>
                <MapPin size={12} color={colors.onSurfaceVariant} />
                <Text style={styles.areaText}>{areaName}</Text>
              </View>
            ) : null}
          </View>

          {/* Current / next reservation */}
          {(partition.current || partition.next) && (
            <View style={{ gap: spacing.sm }}>
              {partition.current ? (
                <ReservationRow
                  label="Aktuell eingesetzt"
                  reservation={partition.current}
                  accent={STATUS_COLOR.occupied}
                />
              ) : null}
              {partition.next ? (
                <ReservationRow
                  label="Nächste Reservierung"
                  reservation={partition.next}
                  accent={STATUS_COLOR.reserved}
                />
              ) : null}
            </View>
          )}

          {/* Details */}
          <View style={{ gap: spacing.sm }}>
            <Text style={styles.sectionLabel}>Details</Text>
            <View style={{ gap: spacing.xs + 2 }}>
              <DetailRow
                icon={<Users size={14} color={colors.onSurfaceVariant} />}
                label="Kapazität"
                value={`${table.minCapacity}–${table.maxCapacity} Personen`}
              />
              <DetailRow
                icon={<Armchair size={14} color={colors.onSurfaceVariant} />}
                label="Form / Größe"
                value={`${table.shape === 'round' ? 'Rund' : 'Rechteckig'} · ${(table.size ?? 'md').toUpperCase()}`}
              />
              {combinablePartners.length > 0 && (
                <DetailRow
                  icon={<Link2 size={14} color={colors.onSurfaceVariant} />}
                  label="Kombinierbar"
                  value={combinablePartners.join(', ')}
                />
              )}
              {table.tags && table.tags.length > 0 ? (
                <DetailRow
                  icon={<Tag size={14} color={colors.onSurfaceVariant} />}
                  label="Tags"
                  value={table.tags.join(', ')}
                />
              ) : null}
              <DetailRow
                icon={
                  <UtensilsCrossed size={14} color={colors.onSurfaceVariant} />
                }
                label="Online buchbar"
                value={table.isOnlineBookable ? 'Ja' : 'Nein'}
              />
            </View>
          </View>

          {/* Status actions */}
          <View style={{ gap: spacing.sm }}>
            <Text style={styles.sectionLabel}>Status ändern</Text>
            <View style={styles.statusGrid}>
              {STATUS_ORDER.map((s) => {
                const isCurrent = table.status === s;
                return (
                  <Pressable
                    key={s}
                    disabled={working}
                    onPress={() => onChangeStatus(table.id, s)}
                    style={({ pressed }) => [
                      styles.statusBtn,
                      {
                        backgroundColor: isCurrent
                          ? STATUS_TINT[s]
                          : colors.surfaceContainerLowest,
                        borderColor: isCurrent
                          ? STATUS_COLOR[s]
                          : colors.outlineVariant,
                        opacity: pressed ? 0.85 : working ? 0.5 : 1,
                      },
                    ]}
                  >
                    <View
                      style={[styles.dot, { backgroundColor: STATUS_COLOR[s] }]}
                    />
                    <Text
                      style={[
                        styles.statusBtnText,
                        {
                          color: isCurrent
                            ? STATUS_COLOR[s]
                            : colors.onSurface,
                          fontFamily: isCurrent
                            ? fonts.sansBold
                            : fonts.sansMedium,
                        },
                      ]}
                    >
                      {tableStatusLabel(s)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Quick actions */}
          <View style={{ gap: spacing.sm }}>
            <Text style={styles.sectionLabel}>Schnellaktionen</Text>
            <QuickAction
              icon={<UserCheck size={16} color={colors.onSurface} />}
              label="Gast einchecken"
              onPress={() => {
                onClose();
                router.push('/guest-checkin');
              }}
            />
            {table.status !== 'free' && (
              <QuickAction
                icon={<CircleSlash size={16} color={colors.onSurface} />}
                label="Tisch freigeben"
                onPress={() => onChangeStatus(table.id, 'free')}
              />
            )}
          </View>
        </View>
      )}
    </Sheet>
  );
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailLabelWrap}>
        {icon}
        <Text style={styles.detailLabel}>{label}</Text>
      </View>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

function ReservationRow({
  label,
  reservation,
  accent,
}: {
  label: string;
  reservation: Reservation;
  accent: string;
}) {
  const g = reservation.guest;
  const name =
    [g?.firstName, g?.lastName].filter(Boolean).join(' ') ||
    g?.email ||
    'Gast';
  return (
    <View
      style={[
        styles.reservationCard,
        {
          backgroundColor: accent + '14',
          borderColor: accent + '55',
        },
      ]}
    >
      <Text style={[styles.resLabel, { color: accent }]}>{label}</Text>
      <Text style={styles.resName}>{name}</Text>
      <View style={styles.resMetaRow}>
        <View style={styles.resMeta}>
          <Clock size={12} color={colors.onSurfaceVariant} />
          <Text style={styles.resMetaText}>{reservation.time}</Text>
        </View>
        <View style={styles.resMeta}>
          <Users size={12} color={colors.onSurfaceVariant} />
          <Text style={styles.resMetaText}>
            {reservation.partySize}{' '}
            {reservation.partySize === 1 ? 'Person' : 'Personen'}
          </Text>
        </View>
      </View>
      {reservation.notes ? (
        <Text style={styles.resNotes}>„{reservation.notes}“</Text>
      ) : null}
    </View>
  );
}

function QuickAction({
  icon,
  label,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.quickAction,
        { opacity: pressed ? 0.85 : 1 },
      ]}
    >
      {icon}
      <Text style={styles.quickActionText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  chipText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  areaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  areaText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
  },
  sectionLabel: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  detailLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    width: 130,
  },
  detailLabel: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
  },
  detailValue: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
  statusGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  statusBtn: {
    flexBasis: '47%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
  },
  statusBtnText: {
    fontSize: fontSize.sm,
  },
  reservationCard: {
    borderRadius: borderRadius.md,
    borderWidth: 1,
    padding: spacing.md,
    gap: 2,
  },
  resLabel: {
    fontFamily: fonts.sansBold,
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  resName: {
    fontFamily: fonts.displaySemibold,
    fontSize: fontSize.md,
    color: colors.onSurface,
  },
  resMetaRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: 4,
  },
  resMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  resMetaText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
  },
  resNotes: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    fontStyle: 'italic',
    marginTop: 4,
  },
  quickAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceContainerLow,
  },
  quickActionText: {
    fontFamily: fonts.sansMedium,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
});
