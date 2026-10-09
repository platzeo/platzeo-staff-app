import { useMemo } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Armchair, Globe, Link2, Tag, Users } from 'lucide-react-native';
import { Sheet } from '../ui/sheet';
import { Button } from '../ui/button';
import { useInPane } from '../ui/two-pane';
import { ChoiceRow } from '../reservations/form-parts';
import type { Area, Reservation, Table, TableStatus, Tag as TagRow } from '../../lib/api';
import { guestName, tableLabel, tableStatusLabel } from '../../lib/api';
import { formatSince, formatTime, nowHHMM, todayISO } from '../../lib/dates';
import { spacing, tableStatusColor } from '../../lib/theme';
import { useTheme } from '../../lib/theme-context';
import { useAuth } from '../../lib/auth-context';
import { PERMISSION } from '../../lib/permissions';
import { Block, DetailRow, SectionTitle, SlotRow, StatusLine } from './sheet-parts';

const STATUS_ORDER: TableStatus[] = ['free', 'reserved', 'occupied', 'maintenance'];

const SIZE_NAME: Record<string, string> = { sm: 'klein', md: 'mittel', lg: 'groß' };

interface TableInfoSheetProps {
  table: Table | null;
  tables: Table[];
  /**
   * Today's reservations and, with them, the parties seated on an earlier
   * day that are still at their tables.
   */
  reservations: Reservation[];
  areas?: Area[];
  /** The restaurant's tags. A table only carries their ids. */
  tags?: TagRow[];
  onClose: () => void;
  onChangeStatus: (tableId: string, status: TableStatus) => void;
  working?: boolean;
  /** Open the reservation that sits at or comes to this table. */
  onOpenReservation?: (id: string) => void;
  /** Lies on top of another sheet in the tablet's detail pane. */
  stacked?: boolean;
}

/** Detail of one table: who sits there, who comes next, and its status. */
export function TableInfoSheet({
  table,
  tables,
  reservations,
  areas = [],
  tags = [],
  onClose,
  onChangeStatus,
  working = false,
  onOpenReservation,
  stacked,
}: TableInfoSheetProps) {
  const { colors } = useTheme();
  const { can } = useAuth();
  const inPane = useInPane();
  const maySetStatus = can(PERMISSION.tablesSetStatus);
  const mayScan = can(PERMISSION.loyaltyScan) || can(PERMISSION.reservationsStatus);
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
    const now = nowHHMM();
    const today = todayISO();
    const forTable = reservations
      .filter(
        (r) =>
          r.table?.id === table.id ||
          r.tableId === table.id ||
          r.combinedTableIds?.includes(table.id),
      )
      .sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)));
    // The party that has been sitting longest, also one of the evening before.
    const current = forTable.find((r) => r.status === 'seated') ?? null;
    const next =
      forTable.find(
        (r) =>
          r.date === today &&
          (r.status === 'confirmed' || r.status === 'pending') &&
          formatTime(r.time) >= now,
      ) ?? null;
    return { current, next };
  }, [table, reservations]);

  const combinablePartners = useMemo(() => {
    if (!table?.combinableWith?.length) return [] as string[];
    return table.combinableWith
      .map((id) => tables.find((t) => t.id === id)?.name)
      .filter((n): n is string => Boolean(n));
  }, [table, tables]);

  // Names of the table's tags; ids that no longer exist are left out.
  const tagNames = useMemo(() => {
    if (!table?.tags?.length) return [] as string[];
    const byId = new Map(tags.map((t) => [t.id, t.name]));
    return table.tags.map((id) => byId.get(id)).filter((n): n is string => Boolean(n));
  }, [table, tags]);

  const slot = (r: Reservation) => [
    `${formatTime(r.time)} Uhr`,
    r.partySize === 1 ? '1 Person' : `${r.partySize} Personen`,
  ];

  return (
    <Sheet
      visible={!!table}
      onClose={onClose}
      testID="table-sheet"
      stacked={stacked}
      title={table ? tableLabel(table.name) : ''}
      subtitle={areaName ?? undefined}
    >
      {table && (
        <View style={styles.body}>
          <StatusLine
            color={tableStatusColor(colors, table.status)}
            text={tableStatusLabel(table.status)}
          />

          {partition.current || partition.next ? (
            <Block>
              {partition.current ? (
                <SlotRow
                  label="Jetzt am Tisch"
                  title={guestName(partition.current.guest)}
                  lines={
                    partition.current.date < todayISO()
                      ? [formatSince(partition.current.date, partition.current.time), slot(partition.current)[1]]
                      : slot(partition.current)
                  }
                  note={partition.current.notes}
                  accent={colors.statusSeated}
                  testID="table-current"
                  onPress={onOpenReservation ? () => onOpenReservation(partition.current!.id) : undefined}
                />
              ) : null}
              {partition.next ? (
                <SlotRow
                  label="Nächste Reservierung"
                  title={guestName(partition.next.guest)}
                  lines={slot(partition.next)}
                  note={partition.next.notes}
                  accent={colors.statusPending}
                  testID="table-next"
                  onPress={onOpenReservation ? () => onOpenReservation(partition.next!.id) : undefined}
                />
              ) : null}
            </Block>
          ) : null}

          {/* A device that may not change the status sees it, in the line
              above, and no control. */}
          {maySetStatus ? (
            <ChoiceRow<TableStatus>
              label="Status ändern"
              testID="table-status"
              value={table.status}
              onChange={(s) => {
                if (working || s === table.status) return;
                const seated = partition.current;
                // The server completes the party sitting at a table that is
                // set to "Frei", so say whose visit that ends.
                if (s === 'free' && seated) {
                  Alert.alert(
                    'Tisch freigeben?',
                    `Der Besuch von ${guestName(seated.guest)} (${
                      seated.partySize === 1 ? '1 Person' : `${seated.partySize} Personen`
                    }, ${formatSince(seated.date, seated.time)}) wird damit abgeschlossen.`,
                    [
                      { text: 'Abbrechen', style: 'cancel' },
                      { text: 'Freigeben', onPress: () => onChangeStatus(table.id, s) },
                    ],
                  );
                  return;
                }
                onChangeStatus(table.id, s);
              }}
              options={STATUS_ORDER.map((s) => ({ value: s, label: tableStatusLabel(s) }))}
            />
          ) : null}

          <Block>
            <SectionTitle>Details</SectionTitle>
            <DetailRow
              icon={Users}
              label="Plätze"
              value={`${table.minCapacity}–${table.maxCapacity} Personen`}
            />
            <DetailRow
              icon={Armchair}
              label="Form"
              value={`${table.shape === 'round' ? 'Rund' : 'Rechteckig'}, ${SIZE_NAME[table.size ?? 'md'] ?? 'mittel'}`}
            />
            {combinablePartners.length > 0 ? (
              <DetailRow
                icon={Link2}
                label="Kombinierbar mit"
                value={combinablePartners.map((n) => tableLabel(n)).join(', ')}
              />
            ) : null}
            {tagNames.length > 0 ? (
              <DetailRow icon={Tag} label="Merkmale" value={tagNames.join(', ')} />
            ) : null}
            <DetailRow
              icon={Globe}
              label="Online buchbar"
              value={table.isOnlineBookable ? 'Ja' : 'Nein'}
            />
          </Block>

          {mayScan ? (
            <Button
              variant="secondary"
              fullWidth
              testID="table-scan-guest"
              onPress={() => {
                // A bottom sheet is a window of its own and would cover the
                // scanner; the pane of a tablet can stay as it is.
                if (!inPane) onClose();
                router.push('/guest-checkin');
              }}
            >
              QR-Code eines Gastes scannen
            </Button>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.lg,
  },
});
