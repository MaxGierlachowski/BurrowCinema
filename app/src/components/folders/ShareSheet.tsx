import { useState } from 'react'
import { toast } from 'sonner-native'
import type { Folder } from '@shared/folders'
import { useSession } from '@shared/hooks/useAuth'
import { useFolders } from '@shared/hooks/useFolders'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'
import { UserPicker } from '@/components/UserPicker'
import { haptic } from '@/lib/haptics'
import { t } from '@shared/i18n'

const membersOf = (folder: Folder, me: string) =>
  Object.fromEntries((folder.shared?.members ?? []).filter((m) => m.id !== me).map((m) => [m.id, m.name]))

/** Choose who shares a folder. Mounted while open, so it always starts from the current members. */
export function ShareSheet({ folder, onClose }: { folder: Folder; onClose: () => void }) {
  const session = useSession()
  const { share } = useFolders()
  const [selected, setSelected] = useState(() => membersOf(folder, session.userId))
  const [saving, setSaving] = useState(false)

  const toggle = (id: string, name: string) => setSelected(({ [id]: removed, ...rest }) => (removed ? rest : { ...rest, [id]: name }))
  const names = Object.values(selected)

  const save = async () => {
    setSaving(true)
    try {
      await share(
        folder,
        Object.entries(selected).map(([id, name]) => ({ id, name })),
      )
      haptic.success()
      toast.success(names.length ? t`„${folder.name}“ geteilt mit ${names.join(', ')}` : t`„${folder.name}“ ist nur noch für dich`)
      onClose()
    } catch (error) {
      haptic.error()
      toast.error(t`Teilen fehlgeschlagen: ${(error as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t`„${folder.name}“ teilen`}
      description={t('Wer hier dabei ist, sieht den Ordner und kann Titel hinzufügen und entfernen.')}
      footer={
        <Button size="lg" loading={saving} onPress={save}>
          {t('Speichern')}
        </Button>
      }
    >
      <UserPicker selected={selected} onToggle={toggle} />
    </Sheet>
  )
}
