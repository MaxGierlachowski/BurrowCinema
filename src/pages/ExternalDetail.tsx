import { useQuery } from '@tanstack/react-query'
import { CloudOff, ExternalLink, Loader2, Play, X } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { AddToFolder } from '@/components/AddToFolder'
import { DetailLayout, DetailSkeleton } from '@/components/DetailLayout'
import { ArrStatusCard } from '@/components/ArrStatus'
import { PlayStatusBox } from '@/components/PlayStatusBox'
import { EmptyState } from '@/components/EmptyState'
import { RequestButton } from '@/components/RequestButton'
import { TrailerButton } from '@/components/TrailerButton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useFolders } from '@shared/hooks/useFolders'
import { useScores } from '@shared/hooks/useScores'
import { useLibraryMatch } from '@shared/hooks/useLibraryMatch'
import { usePlayFlow } from '@shared/hooks/usePlayFlow'
import { screenClass } from '@/lib/screenClass'
import { getArrItem, type ArrKind } from '@shared/arr'
import { fromArr } from '@shared/folders'
import { formatRating, formatScores, formatRuntime, plural } from '@shared/format'

export default function ExternalDetail() {
  const { source = 'radarr', id = '' } = useParams() as { source: ArrKind; id: string }
  const { folders } = useFolders()
  const {
    data: item,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['arr-item', source, id],
    queryFn: () => getArrItem(source, id),
  })
  const scores = useScores(source === 'radarr' ? id : undefined)
  // Once the download reached Jellyfin, its page (with the play button) takes over.
  const match = useLibraryMatch(source, id, item?.title)
  const navigate = useNavigate()
  // Abspielen brings the title into Jellyfin (a series from its first episode). The browser does not open a tab by
  // itself, so once it is there the page moves on to its Jellyfin page with the play button.
  const flow = usePlayFlow(
    source === 'radarr'
      ? { kind: 'radarr', id, title: item?.title ?? '', runtimeMinutes: item?.runtime }
      : { kind: 'sonarr', id, title: item?.title ?? '', season: 1, episode: 1 },
    { screen: screenClass(), onReady: (itemId) => navigate(`/item/${itemId}`) },
  )
  const [options, setOptions] = useState({ open: false, picking: false })

  if (match) return <Navigate to={`/item/${match.Id}`} replace />
  if (isLoading) return <DetailSkeleton />
  if (!item) {
    const saved = folders.flatMap((f) => f.items).find((i) => i.key === `${source}:${id}`)
    return (
      <div className="p-4">
        <EmptyState icon={CloudOff} title={saved?.title ?? 'Titel nicht verfügbar'} text={error?.message}>
          <Button asChild variant="secondary">
            <Link to="/settings">Einstellungen öffnen</Link>
          </Button>
        </EmptyState>
      </div>
    )
  }

  const download = flow.request?.options.download ?? flow.planned?.download ?? false
  const waiting = !!flow.request && !flow.itemId
  const delivery = (loads: boolean) => (loads ? 'Download' : 'On Demand')
  const fail = (error: Error) => toast.error(error.message)
  const press = () => (flow.askFirst ? setOptions({ open: true, picking: false }) : flow.play.mutate({}, { onError: fail }))
  const tag = [delivery(flow.status?.onDemand === false || download), flow.request?.profileName].filter(Boolean).join(' · ')

  const folderItem = fromArr(item)
  const inFolders = folders.filter((f) => f.items.some((i) => i.key === folderItem.key))

  return (
    <DetailLayout
      title={item.title}
      backdrop={item.fanart}
      poster={item.poster}
      meta={[
        item.year?.toString(),
        source === 'radarr' ? formatRuntime(item.runtime) : item.seasonCount ? plural(item.seasonCount, 'Staffel', 'Staffeln') : undefined,
        item.network,
        formatRating(item.rating),
        ...formatScores(scores),
      ]}
      genres={item.genres}
      overview={item.overview}
      badges={
        <>
          {inFolders.map((f) => (
            <Badge key={f.id} variant="secondary">
              {f.name}
            </Badge>
          ))}
        </>
      }
      status={
        flow.box ? (
          <PlayStatusBox
            box={flow.box}
            tag={tag}
            release={flow.status?.release}
            actionBusy={flow.play.isPending}
            onAction={(action) =>
              action === 'pickVersion' || action === 'otherVersion' ? setOptions({ open: true, picking: true }) : flow.act(action)
            }
          />
        ) : (
          <div className="space-y-3">
            <ArrStatusCard kind={source} id={id} />
            {flow.planned && (
              <p className="text-sm text-muted-foreground">
                {delivery(flow.planned.download)} · {flow.planned.profileName}
                {flow.planned.download ? '' : ' · startet meist in unter einer Minute'}
              </p>
            )}
          </div>
        )
      }
      actions={
        <>
          {waiting ? (
            <Button size="lg" disabled={flow.cancel.isPending} onClick={() => flow.cancel.mutate(undefined, { onError: fail })}>
              {flow.cancel.isPending ? <Loader2 className="animate-spin" /> : <X />} Abbrechen
            </Button>
          ) : (
            <Button size="lg" disabled={!flow.ready || flow.play.isPending} onClick={press}>
              {flow.play.isPending ? <Loader2 className="animate-spin" /> : <Play />} Abspielen
            </Button>
          )}
          <TrailerButton kind={source === 'radarr' ? 'movie' : 'tv'} tmdbId={item.tmdbId} url={item.trailer} />
          <RequestButton
            kind={source}
            id={id}
            title={item.title}
            episode={source === 'sonarr' ? { season: 1, number: 1 } : undefined}
            play={{ profileId: flow.planned?.profileId, download, onRequested: flow.track }}
            open={options.open}
            startPicking={options.picking}
            onOpenChange={(open) => setOptions({ open, picking: open && options.picking })}
          />
          {/* Films are requested through Abspielen and Andere Wahl; a series also in parts (seasons, episodes). */}
          {source === 'sonarr' && <RequestButton kind={source} id={id} title={item.title} inArr={item.inArr} />}
          <AddToFolder item={folderItem} variant="secondary" />
          {item.imdbId && (
            <Button asChild size="lg" variant="secondary">
              <a href={`https://www.imdb.com/title/${item.imdbId}`} target="_blank" rel="noreferrer">
                <ExternalLink /> IMDb
              </a>
            </Button>
          )}
        </>
      }
    />
  )
}
