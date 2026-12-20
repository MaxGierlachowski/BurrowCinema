import type { MediaStream } from './jellyfin'

export function formatRuntime(minutes?: number) {
  if (!minutes) return undefined
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  return h ? `${h} Std. ${m} Min.` : `${m} Min.`
}

export const ticksToMinutes = (ticks?: number) => (ticks ? ticks / 600_000_000 : undefined)

export const formatRating = (rating?: number) => (rating ? `★ ${rating.toFixed(1)}` : undefined)

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const LANGUAGES: Record<string, string> = { ger: 'Deutsch', deu: 'Deutsch', eng: 'Englisch', fre: 'Französisch', fra: 'Französisch', spa: 'Spanisch', ita: 'Italienisch', jpn: 'Japanisch' }

/** "4K HDR · Deutsch 5.1": picture and default audio of a version, for the line under the play button. */
export function streamSummary(streams: MediaStream[] = []) {
  const video = streams.find((s) => s.Type === 'Video')
  const audio = streams.find((s) => s.Type === 'Audio' && s.IsDefault) ?? streams.find((s) => s.Type === 'Audio')
  const height = video?.Height ?? 0
  const resolution = height >= 1600 ? '4K' : height >= 1000 ? 'Full HD' : height >= 700 ? 'HD' : height ? 'SD' : undefined
  const range = video?.VideoRangeType?.startsWith('DOVI') ? 'Dolby Vision' : video?.VideoRange === 'HDR' ? 'HDR' : undefined
  const language = audio?.Language && (LANGUAGES[audio.Language] ?? audio.Language.toUpperCase())
  const channels = audio?.Channels ? (audio.Channels > 2 ? `${audio.Channels - 1}.1` : 'Stereo') : undefined
  return [[resolution, range], [language, channels]]
    .map((part) => part.filter(Boolean).join(' '))
    .filter(Boolean)
    .join(' · ')
}
