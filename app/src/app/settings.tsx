import { router } from 'expo-router'
import { Bug, CircleCheck, KeyRound, LogOut, MessageCircle, Scale } from 'lucide-react-native'
import { useMutation } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner-native'
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native'
import { ARR_LABEL, getArrSettings, type ArrKind } from '@shared/arr'
import { isDemo } from '@shared/demo'
import { getDrawServer } from '@shared/draws'
import { useAuth, useSession } from '@shared/hooks/useAuth'
import { supportAvailable } from '@shared/support'
import { AnalyticsCard } from '@/components/AnalyticsConsent'
import { NotificationsCard } from '@/components/draws/NotificationsCard'
import { BackButton } from '@/components/media/DetailLayout'
import { PlaybackSettingsCard } from '@/components/player/PlaybackSettingsCard'
import { PageHeader, Screen } from '@/components/Screen'
import { ARR_HINT, ArrForm } from '@/components/settings/ArrForm'
import { DiscoverCard } from '@/components/settings/DiscoverCard'
import { DRAW_SERVER_HINT, DrawServerForm } from '@/components/settings/DrawServerForm'
import { TvConnectCard } from '@/components/settings/TvConnectCard'
import { PasswordSheet } from '@/components/settings/PasswordSheet'
import { PlayDefaultsCard } from '@/components/settings/PlayDefaultsCard'
import { UpdateCard } from '@/components/settings/UpdateCard'
import { selfUpdates } from '@/lib/appUpdate'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { diagnosticsAvailable, sendDiagnostics } from '@/lib/diagnostics'
import { features } from '@/lib/features'
import { cancelAllReminders } from '@/lib/notifications'
import { isTV, tvPageScrollProps } from '@/lib/tv'
import { t } from '@shared/i18n'

function ConnectedTitle({ children, connected }: { children: string; connected: boolean }) {
  return (
    <View className="flex-row items-center gap-2">
      <CardTitle>{children}</CardTitle>
      {connected && <Icon as={CircleCheck} color="like" size={16} />}
    </View>
  )
}

function SettingsCard({ title, connected, hint, children }: { title: string; connected: boolean; hint: string; children: ReactNode }) {
  return (
    <Card>
      <ConnectedTitle connected={connected}>{title}</ConnectedTitle>
      <CardDescription>{hint}</CardDescription>
      {children}
    </Card>
  )
}

function ArrCard({ kind }: { kind: ArrKind }) {
  const [connected, setConnected] = useState(() => Boolean(getArrSettings()[kind]))
  return (
    <SettingsCard title={ARR_LABEL[kind]} connected={connected} hint={ARR_HINT(kind)}>
      <ArrForm kind={kind} onChange={setConnected} />
    </SettingsCard>
  )
}

function DrawServerCard() {
  const [connected, setConnected] = useState(() => Boolean(getDrawServer()))
  return (
    <SettingsCard title={t('Auslosung')} connected={connected} hint={DRAW_SERVER_HINT}>
      <DrawServerForm onChange={setConnected} />
    </SettingsCard>
  )
}

/** The MCP address of the Burrow Cinema server, for Claude and other MCP clients. Long press copies it. */
function McpCard() {
  const server = getDrawServer()
  if (!server) return null
  return (
    <Card>
      <CardTitle>{t('Claude verbinden')}</CardTitle>
      <CardDescription>
        {t('In Claude unter Einstellungen, Connectors einen eigenen Connector mit dieser Adresse hinzufügen und mit deinem Jellyfin Account anmelden.')}
      </CardDescription>
      <Text selectable className="rounded-lg bg-muted px-3 py-2.5 font-mono text-sm">
        {`${server}/mcp`}
      </Text>
    </Card>
  )
}

/** After a crash without a report: sends the Android log of the last run to the Burrow Cinema server. */
function DiagnosticsCard() {
  const session = useSession()
  const send = useMutation({
    mutationFn: () => sendDiagnostics(session),
    onSuccess: () => toast.success(t('Protokoll gesendet')),
    onError: (err) => toast.error(t`Senden fehlgeschlagen: ${err.message}`),
  })
  if (!getDrawServer()) return null
  return (
    <Card>
      <CardTitle>{t('Absturz melden')}</CardTitle>
      <CardDescription>
        {t('Ist die App abgestürzt, ohne danach einen Bericht zu zeigen? Dann direkt nach dem Neustart hier das Protokoll an den Burrow Cinema Server schicken.')}
      </CardDescription>
      <Button variant="secondary" size="lg" icon={Bug} loading={send.isPending} onPress={() => send.mutate()}>
        {t('Protokoll senden')}
      </Button>
    </Card>
  )
}

function SupportCard() {
  return (
    <Card>
      <CardTitle>{t('Hilfe und Support')}</CardTitle>
      <CardDescription>{t('Etwas klappt nicht oder dir fehlt etwas? Schreib uns direkt.')}</CardDescription>
      <Button variant="secondary" size="lg" icon={MessageCircle} onPress={() => router.push('/support')}>
        {t('Schreib uns')}
      </Button>
    </Card>
  )
}

/** Apple TV and iPhone: the player brings open source parts (AetherEngine, FFmpeg) whose licenses must be shown. */
function LicensesCard() {
  return (
    <Card>
      <CardTitle>{t('Open-Source-Lizenzen')}</CardTitle>
      <CardDescription>{t('Der Player nutzt AetherEngine und FFmpeg. Ihre Lizenzen und Hinweise.')}</CardDescription>
      <Button variant="secondary" size="lg" icon={Scale} onPress={() => router.push('/licenses')}>
        {t('Lizenzen anzeigen')}
      </Button>
    </Card>
  )
}

function JellyfinCard() {
  const session = useSession()
  const { signOut } = useAuth()
  const [changingPassword, setChangingPassword] = useState(false)

  const confirmSignOut = () =>
    Alert.alert(t('Abmelden'), t('Möchtest du dich wirklich abmelden?'), [
      { text: t('Abbrechen'), style: 'cancel' },
      {
        text: t('Abmelden'),
        style: 'destructive',
        onPress: () => {
          cancelAllReminders()
          signOut()
        },
      },
    ])

  if (isDemo(session)) {
    return (
      <Card>
        <CardTitle>{t('Demo Modus')}</CardTitle>
        <CardDescription>{t('Ausgedachte Filme und Serien, ohne Jellyfin Server. Änderungen gelten nur, bis die App geschlossen wird.')}</CardDescription>
        <Button variant="secondary" size="lg" icon={LogOut} onPress={signOut} className="self-start">
          {t('Demo beenden')}
        </Button>
      </Card>
    )
  }

  return (
    <Card>
      <CardTitle>Jellyfin</CardTitle>
      <CardDescription>
        {t('Angemeldet als')} <Text className="text-sm text-foreground">{session.userName}</Text> {t('auf')} {session.server}
      </CardDescription>
      <View className="flex-row flex-wrap gap-2">
        <Button variant="secondary" size="lg" icon={KeyRound} onPress={() => setChangingPassword(true)}>
          {t('Passwort ändern')}
        </Button>
        <Button variant="secondary" size="lg" icon={LogOut} onPress={confirmSignOut}>
          {t('Abmelden')}
        </Button>
      </View>
      {changingPassword && <PasswordSheet onClose={() => setChangingPassword(false)} />}
    </Card>
  )
}

/** Opened from the gear in the library (phone) or the sidebar (TV), on the stack. */
export default function Settings() {
  const demo = isDemo(useSession())
  return (
    <Screen>
      {!isTV && <View className="h-12" />}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1">
        <ScrollView
          contentContainerClassName={isTV ? 'px-12 pb-16' : 'px-4 pb-10'}
          keyboardShouldPersistTaps="handled"
          {...tvPageScrollProps}
        >
          <View className="mx-auto w-full max-w-2xl">
            <PageHeader title={t('Einstellungen')} />
            <View className="gap-4">
              <PlaybackSettingsCard />
              <JellyfinCard />
              {!isTV && features.quickConnect && !demo && <TvConnectCard />}
              <ArrCard kind="radarr" />
              <ArrCard kind="sonarr" />
              <PlayDefaultsCard />
              <DiscoverCard />
              <DrawServerCard />
              {!isTV && <McpCard />}
              {!isTV && <NotificationsCard />}
              {selfUpdates && <UpdateCard />}
              {supportAvailable() && <SupportCard />}
              {diagnosticsAvailable && <DiagnosticsCard />}
              <AnalyticsCard />
              {Platform.OS === 'ios' && <LicensesCard />}
              <Text className="px-1 text-xs text-muted-foreground">
                {t('API Keys, Server Adressen und Ordner werden in deinem Jellyfin Profil gespeichert und sind auf allen Geräten verfügbar.')}
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <BackButton />
    </Screen>
  )
}
