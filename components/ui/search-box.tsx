import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Search, X } from 'lucide-react-native';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

interface SearchBoxProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  /** Spoken name of the field. */
  label: string;
  testID?: string;
}

export function SearchBox({ value, onChangeText, placeholder, label, testID = 'search' }: SearchBoxProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.box}>
      <Search size={18} color={colors.onSurfaceVariant} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.outline}
        selectionColor={colors.accent}
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        testID={testID}
        style={styles.input}
      />
      {value ? (
        <Pressable
          onPress={() => onChangeText('')}
          accessibilityRole="button"
          accessibilityLabel="Suche leeren"
          testID={`${testID}-clear`}
          hitSlop={10}
        >
          <X size={18} color={colors.onSurfaceVariant} />
        </Pressable>
      ) : null}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    box: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 44,
      paddingHorizontal: spacing.md,
      borderRadius: borderRadius.md,
      backgroundColor: colors.surfaceContainerLowest,
    },
    input: {
      flex: 1,
      paddingVertical: 8,
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
  });
