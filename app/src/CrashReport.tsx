import { registerRootComponent } from 'expo'
import { useEffect, useState } from 'react'
import { BackHandler, Platform, Pressable, ScrollView, Share, Text, View } from 'react-native'
import { t } from '@shared/i18n'

const colors = { background: '#110d0a', card: '#1b1612', text: '#f6f1e9', muted: '#a9a094', primary: '#f3bd5c', primaryText: '#271a09' }

function Action({ label, primary, onPress }: { label: string; primary?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hasTVPreferredFocus={primary}
      style={({ focused }) => ({
        flex: 1,
        height: 48,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: primary ? colors.primary : colors.card,
        borderWidth: 3,
        borderColor: focused ? colors.text : 'transparent',
      })}
    >
      <Text style={{ color: primary ? colors.primaryText : colors.text, fontSize: 16, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  )
}

/** Plain React Native only, so it still works when the regular app code is what crashed. */
function CrashReport({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: 64, paddingHorizontal: 20, paddingBottom: 32, gap: 16 }}>
      <Text style={{ color: colors.text, fontSize: 24, fontWeight: '700' }}>{t('Die App ist abgestürzt')}</Text>
      <Text style={{ color: colors.muted, fontSize: 15 }}>{t('Bitte schick diesen Bericht weiter. Mit „Weiter zur App“ oder Zurück geht es normal weiter.')}</Text>
      <ScrollView style={{ flex: 1, backgroundColor: colors.card, borderRadius: 12 }} contentContainerStyle={{ padding: 12 }}>
        <Text selectable style={{ color: colors.text, fontFamily: 'monospace', fontSize: 12 }}>
          {text}
        </Text>
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Action label={t('Weiter zur App')} primary onPress={onClose} />
        {!Platform.isTV && <Action label={t('Bericht teilen')} onPress={() => Share.share({ message: text })} />}
      </View>
    </View>
  )
}

/** Shows the report first; Back or "Weiter zur App" starts the regular app in the same process. */
function CrashRoot({ text }: { text: string }) {
  const [open, setOpen] = useState(true)
  useEffect(() => {
    if (!open) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(false)
      return true
    })
    return () => sub.remove()
  }, [open])

  if (open) return <CrashReport text={text} onClose={() => setOpen(false)} />
  const { App } = require('expo-router/build/qualified-entry')
  return <App />
}

export function showCrashReport(text: string) {
  registerRootComponent(() => <CrashRoot text={text} />)
}
