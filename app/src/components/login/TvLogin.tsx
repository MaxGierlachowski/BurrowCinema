import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { track } from '@shared/analytics'
import { login, type Session } from '@shared/jellyfin'
import { load } from '@shared/storage'
import { supportAvailable } from '@shared/support'
import { colors } from '@shared/theme'
import { Logo } from '@/components/BurrowMark'
import { errorText, QuickConnectCode, useQuickConnect } from '@/components/login/QuickConnectPanel'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, type InputRef } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Text } from '@/components/ui/text'
import { features } from '@/lib/features'
import { TV, tvScale, useBackHandler } from '@/lib/tv'
import { t } from '@shared/i18n'

type Step = 'server' | 'quick' | 'password'
export type SignInMethod = 'password' | 'quick_connect'

const INTRO: Record<Step, { title: string; text: string }> = {
  server: { title: t('Willkommen'), text: t('Gib die Adresse deines Jellyfin Servers ein.') },
  quick: {
    title: t('Mit dem Handy anmelden'),
    text: t('Scanne den QR Code und tippe in Jellyfin auf Autorisieren. Oder gib den Code in Burrow Cinema auf dem Handy unter Einstellungen, TV verbinden ein.'),
  },
  password: { title: t('Mit Passwort anmelden'), text: t('Mit deinem Jellyfin Benutzernamen und Passwort.') },
}

/** The TV sign in: one screen without scrolling, the steps one after another, the back key goes one step back. */
export function TvLogin({ onSignedIn, onDemo }: { onSignedIn: (s: Session, method: SignInMethod) => void; onDemo: () => void }) {
  const [server, setServer] = useState(() => load('bc.lastServer', ''))
  const firstStep: Step = !server ? 'server' : features.quickConnect ? 'quick' : 'password'
  const [step, setStep] = useState<Step>(firstStep)
  useEffect(() => track('login_step', { step }), [step])
  const signInStep: Step = features.quickConnect ? 'quick' : 'password'

  useBackHandler(() => {
    if (step === 'server') return false
    setStep(step === 'password' && features.quickConnect ? 'quick' : 'server')
    return true
  })

  return (
    <View className="flex-1 bg-background">
      <LinearGradient
        colors={[`${colors.primary}33`, `${colors.primary}0d`, 'transparent']}
        locations={[0, 0.4, 0.8]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ position: 'absolute', inset: 0 }}
      />
      <View className="flex-1 flex-row items-center gap-12" style={{ paddingHorizontal: TV.safeX * 1.5, paddingVertical: TV.safeY }}>
        <View className="flex-1 gap-6">
          <Logo />
          <Text className="text-4xl font-bold">{INTRO[step].title}</Text>
          <Text className="text-lg leading-7 text-muted-foreground">{INTRO[step].text}</Text>
        </View>
        <View style={{ width: 440 * tvScale }}>
          {step === 'server' && <ServerStep server={server} onChange={setServer} onNext={() => setStep(signInStep)} onDemo={onDemo} />}
          {step === 'quick' && (
            <QuickStep
              server={server}
              onSignedIn={(s) => onSignedIn(s, 'quick_connect')}
              onPassword={() => setStep('password')}
              onServer={() => setStep('server')}
            />
          )}
          {step === 'password' && (
            <PasswordStep
              server={server}
              onSignedIn={(s) => onSignedIn(s, 'password')}
              onBack={() => setStep(firstStep === 'server' ? 'server' : signInStep)}
            />
          )}
        </View>
      </View>
    </View>
  )
}

function ServerStep({ server, onChange, onNext, onDemo }: { server: string; onChange: (s: string) => void; onNext: () => void; onDemo: () => void }) {
  const next = () => server.trim() && onNext()
  return (
    <Card>
      <View>
        <Label>Server</Label>
        <Input
          value={server}
          onChangeText={onChange}
          placeholder="192.168.1.10:8096"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="next"
          onSubmitEditing={next}
        />
      </View>
      <Button size="lg" disabled={!server.trim()} onPress={next}>
        {t('Weiter')}
      </Button>
      <Button variant="ghost" size="lg" onPress={onDemo}>
        {t('Ohne Server: Demo ansehen')}
      </Button>
      {supportAvailable() && (
        <Button variant="ghost" size="lg" onPress={() => router.push('/support')}>
          {t('Hilfe und Support')}
        </Button>
      )}
    </Card>
  )
}

function QuickStep({
  server,
  onSignedIn,
  onPassword,
  onServer,
}: {
  server: string
  onSignedIn: (s: Session) => void
  onPassword: () => void
  onServer: () => void
}) {
  const quick = useQuickConnect(server, onSignedIn)
  return (
    <Card>
      <QuickConnectCode quick={quick} size={150 * tvScale} />
      {!!quick.error && (
        <Button size="lg" preferredFocus onPress={quick.retry}>
          {t('Erneut versuchen')}
        </Button>
      )}
      <Button variant="secondary" size="lg" preferredFocus={!quick.error} onPress={onPassword}>
        {t('Mit Passwort anmelden')}
      </Button>
      <Button variant="ghost" size="lg" onPress={onServer}>
        {t('Server ändern')}
      </Button>
    </Card>
  )
}

function PasswordStep({ server, onSignedIn, onBack }: { server: string; onSignedIn: (s: Session) => void; onBack: () => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const passwordRef = useRef<InputRef>(null)

  const submit = async () => {
    setError('')
    setLoading(true)
    try {
      onSignedIn(await login(server, username, password))
    } catch (err) {
      setError(errorText(err))
      setLoading(false)
    }
  }

  return (
    <Card>
      <View>
        <Label>{t('Benutzername')}</Label>
        <Input
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
      </View>
      <View>
        <Label>{t('Passwort')}</Label>
        <Input
          ref={passwordRef}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={submit}
        />
      </View>
      {!!error && <Text className="text-sm text-destructive">{error}</Text>}
      <View className="flex-row gap-3">
        <Button size="lg" className="flex-1" loading={loading} disabled={!username} onPress={submit}>
          {t('Anmelden')}
        </Button>
        <Button variant="secondary" size="lg" className="flex-1" onPress={onBack}>
          {t('Zurück')}
        </Button>
      </View>
    </Card>
  )
}
