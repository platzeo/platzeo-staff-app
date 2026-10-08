import { ScrollView, Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';
import { useContentInsets } from './screen';

export interface FilterOption<T extends string> {
  value: T;
  label: string;
  /** Shown after the label, e.g. how many rows match. */
  count?: number;
}

interface FilterTabsProps<T extends string> {
  options: readonly FilterOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Prefix for test ids: `<testID>-<value>`. */
  testID?: string;
  /** Leave out the horizontal padding (inside a padded container). */
  flush?: boolean;
  /**
   * A few short options that always fit: lay them out as a plain row that is
   * as wide as its content, so the control can sit next to a heading.
   */
  inline?: boolean;
}

// The row has one fixed height. It used to be a bare horizontal ScrollView,
// which takes whatever height its flex parent hands out: the chips stretched
// over a third of the screen while a list was loading and were squeezed to
// slivers once it had rows.
const ROW_HEIGHT = 44;

/**
 * A row of text filters: plain words, the active one underlined in the
 * accent colour. Scrolls sideways when the words do not fit.
 */
export function FilterTabs<T extends string>({
  options,
  value,
  onChange,
  testID,
  flush,
  inline,
}: FilterTabsProps<T>) {
  const styles = useStyles(makeStyles);
  const sides = useContentInsets();
  const tabs = options.map((o) => {
    const active = o.value === value;
    return (
      <Pressable
        key={o.value}
        onPress={() => onChange(o.value)}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        accessibilityLabel={o.count != null ? `${o.label}, ${o.count}` : o.label}
        testID={testID ? `${testID}-${o.value}` : undefined}
        style={({ pressed }) => [styles.tab, pressed && { opacity: 0.6 }]}
      >
        <View style={[styles.inner, active && styles.innerActive]}>
          <Text style={[styles.text, active && styles.textActive]} numberOfLines={1}>
            {o.label}
            {o.count != null ? <Text style={styles.count}>{`  ${o.count}`}</Text> : null}
          </Text>
        </View>
      </Pressable>
    );
  });

  if (inline) {
    return <View style={[styles.wrap, styles.row]}>{tabs}</View>;
  }

  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.row, flush ? null : sides]}
      >
        {tabs}
      </ScrollView>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    wrap: {
      height: ROW_HEIGHT,
      flexGrow: 0,
      flexShrink: 0,
    },
    row: {
      flexDirection: 'row',
      gap: spacing.lg,
      alignItems: 'stretch',
    },
    tab: {
      height: ROW_HEIGHT,
      justifyContent: 'center',
    },
    inner: {
      height: ROW_HEIGHT,
      justifyContent: 'center',
      borderBottomWidth: 2,
      borderBottomColor: 'transparent',
    },
    innerActive: {
      borderBottomColor: colors.accent,
    },
    text: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
    },
    textActive: {
      fontFamily: fonts.sansSemibold,
      color: colors.accent,
    },
    count: {
      fontFamily: fonts.sans,
      color: colors.outline,
    },
  });
