import { Clapperboard } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Kind } from '@shared/discover/types'
import { useTrailer } from '@shared/hooks/useTrailer'

type Props = { kind: Kind; tmdbId?: string | number; url?: string }

/** Trailer of a title page on YouTube; nothing when there is none. */
export function TrailerButton({ kind, tmdbId, url }: Props) {
  const trailer = useTrailer(kind, tmdbId, url)
  if (!trailer) return null
  return (
    <Button asChild size="lg" variant="secondary">
      <a href={trailer} target="_blank" rel="noreferrer">
        <Clapperboard /> Trailer
      </a>
    </Button>
  )
}
