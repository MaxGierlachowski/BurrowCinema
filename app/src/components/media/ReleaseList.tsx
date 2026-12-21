import { Check, TriangleAlert } from 'lucide-react-native'
import { ScrollView, View } from 'react-native'
import { RELEASE_SORTS, type useReleaseSearch } from '@shared/hooks/useReleaseSearch'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Skeleton } from '@/components/ui/skeleton'
import { Text } from '@/components/ui/text'
import { haptic } from '@/lib/haptics'
import { Focusable } from '@/lib/tv'
import { cn } from '@/lib/utils'
import { t } from '@shared/i18n'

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

/** A row of small toggle buttons, scrolling sideways when it does not fit. */
function Chips<T extends string | undefined>({
  title,
  options,
  value,
  onChange,
}: {
  title: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <View className="gap-1.5">
      <Text className="px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-1">
        {options.map((option) => (
          <Button
            key={option.label}
            size="sm"
            variant={option.value === value ? 'default' : 'secondary'}
            onPress={() => onChange(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </ScrollView>
    </View>
  )
}

/** The releases of the interactive search, best first as Radarr/Sonarr rank them, or sorted and filtered; one can be picked. */
export function ReleaseList({ search, service }: { search: Search; service: string }) {
  if (search.loading) {
    return (
      <View className="gap-2">
        <Text className="px-1 text-sm text-muted-foreground">{service} {t('durchsucht die Indexer, das dauert einen Moment …')}</Text>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </View>
    )
  }
  if (search.error) return <Text className="text-sm text-destructive">{search.error}</Text>
  if (!search.releases.length) return <Text className="px-1 text-sm text-muted-foreground">{t('Keine Versionen gefunden.')}</Text>
  return (
    <View className="gap-2">
      <Chips title={t('Sortieren')} options={RELEASE_SORTS} value={search.sort} onChange={search.setSort} />
      {search.languages.length > 1 && (
        <Chips
          title={t('Sprache')}
          options={[{ value: undefined, label: t('Alle') }, ...search.languages.map((l) => ({ value: l, label: l }))]}
          value={search.language}
          onChange={search.setLanguage}
        />
      )}
      <Text className="px-1 pt-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {search.total === 1
          ? t('1 Version')
          : search.total > search.releases.length
            ? t`Die ersten ${search.releases.length} von ${search.total} Versionen`
            : t`${search.total} Versionen`}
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
