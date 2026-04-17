import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Tag as TagIcon } from 'lucide-react-native';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';
import type { Tag } from '../../lib/api';

interface TagFilterProps {
  tags: Tag[];
  selectedTagIds: string[];
  onChange: (ids: string[]) => void;
  label?: string;
}

export function TagFilter({
  tags,
  selectedTagIds,
  onChange,
  label = 'MUSS-TAGS',
}: TagFilterProps) {
  if (tags.length === 0) return null;

  function toggle(id: string) {
    if (selectedTagIds.includes(id)) {
      onChange(selectedTagIds.filter((x) => x !== id));
    } else {
      onChange([...selectedTagIds, id]);
    }
  }

  return (
    <View>
      <View style={styles.header}>
        <TagIcon size={12} color={colors.onSurfaceVariant} />
        <Text style={styles.label}>{label}</Text>
        {selectedTagIds.length > 0 ? (
          <Pressable onPress={() => onChange([])} hitSlop={8}>
            <Text style={styles.clear}>Zurücksetzen</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.chips}>
        {tags.map((t) => {
          const active = selectedTagIds.includes(t.id);
          return (
            <Pressable
              key={t.id}
              onPress={() => toggle(t.id)}
              style={({ pressed }) => [
                styles.chip,
                active && styles.chipActive,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {t.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  label: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 1,
    textTransform: 'uppercase',
    flex: 1,
  },
  clear: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.tiny,
    color: colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
  },
  chip: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  chipActive: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primary,
  },
  chipText: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.xs,
    color: colors.onSurface,
  },
  chipTextActive: {
    color: colors.onPrimary,
  },
});
