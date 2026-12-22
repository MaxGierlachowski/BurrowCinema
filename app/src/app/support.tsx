import { Send } from 'lucide-react-native'
import { useRef, useState, type ComponentRef } from 'react'
import { KeyboardAvoidingView, Linking, Platform, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { locale, t } from '@shared/i18n'
import { useSupport } from '@shared/hooks/useSupport'
import { getPlatform } from '@shared/platform'
import { ISSUES_PAGE, SUPPORT_PAGE, type SupportMessage } from '@shared/support'
import { QrCode } from '@/components/login/QrCode'
import { BackButton } from '@/components/media/DetailLayout'
import { PageHeader, Screen } from '@/components/Screen'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Text } from '@/components/ui/text'
import { currentRelease } from '@/lib/appUpdate'
import { registerBackgroundCheck } from '@/lib/backgroundTask'
import { requestPermission } from '@/lib/notifications'
import { isTV, tvScale } from '@/lib/tv'
import { cn } from '@/lib/utils'

/** Writing with a remote is no fun, so the TV hands over to the phone. */
function TvSupport() {
  return (
    <Screen className="items-center justify-center gap-6">
      <Text className="text-4xl font-bold">{t('Hilfe und Support')}</Text>
      <QrCode value={SUPPORT_PAGE} size={220 * tvScale} label={t('QR Code für den Support')} />
      <Text className="text-lg text-muted-foreground">{t('Scanne den Code mit dem Handy und schreib uns dort.')}</Text>
    </Screen>
  )
}

function Bubble({ text, fromTeam, author, at }: Omit<SupportMessage, 'id'>) {
  const time = at ? new Date(at).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) : ''
  return (
    <View className={cn('max-w-[85%] gap-1', fromTeam ? 'self-start' : 'self-end')}>
      <View className={cn('rounded-2xl px-4 py-2.5', fromTeam ? 'rounded-bl-md border border-border bg-card' : 'rounded-br-md bg-primary')}>
        <Text selectable className={cn(!fromTeam && 'text-primary-foreground')}>
          {text}
        </Text>
      </View>
      <Text className={cn('text-xs text-muted-foreground', !fromTeam && 'text-right')}>{[author, time].filter(Boolean).join(' · ')}</Text>
    </View>
  )
}

function Chat() {
  const insets = useSafeAreaInsets()
  const { messages, failed, send } = useSupport(`${getPlatform().deviceName} ${currentRelease ?? ''}`.trim())
  const [text, setText] = useState('')
  const list = useRef<ComponentRef<typeof ScrollView>>(null)

  const submit = () =>
    send.mutate(text.trim(), {
      onSuccess: async () => {
        setText('')
        // From now on a reply can come, also while the app is closed.
        if ((await requestPermission()).granted) await registerBackgroundCheck()
      },
    })

  return (
    <Screen>
      <View className="h-12" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1">
        <ScrollView
          ref={list}
          contentContainerClassName="gap-3 px-4 pb-4"
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
        >
          <PageHeader title={t('Hilfe und Support')} subtitle={`${t('Die Antwort erscheint hier.')} ${t('Bitte keine Passwörter oder API Keys schicken.')}`} />
          <Bubble text={t('Hallo! Wobei können wir helfen?')} fromTeam author="Burrow Cinema" at={0} />
          {messages.map(({ id, ...message }) => (
            <Bubble key={id} {...message} />
          ))}
          {failed && (
            <View className="items-start gap-2">
              <Text className="text-sm text-destructive">{t('Der Support ist gerade nicht erreichbar.')}</Text>
              <Button variant="secondary" onPress={() => Linking.openURL(ISSUES_PAGE)}>
                {t('Problem auf GitHub melden')}
              </Button>
            </View>
          )}
        </ScrollView>
        <View className="flex-row items-end gap-2 border-t border-border px-4 pt-3" style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
          <Input
            value={text}
            onChangeText={setText}
            multiline
            maxLength={4000}
            placeholder={t('Nachricht schreiben')}
            accessibilityLabel={t('Nachricht')}
            className="h-auto max-h-32 min-h-12 flex-1 py-3"
          />
          <Button size="icon" icon={Send} loading={send.isPending} disabled={!text.trim()} accessibilityLabel={t('Senden')} onPress={submit} className="size-12" />
        </View>
      </KeyboardAvoidingView>
      <BackButton />
    </Screen>
  )
}

/** Open without a login, so it also helps when signing in fails. */
export default function Support() {
  return isTV ? <TvSupport /> : <Chat />
}
