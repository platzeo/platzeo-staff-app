import { StyleSheet, Text, View } from 'react-native';
import { partyLabel, type TicketFacts } from '../../lib/api';
import { formatDateTime, formatInstantTime } from '../../lib/dates';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';
import { Button } from '../ui/button';

/** Why a code does not count, in one glance. */
const REFUSED: Record<string, string> = {
  TICKET_CANCELLED: 'Storniert',
  TICKET_UNPAID: 'Nicht bezahlt',
  TICKET_REFUNDED: 'Geld zurückgegeben',
  TICKET_OTHER_DAY: 'Andere Veranstaltung',
};

export type TicketOutcome =
  | { ok: true; code: string; facts: TicketFacts; already: string | null; payment: string | null }
  | { ok: false; reason: string | null; message: string; facts: TicketFacts | null };

/** At the door of an event: who it is, how many, and whether they may come in. */
export function TicketCard({
  ticket,
  onUndo,
  onAgain,
  onDone,
  working,
}: {
  ticket: TicketOutcome;
  onUndo: (code: string) => void;
  onAgain: () => void;
  onDone: () => void;
  working: boolean;
}) {
  const styles = useStyles(makeStyles);
  const { facts } = ticket;
  const welcome = ticket.ok && !ticket.already;
  const title = !ticket.ok
    ? (REFUSED[ticket.reason ?? ''] ?? 'Nicht gültig')
    : ticket.already
      ? `Schon da seit ${formatInstantTime(ticket.already)} Uhr`
      : 'Ist da';
  return (
    <View style={styles.card} accessibilityLiveRegion="assertive" testID="ticket">
      <Text style={[styles.title, !welcome && styles.refused]} testID="ticket-title">
        {title}
      </Text>
      {facts ? (
        <>
          <Text style={styles.name}>
            {`${`${facts.signup.firstName} ${facts.signup.lastName}`.trim()}, ${partyLabel(facts.signup.partySize)}`}
          </Text>
          {ticket.ok && ticket.payment ? <Text style={styles.text}>{ticket.payment}</Text> : null}
          {facts.signup.notes ? <Text style={styles.text}>{facts.signup.notes}</Text> : null}
          <Text style={styles.event}>{`${facts.event.title}, ${formatDateTime(facts.event.startsAt)} Uhr`}</Text>
        </>
      ) : null}
      {ticket.ok ? null : <Text style={styles.text}>{ticket.message}</Text>}
      <Button size="lg" fullWidth onPress={onAgain} disabled={working} testID="checkin-again">
        Nächster Gast
      </Button>
      <View style={styles.buttons}>
        {ticket.ok && !ticket.already ? (
          <Button variant="ghost" style={{ flex: 1 }} onPress={() => onUndo(ticket.code)} loading={working} testID="ticket-undo">
            Zurücknehmen
          </Button>
        ) : null}
        <Button variant="ghost" style={{ flex: 1 }} onPress={onDone} disabled={working} testID="checkin-finish">
          Fertig
        </Button>
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.lg,
      padding: spacing.lg,
      gap: spacing.sm,
      maxWidth: 480,
      width: '100%',
      alignSelf: 'center',
    },
    title: {
      fontFamily: fonts.displayBold,
      fontSize: 26,
      color: colors.statusConfirmed,
    },
    refused: {
      color: colors.error,
    },
    name: {
      fontFamily: fonts.sansSemibold,
      fontSize: fontSize.lg,
      color: colors.onSurface,
    },
    text: {
      fontFamily: fonts.sans,
      fontSize: fontSize.md,
      lineHeight: 22,
      color: colors.onSurface,
    },
    event: {
      fontFamily: fonts.sans,
      fontSize: fontSize.sm,
      color: colors.onSurfaceVariant,
      marginBottom: spacing.sm,
    },
    buttons: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
  });
