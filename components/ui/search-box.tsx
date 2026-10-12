import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Search, X } from 'lucide-react-native';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

interface SearchBoxProps {
  value: string;
  onChangeText: (text: string) => void;
  /**
   * The hint in the empty field. Several hints, longest first: the field
   * shows the longest one that fits on its line, so a narrow pane or a
   * large system font gets a shorter hint instead of a cut one.
   */
  placeholder: string | string[];
  /** Spoken name of the field. */
  label: string;
  testID?: string;
}

// Room the text field keeps on its sides besides the text itself.
const INPUT_SLACK = 8;

export function SearchBox({ value, onChangeText, placeholder, label, testID = 'search' }: SearchBoxProps) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const hints = Array.isArray(placeholder) ? placeholder : [placeholder];
  const [fieldWidth, setFieldWidth] = useState(0);
  const [hintWidths, setHintWidths] = useState<Record<string, number>>({});

  // Until everything is measured, the longest hint, as before.
  let hint = hints[0];
  if (fieldWidth > 0 && hints.every((text) => hintWidths[text] != null)) {
    hint = hints.find((text) => hintWidths[text] + INPUT_SLACK <= fieldWidth) ?? hints[hints.length - 1];
  }

  return (
    <View style={styles.box}>
      <Search size={18} color={colors.onSurfaceVariant} />
      <View style={styles.field} onLayout={(e) => setFieldWidth(e.nativeEvent.layout.width)}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={hint}
          placeholderTextColor={colors.outline}
          selectionColor={colors.accent}
          accessibilityLabel={label}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          testID={testID}
          style={styles.input}
        />
        {hints.length > 1 ? (
          // Measures how wide each hint is at the current font size, on a
          // line wide enough for any of them. Not drawn, not read out.
          <View
            style={styles.probes}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {hints.map((text) => (
              <Text
                key={text}
                style={styles.input}
                numberOfLines={1}
                onTextLayout={(e) => {
                  const width = e.nativeEvent.lines[0]?.width ?? 0;
                  setHintWidths((prev) => (prev[text] === width ? prev : { ...prev, [text]: width }));
                }}
              >
                {text}
              </Text>
            ))}
          </View>
        ) : null}
      </View>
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
    field: {
      flex: 1,
      minWidth: 0,
    },
    input: {
      paddingVertical: 8,
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    probes: {
      position: 'absolute',
      top: 0,
      left: 0,
      width: 4000,
      opacity: 0,
    },
  });
