import { Pressable, StyleSheet, Text, View } from 'react-native';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';
import type { Tag } from '../../lib/api';

interface TagFilterProps {
  tags: Pick<Tag, 'id' | 'name'>[];
  selectedTagIds: string[];
  onChange: (ids: string[]) => void;
  label?: string;
}

/** Table features the guest asked for ("Fensterplatz", "Terrasse"). Any number can be chosen. */
export function TagFilter({
  tags,
  selectedTagIds,
  onChange,
  label = 'Gewünschte Merkmale',
}: TagFilterProps) {
  const styles = useStyles(makeStyles);
  if (tags.length === 0) return null;

  function toggle(id: string) {
    if (selectedTagIds.includes(id)) {
      onChange(selectedTagIds.filter((x) => x !== id));
    } else {
      onChange([...selectedTagIds, id]);
    }
  }

  return (
    <View style={styles.block}>
      <View style={styles.header}>
        <Text style={styles.label}>{label}</Text>
        {selectedTagIds.length > 0 ? (
          <Pressable
            onPress={() => onChange([])}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={`${label} zurücksetzen`}
            testID="tags-clear"
          >
            <Text style={styles.clear}>Zurücksetzen</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.options}>
        {tags.map((t) => {
          const active = selectedTagIds.includes(t.id);
          return (
            <Pressable
              key={t.id}
              onPress={() => toggle(t.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: active }}
              accessibilityLabel={t.name}
              testID={`tag-${t.name}`}
              style={({ pressed }) => [
                styles.option,
                active && styles.optionActive,
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text style={[styles.optionText, active && styles.optionTextActive]}>{t.name}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    block: {
      gap: spacing.sm,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    label: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    clear: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.accent,
    },
    options: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    option: {
      minHeight: 44,
      paddingHorizontal: spacing.md,
      borderRadius: borderRadius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1.5,
      borderColor: 'transparent',
    },
    optionActive: {
      borderColor: colors.accent,
      backgroundColor: colors.accentContainer,
    },
    optionText: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    optionTextActive: {
      color: colors.accent,
    },
  });
