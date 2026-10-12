import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CalendarCheck, CreditCard, Mail, Phone, SearchX, UserX, Users } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { DetailRow, SectionTitle } from '../../components/floor-plan/sheet-parts';
import { ReservationDetailSheet } from '../../components/reservations/reservation-detail-sheet';
import { Button } from '../../components/ui/button';
import { Screen, ScreenScroll, useContentInsets } from '../../components/ui/screen';
import { SearchBox } from '../../components/ui/search-box';
import { Sheet } from '../../components/ui/sheet';
import { EmptyState, ErrorState, NoAccessState, Skeleton, SkeletonRows } from '../../components/ui/states';
import { TwoPane } from '../../components/ui/two-pane';
import { formatUnits, formatUnitsDative } from '../../lib/units';
import { api, Guest, GuestDetail, guestName, partyLabel, realEmail, statusLabel, tableLabel } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { formatDateRelative, formatTime } from '../../lib/dates';
import { messageFor } from '../../lib/errors';
import { useAppEvent } from '../../lib/events';
import { haptics } from '../../lib/haptics';
import { useLayout } from '../../lib/layout';
import { PERMISSION } from '../../lib/permissions';
import { usePreferences } from '../../lib/preferences';
import { toast } from '../../lib/toast';
import { useQuery } from '../../lib/use-query';
import { borderRadius, fonts, fontSize, reservationStatusColor, spacing, type Palette } from '../../lib/theme';
import { useStyles, useTheme } from '../../lib/theme-context';

function countLabel(n: number, one: string, many: string) {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

// How many past visits the profile lists.
const HISTORY_ROWS = 12;

export default function GuestsScreen() {
  const sides = useContentInsets();
  const { twoPane } = useLayout();
  const { can } = useAuth();
  const mayRead = can(PERMISSION.guestsRead);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reservationId, setReservationId] = useState<string | null>(null);

  const query = useQuery<Guest[]>(() => api.guests(), [], { enabled: mayRead });
  const guests = useMemo(() => query.data ?? [], [query.data]);
  const selected = useMemo(() => guests.find((g) => g.id === selectedId) ?? null, [guests, selectedId]);
  const { setData, reload } = query;
  useAppEvent('guests-changed', reload);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return guests;
    return guests.filter((g) => {
      const name = `${g.firstName ?? ''} ${g.lastName ?? ''}`.toLowerCase();
      return (
        name.includes(q) ||
        (realEmail(g.email)?.toLowerCase().includes(q) ?? false) ||
        (g.phone?.includes(q) ?? false)
      );
    });
  }, [guests, search]);

  if (!mayRead) {
    return (
      <Screen>
        <ScreenHeader title="Gäste" showBack backFallback="/(admin)/more" showAvatar={false} />
        <NoAccessState what="die Gästeliste" />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader
        title="Gäste"
        subtitle={query.status === 'ready' ? countLabel(guests.length, 'Gast', 'Gäste') : undefined}
        showBack
        backFallback="/(admin)/more"
        showAvatar={false}
      />

      <TwoPane
        placeholder={{
          icon: Users,
          title: 'Kein Gast gewählt',
          hint: 'Tippen Sie links auf einen Gast. Kontakt, Besuche und Notizen erscheinen hier.',
        }}
        detail={
          <>
            <GuestSheet
              guest={selected}
              onClose={() => {
                setReservationId(null);
                setSelectedId(null);
              }}
              onOpenReservation={setReservationId}
              onSaved={(updated) =>
                setData((prev) => (prev ?? []).map((g) => (g.id === updated.id ? { ...g, ...updated } : g)))
              }
            />
            <ReservationDetailSheet
              visible={!!reservationId}
              reservationId={reservationId}
              onClose={() => setReservationId(null)}
              stacked
            />
          </>
        }
      >
        <View style={[styles.toolbar, sides]}>
          <SearchBox
            value={search}
            onChangeText={setSearch}
            placeholder={['Name, E-Mail, Telefon', 'Name, Telefon', 'Suchen']}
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
              action={
                <Button variant="secondary" onPress={query.refresh} testID="empty-refresh">
                  Erneut laden
                </Button>
              }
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

          <GuestList
            guests={filtered}
            selectedId={twoPane ? selectedId : null}
            onSelect={(g) => {
              haptics.selection();
              setReservationId(null);
              setSelectedId(g.id);
            }}
          />
        </ScreenScroll>
      </TwoPane>
    </Screen>
  );
}

// ── List ───────────────────────────────────────────────────────────

function GuestList({
  guests,
  selectedId,
  onSelect,
}: {
  guests: Guest[];
  selectedId: string | null;
  onSelect: (g: Guest) => void;
}) {
  const { colors } = useTheme();
  const styles = useListStyles();
  const compact = usePreferences().density === 'compact';
  if (!guests.length) return null;
  return (
    <View style={[styles.list, compact && styles.listCompact]}>
      {guests.map((g) => {
        const name = guestName(g, 'Ohne Namen');
        const initial = (g.firstName?.[0] ?? g.lastName?.[0] ?? '?').toUpperCase();
        const contact = [realEmail(g.email), g.phone].filter(Boolean).join('  ·  ') || 'Keine Kontaktdaten';
        const selected = g.id === selectedId;
        return (
          <Pressable
            key={g.id}
            onPress={() => onSelect(g)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${name}, ${countLabel(g.reservationCount ?? 0, 'Reservierung', 'Reservierungen')}${
              g.noShowCount ? `, ${countLabel(g.noShowCount, 'No-Show', 'No-Shows')}` : ''
            }`}
            testID={`guest-${g.id}`}
            style={({ pressed }) => [
              styles.item,
              compact && styles.itemCompact,
              selected && { backgroundColor: colors.surfaceContainerHigh },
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

// ── Profile ────────────────────────────────────────────────────────

function GuestSheet({
  guest,
  onClose,
  onOpenReservation,
  onSaved,
}: {
  guest: Guest | null;
  onClose: () => void;
  onOpenReservation: (id: string) => void;
  onSaved: (g: Guest) => void;
}) {
  const { colors } = useTheme();
  const styles = useListStyles();
  const { can } = useAuth();
  const mayEdit = can(PERMISSION.guestsUpdate);
  const id = guest?.id ?? null;

  // The list row has the counts and the contact; visits, loyalty card and
  // the full notes come from the guest's own record.
  const detail = useQuery<GuestDetail>(() => api.guest(id as string), [id], { enabled: !!id });

  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const savedNotes = detail.data?.notes ?? guest?.notes ?? '';
  useEffect(() => {
    setNotes(savedNotes);
    // Only when another guest is shown or the stored text changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, savedNotes]);
  const dirty = notes.trim() !== savedNotes.trim();

  async function saveNotes() {
    if (!guest) return;
    setSaving(true);
    try {
      const updated = await api.updateGuest(guest.id, { notes: notes.trim() || null });
      detail.setData((prev) => ({ ...(prev as GuestDetail), ...updated }));
      onSaved({ ...guest, ...updated });
      haptics.success();
      toast.success('Notiz gespeichert.');
    } catch (e) {
      haptics.warning();
      toast.error(messageFor(e, 'Die Notiz konnte nicht gespeichert werden.'));
    } finally {
      setSaving(false);
    }
  }

  const visits = useMemo(
    () =>
      [...(detail.data?.reservations ?? [])]
        .sort((a, b) => (a.date === b.date ? b.time.localeCompare(a.time) : b.date.localeCompare(a.date)))
        .slice(0, HISTORY_ROWS),
    [detail.data],
  );
  const card = detail.data?.loyaltyCard ?? null;
  const email = realEmail(guest?.email);

  return (
    <Sheet
      visible={!!guest}
      onClose={onClose}
      testID="guest-sheet"
      title={guest ? guestName(guest, 'Ohne Namen') : ''}
      subtitle="Gast"
      footer={
        mayEdit && dirty ? (
          <Button onPress={saveNotes} loading={saving} fullWidth testID="guest-notes-save">
            Notiz speichern
          </Button>
        ) : undefined
      }
    >
      {guest ? (
        <View style={{ gap: spacing.lg }}>
          <View style={{ gap: spacing.sm }}>
            <DetailRow icon={CalendarCheck} label="Reservierungen" value={String(guest.reservationCount ?? 0)} />
            <DetailRow icon={UserX} label="No-Shows" value={String(guest.noShowCount ?? 0)} />
            {email ? <DetailRow icon={Mail} label="E-Mail" value={email} /> : null}
            {guest.phone ? <DetailRow icon={Phone} label="Telefon" value={guest.phone} /> : null}
            {card ? (
              <DetailRow
                icon={CreditCard}
                label="Treuekarte"
                value={
                  // The programme's own words and the singular, as on the web
                  // (S3R2-01): "1 Seemeile", "3 von 10 Stempeln".
                  card.program.mode === 'points'
                    ? formatUnits(card.program, card.pointsBalance)
                    : `${card.stampCount} von ${formatUnitsDative(card.program, card.program.stampsRequired)}`
                }
              />
            ) : null}
            {!email && !guest.phone ? (
              <Text style={styles.meta}>Zu diesem Gast sind keine Kontaktdaten hinterlegt.</Text>
            ) : null}
          </View>

          <View style={{ gap: spacing.sm }}>
            <SectionTitle>Notizen</SectionTitle>
            {mayEdit ? (
              <>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  multiline
                  placeholder="Allergien, Lieblingstisch, Anlass …"
                  placeholderTextColor={colors.outline}
                  accessibilityLabel="Notizen zum Gast"
                  testID="guest-notes"
                  style={styles.notesInput}
                  maxLength={2000}
                />
                <Text style={styles.meta}>
                  Sie können auch diktieren: Tippen Sie in das Feld und dann auf das Mikrofon Ihrer Tastatur.
                </Text>
              </>
            ) : (
              <Text style={savedNotes ? styles.notesText : styles.meta} testID="guest-notes-text">
                {savedNotes || 'Keine Notizen.'}
              </Text>
            )}
          </View>

          <View style={{ gap: spacing.sm }}>
            <SectionTitle>Letzte Besuche</SectionTitle>
            {detail.status === 'loading' ? (
              <View style={{ gap: spacing.sm }} accessible accessibilityLabel="Wird geladen" testID="loading">
                <Skeleton width="80%" height={14} />
                <Skeleton width="65%" height={14} />
              </View>
            ) : detail.status === 'error' ? (
              <ErrorState plain message={detail.error ?? ''} offline={detail.offline} onRetry={detail.refresh} />
            ) : visits.length ? (
              <View style={styles.visits}>
                {visits.map((v) => {
                  const accent = reservationStatusColor(colors, v.status);
                  return (
                    <Pressable
                      key={v.id}
                      onPress={() => onOpenReservation(v.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${formatDateRelative(v.date)}, ${formatTime(v.time)} Uhr, ${partyLabel(
                        v.partySize,
                      )}, ${statusLabel(v.status)}`}
                      testID={`guest-visit-${v.id}`}
                      style={({ pressed }) => [
                        styles.visit,
                        pressed && { backgroundColor: colors.surfaceContainerLow },
                      ]}
                    >
                      <View style={[styles.visitRibbon, { backgroundColor: accent }]} />
                      <Text style={styles.visitWhen}>
                        {formatDateRelative(v.date)}, {formatTime(v.time)}
                      </Text>
                      <Text style={styles.visitMeta} numberOfLines={1}>
                        {v.partySize} Pers.{v.table ? `  ·  ${tableLabel(v.table.name)}` : ''}
                      </Text>
                      <Text style={[styles.visitStatus, { color: accent }]}>{statusLabel(v.status)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Text style={styles.meta}>Noch keine Besuche.</Text>
            )}
          </View>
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
    listCompact: {
      gap: spacing.xs + 2,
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
    itemCompact: {
      minHeight: 48,
      paddingVertical: spacing.xs + 2,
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
      lineHeight: 18,
      color: colors.onSurfaceVariant,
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
    notesInput: {
      minHeight: 88,
      textAlignVertical: 'top',
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.outlineVariant,
      padding: spacing.md,
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurface,
    },
    notesText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      lineHeight: 20,
      color: colors.onSurface,
    },
    visits: {
      gap: spacing.xs + 2,
    },
    visit: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm + 4,
      minHeight: 44,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.md,
      paddingRight: spacing.md,
      overflow: 'hidden',
    },
    visitRibbon: {
      width: 4,
      alignSelf: 'stretch',
    },
    visitWhen: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.sm,
      color: colors.onSurface,
    },
    visitMeta: {
      flex: 1,
      fontFamily: fonts.sans,
      fontSize: fontSize.xs,
      color: colors.onSurfaceVariant,
    },
    visitStatus: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.xs,
    },
  });
