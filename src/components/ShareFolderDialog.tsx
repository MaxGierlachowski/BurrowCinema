import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { UserPicker } from '@/components/UserPicker'
import { useSession } from '@shared/hooks/useAuth'
import { useFolders } from '@shared/hooks/useFolders'
import type { Folder } from '@shared/folders'

type Props = { folder: Folder; open: boolean; onOpenChange: (open: boolean) => void }

const membersOf = (folder: Folder, me: string) =>
  Object.fromEntries((folder.shared?.members ?? []).filter((m) => m.id !== me).map((m) => [m.id, m.name]))

/** Mounted while open, so it always starts from the current members. */
export function ShareFolderDialog({ folder, open, onOpenChange }: Props) {
  const session = useSession()
  const { share } = useFolders()
  const [selected, setSelected] = useState(() => membersOf(folder, session.userId))
  const [saving, setSaving] = useState(false)

  const toggle = (id: string, name: string) => setSelected(({ [id]: removed, ...rest }) => (removed ? rest : { ...rest, [id]: name }))
  const names = Object.values(selected)

  const save = async () => {
    setSaving(true)
    try {
      await share(folder, Object.entries(selected).map(([id, name]) => ({ id, name })))
      toast.success(names.length ? `„${folder.name}“ geteilt mit ${names.join(', ')}` : `„${folder.name}“ ist nur noch für dich`)
      onOpenChange(false)
    } catch (error) {
      toast.error(`Teilen fehlgeschlagen: ${(error as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>„{folder.name}“ teilen</DialogTitle>
          <DialogDescription>Wer hier dabei ist, sieht den Ordner und kann Titel hinzufügen und entfernen.</DialogDescription>
        </DialogHeader>
        <UserPicker selected={selected} onToggle={toggle} />
        <DialogFooter>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="animate-spin" />}
            Speichern
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
