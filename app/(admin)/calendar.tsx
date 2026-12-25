import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { UpcomingList } from '../../components/dashboard/upcoming-list';
import { ReservationDetailSheet } from '../../components/reservations/reservation-detail-sheet';
import { DayFact } from '../../components/reservations/day-fact';
import { WaitlistDay } from '../../components/reservations/waitlist-day';
import { NewReservationModal } from '../../components/reservations/new-reservation-modal';
import { Sheet } from '../../components/ui/sheet';
import { Button } from '../../components/ui/button';
import { IconButton } from '../../components/ui/icon-button';
import { isoDate, MonthGrid, monthLabel, monthWeeks, type DayInfo } from '../../components/ui/month-grid';
import { Screen, ScreenScroll, useContentInsets } from '../../components/ui/screen';
import { ErrorState, NoAccessState, Skeleton } from '../../components/ui/states';
import { TwoPane } from '../../components/ui/two-pane';
import { api, Reservation } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { formatDateFull, formatDateShort, todayISO } from '../../lib/dates';
import { specialDayOn, specialDayText, useSpecialDays } from '../../lib/day-facts';
import { useTabBack } from '../../lib/back';
import { useAppEvent } from '../../lib/events';
import { useLayout } from '../../lib/layout';
import { PERMISSION } from '../../lib/permissions';
import { useReservationActions } from '../../lib/reservation-actions';
import { useQuery } from '../../lib/use-query';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';

export default function CalendarScreen() {
  const styles = useStyles(makeStyles);
  const sides = useContentInsets();
  const today = todayISO();
  const [year, setYear] = useState(() => Number(today.slice(0, 4)));
  const [month, setMonth] = useState(() => Number(today.slice(5, 7)));
  const { twoPane } = useLayout();
  const { can } = useAuth();
  const mayRead = can(PERMISSION.reservationsReadAll);
  const mayCreate = can(PERMISSION.reservationsCreate);
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  // Next to the month a tablet shows today until another day is picked or
  // the pane is closed. A phone opens a day only when it is tapped.
  const [showToday, setShowToday] = useState(true);
  const selectedDate = pickedDate ?? (twoPane && showToday ? today : null);
  const setSelectedDate = (iso: string | null) => {
    setPickedDate(iso);
    if (iso === null) setShowToday(false);
  };
  const [detailId, setDetailId] = useState<string | null>(null);
  useTabBack('start');
  const [newOpen, setNewOpen] = useState(false);
  // Height left for the grid, so a month fits without scrolling where the
  // screen is tall enough.
  const [bodyHeight, setBodyHeight] = useState(0);

  const summary = useQuery(() => api.reservationSummary(year, month), [year, month], { enabled: mayRead });
  const counts = summary.data;
  const specialDays = useSpecialDays(
    isoDate(year, month, 1),
    isoDate(year, month, new Date(year, month, 0).getDate()),
    mayRead,
  );

  const day = useQuery<Reservation[]>(
    () => api.reservationsByDate(selectedDate as string),
    [selectedDate],
    { enabled: !!selectedDate && mayRead },
  );
  const actions = useReservationActions();

  const maxCount = useMemo(() => Math.max(1, ...Object.values(counts ?? {})), [counts]);

  const dayInfo = (iso: string): DayInfo | undefined => {
    const count = counts?.[iso] ?? 0;
    const special = specialDayOn(specialDays, iso);
    if (!count && !special) return undefined;
    const spoken = [
      count ? (count === 1 ? '1 Reservierung' : `${count} Reservierungen`) : '',
      special ? specialDayText(special) : '',
    ];
    return {
      note: count ? String(count) : undefined,
      noteLabel: spoken.filter(Boolean).join(', '),
      heat: count / maxCount,
      mark: special ? (special.hours ? 'special' : 'closed') : undefined,
    };
  };

  function shift(delta: number) {
    let m = month + delta;
    let y = year;
    if (m > 12) {
      m = 1;
      y++;
    } else if (m < 1) {
      m = 12;
      y--;
    }
    setMonth(m);
    setYear(y);
  }

  const isCurrentMonth = today.startsWith(`${year}-${String(month).padStart(2, '0')}`);
  const weeks = monthWeeks(year, month).length;
  // Weekday row (about 28) plus 4 dp between rows; cells between 44 and 96.
  const cellHeight = bodyHeight
    ? Math.max(44, Math.min(96, Math.floor((bodyHeight - 28 - 4 * weeks - 72) / weeks)))
    : 56;

  function reloadAfterWrite() {
    summary.reload();
    if (selectedDate) day.reload();
  }
  useAppEvent('reservations-changed', reloadAfterWrite);

  if (!mayRead) {
    return (
      <Screen>
        <ScreenHeader title="Kalender" />
        <NoAccessState what="den Kalender" />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title="Kalender" subtitle="Reservierungen pro Tag" />

      <TwoPane
        split="main"
        placeholder={{
          icon: CalendarDays,
          title: 'Kein Tag gewählt',
          hint: 'Tippen Sie im Monat auf einen Tag. Seine Reservierungen erscheinen hier.',
        }}
        detail={
          <>
            <Sheet
              visible={!!selectedDate}
              onClose={() => {
                setDetailId(null);
                setSelectedDate(null);
              }}
              testID="day-sheet"
              title={selectedDate ? formatDateFull(selectedDate, true) : ''}
              subtitle={day.status === 'ready' ? daySubtitle(day.data ?? []) : undefined}
              footer={
                selectedDate && selectedDate >= today && mayCreate ? (
                  <Button onPress={() => setNewOpen(true)} variant="primary" fullWidth testID="day-new-reservation">
                    Reservierung anlegen
                  </Button>
                ) : undefined
              }
            >
              {selectedDate ? (
                <>
                  <DayFact date={selectedDate} />
                  {selectedDate >= today ? <WaitlistDay date={selectedDate} /> : null}
                </>
              ) : null}
              {day.status === 'error' ? (
                <ErrorState plain message={day.error ?? ''} offline={day.offline} onRetry={day.refresh} />
              ) : (
                <UpcomingList
                  plain
                  items={day.data ?? []}
                  loading={day.status === 'loading'}
                  emptyText="Keine Reservierungen an diesem Tag"
                  swipe={{ allowed: actions.allowed, onAction: (r, next) => void actions.change(r, next) }}
                  onPressItem={setDetailId}
                />
              )}
            </Sheet>

            <ReservationDetailSheet
              visible={!!detailId}
              reservationId={detailId}
              onClose={() => setDetailId(null)}
              onChanged={reloadAfterWrite}
              stacked={!!selectedDate}
            />
            <NewReservationModal
              visible={newOpen}
              initialDate={selectedDate ?? undefined}
              onClose={() => setNewOpen(false)}
              onCreated={reloadAfterWrite}
              stacked={!!selectedDate}
            />
          </>
        }
      >

      <View style={[styles.monthRow, sides]}>
        <IconButton icon={ChevronLeft} label="Vorheriger Monat" testID="month-prev" onPress={() => shift(-1)} />
        <Text style={styles.monthLabel} accessibilityRole="header" testID="month-label">
          {monthLabel(year, month)}
        </Text>
        {!isCurrentMonth ? (
          <Pressable
            onPress={() => {
              setYear(Number(today.slice(0, 4)));
              setMonth(Number(today.slice(5, 7)));
            }}
            accessibilityRole="button"
            testID="month-today"
            hitSlop={8}
            style={({ pressed }) => [styles.todayBtn, pressed && { opacity: 0.6 }]}
          >
            <Text style={styles.todayText}>Heute</Text>
          </Pressable>
        ) : null}
        <IconButton icon={ChevronRight} label="Nächster Monat" testID="month-next" onPress={() => shift(1)} />
      </View>

      <View style={{ flex: 1 }} onLayout={(e) => setBodyHeight(e.nativeEvent.layout.height)}>
        <ScreenScroll refreshing={summary.refreshing} onRefresh={summary.refresh} contentStyle={{ paddingTop: spacing.sm }}>
          <MonthGrid
            year={year}
            month={month}
            today={today}
            selected={twoPane ? selectedDate : null}
            dayInfo={dayInfo}
            cellHeight={cellHeight}
            onSelect={(iso) => {
              setDetailId(null);
              setNewOpen(false);
              setSelectedDate(iso);
            }}
          />

          {summary.status === 'loading' ? (
            <View
              style={styles.footnote}
              accessible
              accessibilityLabel="Wird geladen"
              testID="loading"
            >
              <Skeleton width={220} height={12} />
            </View>
          ) : summary.status === 'error' ? (
            <ErrorState
              message={summary.error ?? ''}
              offline={summary.offline}
              onRetry={summary.refresh}
            />
          ) : (
            specialDays.map((d) => (
              <Text key={d.id} style={styles.footnoteText} testID="month-special-day">
                {`${formatDateShort(d.startDate)}${d.endDate === d.startDate ? '' : ` bis ${formatDateShort(d.endDate)}`}  ${specialDayText(d)}`}
              </Text>
            ))
          )}
        </ScreenScroll>
      </View>

      </TwoPane>
    </Screen>
  );
}

/**
 * The number of a day as its cell shows it: without cancelled and no-show
 * reservations (the server's summary). Those are listed too and named apart,
 * so the cell and the pane say the same (S2VT-10).
 */
function daySubtitle(rows: Reservation[]): string {
  const ended = rows.filter((r) => r.status === 'cancelled' || r.status === 'no_show').length;
  const active = rows.length - ended;
  const main = active === 1 ? '1 Reservierung' : `${active} Reservierungen`;
  if (!ended) return main;
  return `${main}, dazu ${ended} abgesagt oder nicht erschienen`;
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    monthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingTop: spacing.sm,
    },
    monthLabel: {
      flex: 1,
      textAlign: 'center',
      fontFamily: fonts.displaySemibold,
      fontSize: fontSize.lg,
      color: colors.onSurface,
    },
    todayBtn: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
    },
    todayText: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.accent,
    },
    footnote: {
      paddingVertical: spacing.xs,
    },
    footnoteText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      lineHeight: 18,
      color: colors.onSurfaceVariant,
    },
  });
