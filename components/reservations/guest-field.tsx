import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { UserPlus, X } from 'lucide-react-native';
import { api, type FoundGuest } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { messageFor } from '../../lib/errors';
import { useKeyboardVisible } from '../../lib/keyboard';
import { PERMISSION } from '../../lib/permissions';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';
import { IconButton } from '../ui/icon-button';
import { Input } from '../ui/input';
import { GuestFacts, useNoShowWarnAfter, visitsLabel } from './guest-facts';

const fullName = (g: FoundGuest) => `${g.firstName} ${g.lastName}`.trim() || 'Gast';
/** Long enough that a word typed at once is one request. */
const TYPING_PAUSE_MS = 200;

/**
 * The one field "Gast" of the phone form: finds known guests by name, number
 * or address while somebody types. Whoever is not in the list is a new guest.
 */
export function GuestField({
  text,
  onText,
  picked,
  onPick,
  onSearching,
  error,
}: {
  text: string;
  onText: (text: string) => void;
  picked: FoundGuest | null;
  onPick: (guest: FoundGuest | null) => void;
  /** The keyboard is up for this field: the form makes room for the matches. */
  onSearching: (searching: boolean) => void;
  error?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { can } = useAuth();
  const warnAfter = useNoShowWarnAfter();
  const canSearch = can(PERMISSION.guestsRead);
  /** The answer to one text. */
  const [found, setFound] = useState<{ for: string; guests: FoundGuest[]; error?: string }>({ for: '', guests: [] });
  /** "Neuer Gast" was chosen for this text. */
  const [asNew, setAsNew] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const keyboard = useKeyboardVisible();
  const searching = canSearch && !picked && focused && keyboard;
  useEffect(() => onSearching(searching), [searching, onSearching]);
  const query = text.trim();
  const searches = canSearch && !picked && query.length >= 2 && asNew !== query;

  useEffect(() => {
    if (!searches) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .findGuests(query)
        .then((guests) => ({ for: query, guests, error: undefined }))
        .catch((e) => ({ for: query, guests: [], error: messageFor(e, 'Die Gäste konnten nicht durchsucht werden.') }))
        .then((answer) => {
          if (!cancelled) setFound(answer);
        });
    }, TYPING_PAUSE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searches, query]);

  if (picked) {
    return (
      <View style={styles.block} testID="guest-picked">
        <Text style={styles.label}>Gast</Text>
        <View style={styles.picked}>
          <View style={styles.main}>
            <Text style={styles.name}>{fullName(picked)}</Text>
            <Text style={styles.meta}>{picked.phone || picked.email}</Text>
          </View>
          <IconButton icon={X} label="Anderer Gast" testID="guest-other" onPress={() => onPick(null)} />
        </View>
        <GuestFacts guest={picked} warnAfter={warnAfter} full />
      </View>
    );
  }

  // While the next answer is on its way the last one stays, so the form does not jump.
  const guests = searches ? found.guests : [];
  return (
    <View style={styles.block}>
      <Input
        label="Gast"
        placeholder={canSearch ? 'Name oder Telefonnummer' : 'Name und Telefonnummer'}
        value={text}
        onChangeText={onText}
        error={error}
        autoComplete="off"
        autoCorrect={false}
        autoCapitalize="words"
        returnKeyType="done"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        testID="field-guest"
      />
      {searches && found.for === query && found.error ? <Text style={styles.meta}>{found.error}</Text> : null}
      {guests.length ? (
        <View style={styles.results} testID="guest-results">
          {guests.map((g) => (
            <Pressable
              key={g.id}
              onPress={() => onPick(g)}
              accessibilityRole="button"
              accessibilityLabel={`${fullName(g)}, ${g.phone || g.email}`}
              testID={`guest-result-${g.id}`}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceContainerLow }]}
            >
              <View style={styles.main}>
                <Text style={styles.name} numberOfLines={1}>
                  {fullName(g)}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {[g.phone || g.email, g.visits ? visitsLabel(g.visits) : ''].filter(Boolean).join(', ')}
                </Text>
              </View>
            </Pressable>
          ))}
          <Pressable
            onPress={() => setAsNew(query)}
            accessibilityRole="button"
            testID="guest-new"
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceContainerLow }]}
          >
            <UserPlus size={18} color={colors.onSurfaceVariant} />
            <Text style={[styles.name, styles.main]} numberOfLines={1}>{`Neuer Gast „${query}“`}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    block: {
      gap: spacing.xs,
    },
    label: {
      fontFamily: fonts.sansMedium,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    picked: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    // The names stand on the line of the field.
    results: {
      marginHorizontal: -spacing.sm,
    },
    row: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: borderRadius.sm,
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
      marginTop: 1,
    },
  });
