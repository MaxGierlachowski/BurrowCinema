import { useQuery } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { router } from 'expo-router'
import { AudioLines, Cast, ChevronDown, Pause, Play, RotateCcw, RotateCw, Square, Subtitles } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useCastDevice } from 'react-native-google-cast'
import { useSession } from '@shared/hooks/useAuth'
import { backdropUrl, getPlaybackItem, seriesPosterUrl } from '@shared/jellyfin'
import { getPlaybackSettings, streamLabel } from '@shared/playback'
import { colors } from '@shared/theme'
import { OptionList } from '@/components/media/OptionList'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Sheet } from '@/components/ui/sheet'
import { Text } from '@/components/ui/text'
import { CastButton } from '@/lib/cast'
import { useCastPlayback, type CastPlayback } from '@/lib/castPlayback'
import { qk } from '@/lib/queryKeys'
import type { PlayParams } from '@/lib/routes'
import { skipTarget } from './ControlsParts'
import { SeekBar } from './SeekBar'
import { episodeCode } from './UpNextCard'
import { t } from '@shared/i18n'

/** Minimizing only leaves the screen; the Chromecast keeps playing and the mini bar takes over. */
const minimize = () => (router.canGoBack() ? router.back() : router.replace('/'))

/** Player route content while a Chromecast is connected: the phone becomes the remote. */
export function CastScreen({ id, params }: { id: string; params: PlayParams }) {
  const session = useSession()
  const cast = useCastPlayback()
  const playing = cast?.current?.item.Id === id
  // Coming from the mini bar the title already plays; only a different title is loaded.
  const item = useQuery({ queryKey: qk.playbackItem(id), queryFn: () => getPlaybackItem(session, id), staleTime: 0, enabled: !playing })
  const fresh = item.isFetchedAfterMount ? item.data : undefined

  const play = cast?.play
  useEffect(() => {
    if (fresh && play) play(fresh, params)
  }, [fresh, play, params])

  // Finished on the TV or stopped elsewhere: leave the screen.
  const had = useRef(playing)
  useEffect(() => {
    if (had.current && !playing) minimize()
    had.current = playing
  }, [playing])

  if (!cast) return null
  if (item.error) return <CastMessage text={item.error.message} />
  if (!cast.current || !playing) return <CastMessage text={cast.error} />
  return <CastRemote cast={cast} />
}

function CastMessage({ text }: { text?: string }) {
  return (
    <View className="flex-1 items-center justify-center gap-4 bg-background px-8">
      {text ? <Text className="text-center text-muted-foreground">{text}</Text> : <ActivityIndicator color={colors.primary} />}
      {text && (
        <Button variant="secondary" onPress={minimize}>
          {t('Zurück')}
        </Button>
      )}
    </View>
  )
}

function CastRemote({ cast }: { cast: CastPlayback }) {
  const session = useSession()
  const insets = useSafeAreaInsets()
  const device = useCastDevice()
  const [settings] = useState(getPlaybackSettings)
  const [sheet, setSheet] = useState<'audio' | 'subtitles'>()
  const { item, playback } = cast.current!
  const { position, duration, paused, busy } = cast
  const backdrop = backdropUrl(session, item, 1200)
  const poster = seriesPosterUrl(session, item, 600)

  const audio = playback.audioStreams.find((m) => m.Index === playback.audioStreamIndex)
  const subtitle = playback.subtitleStreams.find((m) => m.Index === playback.subtitleStreamIndex)
  const audioOptions = playback.audioStreams.map((m) => ({ value: String(m.Index), label: streamLabel(m) }))
  const subtitleOptions = [{ value: '-1', label: t('Aus') }, ...playback.subtitleStreams.map((m) => ({ value: String(m.Index), label: streamLabel(m) }))]
  const choose = (value: string) => {
    setSheet(undefined)
    if (sheet === 'audio') cast.setAudio(Number(value))
    else cast.setSubtitle(Number(value))
  }

  return (
    <View className="flex-1 bg-background">
      {backdrop && <Image source={backdrop} contentFit="cover" blurRadius={24} style={{ position: 'absolute', inset: 0, opacity: 0.35 }} />}
      <View className="flex-row items-center justify-between px-2" style={{ paddingTop: insets.top + 4 }}>
        <Button variant="ghost" size="icon" icon={ChevronDown} accessibilityLabel={t('Minimieren')} onPress={minimize} />
        <CastButton />
      </View>

      <View className="flex-1 items-center justify-center gap-5 px-8">
        {poster && <Image source={poster} contentFit="cover" style={{ width: 180, aspectRatio: 2 / 3, borderRadius: 12 }} />}
        <View className="items-center gap-1">
          <Text className="text-center text-xl font-semibold" numberOfLines={2}>
            {item.Type === 'Episode' ? (item.SeriesName ?? item.Name) : item.Name}
          </Text>
          {item.Type === 'Episode' && (
            <Text className="text-center text-muted-foreground" numberOfLines={1}>
              {[episodeCode(item), item.Name].filter(Boolean).join(' · ')}
            </Text>
          )}
        </View>
        <View className="flex-row items-center gap-2">
          <Icon as={Cast} color="primary" size={16} />
          <Text className="text-sm text-muted-foreground">
            {cast.error ?? (device ? t`Wird auf ${device.friendlyName} abgespielt` : t('Verbinde mit Chromecast'))}
          </Text>
        </View>
      </View>

      <View className="gap-4 px-6" style={{ paddingBottom: insets.bottom + 16 }}>
        <SeekBar position={position} duration={duration} chapters={[]} step={settings.skipSeconds} onSeek={cast.seek} />
        <View className="flex-row items-center justify-center gap-8">
          <Button
            variant="ghost"
            size="icon-lg"
            icon={RotateCcw}
            accessibilityLabel={t`${settings.skipSeconds} Sekunden zurück`}
            onPress={() => cast.seek(position - settings.skipSeconds)}
          />
          <Button
            size="icon-lg"
            icon={busy ? undefined : paused ? Play : Pause}
            accessibilityLabel={paused ? t('Wiedergabe fortsetzen') : t('Wiedergabe pausieren')}
            onPress={cast.togglePause}
            disabled={!cast.ours}
            className="size-16"
          >
            {busy && <ActivityIndicator color={colors.primaryForeground} />}
          </Button>
          <Button
            variant="ghost"
            size="icon-lg"
            icon={RotateCw}
            accessibilityLabel={t`${settings.skipSeconds} Sekunden vor`}
            onPress={() => cast.seek(skipTarget(position, settings.skipSeconds, duration))}
          />
        </View>
        <View className="flex-row flex-wrap justify-center gap-2">
          {audioOptions.length > 1 && (
            <Button variant="secondary" icon={AudioLines} onPress={() => setSheet('audio')}>
              {audio ? streamLabel(audio) : 'Audio'}
            </Button>
          )}
          {subtitleOptions.length > 1 && (
            <Button variant="secondary" icon={Subtitles} onPress={() => setSheet('subtitles')}>
              {subtitle ? streamLabel(subtitle) : t('Untertitel aus')}
            </Button>
          )}
          <Button
            variant="ghost"
            icon={Square}
            onPress={() => {
              cast.stop()
              minimize()
            }}
          >
            {t('Beenden')}
          </Button>
        </View>
      </View>

      <Sheet open={!!sheet} onOpenChange={(open) => !open && setSheet(undefined)} title={sheet === 'audio' ? 'Audio' : t('Untertitel')}>
        <OptionList
          options={sheet === 'audio' ? audioOptions : subtitleOptions}
          value={String(sheet === 'audio' ? playback.audioStreamIndex : playback.subtitleStreamIndex)}
          onChange={choose}
        />
      </Sheet>
    </View>
  )
}
