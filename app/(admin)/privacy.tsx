import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { ScreenHeader } from '../../components/dashboard/screen-header';
import { borderRadius, colors, fonts, fontSize, spacing } from '../../lib/theme';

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
      'Telefon: +49 5121 9570704\nE-Mail: datenschutz@platzeo.de',
    ],
  },
  {
    title: '2. Zweck und Nutzerkreis',
    paragraphs: [
      'Die App richtet sich ausschließlich an Mitarbeiterinnen und Mitarbeiter von Restaurantbetrieben, die die platzeo.de Plattform einsetzen. Sie dient der Einsicht und Verwaltung von Reservierungen, Gästen, Tischen sowie dem Check-in.',
      'Für das auf der Plattform betriebene Restaurant handelt der jeweilige Restaurantbetreiber als Verantwortlicher; wir verarbeiten die in der App sichtbaren Gäste- und Reservierungsdaten als Auftragsverarbeiter nach Art. 28 DSGVO.',
    ],
  },
  {
    title: '3. Anmeldung und Sitzung',
    paragraphs: [
      'Zur Nutzung der App ist eine Anmeldung per QR-Code-Login erforderlich: Ihr Arbeitgeber erzeugt im platzeo Dashboard einen einmalig gültigen Login-Code, den Sie mit der App scannen (alternativ kann der Login-Link bzw. das Token manuell eingegeben werden). Dabei wird das Gerät dem Restaurant zugeordnet; der Betreiber kann es jederzeit im Dashboard sperren.',
      'Nach erfolgreicher Anmeldung speichern wir ein Sitzungs-Token sowie Basisinformationen zu Ihrem Konto (Vor- und Nachname, E-Mail, zugeordnete Rolle, Restaurant-ID) verschlüsselt auf Ihrem Gerät über das Betriebssystem-eigene sichere Speichersystem (iOS Keychain bzw. Android Keystore via expo-secure-store).',
      'Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Durchführung des Arbeits- bzw. Nutzungsverhältnisses) sowie Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an sicherer Authentifizierung).',
    ],
  },
  {
    title: '4. Verarbeitete Daten im Betrieb',
    paragraphs: [
      'In der App werden im Auftrag des Restaurantbetreibers folgende Daten angezeigt und verwaltet:',
    ],
    bullets: [
      'Reservierungsdaten (Name, Kontaktdaten, Personenzahl, Datum, Wünsche)',
      'Tisch- und Saalpläne des Betriebs',
      'Gästeprofile (Historie, Notizen, ggf. Allergien)',
      'Interne Statusangaben (Check-in, No-Show, etc.)',
    ],
  },
  {
    title: '5. Kameranutzung (QR-Code-Scan)',
    paragraphs: [
      'Für den QR-Code-Login sowie den Check-in von Gästen über einen Reservierungs-QR-Code benötigt die App Zugriff auf die Kamera Ihres Gerätes. Die Kamera wird ausschließlich lokal auf dem Gerät zur Erkennung des QR-Codes verwendet; es findet keine Aufzeichnung, keine Speicherung und keine Übertragung von Bild- oder Videodaten an uns oder Dritte statt.',
      'Sie können die Kamera-Berechtigung jederzeit in den Systemeinstellungen Ihres Gerätes widerrufen. In diesem Fall stehen die Funktionen „QR-Login" und „QR-Check-in" nicht mehr zur Verfügung.',
      'Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.',
    ],
  },
  {
    title: '6. Datenübertragung an unsere Server',
    paragraphs: [
      'Die App kommuniziert ausschließlich TLS-verschlüsselt mit unserer API unter www.platzeo.de. Unsere Server werden in einem Rechenzentrum in Deutschland (Frankfurt am Main) betrieben. Eine Übermittlung in Drittländer außerhalb des EWR findet nicht statt.',
      'Bei jeder Anfrage werden technische Metadaten verarbeitet (IP-Adresse, Zeitstempel, App-Version, Betriebssystem) und nach 30 Tagen gelöscht. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (Betriebssicherheit, Missbrauchs­abwehr).',
    ],
  },
  {
    title: '7. Berechtigungen der App',
    paragraphs: [
      'Die App fordert folgende Berechtigungen an:',
    ],
    bullets: [
      'Kamera: für QR-Code-Login und Check-in (siehe Abschnitt 5)',
      'Netzwerk: für die Kommunikation mit der platzeo-API',
      'Sicherer Speicher (Keychain / Keystore): für das Sitzungs-Token',
    ],
  },
  {
    title: '8. Tracking und Analyse',
    paragraphs: [
      'Wir setzen in der App keine Dienste zur Analyse, Werbung oder zum geräteübergreifenden Tracking ein. Es werden weder Crash- und Nutzungsdaten an Dritte übermittelt noch Werbe-IDs verarbeitet.',
    ],
  },
  {
    title: '9. Empfänger und Auftragsverarbeiter',
    paragraphs: [
      'Daten werden innerhalb der App ausschließlich an unsere eigene Infrastruktur übermittelt. Als Auftragsverarbeiter setzen wir lediglich den Hosting-Dienstleister unserer Server ein. Verträge nach Art. 28 DSGVO liegen vor.',
    ],
  },
  {
    title: '10. Speicherdauer',
    paragraphs: [
      'Das Sitzungs-Token bleibt bis zum manuellen Abmelden oder bis zur Sperrung des Gerätes durch den Betreiber, maximal jedoch 365 Tage ab Anmeldung, auf Ihrem Gerät gespeichert. Kann die App den Server länger als 24 Stunden nicht erreichen, wird die zwischengespeicherte Sitzung verworfen und eine erneute Anmeldung ist erforderlich. Eine automatische Abmeldung bei Inaktivität findet nicht statt. Beim Abmelden werden das Token und alle zugehörigen Profildaten aus dem sicheren Speicher entfernt.',
      'Reservierungs- und Gästedaten werden serverseitig entsprechend den Einstellungen des jeweiligen Restaurants aufbewahrt; die App selbst speichert keine dauerhaften Kopien.',
    ],
  },
  {
    title: '11. Ihre Rechte',
    paragraphs: [
      'Als betroffene Person haben Sie das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch (Art. 21). Einwilligungen können Sie jederzeit mit Wirkung für die Zukunft widerrufen (Art. 7 Abs. 3 DSGVO).',
      'Richten Sie Ihre Anfrage bitte an datenschutz@platzeo.de. Zusätzlich steht Ihnen ein Beschwerderecht bei einer Aufsichtsbehörde zu; für uns zuständig ist die Landesbeauftragte für den Datenschutz Niedersachsen.',
    ],
  },
  {
    title: '12. Änderungen',
    paragraphs: [
      'Diese Datenschutzerklärung wird bei Änderungen unserer Verarbeitung oder der rechtlichen Rahmenbedingungen aktualisiert. Die jeweils aktuelle Fassung ist in der App unter „Menü → Datenschutz" sowie unter www.platzeo.de/datenschutz abrufbar.',
      'Stand: 26. August 2026',
    ],
  },
];

export default function PrivacyScreen() {
  return (
    <View style={styles.root}>
      <ScreenHeader title="Datenschutz" showAvatar={false} />

      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.back, pressed && { opacity: 0.6 }]}
        >
          <ChevronLeft size={18} color={colors.onSurfaceVariant} />
          <Text style={styles.backText}>Zurück</Text>
        </Pressable>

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
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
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
