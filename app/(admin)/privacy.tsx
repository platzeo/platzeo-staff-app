import { StyleSheet, Text, View } from 'react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { Screen, ScreenScroll } from '../../components/ui/screen';
import { borderRadius, fonts, fontSize, spacing, type Palette } from '../../lib/theme';
import { useStyles } from '../../lib/theme-context';

interface Section {
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

const sections: Section[] = [
  {
    title: '1. Verantwortlicher',
    paragraphs: [
      'Verantwortlicher für die Datenverarbeitung innerhalb der App „platzeo Staff" im Sinne der DSGVO ist:',
      'Rath & Blume GbR\nWeingärten 22\n31134 Hildesheim\nDeutschland',
      'Telefon: +49 5121 9570705\nE-Mail: datenschutz@platzeo.de',
    ],
  },
  {
    title: '2. Zweck und Nutzerkreis',
    paragraphs: [
      'Die App richtet sich ausschließlich an Mitarbeiterinnen und Mitarbeiter von Restaurantbetrieben, die die platzeo.de Plattform einsetzen. Sie dient der Einsicht und Verwaltung von Reservierungen, Walk-ins, Gästen, Tischen und Aktivitäten sowie dem Check-in von Reservierungen und Treuekarten.',
      'Für das auf der Plattform betriebene Restaurant handelt der jeweilige Restaurantbetreiber als Verantwortlicher; wir verarbeiten die in der App sichtbaren Gäste- und Reservierungsdaten als Auftragsverarbeiter nach Art. 28 DSGVO.',
    ],
  },
  {
    title: '3. Anmeldung und Gerät',
    paragraphs: [
      'Zur Nutzung der App ist eine Anmeldung per QR-Code-Login erforderlich: Ihr Arbeitgeber erzeugt im platzeo Dashboard einen einmalig gültigen Login-Code, den Sie mit der App scannen (alternativ kann der Login-Link bzw. das Token manuell eingegeben werden). Dabei wird das Gerät dem Restaurant zugeordnet; der Betreiber kann es jederzeit im Dashboard sperren. Login-Codes löschen wir 30 Tage nach ihrem Ablauf oder ihrer Verwendung.',
      'Meldet sich ein Mitglied des Restaurant-Teams mit der App an, speichern wir zu dem Gerät: eine von der App erzeugte zufällige Kennung, den Gerätenamen, das Betriebssystem, die App-Version, die erteilten Berechtigungen, den Zeitpunkt der ersten und der letzten Nutzung sowie gegebenenfalls eine Sperre des Geräts. Die Anmeldung eines Geräts gilt bis zu 365 Tage. Diesen Eintrag behalten wir, solange das Gerät mit dem Restaurant gekoppelt ist; er wird gelöscht, wenn der Betreiber das Gerät im Dashboard entfernt oder die angemeldete Person aus dem Team nimmt.',
      'Auf Ihrem Gerät speichert die App das Sitzungs-Token, die Gerätekennung sowie Basisinformationen zu Ihrem Konto (Vor- und Nachname, E-Mail, zugeordnete Rolle und Berechtigungen, Restaurant) im sicheren Speicher des Betriebssystems (Android Keystore über expo-secure-store).',
      'Damit der Tag auch ohne Verbindung lesbar bleibt, speichert die App außerdem die zuletzt geladenen Reservierungen von heute im privaten Speicher der App: Name, Telefonnummer, Uhrzeit, Personenzahl, Tisch, Anmerkungen und, soweit die Berechtigungen des Geräts es zulassen, die Angaben des Restaurants zum Gast. E-Mail-Adressen sind nicht dabei. Beim Abmelden und beim Sperren des Geräts löscht die App diese Daten, sobald sie davon erfährt; ältere als 24 Stunden oder solche eines anderen Tages zeigt sie nicht mehr an und löscht sie beim nächsten Öffnen.',
      'Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Durchführung des Arbeits- bzw. Nutzungsverhältnisses) sowie unser berechtigtes Interesse an der Sicherheit der Konten (Art. 6 Abs. 1 lit. f DSGVO).',
    ],
  },
  {
    title: '4. Verarbeitete Daten im Betrieb',
    paragraphs: [
      'In der App werden im Auftrag des Restaurantbetreibers folgende Daten angezeigt und verwaltet, soweit die Berechtigungen des Geräts es zulassen:',
    ],
    bullets: [
      'Reservierungsdaten (Name, Kontaktdaten, Personenzahl, Datum und Uhrzeit, Tisch, Anlass und Anmerkungen)',
      'Walk-ins: Gäste ohne Reservierung, die das Team direkt an einen Tisch setzt, legt die App ohne Namen und Kontaktdaten an',
      'Warteliste: Name, Telefonnummer, Personenzahl und gewünschte Zeit',
      'Stand einer hinterlegten Karte oder Anzahlung, ohne Kartendaten',
      'Gutscheine: Code, Wert, Rest und Einlösungen des Tages, ohne den Namen des Käufers',
      'Einlass bei Veranstaltungen: Name, Personenzahl, Anmerkung und Zahlungsstand der Anmeldung',
      'Tisch- und Raumpläne des Betriebs, Aktivitäten und deren Buchungen',
      'Gästeprofile (Besuche, No-Shows, Treuekarte sowie Allergien, VIP-Vermerk und Notizen, die das Restaurant selbst zu einem Gast einträgt)',
      'Interne Statusangaben (Check-in, No-Show usw.)',
    ],
  },
  {
    title: '5. Einwilligungen von Gästen',
    paragraphs: [
      'Gibt ein Gast auf der Buchungsseite eine Einwilligung, etwa in den Newsletter des Restaurants oder für eine Treuekarte, speichert der Server sie mit Zeitpunkt und Wortlaut. In der App werden keine Einwilligungen erfasst; eine Reservierung, die das Team in der App anlegt, enthält keine Einwilligung des Gastes.',
    ],
  },
  {
    title: '6. Kameranutzung (QR-Code-Scan)',
    paragraphs: [
      'Für den QR-Code-Login sowie den Check-in von Gästen über den QR-Code einer Reservierung, einer Treuekarte, eines Gutscheins oder einer Anmeldung zu einer Veranstaltung benötigt die App Zugriff auf die Kamera Ihres Gerätes. Die Kamera wird ausschließlich lokal auf dem Gerät zur Erkennung des QR-Codes verwendet; es findet keine Aufzeichnung, keine Speicherung und keine Übertragung von Bild- oder Videodaten an uns oder Dritte statt.',
      'Sie können die Kamera-Berechtigung jederzeit in den Systemeinstellungen Ihres Gerätes widerrufen. In diesem Fall stehen die Funktionen „QR-Login" und „QR-Check-in" nicht mehr zur Verfügung; der Code kann dann eingetippt werden.',
      'Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.',
    ],
  },
  {
    title: '7. Datenübertragung und Echtzeit-Aktualisierung',
    paragraphs: [
      'Die App kommuniziert ausschließlich TLS-verschlüsselt mit unserer API unter www.platzeo.de. Unsere Server werden in einem Rechenzentrum in Deutschland betrieben (Abschnitt 5 der Datenschutzerklärung unter www.platzeo.de/datenschutz). Bei jeder Anfrage verarbeitet der Server technisch notwendige Daten wie IP-Adresse und Zeitpunkt in Server-Logfiles; dafür gilt Abschnitt 4 jener Datenschutzerklärung.',
      'Solange die App geöffnet ist, hält sie eine Verbindung zu unserem Server offen, über die der Server meldet, dass sich eine Reservierung, ein Tisch oder eine Buchung geändert hat. Eine solche Meldung enthält nur die Art der Änderung, die Kennung des Eintrags und gegebenenfalls das Datum, keine Namen oder Kontaktdaten; die App lädt den geänderten Eintrag danach selbst. Die Meldungen speichert der Server 24 Stunden, damit eine unterbrochene Verbindung fortgesetzt werden kann.',
      'Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO sowie Art. 6 Abs. 1 lit. f DSGVO (Betriebssicherheit, Missbrauchsabwehr).',
    ],
  },
  {
    title: '8. Push-Benachrichtigungen',
    paragraphs: [
      'Die Staff-App kann Push-Benachrichtigungen empfangen. Nach der Anmeldung erhält die App vom Dienst Firebase Cloud Messaging von Google ein Push-Token für das Gerät, auch wenn Benachrichtigungen auf dem Gerät nicht erlaubt sind. Wir speichern dieses Push-Token je Gerät und senden Benachrichtigungen über Firebase Cloud Messaging an das Gerät; ob das Gerät sie anzeigt, hängt von seinen Einstellungen ab. Eine Benachrichtigung über eine neue, stornierte oder eingetroffene Reservierung enthält den abgekürzten Namen des Gastes (z. B. „A. Müller"), Datum, Uhrzeit und Personenzahl. Google verarbeitet diese Daten auch außerhalb des EWR, insbesondere in den USA. Melden Sie sich in der App ab oder schalten Sie die Benachrichtigungen in der App aus, löschen wir das Push-Token. Ohne Push-Token übermitteln wir keine Benachrichtigungen an Google.',
      'Welche Benachrichtigungen ein Gerät erhält, wählen Sie unter „Einstellungen"; diese Auswahl speichern wir je Gerät. Warteschlange und Versandprotokoll der Benachrichtigungen bewahren wir 7 Tage auf.',
      'Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO sowie unser berechtigtes Interesse an einer schnellen Information des Teams (Art. 6 Abs. 1 lit. f DSGVO).',
    ],
  },
  {
    title: '9. Drucken',
    paragraphs: [
      'Druckt das Team die Reservierungen eines Tages oder die Übergabe an die nächste Schicht, übergibt die App Namen, Uhrzeiten, Personenzahlen, Tische, Anmerkungen und gegebenenfalls Telefonnummern an den Druckdienst des Android-Systems und an den Drucker, den Sie dort auswählen. Wir erhalten dabei keine Daten.',
    ],
  },
  {
    title: '10. Berechtigungen der App',
    paragraphs: [
      'Die App fordert folgende Berechtigungen an:',
    ],
    bullets: [
      'Kamera: für QR-Code-Login und Check-in (siehe Abschnitt 6)',
      'Benachrichtigungen: für Push-Benachrichtigungen (siehe Abschnitt 8)',
      'Netzwerk: für die Kommunikation mit der platzeo-API',
      'Vibration: als Rückmeldung bei Aktionen, abschaltbar unter „Einstellungen"',
    ],
  },
  {
    title: '11. Tracking und Analyse',
    paragraphs: [
      'Wir setzen in der App keine Dienste zur Analyse, Werbung oder zum geräteübergreifenden Tracking ein. Es werden weder Crash- und Nutzungsdaten an Dritte übermittelt noch Werbe-IDs verarbeitet. Ein Fehlerprotokoll für den Support führt die App nur im Arbeitsspeicher des Geräts; es wird nicht versendet, außer Sie teilen es unter „Einstellungen" selbst.',
    ],
  },
  {
    title: '12. Empfänger und Auftragsverarbeiter',
    paragraphs: [
      'Daten werden innerhalb der App an unsere eigene Infrastruktur übermittelt. Als Auftragsverarbeiter setzen wir den Hosting-Dienstleister unserer Server ein; Verträge nach Art. 28 DSGVO liegen vor. Hinzu kommt Google für die Zustellung von Push-Benachrichtigungen (Abschnitt 8).',
    ],
  },
  {
    title: '13. Speicherdauer',
    paragraphs: [
      'Das Sitzungs-Token bleibt bis zum manuellen Abmelden oder bis zur Sperrung des Gerätes durch den Betreiber, maximal jedoch 365 Tage ab Anmeldung, auf Ihrem Gerät gespeichert. Kann die App den Server länger als 24 Stunden nicht erreichen, wird die zwischengespeicherte Sitzung verworfen und eine erneute Anmeldung ist erforderlich. Eine automatische Abmeldung bei Inaktivität findet nicht statt. Beim Abmelden werden das Token und alle zugehörigen Profildaten aus dem sicheren Speicher entfernt.',
      'Wie lange wir den Eintrag des Geräts, Login-Codes, Meldungen der Echtzeit-Aktualisierung und Push-Benachrichtigungen aufbewahren, steht in den Abschnitten 3, 7 und 8. Reservierungs- und Gästedaten werden serverseitig entsprechend den Einstellungen des jeweiligen Restaurants aufbewahrt; die App selbst speichert davon nur die Reservierungen des Tages, wie in Abschnitt 3 beschrieben.',
    ],
  },
  {
    title: '14. Ihre Rechte',
    paragraphs: [
      'Als betroffene Person haben Sie das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch (Art. 21). Einwilligungen können Sie jederzeit mit Wirkung für die Zukunft widerrufen (Art. 7 Abs. 3 DSGVO).',
      'Richten Sie Ihre Anfrage bitte an datenschutz@platzeo.de. Zusätzlich steht Ihnen ein Beschwerderecht bei einer Aufsichtsbehörde zu; für uns zuständig ist die Landesbeauftragte für den Datenschutz Niedersachsen.',
    ],
  },
  {
    title: '15. Änderungen',
    paragraphs: [
      'Diese Datenschutzerklärung wird bei Änderungen unserer Verarbeitung oder der rechtlichen Rahmenbedingungen aktualisiert. Die jeweils aktuelle Fassung ist in der App unter „Mehr → Datenschutz" sowie unter www.platzeo.de/datenschutz (Abschnitt 10) abrufbar.',
      'Stand: 25. Dezember 2026',
    ],
  },
];

export default function PrivacyScreen() {
  const styles = useStyles(makeStyles);
  return (
    <Screen>
      <ScreenHeader title="Datenschutz" showBack backFallback="/(admin)/more" showAvatar={false} />

      <ScreenScroll testID="privacy-scroll" contentStyle={styles.content}>
        {/* A column of reading width: on a tablet the lines would otherwise
            run across the whole screen. */}
        <View style={styles.column}>
        <Text style={styles.lead}>
          Diese Erklärung beschreibt, wie platzeo personenbezogene Daten im
          Zusammenhang mit der App „platzeo Staff" verarbeitet. Für die
          Nutzung unserer Website und des Dashboards gilt ergänzend die
          Datenschutzerklärung unter www.platzeo.de/datenschutz.
        </Text>

        {sections.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            {section.paragraphs.map((p, idx) => (
              <Text key={idx} style={styles.paragraph}>
                {p}
              </Text>
            ))}
            {section.bullets?.map((b, idx) => (
              <View key={idx} style={styles.bulletRow}>
                <Text style={styles.bulletDot}>{'\u2022'}</Text>
                <Text style={styles.bulletText}>{b}</Text>
              </View>
            ))}
          </View>
        ))}
        </View>
      </ScreenScroll>
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    column: {
      width: '100%',
      maxWidth: 720,
      alignSelf: 'center',
      gap: spacing.lg,
    },
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  content: {
    gap: spacing.lg,
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingVertical: 6,
    paddingRight: spacing.sm,
  },
  backText: {
    fontFamily: fonts.sansMedium,
    fontSize: fontSize.sm,
    color: colors.onSurfaceVariant,
  },
  lead: {
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    lineHeight: 20,
    color: colors.onSurfaceVariant,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    padding: spacing.lg,
  },
  section: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  sectionTitle: {
    fontFamily: fonts.displaySemibold,
    fontSize: fontSize.md,
    color: colors.onSurface,
    marginBottom: 4,
  },
  paragraph: {
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    lineHeight: 20,
    color: colors.onSurfaceVariant,
  },
  bulletRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingLeft: spacing.xs,
  },
  bulletDot: {
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    lineHeight: 20,
    color: colors.onSurfaceVariant,
  },
  bulletText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: fontSize.sm,
    lineHeight: 20,
    color: colors.onSurfaceVariant,
  },
});
