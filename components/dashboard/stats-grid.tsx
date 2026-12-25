import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Calendar, Users, Armchair, Clock } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { gridColumns, useViewWidth } from '../../lib/layout';
import { Skeleton } from '../ui/states';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { lineCount } from './quick-actions';

interface Stat {
  key: string;
  label: string;
  value: number | undefined;
  sub?: string;
  icon: LucideIcon;
  color: string;
}

interface StatsGridProps {
  reservations?: number;
  covers?: number;
  freeTables?: number;
  totalTables?: number;
  /** False for a device that may not see the tables: the card is left out. */
  showTables?: boolean;
  pending?: number;
  /** First load is running: draw placeholders instead of numbers. */
  loading?: boolean;
  /** First load failed: there are no numbers. */
  unavailable?: boolean;
}

const GAP = spacing.sm + 4;

export function StatsGrid({
  reservations,
  covers,
  freeTables,
  totalTables,
  showTables = true,
  pending,
  loading,
  unavailable,
}: StatsGridProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  // Card widths are computed from the measured row. Percentage widths were
  // not resolved again after a rotation, so the cards kept the width of the
  // previous orientation. The row is read before the frame is drawn, so the
  // first frame after a turn has the new card widths (S3CT-01).
  const { ref: gridRef, width, onLayout } = useViewWidth();
  const [textWidths, setTextWidths] = useState<Record<string, number>>({});

  const all: (Stat | null)[] = [
    {
      key: 'reservations',
      label: 'Reservierungen',
      value: reservations,
      sub: 'heute aktiv',
      icon: Calendar,
      color: colors.statusConfirmed,
    },
    {
      key: 'covers',
      label: 'Gäste',
      value: covers,
      sub: 'heute erwartet',
      icon: Users,
      color: colors.tertiary,
    },
    showTables
      ? {
          key: 'free-tables',
          label: 'Freie Tische',
          value: freeTables,
          sub: totalTables != null && !loading && !unavailable ? `von ${totalTables}` : undefined,
          icon: Armchair,
          color: colors.statusSeated,
        }
      : null,
    {
      key: 'pending',
      label: 'Offene Anfragen',
      value: pending,
      sub: 'warten auf Antwort',
      icon: Clock,
      color: colors.statusPending,
    },
  ];
  const stats = all.filter((x): x is Stat => x !== null);

  // One type size for every label, never below 70 %. Android's own
  // adjustsFontSizeToFit has no lower limit and shrank "Reservierungen" alone
  // at a large system font, and after a theme switch once cut it
  // ("Reservierunq", S3SL-01). The labels and their words are measured at
  // full size; when the widest word does not fit a card at 70 %, the cards
  // go fewer per row. All of it follows from the width of the grid, which
  // the choice does not change.
  const probes = [...new Set(stats.flatMap((s) => [s.label, ...wordsOf(s.label)]))];
  const measured = width > 0 && probes.every((t) => textWidths[t] != null);
  let { columns, itemWidth } = gridColumns(width, 150, GAP, 4);
  let scale = 1;
  if (measured) {
    // A label of one word stays on one line, a longer one may take two
    // (lineCount), so the widest word has to fit.
    const widest = Math.max(...stats.flatMap((s) => wordsOf(s.label).map((w) => textWidths[w])));
    for (let c = columns; c >= 1; c--) {
      const w = Math.floor((width - GAP * (c - 1)) / c);
      const fit = widest > 0 ? labelRoom(w) / widest : 1;
      columns = c;
      itemWidth = w;
      scale = Math.min(1, fit);
      if (fit >= MIN_LABEL_SCALE) break;
    }
  }
  // The shrink to fit stays only for a label that does not fit even one card
  // per row at 70 %, or while the labels are not measured yet.
  const fits = measured && scale >= MIN_LABEL_SCALE;
  const labelSize = { fontSize: Math.floor(fontSize.xs * Math.max(MIN_LABEL_SCALE, scale) * 10) / 10 };

  return (
    <View ref={gridRef} style={styles.grid} onLayout={onLayout}>
      {width > 0 &&
        stats.map(({ key, label, value, sub, icon: Icon, color }) => (
          <View
            key={key}
            style={[styles.card, { width: itemWidth }]}
            accessible
            accessibilityLabel={
              loading
                ? `${label}: wird geladen`
                : unavailable || value === undefined
                  ? `${label}: nicht verfügbar`
                  : `${label}: ${value}${sub ? `, ${sub}` : ''}`
            }
            testID={`stat-${key}`}
          >
            <View style={styles.headerRow}>
              <Icon size={ICON_SIZE} color={color} />
              <Text
                style={[styles.label, labelSize]}
                numberOfLines={lineCount(label)}
                adjustsFontSizeToFit={!fits}
                minimumFontScale={MIN_LABEL_SCALE}
              >
                {label}
              </Text>
            </View>
            {loading ? (
              <Skeleton width={56} height={28} style={{ marginVertical: 2 }} />
            ) : (
              <Text style={styles.value}>{unavailable || value === undefined ? '–' : value}</Text>
            )}
            {sub ? <Text style={styles.sub}>{sub}</Text> : null}
          </View>
        ))}
      {/* Measures each label and each word at the full size on a line wide
          enough for any of them. Not drawn, not read out. */}
      <View
        style={styles.probes}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {probes.map((text) => (
          <Text
            key={text}
            style={styles.label}
            numberOfLines={1}
            onTextLayout={(e) => {
              const w = e.nativeEvent.lines[0]?.width ?? 0;
              setTextWidths((prev) => (prev[text] === w ? prev : { ...prev, [text]: w }));
            }}
          >
            {text}
          </Text>
        ))}
      </View>
    </View>
  );
}

const MIN_LABEL_SCALE = 0.7;
const ICON_SIZE = 16;
const CARD_PAD = spacing.md;
// Room a label keeps besides its text, so rounding does not cut it.
const LABEL_SLACK = 2;

const wordsOf = (label: string) => label.trim().split(/\s+/);

/** Width left for the label in a card of the given width, beside the icon. */
function labelRoom(cardWidth: number): number {
  return cardWidth - 2 * CARD_PAD - ICON_SIZE - spacing.sm - LABEL_SLACK;
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: GAP,
    },
    card: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      padding: CARD_PAD,
      gap: 4,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    label: {
      flex: 1,
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    value: {
      fontFamily: fonts.displayBold,
      fontSize: 28,
      color: colors.onSurface,
      letterSpacing: -0.5,
      lineHeight: 34,
    },
    probes: {
      position: 'absolute',
      top: 0,
      left: 0,
      width: 4000,
      opacity: 0,
    },
    sub: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.outline,
    },
  });
