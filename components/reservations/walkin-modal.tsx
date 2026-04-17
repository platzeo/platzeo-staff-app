import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Sheet } from '../ui/sheet';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import {
  api,
  AvailabilityTable,
  AvailabilityCombination,
  Tag,
  tableLabel,
} from '../../lib/api';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';
import { TagFilter } from './tag-filter';

interface WalkinModalProps {
  visible: boolean;
  onClose: () => void;
  onCreated?: (id: string) => void;
}

function todayISO() {
  return new Date().toISOString().split('T')[0];
}

function nowHHMM() {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function pad(n: number) {
  return n.toString().padStart(2, '0');
}

export function WalkinModal({ visible, onClose, onCreated }: WalkinModalProps) {
  const [partySize, setPartySize] = useState(2);
  const [time, setTime] = useState(nowHHMM());
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [selectedComboIds, setSelectedComboIds] = useState<string[] | null>(null);
  const [requiredTagIds, setRequiredTagIds] = useState<string[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [tables, setTables] = useState<AvailabilityTable[]>([]);
  const [combos, setCombos] = useState<AvailabilityCombination[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setPartySize(2);
      setTime(nowHHMM());
      setSelectedTableId(null);
      setSelectedComboIds(null);
      setRequiredTagIds([]);
      setError(null);
      return;
    }
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    api
      .tags()
      .then((res) => {
        if (!cancelled) setTags(res);
      })
      .catch(() => {
        if (!cancelled) setTags([]);
      });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const loadAvailability = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.tableAvailability(todayISO(), time, partySize);
      setTables(res.tables);
      setCombos(res.combinations);
      const matchesTags = (ids: string[] | undefined) =>
        requiredTagIds.length === 0 ||
        requiredTagIds.every((id) => (ids || []).includes(id));
      const preferred =
        res.tables.find(
          (t) => !t.isBooked && t.fitsPartySize && matchesTags(t.tags),
        ) || res.tables.find((t) => !t.isBooked && t.fitsPartySize);
      if (preferred && !selectedTableId && !selectedComboIds) {
        setSelectedTableId(preferred.id);
      }
    } catch (e: any) {
      setError(e.message || 'Tische konnten nicht geladen werden');
    } finally {
      setLoading(false);
    }
  }, [time, partySize, selectedTableId, selectedComboIds, requiredTagIds]);

  useEffect(() => {
    if (visible) loadAvailability();
  }, [visible, loadAvailability]);

  async function submit() {
    if (!selectedTableId && (!selectedComboIds || selectedComboIds.length < 2)) {
      setError('Bitte einen Tisch auswählen');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const ts = Date.now();
      const created = await api.createReservation({
        date: todayISO(),
        time,
        partySize,
        guestEmail: `${ts}@walkin.platzeo.de`,
        guestFirstName: 'Walk-in',
        guestLastName: `${time}·${partySize}P`,
        status: 'seated',
        source: 'walkin',
        tableId: selectedComboIds ? undefined : selectedTableId,
        combinedTableIds: selectedComboIds ?? undefined,
        requiredTagIds: requiredTagIds.length > 0 ? requiredTagIds : undefined,
      });
      onCreated?.(created.id);
      onClose();
    } catch (e: any) {
      setError(e.message || 'Anlegen fehlgeschlagen');
    } finally {
      setSubmitting(false);
    }
  }

  const hasAllTags = useCallback(
    (ids: string[] | undefined) =>
      requiredTagIds.length === 0 ||
      requiredTagIds.every((id) => (ids || []).includes(id)),
    [requiredTagIds],
  );

  const displayTables = useMemo(() => {
    return [...tables].sort((a, b) => {
      if (a.isBooked !== b.isBooked) return a.isBooked ? 1 : -1;
      if (a.fitsPartySize !== b.fitsPartySize) return a.fitsPartySize ? -1 : 1;
      const ta = hasAllTags(a.tags) ? 0 : 1;
      const tb = hasAllTags(b.tags) ? 0 : 1;
      if (ta !== tb) return ta - tb;
      return a.minCapacity - b.minCapacity;
    });
  }, [tables, hasAllTags]);

  const displayCombos = useMemo(() => {
    return [...combos].sort((a, b) => {
      if (a.isBooked !== b.isBooked) return a.isBooked ? 1 : -1;
      if (a.fitsPartySize !== b.fitsPartySize) return a.fitsPartySize ? -1 : 1;
      const ta = hasAllTags(a.tags) ? 0 : 1;
      const tb = hasAllTags(b.tags) ? 0 : 1;
      if (ta !== tb) return ta - tb;
      return a.combinedMinCapacity - b.combinedMinCapacity;
    });
  }, [combos, hasAllTags]);

  const hasTagRequirement = requiredTagIds.length > 0;
  const noTagMatch =
    hasTagRequirement &&
    !tables.some(
      (t) => !t.isBooked && t.fitsPartySize && hasAllTags(t.tags),
    ) &&
    !combos.some(
      (c) => !c.isBooked && c.fitsPartySize && hasAllTags(c.tags),
    );

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Walk-in aufnehmen"
      subtitle="Gast ist schon da"
      footer={
        <Button
          onPress={submit}
          loading={submitting}
          disabled={submitting || loading}
          fullWidth
          size="lg"
        >
          Gast setzen
        </Button>
      }
    >
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View>
        <Text style={styles.sectionLabel}>PERSONEN</Text>
        <View style={styles.pillRow}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <Pressable
              key={n}
              onPress={() => setPartySize(n)}
              style={({ pressed }) => [
                styles.pill,
                partySize === n && styles.pillActive,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text
                style={[
                  styles.pillText,
                  partySize === n && styles.pillTextActive,
                ]}
              >
                {n}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Input
        label="Uhrzeit"
        value={time}
        onChangeText={setTime}
        placeholder="18:30"
        keyboardType="numbers-and-punctuation"
        autoCapitalize="none"
        maxLength={5}
      />

      <TagFilter
        tags={tags}
        selectedTagIds={requiredTagIds}
        onChange={setRequiredTagIds}
      />

      {noTagMatch ? (
        <View style={styles.tagWarning}>
          <Text style={styles.tagWarningText}>
            Kein passender Tisch mit den gewählten Tags. Zeige nächsten freien Tisch.
          </Text>
        </View>
      ) : null}

      <View style={{ gap: spacing.sm }}>
        <View style={styles.tableHeader}>
          <Text style={styles.sectionLabel}>TISCH</Text>
          {loading ? <Text style={styles.muted}>Wird geladen…</Text> : null}
        </View>

        {displayTables.map((t) => {
          const disabled = t.isBooked;
          const active =
            selectedTableId === t.id && !selectedComboIds;
          const tagMiss = hasTagRequirement && !hasAllTags(t.tags);
          return (
            <Pressable
              key={t.id}
              onPress={() => {
                if (disabled) return;
                setSelectedTableId(t.id);
                setSelectedComboIds(null);
              }}
              style={({ pressed }) => [
                styles.tableRow,
                active && styles.tableRowActive,
                disabled && { opacity: 0.45 },
                !disabled && tagMiss && { opacity: 0.7 },
                pressed && !disabled && { opacity: 0.85 },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.tableName}>
                  {tableLabel(t.name)}
                  {t.area ? `  ·  ${t.area}` : ''}
                </Text>
                <Text style={styles.muted}>
                  {t.minCapacity}–{t.maxCapacity} Pers.
                  {t.isBooked
                    ? `  ·  Belegt ${t.bookedTime ?? ''}`
                    : t.hasWarning
                      ? `  ·  Nächste ${t.warningTime ?? ''}`
                      : ''}
                  {tagMiss && !disabled ? `  ·  Ohne gewählte Tags` : ''}
                </Text>
              </View>
              {active ? (
                <View style={styles.checkDot}>
                  <Text style={styles.checkDotText}>✓</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}

        {displayCombos.length > 0 && (
          <View style={{ marginTop: spacing.sm, gap: spacing.sm }}>
            <Text style={styles.sectionLabel}>KOMBINATIONEN</Text>
            {displayCombos.map((c) => {
              const key = c.tableIds.join('+');
              const active =
                selectedComboIds?.join('+') === key;
              const disabled = c.isBooked || !c.fitsPartySize;
              const tagMiss = hasTagRequirement && !hasAllTags(c.tags);
              return (
                <Pressable
                  key={key}
                  onPress={() => {
                    if (disabled) return;
                    setSelectedComboIds(c.tableIds);
                    setSelectedTableId(null);
                  }}
                  style={({ pressed }) => [
                    styles.tableRow,
                    active && styles.tableRowActive,
                    disabled && { opacity: 0.45 },
                    !disabled && tagMiss && { opacity: 0.7 },
                    pressed && !disabled && { opacity: 0.85 },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.tableName}>
                      {c.names.map((n) => tableLabel(n)).join(' + ')}
                    </Text>
                    <Text style={styles.muted}>
                      {c.combinedMinCapacity}–{c.combinedMaxCapacity} Pers.
                      {c.isBooked ? `  ·  Belegt` : ''}
                      {tagMiss && !disabled ? `  ·  Ohne gewählte Tags` : ''}
                    </Text>
                  </View>
                  {active ? (
                    <View style={styles.checkDot}>
                      <Text style={styles.checkDotText}>✓</Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        )}

        {!loading && !displayTables.length ? (
          <Text style={styles.muted}>Keine Tische verfügbar</Text>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sectionLabel: {
    fontFamily: fonts.sansBold,
    fontSize: fontSize.tiny,
    color: colors.onSurfaceVariant,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: spacing.sm,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
  },
  pill: {
    minWidth: 40,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillActive: {
    backgroundColor: colors.primary,
  },
  pillText: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
  pillTextActive: {
    color: colors.onPrimary,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: 'transparent',
    gap: spacing.sm,
  },
  tableRowActive: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceContainerLowest,
  },
  tableName: {
    fontFamily: fonts.sansSemibold,
    fontSize: fontSize.sm,
    color: colors.onSurface,
  },
  muted: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  checkDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDotText: {
    color: colors.onPrimary,
    fontFamily: fonts.sansBold,
    fontSize: fontSize.xs,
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
  tagWarning: {
    backgroundColor: colors.surfaceContainerLow,
    padding: spacing.sm + 4,
    borderRadius: borderRadius.sm,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
  },
  tagWarningText: {
    fontFamily: fonts.sans,
    fontSize: fontSize.xs,
    color: colors.onSurface,
  },
});
