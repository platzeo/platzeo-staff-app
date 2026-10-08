import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarCheck, FileText, Mail, Phone, SearchX, UserX, Users } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { DetailRow } from '../../components/floor-plan/sheet-parts';
import { Button } from '../../components/ui/button';
import { Screen, ScreenScroll, useContentInsets } from '../../components/ui/screen';
import { SearchBox } from '../../components/ui/search-box';
import { Sheet } from '../../components/ui/sheet';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/states';
import { api, Guest, guestName } from '../../lib/api';
import { useQuery } from '../../lib/use-query';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

function countLabel(n: number, one: string, many: string) {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

export default function GuestsScreen() {
  const sides = useContentInsets();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Guest | null>(null);

  const query = useQuery<Guest[]>(() => api.guests(), []);
  const guests = useMemo(() => query.data ?? [], [query.data]);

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

  return (
    <Screen>
      <ScreenHeader
        title="Gäste"
        subtitle={query.status === 'ready' ? countLabel(guests.length, 'Gast', 'Gäste') : undefined}
        showBack
        backFallback="/(admin)/more"
        showAvatar={false}
      />

      <View style={[styles.toolbar, sides]}>
        <SearchBox
          value={search}
          onChangeText={setSearch}
          placeholder="Name, E-Mail, Telefon"
          label="Gäste durchsuchen"
          testID="guests-search"
        />
      </View>

      <ScreenScroll refreshing={query.refreshing} onRefresh={query.refresh} testID="guests-scroll">
        {query.status === 'loading' ? <SkeletonRows count={6} /> : null}

        {query.status === 'error' ? (
          <ErrorState message={query.error ?? ''} offline={query.offline} onRetry={query.refresh} />
        ) : null}

        {query.status === 'ready' && !guests.length ? (
          <EmptyState
            icon={Users}
            title="Noch keine Gäste"
            hint="Gäste werden automatisch angelegt, sobald eine Reservierung eingeht."
          />
        ) : null}

        {query.status === 'ready' && guests.length > 0 && !filtered.length ? (
          <EmptyState
            icon={SearchX}
            title="Kein Gast passt zu Ihrer Suche"
            action={
              <Button variant="secondary" onPress={() => setSearch('')} testID="clear-filters">
                Suche leeren
              </Button>
            }
          />
        ) : null}

        <GuestList guests={filtered} onSelect={setSelected} />
      </ScreenScroll>

      <GuestSheet guest={selected} onClose={() => setSelected(null)} />
    </Screen>
  );
}

// ── List ───────────────────────────────────────────────────────────

function GuestList({ guests, onSelect }: { guests: Guest[]; onSelect: (g: Guest) => void }) {
  const { colors } = useTheme();
  const styles = useListStyles();
  if (!guests.length) return null;
  return (
    <View style={styles.list}>
      {guests.map((g) => {
        const name = guestName(g, 'Ohne Namen');
        const initial = (g.firstName?.[0] ?? g.lastName?.[0] ?? '?').toUpperCase();
        const contact = [g.email, g.phone].filter(Boolean).join('  ·  ') || 'Keine Kontaktdaten';
        return (
          <Pressable
            key={g.id}
            onPress={() => onSelect(g)}
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${countLabel(g.reservationCount ?? 0, 'Reservierung', 'Reservierungen')}${
              g.noShowCount ? `, ${countLabel(g.noShowCount, 'No-Show', 'No-Shows')}` : ''
            }`}
            testID={`guest-${g.id}`}
            style={({ pressed }) => [
              styles.item,
              pressed && { backgroundColor: colors.surfaceContainerLow },
            ]}
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarText} allowFontScaling={false}>
                {initial}
              </Text>
            </View>
            <View style={styles.main}>
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {contact}
              </Text>
            </View>
            <View style={styles.counts}>
              {g.reservationCount ? (
                <Text style={styles.countText}>{g.reservationCount} Res.</Text>
              ) : null}
              {g.noShowCount ? (
                <Text style={[styles.countText, { color: colors.error }]}>
                  {countLabel(g.noShowCount, 'No-Show', 'No-Shows')}
                </Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

// ── Detail ─────────────────────────────────────────────────────────

function GuestSheet({ guest, onClose }: { guest: Guest | null; onClose: () => void }) {
  const styles = useListStyles();
  return (
    <Sheet
      visible={!!guest}
      onClose={onClose}
      testID="guest-sheet"
      title={guest ? guestName(guest, 'Ohne Namen') : ''}
      subtitle="Gast"
    >
      {guest ? (
        <View style={{ gap: spacing.sm }}>
          <DetailRow
            icon={CalendarCheck}
            label="Reservierungen"
            value={String(guest.reservationCount ?? 0)}
          />
          <DetailRow icon={UserX} label="No-Shows" value={String(guest.noShowCount ?? 0)} />
          {guest.email ? <DetailRow icon={Mail} label="E-Mail" value={guest.email} /> : null}
          {guest.phone ? <DetailRow icon={Phone} label="Telefon" value={guest.phone} /> : null}
          {guest.notes ? <DetailRow icon={FileText} label="Notizen" value={guest.notes} /> : null}
          {!guest.email && !guest.phone && !guest.notes ? (
            <Text style={styles.meta}>Zu diesem Gast sind keine weiteren Angaben hinterlegt.</Text>
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}

function useListStyles() {
  return useStyles(makeStyles);
}

const styles = StyleSheet.create({
  toolbar: {
    flexDirection: 'row',
    paddingTop: spacing.sm + 4,
    paddingBottom: spacing.xs,
  },
});

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    list: {
      gap: spacing.sm + 4,
    },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 60,
      backgroundColor: colors.surfaceContainerLowest,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm + 4,
      borderRadius: borderRadius.md,
    },
    avatar: {
      width: 36,
      height: 36,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    main: {
      flex: 1,
      minWidth: 0,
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
    counts: {
      alignItems: 'flex-end',
      gap: 2,
    },
    countText: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
  });
