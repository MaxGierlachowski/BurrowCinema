import { useQuery } from '@tanstack/react-query'
import { Bot, Flame, Sparkles, ThumbsDown } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PosterCard } from '@/components/PosterCard'
import { useSession } from '@shared/hooks/useAuth'
import { useDiscover, useHidden } from '@shared/hooks/useDiscover'
import { discoverSource } from '@shared/discover/source'
import type { Pick } from '@shared/discover/types'

const ICON = { ai: Bot, rule: Sparkles, trend: Flame }

/** Films open in Radarr's page by TMDB id; series first need their TVDB id (DiscoverTitle). */
const href = (pick: Pick) => (pick.kind === 'movie' ? `/external/radarr/${pick.id}` : `/discover/tv/${pick.id}`)

function PickCard({ pick, onHide }: { pick: Pick; onHide: () => void }) {
  const item = { key: `tmdb:${pick.kind}:${pick.id}`, source: pick.kind === 'movie' ? 'radarr' : 'sonarr', id: String(pick.id), type: pick.kind === 'movie' ? 'movie' : 'series', title: pick.title, year: pick.year, rating: pick.rating, poster: pick.poster } as const
  return (
    <div className="w-32 shrink-0 sm:w-36" title={pick.reason?.text}>
      <PosterCard
        item={item}
        href={href(pick)}
        action={
          <button onClick={onHide} aria-label="Nicht interessiert" className="rounded-full bg-black/70 p-1.5 opacity-0 transition group-hover:opacity-100">
            <ThumbsDown className="size-4" />
          </button>
        }
      />
    </div>
  )
}

function PickRow({ title, picks, onHide }: { title: string; picks: Pick[]; onHide: (pick: Pick) => void }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2">
        {picks.map((pick) => (
          <PickCard key={`${pick.kind}:${pick.id}`} pick={pick} onHide={() => onHide(pick)} />
        ))}
      </div>
    </section>
  )
}

function Hero({ pick, onHide }: { pick: Pick; onHide: () => void }) {
  const Icon = pick.reason ? ICON[pick.reason.tone] : Sparkles
  return (
    <div className="relative mt-8 overflow-hidden rounded-2xl border bg-card">
      {pick.backdrop && <img src={pick.backdrop} alt="" className="absolute inset-0 size-full object-cover opacity-50" />}
      <div className="relative bg-gradient-to-r from-card via-card/80 to-transparent p-6 sm:w-2/3">
        <p className="text-xs font-semibold tracking-wider text-primary uppercase">Tipp für dich</p>
        <h2 className="mt-1 text-3xl font-bold">{pick.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{[pick.kind === 'movie' ? 'Film' : 'Serie', pick.year, pick.rating?.toFixed(1)].filter(Boolean).join(' · ')}</p>
        {pick.reason && (
          <p className="mt-2 flex items-center gap-1.5 text-sm">
            <Icon className="size-4 text-primary" /> {pick.reason.text}
          </p>
        )}
        {pick.overview && <p className="mt-3 line-clamp-3 text-sm text-foreground/80">{pick.overview}</p>}
        <div className="mt-4 flex gap-2">
          <Button asChild>
            <a href={`#${href(pick)}`}>Ansehen</a>
          </Button>
          <Button variant="secondary" onClick={onHide}>
            <ThumbsDown /> Nicht interessiert
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Entdecken below the search field: the same rows and picks as in the apps. */
export function DiscoverSection() {
  const discover = useDiscover()
  const { hide } = useHidden()
  const [wish, setWish] = useState('')
  const { ai } = discover
  const onHide = (pick: Pick) => {
    hide(pick).catch(() => toast.warning('Nur auf diesem Gerät gespeichert, Jellyfin Profil nicht erreichbar'))
    toast('Wird nicht mehr vorgeschlagen', { description: pick.title })
  }
  if (!discover.source) {
    return (
      <p className="mt-8 rounded-xl border bg-card p-4 text-sm text-muted-foreground">
        Für Entdecken braucht es einen eigenen TMDB Key, Seerr oder den Burrow Cinema Server mit TMDB Key. Eintragen lässt sich das in
        den Einstellungen der App.
      </p>
    )
  }
  const error = discover.library.error ?? discover.feed.error
  return (
    <div>
      {ai.enabled && (
        <form
          className="mt-6 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            ai.ask(wish)
          }}
        >
          <Input value={wish} onChange={(e) => setWish(e.target.value)} placeholder="Worauf hast du Lust? Zum Beispiel: was Leichtes, unter zwei Stunden" />
          <Button type="submit" disabled={ai.running}>
            <Sparkles /> {ai.running ? 'Sucht …' : 'KI fragen'}
          </Button>
        </form>
      )}
      {ai.running && <p className="mt-2 text-sm text-muted-foreground">{ai.steps.at(-1) ?? 'Suche passende Titel für dich'}</p>}
      {ai.error && !ai.running && <p className="mt-2 text-sm text-destructive">{ai.error.message}</p>}
      {error && <p className="mt-8 text-sm text-destructive">Entdecken nicht verfügbar: {error.message}</p>}
      {discover.feed.isLoading && <p className="mt-8 text-sm text-muted-foreground">Lädt Vorschläge …</p>}
      {discover.hero && <Hero pick={discover.hero} onHide={() => onHide(discover.hero!)} />}
      {ai.picks.length > 1 && <PickRow title={ai.wish ? `Für „${ai.wish}“` : 'KI Tipps für dich'} picks={ai.picks.slice(1)} onHide={onHide} />}
      {discover.rows.map((row) => (
        <PickRow key={row.key} title={row.title} picks={row.items.filter((p) => p !== discover.hero)} onHide={onHide} />
      ))}
      <p className="mt-8 text-xs text-muted-foreground">
        Quelle: {discover.source.label}. Dieses Produkt nutzt die TMDB API, ist aber nicht von TMDB unterstützt oder zertifiziert.
      </p>
    </div>
  )
}

/** A series from Entdecken: Sonarr knows it by its TVDB id, which TMDB has in the details. */
export function DiscoverTitle() {
  const { id = '' } = useParams()
  const session = useSession()
  const details = useQuery({ queryKey: ['discover-details', 'tv', Number(id)], queryFn: () => discoverSource(session)!.details('tv', Number(id)) })
  if (details.data?.tvdbId) return <Navigate to={`/external/sonarr/${details.data.tvdbId}`} replace />
  if (details.isLoading) return <p className="p-8 text-sm text-muted-foreground">Lädt …</p>
  return <p className="p-8 text-sm text-muted-foreground">{details.error?.message ?? 'Diese Serie lässt sich noch nicht über Sonarr anfragen.'}</p>
}
