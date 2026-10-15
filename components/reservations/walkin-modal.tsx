import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Sheet } from '../ui/sheet';
import { Button } from '../ui/button';
import { TimeField } from '../ui/pickers';
import { api, AvailabilityTable, AvailabilityCombination, Tag } from '../../lib/api';
import { messageFor } from '../../lib/errors';
import { toast } from '../../lib/toast';
import { appEvents } from '../../lib/events';
import { haptics } from '../../lib/haptics';
import { fonts, fontSize, spacing, borderRadius, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';
import { nowHHMM, todayISO } from '../../lib/dates';
import { TagFilter } from './tag-filter';
import { PartySizeField, TablePicker } from './form-parts';

interface WalkinModalProps {
  visible: boolean;
  onClose: () => void;
  onCreated?: (id: string) => void;
  /** Lies on top of another sheet in the tablet's detail pane. */
  stacked?: boolean;
}

export function WalkinModal({ visible, onClose, onCreated, stacked }: WalkinModalProps) {
  const styles = useStyles(makeStyles);
  const [partySize, setPartySize] = useState(2);
  const [time, setTime] = useState(nowHHMM());
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [selectedComboIds, setSelectedComboIds] = useState<string[] | null>(null);
  // Set once the user picked a table by hand, so a reload of the list does
  // not move the selection again.
  const [pickedByHand, setPickedByHand] = useState(false);
  const [requiredTagIds, setRequiredTagIds] = useState<string[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [tables, setTables] = useState<AvailabilityTable[]>([]);
  const [combos, setCombos] = useState<AvailabilityCombination[]>([]);
  const [loading, setLoading] = useState(false);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setPartySize(2);
    setTime(nowHHMM());
    setSelectedTableId(null);
    setSelectedComboIds(null);
    setPickedByHand(false);
    setRequiredTagIds([]);
    setTables([]);
    setCombos([]);
    setTablesError(null);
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
        // Tags only narrow the choice; the form works without them.
        if (!cancelled) setTags([]);
      });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const hasAllTags = useCallback(
    (ids: string[] | undefined) =>
      requiredTagIds.length === 0 ||
      requiredTagIds.every((id) => (ids || []).includes(id)),
    [requiredTagIds],
  );

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setLoading(true);
    setTablesError(null);
    api
      .tableAvailability(todayISO(), time, partySize)
      .then((res) => {
        if (cancelled) return;
        setTables(res.tables);
        setCombos(res.combinations);
      })
      .catch((e) => {
        if (cancelled) return;
        setTables([]);
        setCombos([]);
        setTablesError(messageFor(e, 'Die Tische konnten nicht geladen werden.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, time, partySize]);

  // Suggest the first free table that fits, preferring one with the wanted
  // tags, until the user chooses one.
  useEffect(() => {
    if (loading) return;
    if (pickedByHand) {
      // Keep a hand-picked table unless it is taken at the new time.
      const comboKey = selectedComboIds?.join('+');
      const stillFree = comboKey
        ? combos.some((c) => c.tableIds.join('+') === comboKey && !c.isBooked)
        : tables.some((t) => t.id === selectedTableId && !t.isBooked);
      if (stillFree) return;
      setPickedByHand(false);
    }
    const free = tables.filter((t) => !t.isBooked && t.fitsPartySize);
    const preferred = free.find((t) => hasAllTags(t.tags)) ?? free[0];
    setSelectedTableId(preferred?.id ?? null);
    setSelectedComboIds(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables, combos, loading, hasAllTags, pickedByHand]);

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
    !loading &&
    tables.length > 0 &&
    !tables.some((t) => !t.isBooked && t.fitsPartySize && hasAllTags(t.tags)) &&
    !combos.some((c) => !c.isBooked && c.fitsPartySize && hasAllTags(c.tags));

  const hasSelection = !!selectedTableId || (selectedComboIds?.length ?? 0) >= 2;

  async function submit() {
    if (!hasSelection) {
      toast.error('Bitte wählen Sie einen Tisch.');
      return;
    }
    setSubmitting(true);
    try {
      // A walk-in is anonymous: no address. The server books it on the
      // restaurant's shared walk-in guest.
      const created = await api.createReservation({
        date: todayISO(),
        time,
        partySize,
        guestFirstName: 'Walk-in',
        status: 'seated',
        source: 'walkin',
        tableId: selectedComboIds ? undefined : (selectedTableId ?? undefined),
        combinedTableIds: selectedComboIds ?? undefined,
        requiredTagIds: requiredTagIds.length > 0 ? requiredTagIds : undefined,
      });
      haptics.success();
      appEvents.emit('reservations-changed');
      toast.success('Walk-in ist am Tisch.');
      onCreated?.(created.id);
      onClose();
    } catch (e) {
      haptics.warning();
      toast.error(messageFor(e, 'Der Walk-in konnte nicht angelegt werden.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      testID="walkin-sheet"
      stacked={stacked}
      title="Walk-in aufnehmen"
      subtitle="Der Gast ist schon da und wird sofort gesetzt."
      footer={
        <Button
          onPress={submit}
          loading={submitting}
          disabled={submitting || loading}
          fullWidth
          size="lg"
          testID="walkin-submit"
        >
          Gast an den Tisch setzen
        </Button>
      }
    >
      <PartySizeField value={partySize} onChange={setPartySize} />

      <TimeField label="Uhrzeit" value={time} onChange={setTime} testID="walkin-time" />

      <TagFilter tags={tags} selectedTagIds={requiredTagIds} onChange={setRequiredTagIds} />

      {noTagMatch ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            Kein freier Tisch hat die gewählten Merkmale. Vorgeschlagen wird der nächste freie Tisch.
          </Text>
        </View>
      ) : null}

      <TablePicker
        tables={displayTables}
        combos={displayCombos}
        loading={loading}
        error={tablesError}
        selectedTableId={selectedTableId}
        selectedComboIds={selectedComboIds}
        onSelectTable={(id) => {
          setPickedByHand(true);
          setSelectedTableId(id);
          setSelectedComboIds(null);
        }}
        onSelectCombo={(ids) => {
          setPickedByHand(true);
          setSelectedComboIds(ids);
          setSelectedTableId(null);
        }}
        hasAllTags={hasAllTags}
        tagsRequired={hasTagRequirement}
      />
    </Sheet>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    notice: {
      backgroundColor: colors.warningContainer,
      borderRadius: borderRadius.sm,
      padding: spacing.sm + 4,
    },
    noticeText: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onWarningContainer,
    },
  });
