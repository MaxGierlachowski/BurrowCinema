import { useState } from 'react'
import { Platform } from 'react-native'
import {
  BITRATE_OPTIONS,
  getPlaybackSettings,
  savePlaybackSettings,
  type MediaSegmentType,
  type PlaybackSettings,
  type SegmentAction,
} from '@shared/playback'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Choice, type Option } from '@/components/ui/choice'
import { isAppleTV } from '@/lib/tv'
import { t } from '@shared/i18n'

const seconds = (values: number[], zero?: string): Option<number>[] =>
  values.map((value) => ({ value, label: value === 0 && zero ? zero : t`${value} s` }))
const ON_OFF: Option<boolean>[] = [
  { value: true, label: t('An') },
  { value: false, label: t('Aus') },
]
const PLAYERS: Option<PlaybackSettings['player']>[] = [
  { value: 'auto', label: t('Automatisch') },
  { value: 'exo', label: 'ExoPlayer' },
  { value: 'mpv', label: 'mpv' },
]
const SEGMENT_ACTIONS: Option<SegmentAction>[] = [
  { value: 'off', label: t('Aus') },
  { value: 'button', label: 'Button' },
  { value: 'auto', label: t('Automatisch') },
]
const SEGMENTS: Option<MediaSegmentType>[] = [
  { value: 'Intro', label: 'Intro' },
  { value: 'Outro', label: t('Abspann') },
  { value: 'Recap', label: t('Rückblick') },
  { value: 'Preview', label: t('Vorschau') },
  { value: 'Commercial', label: t('Werbung') },
]
const APPLE_PLAYERS: Option<PlaybackSettings['player']>[] = [
  { value: 'auto', label: t('Automatisch') },
  { value: 'avplayer', label: t('Immer Apple-Player') },
  { value: 'aether', label: t('Immer AetherEngine') },
]
const APPLE_PLAYER_HINT: Partial<Record<PlaybackSettings['player'], string>> = {
  auto:
    t('AetherEngine spielt, was sonst der Server umwandeln müsste: DTS und TrueHD Ton, Bilduntertitel (Blu-ray), Untertitel bei HDR. Alles andere spielt der Apple-Player.'),
  avplayer: t('Wie vor AetherEngine: der Server wandelt um, was der Apple-Player nicht abspielt. Wenn AetherEngine Probleme macht.'),
  aether: t('AetherEngine spielt alles, was das Gerät in Hardware dekodiert. Zum Ausprobieren.'),
}
const ENGINE_AUDIO: Option<PlaybackSettings['engineAudio']>[] = [
  { value: 'lossless', label: t('Verlustfrei') },
  { value: 'compatible', label: t('Kompatibel') },
]
const ENGINE_AUDIO_HINT: Record<PlaybackSettings['engineAudio'], string> = {
  lossless: t('Als FLAC in voller Qualität. Braucht einen AV Receiver oder eine Soundbar an eARC. Kommt nur Stereo an, Kompatibel wählen.'),
  compatible: t('Als Dolby Digital Plus 5.1. Für Soundbars an ARC und Fernseher ohne eARC.'),
}
const SUBTITLE_SIZES: Option<PlaybackSettings['subtitleSize']>[] = [
  { value: 'small', label: t('Klein') },
  { value: 'medium', label: t('Mittel') },
  { value: 'large', label: t('Groß') },
  { value: 'xlarge', label: t('Sehr groß') },
]

/** "Wiedergabe" settings. Stored on this device only, because phone and TV need different values. */
export function PlaybackSettingsCard() {
  const [settings, setSettings] = useState(getPlaybackSettings)
  const update = (change: Partial<PlaybackSettings>) => setSettings(savePlaybackSettings(change))

  return (
    <Card>
      <CardTitle>{t('Wiedergabe')}</CardTitle>
      <CardDescription>{t('Gilt nur für dieses Gerät.')}</CardDescription>
      {Platform.OS === 'ios' && (
        <>
          <Choice
            label="Player"
            hint={APPLE_PLAYER_HINT[settings.player]}
            options={APPLE_PLAYERS}
            value={settings.player}
            onChange={(player) => update({ player })}
          />
          {/* The choice is about soundbars and receivers on the TV; the iPhone plays lossless. */}
          {isAppleTV && settings.player !== 'avplayer' && (
            <Choice
              label={t('Ton bei DTS und TrueHD')}
              hint={ENGINE_AUDIO_HINT[settings.engineAudio]}
              options={ENGINE_AUDIO}
              value={settings.engineAudio}
              onChange={(engineAudio) => update({ engineAudio })}
            />
          )}
        </>
      )}
      <Choice
        label={t('Maximale Bitrate')}
        options={BITRATE_OPTIONS}
        value={settings.maxBitrate}
        onChange={(maxBitrate) => update({ maxBitrate })}
      />
      {Platform.OS === 'android' && (
        <Choice
          label="Player"
          hint={t('Automatisch nimmt ExoPlayer und für Formate, die das Gerät nicht selbst kann, mpv. So muss der Server fast nie umwandeln.')}
          options={PLAYERS}
          value={settings.player}
          onChange={(player) => update({ player })}
        />
      )}
      <Choice
        label={t('Beim Fortsetzen zurückspulen')}
        options={seconds([0, 5, 10, 15, 30], t('Aus'))}
        value={settings.resumeRewindSeconds}
        onChange={(resumeRewindSeconds) => update({ resumeRewindSeconds })}
      />
      <Choice
        label={t('Spulen um')}
        options={seconds([5, 10, 15, 30])}
        value={settings.skipSeconds}
        onChange={(skipSeconds) => update({ skipSeconds })}
      />
      <Choice
        label={t('Nächste Folge automatisch abspielen')}
        hint={t('Nur wenn es auch im Jellyfin Profil eingeschaltet ist.')}
        options={ON_OFF}
        value={settings.autoPlayNext}
        onChange={(autoPlayNext) => update({ autoPlayNext })}
      />
      {settings.autoPlayNext && (
        <Choice
          label={t('Countdown bis zur nächsten Folge')}
          options={seconds([5, 10, 15, 30])}
          value={settings.autoPlayNextSeconds}
          onChange={(autoPlayNextSeconds) => update({ autoPlayNextSeconds })}
        />
      )}
      {SEGMENTS.map((segment) => (
        <Choice
          key={segment.value}
          label={t`${segment.label} überspringen`}
          options={SEGMENT_ACTIONS}
          value={settings.segmentActions[segment.value]}
          onChange={(action) => update({ segmentActions: { ...settings.segmentActions, [segment.value]: action } })}
        />
      ))}
      <Choice
        label={t('Untertitelgröße')}
        options={SUBTITLE_SIZES}
        value={settings.subtitleSize}
        onChange={(subtitleSize) => update({ subtitleSize })}
      />
    </Card>
  )
}
