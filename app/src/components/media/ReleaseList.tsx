import { Check, TriangleAlert } from 'lucide-react-native'
import { View } from 'react-native'
import type { useReleaseSearch } from '@shared/hooks/useReleaseSearch'
import { Badge } from '@/components/ui/badge'
import { Icon } from '@/components/ui/icon'
import { Skeleton } from '@/components/ui/skeleton'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { Focusable } from '@/lib/tv'
import { cn } from '@/lib/utils'

const WARNING = '#f59e0b'

type Search = ReturnType<typeof useReleaseSearch>
type Release = Search['releases'][number]

function ReleaseRow({ release, active, onPress }: { release: Release; active: boolean; onPress: () => void }) {
  const badges = [release.quality, release.size, release.languages].filter((b): b is string => !!b)
  return (
    <Focusable
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}
      onPress={() => {
        haptic.select()
        onPress()
      }}
      className={cn(
        'flex-row gap-3 rounded-xl border px-3 py-3 active:bg-accent',
        active ? 'border-primary bg-primary/10' : 'border-border',
      )}
    >
      <View
        className={cn('mt-0.5 size-5 items-center justify-center rounded-full border border-input', active && 'border-primary bg-primary')}
      >
        {active && <Icon as={Check} size={14} color="primaryForeground" />}
      </View>
      <View className="flex-1 gap-1.5">
        <Text className="text-sm font-medium" numberOfLines={2}>
          {release.title}
        </Text>
        <View className="flex-row flex-wrap gap-1.5">
          {badges.map((badge, i) => (
            <Badge key={badge} variant={i === 0 ? 'default' : 'secondary'}>
              {badge}
            </Badge>
          ))}
        </View>
        {!!release.source && <Text className="text-xs text-muted-foreground">{release.source}</Text>}
        {release.problem && (
          <View className="flex-row items-start gap-1.5">
            <Icon as={TriangleAlert} size={13} color={WARNING} style={{ marginTop: 2 }} />
            <Text className="flex-1 text-xs text-amber-500">{release.problem}</Text>
          </View>
        )}
      </View>
    </Focusable>
  )
}

/** The releases of the interactive search, best first as Radarr/Sonarr rank them; one can be picked. */
export function ReleaseList({ search, service }: { search: Search; service: string }) {
  if (search.loading) {
    return (
      <View className="gap-2">
        <Text className="px-1 text-sm text-muted-foreground">{service} durchsucht die Indexer, das dauert einen Moment …</Text>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </View>
    )
  }
  if (search.error) return <Text className="text-sm text-destructive">{search.error}</Text>
  if (!search.releases.length) return <Text className="px-1 text-sm text-muted-foreground">Keine Versionen gefunden.</Text>
  return (
    <View className="gap-2">
      <Text className="px-1 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {search.total === 1
          ? '1 Version'
          : search.total > search.releases.length
            ? `Die besten ${search.releases.length} von ${search.total} Versionen`
            : `${search.total} Versionen`}
      </Text>
      {search.releases.map((release) => (
        <ReleaseRow
          key={release.key}
          release={release}
          active={search.selected === release.key}
          onPress={() => search.select(release.key)}
        />
      ))}
    </View>
  )
}
