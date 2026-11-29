import { Download, RefreshCw } from 'lucide-react-native'
import { useState } from 'react'
import { toast } from 'sonner-native'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { currentRelease, findUpdate, installUpdate, type AppRelease } from '@/lib/appUpdate'

/** Shows the installed release and looks for a newer one on GitHub. */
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
      {update ? (
        <Button size="lg" icon={Download} className="self-start" onPress={() => installUpdate(update)}>
          {`Version ${update.tag} installieren`}
        </Button>
      ) : (
        <Button variant="secondary" size="lg" icon={RefreshCw} className="self-start" loading={checking} onPress={check}>
          Nach Updates suchen
        </Button>
      )}
    </Card>
  )
}
