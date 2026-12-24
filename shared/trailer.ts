/** A video as TMDB describes it; Seerr passes the same fields on. */
export type RawVideo = { key: string; site?: string; type?: string; official?: boolean; iso_639_1?: string }

/** The video id of a YouTube address (watch, embed and short links). */
export const youtubeId = (url: string) => /(?:[?&]v=|youtu\.be\/|\/embed\/)([\w-]{11})/.exec(url)?.[1]

export const youtubeUrl = (id?: string | null) => (id ? `https://www.youtube.com/watch?v=${id}` : undefined)

/** The best YouTube trailer: in the user's language, else English, else any; official ones first. */
export function pickTrailer(videos: RawVideo[] = [], language = 'de') {
  const score = (v: RawVideo) => (v.iso_639_1 === language ? 4 : v.iso_639_1 === 'en' ? 2 : 0) + (v.official ? 1 : 0)
  const [best] = videos.filter((v) => v.site === 'YouTube' && v.type === 'Trailer').sort((a, b) => score(b) - score(a))
  return youtubeUrl(best?.key)
}
