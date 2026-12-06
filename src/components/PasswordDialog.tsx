import { KeyRound, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useSession } from '@shared/hooks/useAuth'
import { changePassword } from '@shared/jellyfin'
import { passwordProblem } from '@shared/password'

export function PasswordDialog() {
  const session = useSession()
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [saving, setSaving] = useState(false)
  const problem = passwordProblem(next, repeat)

  const reset = (isOpen: boolean) => {
    setOpen(isOpen)
    if (!isOpen) [setCurrent, setNext, setRepeat].forEach((set) => set(''))
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (problem) return
    setSaving(true)
    try {
      await changePassword(session, current, next)
      toast.success('Passwort geändert')
      reset(false)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="lg"><KeyRound /> Passwort ändern</Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Passwort ändern</DialogTitle>
            <DialogDescription>Gilt für deinen Jellyfin Account, also auch für alle anderen Jellyfin Apps.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="pw-current">Aktuelles Passwort</Label>
            <Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pw-new">Neues Passwort</Label>
            <Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pw-repeat">Neues Passwort wiederholen</Label>
            <Input id="pw-repeat" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          </div>
          {repeat && problem && <p className="text-sm text-destructive">{problem}</p>}
          <DialogFooter>
            <Button type="submit" disabled={saving || !!problem}>
              {saving && <Loader2 className="animate-spin" />}
              Speichern
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
