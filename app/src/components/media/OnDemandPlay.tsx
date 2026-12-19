import { useMutation, useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { Circle, CircleCheck, Cloud, Download, Play, X } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { toast } from 'sonner-native'
import { autoRequestOptions, getRequestOptions, requestArr } from '@shared/arr'
import { useArrStatus, useRefreshArrStatus } from '@shared/hooks/useArrStatus'
import { useLibraryMatch } from '@shared/hooks/useLibraryMatch'
import { colors } from '@shared/theme'
import { ProgressBar } from '@/components/media/MediaCard'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { playHref } from '@/lib/routes'
import { isTV } from '@/lib/tv'

/** After this long without the title in Jellyfin the page offers to load it instead. */
const SLOW_MS = 90_000
const STEPS = ['Anfragen', 'Version suchen', 'Bereitstellen']

function Steps({ current }: { current: number }) {
  return (
    <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
      {STEPS.map((label, i) => (
        <View key={label} className="flex-row items-center gap-1.5">
          {i < current ? (
            <Icon as={CircleCheck} color="primary" size={16} />
          ) : i === current ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Icon as={Circle} color="mutedForeground" size={16} />
          )}
          <Text className={i <= current ? 'text-sm text-foreground' : 'text-sm text-muted-foreground'}>{label}</Text>
        </View>
      ))}
    </View>
  )
}

/**
 * "Abspielen" for a Radarr movie (TMDB id) that may not be in Jellyfin yet, like a streaming service: the press
 * requests it on demand with the profile that suits the device, waits until Jellyfin has it and starts the player.
 * Returns the button and the progress below it, which go into different places of the action row.
 */
export function useOnDemandPlay(id: string, title: string | undefined, enabled: boolean) {
  const [since, setSince] = useState<number>()
  const [slow, setSlow] = useState(false)
  const match = useLibraryMatch('radarr', id, enabled ? title : undefined, since === undefined ? 15_000 : 3_000)
  const waiting = since !== undefined && !match
  const status = useArrStatus('radarr', id, enabled)
  const refreshStatus = useRefreshArrStatus()
  const options = useQuery({ queryKey: ['arr-options', 'radarr'], queryFn: () => getRequestOptions('radarr'), enabled })
  const auto = options.data && options.data.profiles.length ? autoRequestOptions('radarr', options.data, isTV) : undefined

  const request = useMutation({
    mutationFn: async (download: boolean) => {
      const { options } = autoRequestOptions('radarr', await getRequestOptions('radarr'), isTV)
      return requestArr('radarr', id, { ...options, download })
    },
    onSuccess: () => refreshStatus('radarr', id),
    onError: (err) => {
      haptic.error()
      setSince(undefined)
      toast.error(`Radarr: ${err.message}`)
    },
  })

  // The player starts by itself as soon as Jellyfin has the title.
  const started = useRef(false)
  useEffect(() => {
    if (since === undefined || !match || started.current) return
    started.current = true
    router.push(playHref(match.Id))
  }, [since, match])

  useEffect(() => {
    if (since === undefined) return
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [since])

  const wait = () => {
    setSlow(false)
    setSince(Date.now())
  }
  const play = () => {
    if (match) return router.push(playHref(match.Id))
    if (waiting) return
    wait()
    // Already on its way or there (search, download, file): only wait. Otherwise request it on demand.
    if (!status?.active && status?.phase !== 'downloaded') request.mutate(false)
  }
  const loadInstead = () =>
    request.mutate(true, {
      onSuccess: () => {
        setSince(undefined)
        toast.success(`${title} wird geladen und erscheint unter „Neu hinzugefügt“, sobald er da ist`)
      },
    })

  const step = request.isPending ? 0 : status?.phase === 'downloaded' || status?.phase === 'importing' ? 2 : 1
  const percent = [10, 25 + 50 * (status?.progress ?? 0), 85][step]
  const hint = status?.active
    ? `${status.label} · startet, sobald er bereit ist`
    : auto && `On Demand in ${auto.profile.name} · startet meist nach etwa einer Minute`

  const button = enabled && (
    <Button size="lg" icon={Play} busy={waiting && !slow} preferredFocus onPress={play}>
      {waiting && !slow ? 'Wird vorbereitet' : 'Abspielen'}
    </Button>
  )

  const details = !enabled || match ? null : slow ? (
    <View className="w-full gap-3 rounded-2xl border border-border bg-card p-4">
      <Text className="font-semibold">Das dauert gerade länger</Text>
      <Text className="text-sm text-muted-foreground">
        Radarr hat noch keine Version gefunden, die sich sofort streamen lässt. Soll {title} stattdessen ganz geladen
        werden? Das dauert länger, dafür läuft der Film danach ohne Wartezeit.
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <Button size="lg" icon={Download} loading={request.isPending} onPress={loadInstead}>
          Stattdessen laden
        </Button>
        <Button size="lg" variant="secondary" icon={Play} onPress={wait}>
          Weiter warten
        </Button>
        <Button size="lg" variant="secondary" icon={X} onPress={() => setSince(undefined)}>
          Abbrechen
        </Button>
      </View>
    </View>
  ) : waiting ? (
    <View className="w-full gap-2">
      <ProgressBar percent={percent} className="h-1.5" />
      <Steps current={step} />
      <Text className="text-xs text-muted-foreground">
        Zurück bricht nur das Warten ab. {title} bleibt angefragt.
      </Text>
    </View>
  ) : hint ? (
    <View className="w-full flex-row items-center gap-2">
      <Icon as={Cloud} color="mutedForeground" size={16} />
      <Text className="text-sm text-muted-foreground">{hint}</Text>
    </View>
  ) : null

  return { match, button, details }
}
