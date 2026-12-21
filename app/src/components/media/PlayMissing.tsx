import { router } from 'expo-router'
import { Play, SlidersHorizontal, X } from 'lucide-react-native'
import { useState } from 'react'
import { toast } from 'sonner-native'
import { usePlayFlow, type PlayTarget } from '@shared/hooks/usePlayFlow'
import type { BoxAction } from '@shared/playFlow'
import { PlayStatusBox } from '@/components/media/PlayStatusBox'
import { RequestButton } from '@/components/media/RequestButton'
import { Button } from '@/components/ui/button'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { playHref } from '@/lib/routes'
import { useScreenClass } from '@/lib/screenClass'
import { t } from '@shared/i18n'

const delivery = (download: boolean) => (download ? 'Download' : 'On Demand')

/**
 * Abspielen for a film or episode that is not in Jellyfin yet: one press requests it with the defaults and the player
 * starts once it is there. Returns the status box while that runs, the line saying what a press does, Abspielen
 * (Abbrechen while it runs), "Andere Wahl" for Optionen and its sheet.
 */
export function usePlayMissing(target: PlayTarget) {
  const screen = useScreenClass()
  const flow = usePlayFlow(target, { screen, onReady: (itemId) => router.push(playHref(itemId)) })
  const [options, setOptions] = useState<{ open: boolean; picking: boolean }>({ open: false, picking: false })
  const episode = target.kind === 'sonarr' ? { season: target.season, number: target.episode } : undefined
  const download = flow.request?.options.download ?? flow.planned?.download ?? false
  const waiting = !!flow.request && !flow.itemId

  const fail = (error: Error) => {
    haptic.error()
    toast.error(error.message)
  }
  const press = () => {
    if (flow.askFirst) return setOptions({ open: true, picking: false })
    haptic.success()
    flow.play.mutate({}, { onError: fail })
  }
  const act = (action: BoxAction) => {
    if (action === 'pickVersion' || action === 'otherVersion') return setOptions({ open: true, picking: true })
    flow.act(action)
  }

  const tag = flow.box && [delivery(flow.status?.onDemand === false || download), flow.request?.profileName].filter(Boolean).join(' · ')
  const box = flow.box && (
    <PlayStatusBox
      box={flow.box}
      tag={tag}
      release={flow.status?.release}
      onAction={act}
      actionBusy={flow.play.isPending || flow.refreshingJellyfin}
    />
  )
  const line = flow.planned && (
    <Text className="text-sm text-muted-foreground">
      {delivery(flow.planned.download)} · {flow.planned.profileName}
      {flow.planned.download ? '' : t(' · startet meist in unter einer Minute')}
    </Text>
  )

  const button = waiting ? (
    <Button size="lg" icon={X} preferredFocus loading={flow.cancel.isPending} onPress={() => flow.cancel.mutate(undefined, { onError: fail })}>
      {t('Abbrechen')}
    </Button>
  ) : (
    <Button size="lg" icon={Play} preferredFocus haptics={false} loading={flow.play.isPending} disabled={!flow.ready} onPress={press}>
      {t('Abspielen')}
    </Button>
  )
  // "Andere Wahl" sits behind Optionen; the sheet stays mounted so the status box can open it too.
  const otherChoice = (
    <Button size="lg" variant="secondary" icon={SlidersHorizontal} onPress={() => setOptions({ open: true, picking: false })}>
      {t('Andere Wahl')}
    </Button>
  )
  const sheet = (
    <RequestButton
      kind={target.kind}
      id={target.id}
      title={target.title}
      episode={episode}
      trigger={() => null}
      play={{ profileId: flow.planned?.profileId, download, onRequested: flow.track }}
      open={options.open}
      startPicking={options.picking}
      onOpenChange={(open) => setOptions({ open, picking: open && options.picking })}
    />
  )
  return { box, line, button, otherChoice, sheet }
}
