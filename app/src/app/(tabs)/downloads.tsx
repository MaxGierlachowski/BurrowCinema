import { router, type Href } from 'expo-router'
import {
  CheckCircle2,
  CalendarClock,
  Download,
  FileX,
  PenLine,
  Search,
  SearchX,
  Settings,
  XCircle,
  type LucideIcon,
} from 'lucide-react-native'
import { useState, type ReactNode } from 'react'
import { RefreshControl, ScrollView, View } from 'react-native'
import { ARR_LABEL } from '@shared/arr'
import { formatWhen, type DownloadRow, type HistoryEvent } from '@shared/arrDownloads'
import { colors } from '@shared/theme'
import { configuredKinds, useHistoryRows, useQueueRows, useSearchRows, useWantedRows } from '@shared/hooks/useDownloads'
import { EmptyState } from '@/components/EmptyState'
import { Segmented } from '@/components/media/Segmented'
import { Poster } from '@/components/PosterCard'
import { PageHeader, Screen } from '@/components/Screen'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Skeleton } from '@/components/ui/skeleton'
import { Text } from '@/components/ui/text'
import { Focusable, isTV, tvPageScrollProps } from '@/lib/tv'
import { cn } from '@/lib/utils'
import { t } from '@shared/i18n'

type Tab = 'active' | 'wanted' | 'history'
const TABS: { value: Tab; label: string }[] = [
  { value: 'active', label: t('Aktiv') },
  { value: 'wanted', label: t('Wartet') },
  { value: 'history', label: t('Verlauf') },
]

const EVENT: Record<Exclude<HistoryEvent, 'other'>, { label: string; icon: LucideIcon; problem?: boolean }> = {
  grabbed: { label: t('Gefunden, Download gestartet'), icon: Download },
  imported: { label: t('Importiert'), icon: CheckCircle2 },
  failed: { label: t('Download fehlgeschlagen'), icon: XCircle, problem: true },
  deleted: { label: t('Datei gelöscht'), icon: FileX },
  renamed: { label: t('Umbenannt'), icon: PenLine },
  ignored: { label: t('Ignoriert'), icon: SearchX },
}

const open = (row: DownloadRow) => row.externalId && router.push(`/external/${row.kind}/${row.externalId}` as Href)

/** One title: poster, title and episode, then what happens with it. */
function Row({ row, children }: { row: DownloadRow; children: ReactNode }) {
  return (
    <Focusable
      onPress={() => open(row)}
      disabled={!row.externalId}
      accessibilityLabel={row.title}
      className="flex-row gap-3 rounded-xl p-2"
    >
      <View className="h-18 w-12 overflow-hidden rounded-md bg-muted">
        <Poster src={row.poster} title={row.title} />
      </View>
      <View className="min-w-0 flex-1 justify-center gap-1">
        <Text className="font-medium" numberOfLines={1}>
          {row.title}
        </Text>
        {row.subtitle && (
          <Text className="text-xs text-muted-foreground" numberOfLines={1}>
            {row.subtitle}
          </Text>
        )}
        {children}
      </View>
    </Focusable>
  )
}

function Line({ icon, text, problem, meta }: { icon: LucideIcon; text: string; problem?: boolean; meta?: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <Icon as={icon} size={14} color={problem ? 'destructive' : 'primary'} />
      <Text className={cn('shrink text-sm', problem ? 'text-destructive' : 'text-foreground')} numberOfLines={1}>
        {text}
      </Text>
      {meta && <Text className="text-xs text-muted-foreground">· {meta}</Text>}
    </View>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-1">
      <Text className="px-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</Text>
      {children}
    </View>
  )
}

function Loading() {
  return (
    <View className="gap-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-20 rounded-xl" />
      ))}
    </View>
  )
}

function Problem({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <EmptyState icon={XCircle} title={t('Radarr oder Sonarr nicht erreichbar')} text={error.message}>
      <Button variant="secondary" onPress={retry}>
        {t('Erneut versuchen')}
      </Button>
    </EmptyState>
  )
}

function Active() {
  const queue = useQueueRows()
  const searches = useSearchRows()
  if (queue.isLoading) return <Loading />
  if (queue.error) return <Problem error={queue.error} retry={queue.refetch} />
  if (!queue.rows.length && !searches.rows.length) {
    return (
      <EmptyState
        icon={Download}
        title={t('Gerade lädt nichts')}
        text={t('Angefragte Titel tauchen hier auf, sobald Radarr oder Sonarr sie suchen oder laden.')}
      />
    )
  }
  return (
    <View className="gap-6">
      {searches.rows.length > 0 && (
        <Group title={t('Wird gesucht')}>
          {searches.rows.map((row) => (
            <Row key={row.key} row={row}>
              <Line icon={Search} text={t`${ARR_LABEL[row.kind]} sucht nach Releases`} />
            </Row>
          ))}
        </Group>
      )}
      {queue.rows.length > 0 && (
        <Group title={t('Warteschlange')}>
          {queue.rows.map((row) => {
            const { status } = row
            const problem = status.phase === 'warning' || status.phase === 'failed'
            return (
              <Row key={row.key} row={row}>
                <Line icon={problem ? XCircle : Download} text={status.label} problem={problem} meta={status.detail} />
                {status.progress !== undefined && (
                  <View className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <View className="h-full rounded-full bg-primary" style={{ width: `${Math.round(status.progress * 100)}%` }} />
                  </View>
                )}
              </Row>
            )
          })}
        </Group>
      )}
    </View>
  )
}

function Wanted() {
  const wanted = useWantedRows()
  if (wanted.isLoading) return <Loading />
  if (wanted.error) return <Problem error={wanted.error} retry={wanted.refetch} />
  if (!wanted.rows.length)
    return <EmptyState icon={CheckCircle2} title={t('Nichts offen')} text={t('Alles, was Radarr und Sonarr überwachen, ist geladen.')} />
  return (
    <View className="gap-1">
      {wanted.rows.map((row) => (
        <Row key={row.key} row={row}>
          <Line
            icon={row.unreleased ? CalendarClock : SearchX}
            text={row.unreleased ? t('Noch nicht erschienen') : t('Noch nicht gefunden')}
            meta={ARR_LABEL[row.kind]}
          />
        </Row>
      ))}
    </View>
  )
}

function History() {
  const history = useHistoryRows()
  if (history.isLoading) return <Loading />
  if (history.error) return <Problem error={history.error} retry={history.refetch} />
  if (!history.rows.length) return <EmptyState icon={Download} title={t('Noch kein Verlauf')} />
  return (
    <View className="gap-1">
      {history.rows.map((row) => {
        const event = EVENT[row.event as keyof typeof EVENT]
        return (
          <Row key={row.key} row={row}>
            <Line icon={event.icon} text={event.label} problem={event.problem} meta={formatWhen(row.date)} />
            {row.quality && <Text className="text-xs text-muted-foreground">{row.quality}</Text>}
          </Row>
        )
      })}
    </View>
  )
}

/** Radarr and Sonarr at a glance: what downloads now, what is still wanted, and what happened. */
export default function Downloads() {
  const [tab, setTab] = useState<Tab>('active')
  const [refreshing, setRefreshing] = useState(false)
  const queue = useQueueRows()
  const wanted = useWantedRows()
  const history = useHistoryRows()
  const refresh = () => {
    setRefreshing(true)
    ;[queue, wanted, history].forEach((section) => section.refetch())
    setTimeout(() => setRefreshing(false), 800)
  }

  if (!configuredKinds().length) {
    return (
      <Screen>
        <View className="px-4">
          <PageHeader title="Downloads" />
          <EmptyState icon={Download} title={t('Radarr oder Sonarr verbinden')} text={t('Dann siehst du hier, was gesucht und geladen wird.')}>
            <Button variant="secondary" icon={Settings} onPress={() => router.push('/settings' as Href)}>
              {t('Einstellungen öffnen')}
            </Button>
          </EmptyState>
        </View>
      </Screen>
    )
  }

  return (
    <Screen>
      <ScrollView
        contentContainerClassName={isTV ? 'px-12 pb-32' : 'px-4 pb-32'}
        {...tvPageScrollProps}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        <PageHeader
          title="Downloads"
          subtitle={configuredKinds()
            .map((k) => ARR_LABEL[k])
            .join(t(' und '))}
        />
        <Segmented value={tab} onChange={setTab} options={TABS} className="mb-5" />
        {tab === 'active' && <Active />}
        {tab === 'wanted' && <Wanted />}
        {tab === 'history' && <History />}
      </ScrollView>
    </Screen>
  )
}
