import { Download, RefreshCw } from 'lucide-react-native'
import { useState } from 'react'
import { toast } from 'sonner-native'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { currentRelease, findUpdate, installUpdate, type AppRelease } from '@/lib/appUpdate'

/** Shows the installed release and looks for a newer one on GitHub. One button, so TV focus stays on it. */
export function UpdateCard() {
  const [checking, setChecking] = useState(false)
  const [update, setUpdate] = useState<AppRelease | null>(null)

  const check = async () => {
    setChecking(true)
    try {
      const found = await findUpdate()
      setUpdate(found)
      if (!found) toast.success('BurrowCinema ist auf dem neuesten Stand')
    } catch (err) {
      toast.error(`Suche fehlgeschlagen: ${(err as Error).message}`)
    } finally {
      setChecking(false)
    }
  }

  return (
    <Card>
      <CardTitle>App Update</CardTitle>
      <CardDescription>
        {currentRelease ? `Installiert ist Version ${currentRelease}.` : 'Diese Version wurde ohne Release Nummer gebaut.'} Neue Versionen werden beim
        Start gesucht und direkt in der App installiert.
      </CardDescription>
      <Button
        variant={update ? 'default' : 'secondary'}
        size="lg"
        icon={update ? Download : RefreshCw}
        className="self-start"
        loading={checking}
        onPress={update ? () => installUpdate(update) : check}
      >
        {update ? `Version ${update.tag} installieren` : 'Nach Updates suchen'}
      </Button>
    </Card>
  )
}
