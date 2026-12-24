/** A film or series from TMDB (directly, through the Burrow Cinema server or Seerr) that may not be in Jellyfin. */
export type Kind = 'movie' | 'tv'

export type Title = {
  kind: Kind
  /** TMDB id. */
  id: number
  title: string
  year?: number
  date?: string
  overview?: string
  poster?: string
  backdrop?: string
  genres: number[]
  rating?: number
  votes?: number
}

export type TitleDetails = Title & {
  genreNames: string[]
  runtime?: number
  seasons?: number
  tagline?: string
  tvdbId?: number
  imdbId?: string
  /** YouTube address. */
  trailer?: string
  /** Age rating of the user's country (FSK in Germany), else of the US. */
  certification?: string
  director?: string
  cast: string[]
}

export type Genre = { id: number; name: string }

export type Filter = {
  kind: Kind
  genres?: number[]
  minRating?: number
  minVotes?: number
  /** Released on or after this day (YYYY-MM-DD). */
  since?: string
  sort?: 'popular' | 'rating' | 'newest'
  /** From 1. */
  page?: number
}

export type ListName = 'new' | 'upcoming' | 'top'

export interface DiscoverSource {
  label: string
  trending(kind?: Kind): Promise<Title[]>
  list(kind: Kind, list: ListName): Promise<Title[]>
  discover(filter: Filter): Promise<Title[]>
  recommendations(kind: Kind, id: number): Promise<Title[]>
  details(kind: Kind, id: number): Promise<TitleDetails>
  search(text: string): Promise<Title[]>
  genres(kind: Kind): Promise<Genre[]>
}

/** Why a title is suggested: shown on the card, the hero and the title page. */
export type Reason = { tone: 'trend' | 'rule' | 'ai'; text: string }

export type Pick = Title & { reason?: Reason }

export const titleKey = (t: { kind: Kind; id: number }) => `${t.kind}:${t.id}`

/** Entdecken settings in the Jellyfin profile, so every device has the keys. */
export type DiscoverSettings = {
  /** Stage 2; on unless turned off. */
  personal?: boolean
  tmdb?: { apiKey: string; url?: string }
  seerr?: { url: string; apiKey: string }
  ai?: { url: string; apiKey: string; model: string }
  /** Titles marked "Nicht interessiert" or "Schon gesehen" (titleKey). */
  hidden?: string[]
}
