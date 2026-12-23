import { useSegments } from 'expo-router'
import { Linking, View } from 'react-native'
import { analyticsAvailable, setConsent } from '@shared/analytics'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Choice, type Option } from '@/components/ui/choice'
import { Sheet } from '@/components/ui/sheet'
import { Text } from '@/components/ui/text'
import { useConsent } from '@/lib/analytics'
import { isTV } from '@/lib/tv'
import { t } from '@shared/i18n'

const PRIVACY_URL = 'https://maxgierlachowski.github.io/burrow-cinema/privacy.html'

function PrivacyLink() {
  // TVs have no browser: the address instead of a link.
  if (isTV) return <Text className="text-sm text-muted-foreground">{t`Mehr dazu: ${PRIVACY_URL.replace('https://', '')}`}</Text>
  return (
    <Button variant="ghost" className="self-start px-0" onPress={() => void Linking.openURL(PRIVACY_URL)}>
      {t('Datenschutzerklärung')}
    </Button>
  )
}

/**
 * Asks once, after the first sign in, whether usage data may be sent. Both answers are equally easy and work with
 * the TV remote; closing the sheet (backdrop, back or menu key) counts as no.
 */
export function AnalyticsConsentSheet({ signedIn }: { signedIn: boolean }) {
  const consent = useConsent()
  const route = useSegments()[0]
  if (!analyticsAvailable() || consent !== null || !signedIn || route === 'player') return null
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && setConsent(false)}
      title={t('Burrow Cinema verbessern?')}
      footer={
        <View className="flex-row gap-3">
          <Button variant="secondary" size="lg" className="flex-1" preferredFocus onPress={() => setConsent(false)}>
            {t('Nein, danke')}
          </Button>
          <Button variant="secondary" size="lg" className="flex-1" onPress={() => setConsent(true)}>
            {t('Ja, gern')}
          </Button>
        </View>
      }
    >
      <View className="gap-3">
        <Text className="text-base leading-6 text-muted-foreground">
          {t(
            'Dürfen wir sehen, welche Seiten und Funktionen du nutzt, zum Beispiel ob du Filme oder Folgen abspielst, Titel anfragst oder Auslosungen anlegst? Die Daten laufen unter einer Zufallsnummer und liegen nur auf unserem eigenen Server. Titel, Suchbegriffe, Namen und deine Server Adresse sind nie dabei.',
          )}
        </Text>
        <Text className="text-base leading-6 text-muted-foreground">{t('Du kannst das jederzeit in den Einstellungen ändern.')}</Text>
        <PrivacyLink />
      </View>
    </Sheet>
  )
}

const ON_OFF: Option<boolean>[] = [
  { value: true, label: t('An') },
  { value: false, label: t('Aus') },
]

/** The switch in the settings; only in builds that can send usage data. */
export function AnalyticsCard() {
  const consent = useConsent()
  if (!analyticsAvailable()) return null
  return (
    <Card>
      <CardTitle>{t('Datenschutz')}</CardTitle>
      <CardDescription>
        {t(
          'Zeigt uns unter einer Zufallsnummer, welche Seiten und Funktionen du nutzt. Titel, Suchbegriffe, Namen und Server Adressen sind nie dabei.',
        )}
      </CardDescription>
      <Choice label={t('Nutzungsdaten teilen')} options={ON_OFF} value={consent === true} onChange={setConsent} />
      <PrivacyLink />
    </Card>
  )
}
