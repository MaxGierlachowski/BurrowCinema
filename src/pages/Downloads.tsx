import { CalendarClock, CheckCircle2, Download, FileX, PenLine, Search, SearchX, Settings, XCircle, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Page, PageHeader } from '@/components/AppShell'
import { EmptyState } from '@/components/EmptyState'
import { Poster } from '@/components/PosterCard'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ARR_LABEL } from '@shared/arr'
import { formatWhen, type DownloadRow, type HistoryEvent } from '@shared/arrDownloads'
import { configuredKinds, useHistoryRows, useQueueRows, useSearchRows, useWantedRows } from '@shared/hooks/useDownloads'
import { cn } from '@/lib/utils'

type Tab = 'active' | 'wanted' | 'history'

const EVENT: Record<Exclude<HistoryEvent, 'other'>, { label: string; icon: LucideIcon; problem?: boolean }> = {
  grabbed: { label: 'Gefunden, Download gestartet', icon: Download },
  imported: { label: 'Importiert', icon: CheckCircle2 },
  failed: { label: 'Download fehlgeschlagen', icon: XCircle, problem: true },
  deleted: { label: 'Datei gelöscht', icon: FileX },
  renamed: { label: 'Umbenannt', icon: PenLine },
  ignored: { label: 'Ignoriert', icon: SearchX },
}

/** One title: poster, title and episode, then what happens with it. */
function Row({ row, children }: { row: DownloadRow; children: ReactNode }) {
  const content = (
    <>
      <div className="h-18 w-12 shrink-0 overflow-hidden rounded-md bg-muted">
        <Poster src={row.poster} title={row.title} />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="truncate font-medium">{row.title}</p>
        {row.subtitle && <p className="truncate text-xs text-muted-foreground">{row.subtitle}</p>}
        {children}
      </div>
    </>
  )
  const className = 'flex items-center gap-3 rounded-xl p-2'
  return row.externalId ? (
    <Link to={`/external/${row.kind}/${row.externalId}`} className={cn(className, 'transition hover:bg-accent')}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  )
}

function Line({ icon: Icon, text, problem, meta }: { icon: LucideIcon; text: string; problem?: boolean; meta?: string }) {
  return (
    <p className={cn('flex items-center gap-1.5 text-sm', problem && 'text-destructive')}>
      <Icon className={cn('size-3.5 shrink-0', problem ? 'text-destructive' : 'text-primary')} />
      <span className="truncate">{text}</span>
      {meta && <span className="shrink-0 text-xs text-muted-foreground">· {meta}</span>}
    </p>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1">
      <h2 className="px-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h2>
      {children}
    </section>
  )
}

const Loading = () => (
  <div className="space-y-3">
    {[0, 1, 2].map((i) => (
      <Skeleton key={i} className="h-20 rounded-xl" />
    ))}
  </div>
)

function Problem({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <EmptyState icon={XCircle} title="Radarr oder Sonarr nicht erreichbar" text={error.message}>
      <Button variant="secondary" onClick={retry}>
        Erneut versuchen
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
    return <EmptyState icon={Download} title="Gerade lädt nichts" text="Angefragte Titel tauchen hier auf, sobald Radarr oder Sonarr sie suchen oder laden." />
  }
  return (
    <div className="space-y-6">
      {searches.rows.length > 0 && (
        <Group title="Wird gesucht">
          {searches.rows.map((row) => (
            <Row key={row.key} row={row}>
              <Line icon={Search} text={`${ARR_LABEL[row.kind]} sucht nach Releases`} />
            </Row>
          ))}
        </Group>
      )}
      {queue.rows.length > 0 && (
        <Group title="Warteschlange">
          {queue.rows.map((row) => {
            const { status } = row
            const problem = status.phase === 'warning' || status.phase === 'failed'
            return (
              <Row key={row.key} row={row}>
                <Line icon={problem ? XCircle : Download} text={status.label} problem={problem} meta={status.detail} />
                {status.progress !== undefined && (
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${Math.round(status.progress * 100)}%` }} />
                  </div>
                )}
              </Row>
            )
          })}
        </Group>
      )}
    </div>
  )
}

function Wanted() {
  const wanted = useWantedRows()
  if (wanted.isLoading) return <Loading />
  if (wanted.error) return <Problem error={wanted.error} retry={wanted.refetch} />
  if (!wanted.rows.length) return <EmptyState icon={CheckCircle2} title="Nichts offen" text="Alles, was Radarr und Sonarr überwachen, ist geladen." />
  return (
    <div className="space-y-1">
      {wanted.rows.map((row) => (
        <Row key={row.key} row={row}>
          <Line icon={row.unreleased ? CalendarClock : SearchX} text={row.unreleased ? 'Noch nicht erschienen' : 'Noch nicht gefunden'} meta={ARR_LABEL[row.kind]} />
        </Row>
      ))}
    </div>
  )
}

function History() {
  const history = useHistoryRows()
  if (history.isLoading) return <Loading />
  if (history.error) return <Problem error={history.error} retry={history.refetch} />
  if (!history.rows.length) return <EmptyState icon={Download} title="Noch kein Verlauf" />
  return (
    <div className="space-y-1">
      {history.rows.map((row) => {
        const event = EVENT[row.event as keyof typeof EVENT]
        return (
          <Row key={row.key} row={row}>
            <Line icon={event.icon} text={event.label} problem={event.problem} meta={formatWhen(row.date)} />
            {row.quality && <p className="text-xs text-muted-foreground">{row.quality}</p>}
          </Row>
        )
      })}
    </div>
  )
}

/** Radarr and Sonarr at a glance: what downloads now, what is still wanted, and what happened. */
export default function Downloads() {
  const [tab, setTab] = useState<Tab>('active')
  const kinds = configuredKinds()

  if (!kinds.length) {
    return (
      <Page className="max-w-3xl">
        <PageHeader title="Downloads" />
        <EmptyState icon={Download} title="Radarr oder Sonarr verbinden" text="Dann siehst du hier, was gesucht und geladen wird.">
          <Button asChild variant="secondary">
            <Link to="/settings">
              <Settings /> Einstellungen öffnen
            </Link>
          </Button>
        </EmptyState>
      </Page>
    )
  }

  return (
    <Page className="max-w-3xl">
      <PageHeader title="Downloads" subtitle={kinds.map((k) => ARR_LABEL[k]).join(' und ')} />
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="mb-5">
        <TabsList>
          <TabsTrigger value="active">Aktiv</TabsTrigger>
          <TabsTrigger value="wanted">Wartet</TabsTrigger>
          <TabsTrigger value="history">Verlauf</TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === 'active' && <Active />}
      {tab === 'wanted' && <Wanted />}
      {tab === 'history' && <History />}
    </Page>
  )
}
