import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { UpcomingList } from '../../components/dashboard/upcoming-list';
import { ReservationDetailSheet } from '../../components/reservations/reservation-detail-sheet';
import { NewReservationModal } from '../../components/reservations/new-reservation-modal';
import { Sheet } from '../../components/ui/sheet';
import { Button } from '../../components/ui/button';
import { api, UpcomingReservation } from '../../lib/api';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function ymd(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

function mondayOffset(year: number, month: number) {
  // JS Sunday=0..Saturday=6; we want Monday-first
  const js = new Date(year, month - 1, 1).getDay();
  return (js + 6) % 7;
}

export default function CalendarScreen() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dayList, setDayList] = useState<UpcomingReservation[]>([]);
  const [dayLoading, setDayLoading] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const c = await api.reservationSummary(year, month);
      setCounts(c);
    } catch (e: any) {
      setError(e.message || 'Fehler beim Laden');
    }
  }, [year, month]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  useEffect(() => {
    if (!selectedDate) return;
    let cancelled = false;
    (async () => {
      setDayLoading(true);
      try {
        const list = await api.reservationsByDate(selectedDate);
        if (!cancelled) setDayList(list);
      } catch {
        if (!cancelled) setDayList([]);
      } finally {
        if (!cancelled) setDayLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedDate]);

  const maxCount = useMemo(
    () => Math.max(1, ...Object.values(counts)),
    [counts],
  );

  const days = useMemo(() => {
    const total = daysInMonth(year, month);
    const offset = mondayOffset(year, month);
    return { total, offset };
  }, [year, month]);

  const monthLabel = useMemo(
    () =>
      new Date(year, month - 1, 1).toLocaleDateString('de-DE', {
        month: 'long',
        year: 'numeric',
      }),
    [year, month],
  );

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

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const today = new Date();
  const isCurrentMonth =
    today.getFullYear() === year && today.getMonth() + 1 === month;

  return (
    <View style={styles.root}>
      <ScreenHeader title="Kalender" />

      <View style={styles.monthRow}>
        <Pressable
          onPress={() => shift(-1)}
          style={({ pressed }) => [styles.navBtn, pressed && { opacity: 0.7 }]}
          hitSlop={10}
        >
          <ChevronLeft size={20} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.monthLabel}>{monthLabel}</Text>
        <Pressable
          onPress={() => shift(1)}
          style={({ pressed }) => [styles.navBtn, pressed && { opacity: 0.7 }]}
          hitSlop={10}
        >
          <ChevronRight size={20} color={colors.onSurface} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <View style={styles.weekdayRow}>
          {WEEKDAYS.map((w) => (
            <Text key={w} style={styles.weekday}>
              {w}
            </Text>
          ))}
        </View>

        <View style={styles.grid}>
          {Array.from({ length: days.offset }).map((_, i) => (
            <View key={`empty-${i}`} style={styles.cell} />
          ))}
          {Array.from({ length: days.total }, (_, i) => i + 1).map((d) => {
            const iso = ymd(year, month, d);
            const count = counts[iso] ?? 0;
            const intensity = count / maxCount;
            const bg =
              count > 0
                ? `rgba(20, 66, 43, ${0.12 + intensity * 0.75})`
                : colors.surfaceContainerLowest;
            const isToday =
              isCurrentMonth && today.getDate() === d;
            return (
              <Pressable
                key={iso}
                onPress={() => setSelectedDate(iso)}
                style={({ pressed }) => [
                  styles.cell,
                  { backgroundColor: bg },
                  isToday && styles.cellToday,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text
                  style={[
                    styles.dayNum,
                    count >= maxCount * 0.5 && { color: '#fff' },
                    isToday && styles.dayNumToday,
                  ]}
                >
                  {d}
                </Text>
                {count > 0 ? (
                  <Text
                    style={[
                      styles.countText,
                      count >= maxCount * 0.5 && { color: 'rgba(255,255,255,0.85)' },
                    ]}
                  >
                    {count}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {loading ? <Text style={styles.muted}>Wird geladen…</Text> : null}
      </ScrollView>

      <ReservationDayView
        date={selectedDate}
        visible={!!selectedDate}
        onClose={() => setSelectedDate(null)}
        list={dayList}
        loading={dayLoading}
        onOpen={(id) => setDetailId(id)}
        onNew={() => setNewOpen(true)}
      />

      <ReservationDetailSheet
        visible={!!detailId}
        reservationId={detailId}
        onClose={() => setDetailId(null)}
        onChanged={() => {
          load();
          if (selectedDate) {
            api
              .reservationsByDate(selectedDate)
              .then(setDayList)
              .catch(() => {});
          }
        }}
      />
      <NewReservationModal
        visible={newOpen}
        initialDate={selectedDate ?? undefined}
        onClose={() => setNewOpen(false)}
        onCreated={() => {
          load();
          if (selectedDate) {
            api
              .reservationsByDate(selectedDate)
              .then(setDayList)
              .catch(() => {});
          }
        }}
      />
    </View>
  );
}

function ReservationDayView({
  date,
  visible,
  onClose,
  list,
  loading,
  onOpen,
  onNew,
}: {
  date: string | null;
  visible: boolean;
  onClose: () => void;
  list: UpcomingReservation[];
  loading: boolean;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const long = date
    ? new Date(date + 'T12:00:00').toLocaleDateString('de-DE', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : '';
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={long}
      subtitle={`${list.length} Reservierungen`}
      footer={
        <Button onPress={onNew} variant="primary" fullWidth>
          + Neue Reservierung
        </Button>
      }
    >
      <UpcomingList items={list} loading={loading} onPressItem={onOpen} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  navBtn: {
    width: 32,
    height: 32,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: {
    fontFamily: fonts.displaySemibold,
    fontSize: fontSize.md,
    color: colors.onSurface,
    textTransform: 'capitalize',
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  weekdayRow: {
    flexDirection: 'row',
  },
  weekday: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 0.6,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  cell: {
    width: `${(100 - 6 * 0.85) / 7}%`,
    aspectRatio: 1,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  cellToday: {
    borderWidth: 2,
    borderColor: colors.primary,
  },
  dayNum: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
  dayNumToday: {
    fontFamily: fonts.sansBold,
  },
  countText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  muted: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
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
