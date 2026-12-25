import { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { Row } from '../ui/rows';
import { StatusLabel } from '../ui/status-label';

// Parts shared by the table sheet and the activity sheet.

/** Who is at the table now, or who comes next. */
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
  return (
    <Row
      onPress={onPress}
      accessibilityLabel={`${label}: ${title}, ${lines.join(', ')}`}
      accessibilityHint={onPress ? 'Öffnet die Reservierung' : undefined}
      testID={testID}
    >
      <View style={styles.slotBody}>
        <StatusLabel small color={accent} text={label} />
        <Text style={styles.slotTitle}>{title}</Text>
        <Text style={styles.slotMeta}>{lines.join(', ')}</Text>
        {note ? <Text style={styles.slotNote}>{`„${note}“`}</Text> : null}
      </View>
    </Row>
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
    slotBody: {
      flex: 1,
      gap: 2,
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
