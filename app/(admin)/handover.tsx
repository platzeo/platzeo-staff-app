import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ClipboardList, Printer } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { UpcomingList } from '../../components/dashboard/upcoming-list';
import { ReservationDetailSheet } from '../../components/reservations/reservation-detail-sheet';
import { IconButton } from '../../components/ui/icon-button';
import { Screen, ScreenScroll } from '../../components/ui/screen';
import { ErrorState, NoAccessState, Skeleton } from '../../components/ui/states';
import { TwoPane } from '../../components/ui/two-pane';
import { api, guestName, Reservation, tableLabel, UpcomingReservation } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { formatDateFull, formatSince, formatTime, todayISO } from '../../lib/dates';
import { useAppEvent } from '../../lib/events';
import { gridColumns, useLayout } from '../../lib/layout';
import { PERMISSION } from '../../lib/permissions';
import { printHandover } from '../../lib/print';
import { useQuery } from '../../lib/use-query';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

interface HandoverData {
  /** Today's reservations and the parties still seated from an earlier day. */
  today: Reservation[];
  /** Requests from today on that nobody has answered. */
  pending: UpcomingReservation[];
}

const GAP = spacing.sm + 4;

function persons(n: number) {
  return n === 1 ? '1 Gast' : `${n} Gäste`;
}

/**
 * What happened today and what the next shift takes over: numbers of the
 * day, tables that still have guests, requests without an answer and the
 * notes of today's reservations.
 */
export default function HandoverScreen() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { twoPane } = useLayout();
  const { can, restaurant } = useAuth();
  const mayRead = can(PERMISSION.reservationsRead);
  const allDays = can(PERMISSION.reservationsReadAll);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const today = todayISO();

  const query = useQuery<HandoverData>(
    async () => {
      // Every open request, not the ones among the next 50 reservations.
      // A device with the day plan only gets today's from the server.
      const [todays, pending] = await Promise.all([
        api.reservationsByDate(today, { withSeated: true }),
        api.openRequests(),
      ]);
      return { today: todays, pending };
    },
    [today, allDays],
    { refreshMs: 60_000, live: ['reservation'], enabled: mayRead },
  );
  const { reload } = query;
  useAppEvent('reservations-changed', reload);

  const summary = useMemo(() => {
    const all = query.data?.today ?? [];
    // The numbers of the day are today's. A party that has been sitting
    // since the evening before is an open table of this handover and not a
    // guest served today.
    const rows = all.filter((r) => r.date === today);
    const sum = (list: Reservation[]) => list.reduce((n, r) => n + (r.partySize ?? 0), 0);
    const by = (status: string) => rows.filter((r) => r.status === status);
    const completed = by('completed');
    const seatedToday = by('seated');
    const seated = all
      .filter((r) => r.status === 'seated')
      .sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)));
    const expected = rows.filter((r) => r.status === 'confirmed' || r.status === 'pending');
    const walkins = rows.filter((r) => r.source === 'walkin' && r.status !== 'cancelled');
    const notes = rows
      .filter((r) => (r.notes || r.occasion) && r.status !== 'cancelled')
      .sort((a, b) => a.time.localeCompare(b.time));
    return {
      served: sum(completed) + sum(seatedToday),
      completed,
      seated,
      expected,
      walkins,
      noShows: by('no_show'),
      cancelled: by('cancelled'),
      notes,
      sum,
    };
  }, [query.data, today]);

  const pending = query.data?.pending ?? [];

  const numbers: { key: string; label: string; value: string; sub: string }[] = [
    {
      key: 'served',
      label: 'Gäste bewirtet',
      value: String(summary.served),
      sub:
        summary.completed.length === 1
          ? '1 Besuch abgeschlossen'
          : `${summary.completed.length} Besuche abgeschlossen`,
    },
    {
      key: 'seated',
      label: 'Noch im Haus',
      value: String(summary.sum(summary.seated)),
      sub: summary.seated.length === 1 ? 'an 1 Tisch' : `an ${summary.seated.length} Tischen`,
    },
    {
      key: 'expected',
      label: 'Noch erwartet',
      value: String(summary.sum(summary.expected)),
      sub: summary.expected.length === 1 ? '1 Reservierung' : `${summary.expected.length} Reservierungen`,
    },
    {
      key: 'walkins',
      label: 'Walk-ins',
      value: String(summary.walkins.length),
      sub: persons(summary.sum(summary.walkins)),
    },
    {
      key: 'noshows',
      label: 'No-Shows',
      value: String(summary.noShows.length),
      sub: persons(summary.sum(summary.noShows)),
    },
    {
      key: 'cancelled',
      label: 'Absagen',
      value: String(summary.cancelled.length),
      sub: persons(summary.sum(summary.cancelled)),
    },
  ];

  const { itemWidth } = gridColumns(width, 140, GAP, 6);
  const ready = query.status === 'ready';

  function print() {
    printHandover({
      restaurant: restaurant?.name ?? '',
      date: today,
      numbers: numbers.map((n) => ({ label: n.label, value: `${n.value} (${n.sub})` })),
      openTables: summary.seated.map(
        (r) =>
          `${r.table ? tableLabel(r.table.name) : 'Ohne Tisch'}: ${guestName(r.guest)}, ${
            r.partySize
          } Pers., ${formatSince(r)}`,
      ),
      notes: summary.notes.map((r) => ({
        who: `${formatTime(r.time)} ${guestName(r.guest)}`,
        text: [r.occasion, r.notes].filter(Boolean).join(' · '),
      })),
      pending,
    });
  }

  if (!mayRead) {
    return (
      <Screen>
        <ScreenHeader title="Schichtübergabe" showBack backFallback="/(admin)/more" showAvatar={false} />
        <NoAccessState what="den Tagesplan" />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader
        title="Schichtübergabe"
        subtitle={formatDateFull(today)}
        showBack
        backFallback="/(admin)/more"
        showAvatar={false}
        action={
          ready ? (
            <IconButton icon={Printer} label="Übergabe drucken" testID="print-handover" onPress={print} />
          ) : undefined
        }
      />

      <TwoPane
        split="main"
        placeholder={{
          icon: ClipboardList,
          title: 'Keine Reservierung gewählt',
          hint: 'Tippen Sie auf einen besetzten Tisch, eine offene Anfrage oder eine Notiz. Die Reservierung erscheint hier.',
        }}
        detail={
          <ReservationDetailSheet
            visible={!!detailId}
            reservationId={detailId}
            onClose={() => setDetailId(null)}
            onChanged={reload}
          />
        }
      >
        <ScreenScroll
          refreshing={query.refreshing}
          onRefresh={query.refresh}
          testID="handover-scroll"
          contentStyle={{ gap: spacing.lg }}
        >
          <View
            style={styles.measure}
            onLayout={(e) => {
              const w = Math.round(e.nativeEvent.layout.width);
              if (w !== width) setWidth(w);
            }}
          />

          {query.status === 'error' ? (
            <ErrorState message={query.error ?? ''} offline={query.offline} onRetry={query.refresh} />
          ) : null}

          {query.status === 'loading' ? (
            <View style={{ gap: spacing.md }} accessible accessibilityLabel="Wird geladen" testID="loading">
              <Skeleton width="60%" height={18} />
              <Skeleton width="85%" height={14} />
              <Skeleton width="70%" height={14} />
            </View>
          ) : null}

          {ready && width > 0 ? (
            <>
              <View style={styles.grid} testID="handover-numbers">
                {numbers.map((n) => (
                  <View
                    key={n.key}
                    style={[styles.number, { width: itemWidth }]}
                    accessible
                    accessibilityLabel={`${n.label}: ${n.value}, ${n.sub}`}
                    testID={`handover-${n.key}`}
                  >
                    <Text style={styles.numberLabel} numberOfLines={2}>
                      {n.label}
                    </Text>
                    <Text style={styles.numberValue}>{n.value}</Text>
                    <Text style={styles.numberSub}>{n.sub}</Text>
                  </View>
                ))}
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitle} accessibilityRole="header">
                  Noch besetzte Tische
                </Text>
                {summary.seated.length ? (
                  <UpcomingList
                    items={summary.seated}
                    selectedId={twoPane ? detailId : null}
                    onPressItem={setDetailId}
                  />
                ) : (
                  <Text style={styles.quiet} testID="handover-no-open-tables">
                    Kein Tisch ist mehr besetzt.
                  </Text>
                )}
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitle} accessibilityRole="header">
                  Offene Anfragen
                </Text>
                {pending.length ? (
                  <UpcomingList items={pending} selectedId={twoPane ? detailId : null} onPressItem={setDetailId} />
                ) : (
                  <Text style={styles.quiet}>Keine Anfrage wartet auf eine Antwort.</Text>
                )}
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitle} accessibilityRole="header">
                  Notizen des Tages
                </Text>
                {summary.notes.length ? (
                  <View style={styles.notes}>
                    {summary.notes.map((r) => (
                      <Pressable
                        key={r.id}
                        onPress={() => setDetailId(r.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: twoPane && r.id === detailId }}
                        testID={`handover-note-${r.id}`}
                        style={({ pressed }) => [
                          styles.note,
                          twoPane && r.id === detailId && { backgroundColor: colors.surfaceContainerHigh },
                          pressed && { backgroundColor: colors.surfaceContainerLow },
                        ]}
                      >
                        <Text style={styles.noteWho}>
                          {formatTime(r.time)} · {guestName(r.guest)}
                          {r.table ? ` · ${tableLabel(r.table.name)}` : ''}
                        </Text>
                        <Text style={styles.noteText}>{[r.occasion, r.notes].filter(Boolean).join(' · ')}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.quiet}>Zu den Reservierungen von heute gibt es keine Notizen.</Text>
                )}
              </View>
            </>
          ) : null}
        </ScreenScroll>
      </TwoPane>
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    // Zero-height row that reports the width available to the grid.
    measure: {
      height: 0,
      marginBottom: -spacing.lg,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: GAP,
    },
    number: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      padding: spacing.md,
      gap: 2,
    },
    numberLabel: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    numberValue: {
      fontFamily: fonts.displayBold,
      fontSize: 28,
      lineHeight: 34,
      letterSpacing: -0.5,
      color: colors.onSurface,
    },
    numberSub: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.outline,
    },
    section: {
      gap: spacing.sm + 4,
    },
    sectionTitle: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.md,
      color: colors.onSurface,
    },
    quiet: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurfaceVariant,
    },
    notes: {
      gap: spacing.sm,
    },
    note: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm + 4,
      gap: 2,
    },
    noteWho: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    noteText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurfaceVariant,
    },
  });
