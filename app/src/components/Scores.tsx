import { Star } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import Svg, { Ellipse, Path } from 'react-native-svg'
import { useScores } from '@shared/hooks/useScores'
import { colors } from '@shared/theme'
import { Text } from '@/components/ui/text'
import { tvScale } from '@/lib/tv'

function Tomato() {
  return (
    <Svg width={20 * tvScale} height={20 * tvScale} viewBox="0 0 24 24">
      <Ellipse cx={12} cy={14} rx={9.5} ry={8.5} fill={colors.destructive} />
      <Path d="M12 7 7 4.5 10.5 4 12 1.5 13.5 4 17 4.5Z" fill={colors.like} />
    </Svg>
  )
}

function ImdbMark() {
  return (
    <View className="rounded bg-primary px-1 py-0.5">
      <Text className="text-xs leading-tight font-black text-primary-foreground">IMDb</Text>
    </View>
  )
}

function ScoreBadge({ mark, value, label }: { mark: ReactNode; value: string; label?: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      {mark}
      <Text className="text-lg font-bold">{value}</Text>
      {label && <Text className="text-xs text-foreground/65">{label}</Text>}
    </View>
  )
}

type Props = { imdb?: number; tomatoes?: number; tmdb?: number }

export function Scores({ imdb, tomatoes, tmdb }: Props) {
  if (!imdb && !tomatoes && !tmdb) return null
  return (
    <View className="flex-row flex-wrap items-center gap-x-5">
      {!!imdb && <ScoreBadge mark={<ImdbMark />} value={imdb.toFixed(1)} />}
      {!!tomatoes && <ScoreBadge mark={<Tomato />} value={`${Math.round(tomatoes)} %`} label="Rotten Tomatoes" />}
      {!!tmdb && <ScoreBadge mark={<Star size={18 * tvScale} color={colors.primary} fill={colors.primary} />} value={tmdb.toFixed(1)} label="TMDB" />}
    </View>
  )
}

/** IMDb and Rotten Tomatoes on a title page; the general rating already stands in its line of facts. */
export function TitleScores({ tmdbId, critics }: { tmdbId?: string; critics?: number }) {
  return <Scores {...useScores(tmdbId, critics)} />
}
