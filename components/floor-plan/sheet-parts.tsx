import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

// Parts shared by the table sheet and the activity sheet.

/** A coloured dot and the status in words. */
export function StatusLine({ color, text, aside }: { color: string; text: string; aside?: string }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.statusLine} testID="status-line">
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.statusText, { color }]}>{text}</Text>
      {aside ? <Text style={styles.statusAside}>{`  ·  ${aside}`}</Text> : null}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  const styles = useStyles(makeStyles);
  return (
    <Text style={styles.sectionTitle} accessibilityRole="header">
      {children}
    </Text>
  );
}

/** Who is at the table now, or who comes next: a row with a status ribbon. */
export function SlotRow({
  label,
  title,
  lines,
  note,
  accent,
  onPress,
  testID,
}: {
  label: string;
  title: string;
  lines: string[];
  note?: string | null;
  accent: string;
  /** Makes the row a button, e.g. to open the reservation. */
  onPress?: () => void;
  testID?: string;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const spoken = `${label}: ${title}, ${lines.join(', ')}`;
  const body = (
    <>
      <View style={[styles.ribbon, { backgroundColor: accent }]} />
      <View style={styles.slotBody}>
        <Text style={[styles.slotLabel, { color: accent }]}>{label}</Text>
        <Text style={styles.slotTitle}>{title}</Text>
        <Text style={styles.slotMeta}>{lines.join('  ·  ')}</Text>
        {note ? <Text style={styles.slotNote}>{`„${note}“`}</Text> : null}
      </View>
    </>
  );
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={spoken}
        accessibilityHint="Öffnet die Reservierung"
        testID={testID}
        style={({ pressed }) => [styles.slot, pressed && { backgroundColor: colors.surfaceContainerLow }]}
      >
        {body}
      </Pressable>
    );
  }
  return (
    <View style={styles.slot} accessible accessibilityLabel={spoken} testID={testID}>
      {body}
    </View>
  );
}

export function DetailRow({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.detailRow} accessible accessibilityLabel={`${label}: ${value}`}>
      <Icon size={16} color={colors.onSurfaceVariant} />
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

export function Block({ children }: { children: ReactNode }) {
  return <View style={{ gap: spacing.sm }}>{children}</View>;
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
    statusAside: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
    },
    sectionTitle: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
    },
    slot: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      overflow: 'hidden',
    },
    ribbon: {
      width: 4,
    },
    slotBody: {
      flex: 1,
      padding: spacing.md,
      gap: 2,
    },
    slotLabel: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.xs,
    },
    slotTitle: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.md,
      color: colors.onSurface,
    },
    slotMeta: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    slotNote: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
      fontStyle: 'italic',
      marginTop: 2,
    },
    detailRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      minHeight: 28,
    },
    detailLabel: {
      width: 124,
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
    },
    detailValue: {
      flex: 1,
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
  });
