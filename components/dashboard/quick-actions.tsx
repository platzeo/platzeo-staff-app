import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { UserPlus, CalendarPlus, Search, QrCode } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { haptics } from '../../lib/haptics';
import { useViewWidth } from '../../lib/layout';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

interface Action {
  key: string;
  label: string;
  /** Spoken name, when the visible label is too short to explain itself. */
  spoken?: string;
  icon: LucideIcon;
  onPress: () => void;
  tone?: 'primary' | 'neutral';
}

interface QuickActionsProps {
  /** An action without a handler is not offered (missing permission). */
  onWalkin?: () => void;
  onNewReservation?: () => void;
  onFindGuest?: () => void;
  onScanQr?: () => void;
  compact?: boolean;
}

/** True when at least one quick action would be shown. */
export function hasQuickActions(p: QuickActionsProps): boolean {
  return !!(p.onWalkin || p.onNewReservation || p.onFindGuest || p.onScanQr);
}

export function QuickActions({
  onWalkin,
  onNewReservation,
  onFindGuest,
  onScanQr,
  compact,
}: QuickActionsProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const all: (Action | null)[] = [
    onWalkin
      ? {
          key: 'walkin',
          label: 'Walk-in',
          spoken: 'Walk-in aufnehmen',
          icon: UserPlus,
          onPress: onWalkin,
          tone: 'primary',
        }
      : null,
    onNewReservation
      ? {
          key: 'reservation',
          label: 'Reservierung',
          spoken: 'Neue Reservierung',
          icon: CalendarPlus,
          onPress: onNewReservation,
        }
      : null,
    onFindGuest
      ? {
          key: 'guests',
          label: 'Gast suchen',
          icon: Search,
          onPress: onFindGuest,
        }
      : null,
    onScanQr
      ? {
          key: 'scan',
          label: 'QR-Code scannen',
          spoken: 'QR-Code einer Reservierung oder Treuekarte scannen',
          icon: QrCode,
          onPress: onScanQr,
        }
      : null,
  ];
  const actions = all.filter((a): a is Action => a !== null);

  // One type size for every label, never below 70 %. Android's own
  // adjustsFontSizeToFit has no lower limit and shrank "Reservierung" alone
  // to half the size of its neighbours in the narrow column of a tablet in
  // portrait (S3CS-02). When two tiles side by side would need smaller type
  // than that, the tiles go one per row, icon beside the label. Both are
  // worked out from the width of the grid, which the choice does not change.
  // The width is read before the frame is drawn, so the first frame after a
  // turn already has the layout of the new width (S3CT-01).
  const { ref: gridRef, width: gridWidth, onLayout: onGridLayout } = useViewWidth();
  const [textWidths, setTextWidths] = useState<Record<string, number>>({});
  const wordsOf = (label: string) => label.trim().split(/\s+/);
  const probes = [...new Set(actions.flatMap((a) => [a.label, ...wordsOf(a.label)]))];
  const measured = gridWidth > 0 && probes.every((t) => textWidths[t] != null);
  let scale = 1;
  let single = false;
  if (measured) {
    const pad = compact ? TILE_PAD_COMPACT : TILE_PAD;
    const twoWide = (gridWidth - GRID_GAP) / 2 - 2 * pad - LABEL_SLACK;
    const widestWord = Math.max(...actions.flatMap((a) => wordsOf(a.label).map((w) => textWidths[w])));
    const two = widestWord > 0 ? twoWide / widestWord : 1;
    if (two >= MIN_LABEL_SCALE) {
      scale = Math.min(1, two);
    } else {
      single = true;
      const oneWide = gridWidth - 2 * pad - ICON_SIZE - spacing.md - LABEL_SLACK;
      const widestLabel = Math.max(...actions.map((a) => textWidths[a.label]));
      scale = widestLabel > 0 ? Math.max(MIN_LABEL_SCALE, Math.min(1, oneWide / widestLabel)) : 1;
    }
  }
  const labelSize = { fontSize: Math.floor(fontSize.sm * scale * 10) / 10 };

  const perRow = single ? 1 : 2;
  const rows: Action[][] = [];
  for (let i = 0; i < actions.length; i += perRow) {
    rows.push(actions.slice(i, i + perRow));
  }

  return (
    <View ref={gridRef} style={styles.grid} onLayout={onGridLayout}>
      {rows.map((row, idx) => (
        <View key={idx} style={styles.row}>
          {row.map(({ key, label, spoken, icon: Icon, onPress, tone }) => {
            const primary = tone === 'primary';
            return (
              <Pressable
                key={key}
                onPress={() => {
                  haptics.tap();
                  onPress();
                }}
                accessibilityRole="button"
                accessibilityLabel={spoken ?? label}
                testID={`quick-${key}`}
                style={({ pressed }) => [
                  styles.tile,
                  compact && styles.tileCompact,
                  single && styles.tileSingle,
                  primary && styles.tilePrimary,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Icon size={ICON_SIZE} color={primary ? colors.onPrimary : colors.accent} />
                <Text
                  style={[styles.label, labelSize, single && { flex: 1 }, primary && { color: colors.onPrimary }]}
                  // One line per word at most, and smaller type rather than a
                  // word cut in two ("Reservie / rung", S2VT-04). The shrink
                  // to fit stays as a last resort.
                  numberOfLines={single ? 1 : lineCount(label)}
                  adjustsFontSizeToFit
                  minimumFontScale={MIN_LABEL_SCALE}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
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
              const width = e.nativeEvent.lines[0]?.width ?? 0;
              setTextWidths((prev) => (prev[text] === width ? prev : { ...prev, [text]: width }));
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
// Room a label keeps besides its text, so rounding does not trigger the
// shrink to fit.
const LABEL_SLACK = 2;
const ICON_SIZE = 22;
const GRID_GAP = spacing.sm + 4;
const TILE_PAD = spacing.md;
const TILE_PAD_COMPACT = spacing.sm + 4;

/** A label of one word stays on one line; longer ones may take two. */
export function lineCount(label: string): number {
  return Math.min(2, label.trim().split(/\s+/).length);
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    grid: {
      gap: GRID_GAP,
    },
    row: {
      flexDirection: 'row',
      gap: GRID_GAP,
    },
    tile: {
      flex: 1,
      minHeight: 84,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      padding: TILE_PAD,
      gap: spacing.sm,
      justifyContent: 'center',
    },
    tileCompact: {
      minHeight: 68,
      padding: TILE_PAD_COMPACT,
    },
    // One tile per row: icon and label side by side, lower.
    tileSingle: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-start',
      gap: spacing.md,
    },
    probes: {
      position: 'absolute',
      top: 0,
      left: 0,
      width: 4000,
      opacity: 0,
    },
    tilePrimary: {
      backgroundColor: colors.primary,
    },
    label: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
  });
