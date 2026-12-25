import { ReactNode, RefObject, useCallback, useRef, useState } from 'react';
import { PixelRatio, Pressable, StyleSheet, Text, View } from 'react-native';
import { Pressable as GesturePressable } from 'react-native-gesture-handler';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import { UtensilsCrossed } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { EmptyState, SkeletonRows } from '../ui/states';
import { borderRadius, fonts, fontSize, reservationStatusColor, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import {
  guestName,
  partyLabel,
  tableLabel,
  type ReservationStatus,
  type UpcomingReservation,
} from '../../lib/api';
import { formatDateRelative, formatTime, minutesUntil, todayISO } from '../../lib/dates';
import { haptics } from '../../lib/haptics';
import { usePreferences } from '../../lib/preferences';
import { paymentShort } from '../../lib/payment-words';
import { ACTION_LABEL, canBeCancelled } from '../../lib/reservation-actions';
import { colorStatus, nextStep, stateLabel, waitingSentence, waitsForGuest } from '../../lib/reservation-state';
import { GuestFacts, guestSigns, useNoShowWarnAfter } from '../reservations/guest-facts';

interface UpcomingListProps {
  items: UpcomingReservation[];
  loading?: boolean;
  emptyText?: string;
  emptyHint?: string;
  emptyIcon?: LucideIcon;
  emptyAction?: ReactNode;
  /** Empty state without its own surface (inside a sheet). */
  plain?: boolean;
  onPressItem?: (id: string) => void;
  /** The row shown in the detail pane next to the list. */
  selectedId?: string | null;
  /**
   * Swipe actions: a row swiped to the left offers the next step (confirm,
   * seat, complete) and "Absagen". `allowed` says which changes this
   * device may make; a change it may not make is not offered.
   */
  swipe?: {
    allowed: (status: ReservationStatus) => boolean;
    onAction: (reservation: UpcomingReservation, status: ReservationStatus) => void;
  };
}

const OPEN_STATUSES = new Set(['pending', 'confirmed']);

/** A guest who has not been seated although the time has passed. */
function isLate(r: UpcomingReservation): boolean {
  return OPEN_STATUSES.has(r.status) && !waitsForGuest(r) && minutesUntil(r.date, r.time) < 0;
}

/**
 * Reservation rows. Status is shown the way DESIGN.md asks for: a 4 px
 * ribbon on the left in the status colour plus the status as plain text, no
 * pill.
 */
export function UpcomingList({
  items,
  loading,
  emptyText,
  emptyHint,
  emptyIcon = UtensilsCrossed,
  emptyAction,
  plain,
  onPressItem,
  selectedId,
  swipe,
}: UpcomingListProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { density } = usePreferences();
  const compact = density === 'compact';
  const warnAfter = useNoShowWarnAfter();
  // A narrow pane (the tablet's in portrait, the calendar's day): the status
  // goes under the name, so name, table and status are read in full
  // instead of three cut columns (S2VT-05).
  const [narrow, setNarrow] = useState(false);
  // Only one row is open at a time.
  const openRow = useRef<SwipeableMethods | null>(null);

  const closeOpenRow = useCallback(() => {
    openRow.current?.close();
    openRow.current = null;
  }, []);

  if (loading) return <SkeletonRows count={4} />;

  if (!items.length) {
    return (
      <EmptyState
        icon={emptyIcon}
        title={emptyText ?? 'Keine anstehenden Reservierungen'}
        hint={emptyHint}
        action={emptyAction}
        plain={plain}
      />
    );
  }

  const today = todayISO();

  return (
    <View
      style={[styles.list, compact && styles.listCompact]}
      onLayout={(e) => {
        // Measured in the font's own units: at a larger system font the
        // same pane holds fewer letters (S2VT-04).
        const next = e.nativeEvent.layout.width / PixelRatio.getFontScale() < NARROW_BELOW;
        if (next !== narrow) setNarrow(next);
      }}
    >
      {items.map((r) => {
        const late = isLate(r);
        const accent = late ? colors.error : reservationStatusColor(colors, colorStatus(r));
        const name = guestName(r.guest, r.guest ? 'Ohne Namen' : 'Gast unbekannt');
        const where = r.table ? tableLabel(r.table.name) : 'Kein Tisch';
        const status = late ? 'Verspätet' : stateLabel(r);
        // What the host needs to know before the guest stands at the door.
        const open = OPEN_STATUSES.has(r.status) || r.status === 'seated';
        const extra = [waitingSentence(r), open ? paymentShort(r.payment) : null].filter(Boolean).join(', ');
        const signs = open ? guestSigns(r.guest, warnAfter).map((s) => s.text) : [];
        const otherDay = r.date !== today;
        const selected = selectedId === r.id;

        const forward = swipe ? nextStep(r) : null;
        const forwardOk = !!forward && !!swipe?.allowed(forward);
        const cancelOk = !!swipe && canBeCancelled(r) && swipe.allowed('cancelled');

        const run = (next: ReservationStatus) => {
          closeOpenRow();
          swipe?.onAction(r, next);
        };

        const row = (
          <Pressable
            onPress={
              onPressItem
                ? () => {
                    closeOpenRow();
                    onPressItem(r.id);
                  }
                : undefined
            }
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${otherDay ? `${formatDateRelative(r.date)}, ` : ''}${formatTime(
              r.time,
            )} Uhr, ${name}, ${partyLabel(r.partySize)}, ${where}, ${[status, extra, ...signs].filter(Boolean).join(', ')}`}
            // The same actions for people who cannot swipe (TalkBack).
            accessibilityActions={[
              ...(forwardOk && forward ? [{ name: 'activate-forward', label: ACTION_LABEL[forward] }] : []),
              ...(cancelOk ? [{ name: 'activate-cancel', label: 'Absagen' }] : []),
            ]}
            onAccessibilityAction={(e) => {
              if (e.nativeEvent.actionName === 'activate-forward' && forward) run(forward);
              if (e.nativeEvent.actionName === 'activate-cancel') run('cancelled');
            }}
            testID={`reservation-${r.id}`}
            style={({ pressed }) => [
              styles.item,
              compact && styles.itemCompact,
              selected && styles.itemSelected,
              pressed && { backgroundColor: colors.surfaceContainerLow },
            ]}
          >
            <View style={[styles.ribbon, compact && styles.ribbonCompact, { backgroundColor: accent }]} />
            <View style={styles.time}>
              {otherDay ? <Text style={styles.dateText}>{formatDateRelative(r.date)}</Text> : null}
              <Text style={styles.timeText}>{formatTime(r.time)}</Text>
            </View>
            <View style={styles.main}>
              <Text style={styles.name} numberOfLines={2}>
                {name}
              </Text>
              <Text style={styles.meta} numberOfLines={narrow ? 2 : 1}>
                {r.partySize} Pers.{'  ·  '}
                {where}
              </Text>
              {extra ? (
                <Text style={styles.extra} numberOfLines={2}>
                  {extra}
                </Text>
              ) : null}
              {open ? <GuestFacts guest={r.guest} warnAfter={warnAfter} /> : null}
              {narrow ? (
                <Text style={[styles.statusBelow, { color: accent }]} numberOfLines={1}>
                  {status}
                </Text>
              ) : null}
            </View>
            {narrow ? null : (
              <Text style={[styles.status, { color: accent }]} numberOfLines={1}>
                {status}
              </Text>
            )}
          </Pressable>
        );

        if (!forwardOk && !cancelOk) return <View key={r.id}>{row}</View>;

        return (
          <SwipeRow
            key={r.id}
            openRow={openRow}
            left={
              forwardOk && forward
                ? {
                    label: ACTION_LABEL[forward] ?? '',
                    spoken: `${ACTION_LABEL[forward]}: ${name}`,
                    testID: `swipe-${forward}-${r.id}`,
                    onPress: () => run(forward),
                  }
                : undefined
            }
            right={
              cancelOk
                ? {
                    label: 'Absagen',
                    spoken: `Absagen: ${name}`,
                    testID: `swipe-cancelled-${r.id}`,
                    onPress: () => run('cancelled'),
                  }
                : undefined
            }
          >
            {row}
          </SwipeRow>
        );
      })}
    </View>
  );
}

/** Below this width (in dp at font scale 1) a row puts its status under the name. */
const NARROW_BELOW = 340;

interface SwipeAction {
  label: string;
  spoken: string;
  testID: string;
  onPress: () => void;
}

/**
 * A row that can be dragged to the left to uncover its buttons: the next
 * step and "Absagen". A button has to be tapped: dragging alone never
 * changes a reservation.
 *
 * The buttons are the gesture handler's own Pressable. The swipeable takes
 * the touches on its action area, and React Native's Pressable never got a
 * press there: the button was uncovered and did nothing.
 */
function SwipeRow({
  children,
  left,
  right,
  openRow,
}: {
  children: ReactNode;
  /** The next step (confirm, seat, complete). */
  left?: SwipeAction;
  /** Cancel. */
  right?: SwipeAction;
  /** The row that is open right now, shared by the list. */
  openRow: RefObject<SwipeableMethods | null>;
}) {
  const styles = useStyles(makeStyles);
  const self = useRef<SwipeableMethods | null>(null);
  return (
    <ReanimatedSwipeable
      ref={self}
      friction={1.6}
      overshootRight={false}
      rightThreshold={48}
      containerStyle={styles.swipeContainer}
      onSwipeableWillOpen={() => {
        if (openRow.current && openRow.current !== self.current) openRow.current.close();
        openRow.current = self.current;
        haptics.nudge();
      }}
      onSwipeableClose={() => {
        if (openRow.current === self.current) openRow.current = null;
      }}
      // Both buttons are on the right. The swipeable lays its left and right
      // panels over each other, each as large as the row, and the upper one
      // took the taps meant for a button in the lower one.
      renderRightActions={() => (
        <View style={styles.actions}>
          {left ? (
            <GesturePressable
              onPress={left.onPress}
              accessibilityRole="button"
              accessibilityLabel={left.spoken}
              testID={left.testID}
              style={({ pressed }) => [styles.action, styles.actionForward, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.actionForwardText} numberOfLines={2}>
                {left.label}
              </Text>
            </GesturePressable>
          ) : null}
          {right ? (
            <GesturePressable
              onPress={right.onPress}
              accessibilityRole="button"
              accessibilityLabel={right.spoken}
              testID={right.testID}
              style={({ pressed }) => [styles.action, styles.actionCancel, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.actionCancelText} numberOfLines={2}>
                {right.label}
              </Text>
            </GesturePressable>
          ) : null}
        </View>
      )}
    >
      {children}
    </ReanimatedSwipeable>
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
    swipeContainer: {
      borderRadius: borderRadius.md,
      overflow: 'hidden',
    },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm + 4,
      backgroundColor: colors.surfaceContainerLowest,
      paddingRight: spacing.md,
      paddingVertical: spacing.sm + 4,
      minHeight: 60,
      borderRadius: borderRadius.md,
      overflow: 'hidden',
    },
    itemCompact: {
      paddingVertical: spacing.xs + 2,
      minHeight: 48,
    },
    itemSelected: {
      backgroundColor: colors.surfaceContainerHigh,
    },
    ribbon: {
      width: 4,
      alignSelf: 'stretch',
      marginVertical: -(spacing.sm + 4),
    },
    ribbonCompact: {
      marginVertical: -(spacing.xs + 2),
    },
    time: {
      minWidth: 52,
      alignItems: 'flex-start',
      paddingLeft: spacing.sm,
    },
    timeText: {
      fontFamily: fonts.displayBold,
      fontSize: fontSize.md,
      color: colors.onSurface,
      letterSpacing: -0.3,
    },
    dateText: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    main: {
      flex: 1,
      minWidth: 0,
    },
    name: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    meta: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    extra: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurface,
      marginTop: 2,
    },
    statusBelow: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.xs,
      marginTop: 2,
    },
    status: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.xs,
      flexShrink: 0,
      maxWidth: '34%',
      textAlign: 'right',
    },
    // What a swipe uncovers.
    actions: {
      flexDirection: 'row',
    },
    action: {
      width: 104,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
    },
    actionForward: {
      backgroundColor: colors.primary,
    },
    actionForwardText: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onPrimary,
      textAlign: 'center',
    },
    actionCancel: {
      backgroundColor: colors.errorContainer,
    },
    actionCancelText: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onErrorContainer,
      textAlign: 'center',
    },
  });
