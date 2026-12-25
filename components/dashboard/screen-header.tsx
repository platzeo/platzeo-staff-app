import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useAuth } from '../../lib/auth-context';
import { useLayout } from '../../lib/layout';
import { ICON_EDGE, IconButton } from '../ui/icon-button';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  /** Avatar on the right that opens the menu. */
  showAvatar?: boolean;
  /** Arrow on the left that goes back to the previous screen. */
  showBack?: boolean;
  /** Where Back goes when there is no history (app opened on this screen). */
  backFallback?: string;
  action?: ReactNode;
}

/** Go back, or to `fallback` when this screen is the first in the history. */
export function goBack(fallback = '/(admin)/dashboard') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as never);
}

export function ScreenHeader({
  title,
  subtitle,
  showAvatar = true,
  showBack = false,
  backFallback,
  action,
}: ScreenHeaderProps) {
  const styles = useStyles(makeStyles);
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { compactHeight, gutter, sideTabs } = useLayout();
  const initial = user?.firstName?.[0] ?? '?';

  return (
    <View
      style={[
        styles.safe,
        {
          paddingTop: insets.top,
          // With the tab bar on the left, it already covers the left inset.
          paddingLeft: sideTabs ? 0 : insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View
        style={[
          styles.row,
          { paddingHorizontal: gutter },
          compactHeight && styles.rowCompact,
        ]}
      >
        {showBack ? (
          <IconButton
            icon={ArrowLeft}
            label="Zurück"
            testID="back"
            onPress={() => goBack(backFallback)}
            style={{ marginLeft: ICON_EDGE, marginRight: ICON_EDGE }}
          />
        ) : null}
        <View style={[styles.titles, compactHeight && styles.titlesCompact]}>
          <Text style={styles.title} accessibilityRole="header" numberOfLines={1} testID="screen-title">
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={compactHeight ? 1 : 2}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {action}
        {showAvatar && (
          <Pressable
            onPress={() => router.push('/(admin)/more')}
            accessibilityRole="button"
            accessibilityLabel="Menü öffnen"
            testID="open-menu"
            hitSlop={6}
            style={({ pressed }) => [styles.avatar, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.avatarText} allowFontScaling={false}>
              {initial}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    safe: {
      backgroundColor: colors.surface,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.sm + 4,
      minHeight: 64,
    },
    rowCompact: {
      paddingVertical: 4,
      minHeight: 48,
    },
    titles: {
      flex: 1,
      minWidth: 0,
    },
    // One line: title and subtitle side by side.
    titlesCompact: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: spacing.md,
    },
    title: {
      fontFamily: fonts.displaySemibold,
      fontSize: fontSize.xl,
      color: colors.onSurface,
      flexShrink: 0,
    },
    subtitle: {
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
      marginTop: 2,
      flexShrink: 1,
    },
    avatar: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.full,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      fontFamily: fonts.sansBold,
      fontSize: fontSize.sm,
      color: colors.onPrimary,
    },
  });
