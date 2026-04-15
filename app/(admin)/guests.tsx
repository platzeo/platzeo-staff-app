import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Search, User } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { Sheet } from '../../components/ui/sheet';
import { api, Guest } from '../../lib/api';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

export default function GuestsScreen() {
  const [guests, setGuests] = useState<Guest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Guest | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const g = await api.guests();
      setGuests(g);
    } catch (e: any) {
      setError(e.message || 'Fehler beim Laden');
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return guests;
    return guests.filter((g) => {
      const name = `${g.firstName ?? ''} ${g.lastName ?? ''}`.toLowerCase();
      return (
        name.includes(q) ||
        (g.email?.toLowerCase().includes(q) ?? false) ||
        (g.phone?.includes(q) ?? false)
      );
    });
  }, [guests, search]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  return (
    <View style={styles.root}>
      <ScreenHeader title="Gäste" subtitle={`${guests.length} gesamt`} />

      <View style={styles.toolbar}>
        <View style={styles.searchBox}>
          <Search size={16} color={colors.onSurfaceVariant} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Name, E-Mail, Telefon…"
            placeholderTextColor={colors.outline}
            style={styles.searchInput}
          />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {loading && !guests.length ? (
          <Text style={styles.muted}>Wird geladen…</Text>
        ) : null}

        {!loading && !filtered.length ? (
          <Text style={styles.muted}>Keine Gäste gefunden</Text>
        ) : null}

        <View style={styles.list}>
          {filtered.map((g) => {
            const name =
              `${g.firstName ?? ''} ${g.lastName ?? ''}`.trim() || 'Unbenannt';
            const initial =
              (g.firstName?.[0] ?? g.lastName?.[0] ?? '?').toUpperCase();
            return (
              <Pressable
                key={g.id}
                onPress={() => setSelected(g)}
                style={({ pressed }) => [
                  styles.item,
                  pressed && { backgroundColor: colors.surfaceContainerLow },
                ]}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{initial}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.name} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {[g.email, g.phone].filter(Boolean).join('  ·  ') || '—'}
                  </Text>
                </View>
                {g.reservationCount ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{g.reservationCount}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <Sheet
        visible={!!selected}
        onClose={() => setSelected(null)}
        title={
          selected
            ? `${selected.firstName ?? ''} ${selected.lastName ?? ''}`.trim() ||
              'Gast'
            : ''
        }
        subtitle={
          selected
            ? `${selected.reservationCount ?? 0} Reservierungen${
                selected.noShowCount
                  ? `  ·  ${selected.noShowCount} No-Shows`
                  : ''
              }`
            : undefined
        }
      >
        {selected ? (
          <View style={{ gap: spacing.md }}>
            {selected.email ? (
              <DetailRow label="E-MAIL" value={selected.email} />
            ) : null}
            {selected.phone ? (
              <DetailRow label="TELEFON" value={selected.phone} />
            ) : null}
            {selected.notes ? (
              <DetailRow label="NOTIZEN" value={selected.notes} />
            ) : null}
            {!selected.email && !selected.phone && !selected.notes ? (
              <Text style={styles.muted}>Keine weiteren Angaben</Text>
            ) : null}
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  toolbar: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 40,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurface,
    padding: 0,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  list: {
    gap: spacing.sm,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.sm,
    color: '#fff',
  },
  name: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
  meta: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  badge: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 6,
    borderRadius: 12,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
  },
  muted: {
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
  errorBox: {
    backgroundColor: colors.errorContainer,
    padding: spacing.sm + 4,
    borderRadius: borderRadius.sm,
  },
  errorText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onErrorContainer,
  },
  detailLabel: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 0.6,
  },
  detailValue: {
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
});
