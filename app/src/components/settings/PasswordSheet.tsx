import { useRef, useState } from 'react'
import { View } from 'react-native'
import { toast } from 'sonner-native'
import { useSession } from '@shared/hooks/useAuth'
import { changePassword } from '@shared/jellyfin'
import { passwordProblem } from '@shared/password'
import { Button } from '@/components/ui/button'
import { Input, type InputRef } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sheet } from '@/components/ui/sheet'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { t } from '@shared/i18n'

type FieldProps = {
  label: string
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  last?: boolean
  ref?: React.Ref<InputRef>
}

function PasswordField({ label, value, onChange, onSubmit, last, ref }: FieldProps) {
  return (
    <View>
      <Label>{label}</Label>
      <Input
        ref={ref}
        value={value}
        onChangeText={onChange}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType={last ? 'done' : 'next'}
        submitBehavior={last ? 'blurAndSubmit' : 'submit'}
        onSubmitEditing={onSubmit}
      />
    </View>
  )
}

/** New Jellyfin password: current one, new one twice. Mounted while open, so it always starts empty. */
export function PasswordSheet({ onClose }: { onClose: () => void }) {
  const session = useSession()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [saving, setSaving] = useState(false)
  const newRef = useRef<InputRef>(null)
  const repeatRef = useRef<InputRef>(null)
  const problem = passwordProblem(next, repeat)

  const save = async () => {
    if (problem) return
    setSaving(true)
    try {
      await changePassword(session, current, next)
      haptic.success()
      toast.success(t('Passwort geändert'))
      onClose()
    } catch (err) {
      haptic.error()
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('Passwort ändern')}
      description={t('Gilt für deinen Jellyfin Account, also auch für alle anderen Jellyfin Apps.')}
      footer={
        <Button size="lg" loading={saving} disabled={!!problem} onPress={save}>
          {t('Speichern')}
        </Button>
      }
    >
      <View className="gap-4">
        <PasswordField label={t('Aktuelles Passwort')} value={current} onChange={setCurrent} onSubmit={() => newRef.current?.focus()} />
        <PasswordField ref={newRef} label={t('Neues Passwort')} value={next} onChange={setNext} onSubmit={() => repeatRef.current?.focus()} />
        <PasswordField ref={repeatRef} label={t('Neues Passwort wiederholen')} value={repeat} onChange={setRepeat} onSubmit={save} last />
        {!!repeat && !!problem && <Text className="text-sm text-destructive">{problem}</Text>}
      </View>
    </Sheet>
  )
}
