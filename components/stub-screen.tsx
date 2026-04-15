import { StyleSheet, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { borderRadius, colors, fonts, fontSize, spacing } from '../lib/theme';
import { ScreenHeader } from './dashboard/screen-header';

interface StubScreenProps {
  title: string;
  subtitle?: string;
  icon: LucideIcon;
}

export function StubScreen({ title, subtitle = 'Demnächst verfügbar', icon: Icon }: StubScreenProps) {
  return (
    <View style={styles.root}>
      <ScreenHeader title={title} />
      <View style={styles.center}>
        <View style={styles.iconWrap}>
          <Icon size={32} color={colors.outline} />
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.sub}>{subtitle}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
  },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  title: {
    fontFamily: fonts.displaySemibold,
    fontSize: fontSize.xl,
    color: colors.onSurface,
  },
  sub: {
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurfaceVariant,
  },
});
