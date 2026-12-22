import { Download, RefreshCw } from 'lucide-react-native'
import { useState } from 'react'
import { toast } from 'sonner-native'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { currentRelease, findUpdate, installUpdate, type AppRelease } from '@/lib/appUpdate'
import { t } from '@shared/i18n'

/**
 * Shows the installed release and looks for a newer one on GitHub.
 * One button that is never disabled, so the TV focus stays on it while searching.
 */
export function UpdateCard() {
  const [checking, setChecking] = useState(false)
  const [update, setUpdate] = useState<AppRelease | null>(null)

  const check = async () => {
    if (checking) return
    setChecking(true)
    try {
      const found = await findUpdate()
      setUpdate(found)
      if (!found) toast.success(t('Burrow Cinema ist auf dem neuesten Stand'))
    } catch (err) {
      toast.error(t`Suche fehlgeschlagen: ${(err as Error).message}`)
    } finally {
      setChecking(false)
    }
  }

  return (
    <Card>
      <CardTitle>App Update</CardTitle>
      <CardDescription>
        {currentRelease ? t`Installiert ist Version ${currentRelease}.` : t('Diese Version wurde ohne Release Nummer gebaut.')} {t('Neue Versionen werden beim Start gesucht und direkt in der App installiert.')}
      </CardDescription>
      <Button
        variant={update ? 'default' : 'secondary'}
        size="lg"
        icon={update ? Download : RefreshCw}
        className="self-start"
        onPress={update ? () => installUpdate(update) : check}
      >
        {update ? t`Version ${update.tag} installieren` : checking ? t('Suche läuft') : t('Nach Updates suchen')}
      </Button>
    </Card>
  )
}
