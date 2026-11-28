import { useQueries } from '@tanstack/react-query'
import { getArrSettings, type ArrKind } from '../arr'
import { getHistory, getQueue, getSearches, getWanted, type DownloadRow, type HistoryRow, type QueueRow, type WantedRow } from '../arrDownloads'
import { useArrActivity } from './useArrStatus'

const KINDS: ArrKind[] = ['radarr', 'sonarr']
export const configuredKinds = () => KINDS.filter((kind) => getArrSettings()[kind])

type Section<T> = { rows: T[]; isLoading: boolean; error?: Error; refetch: () => void }

function combine<T>(results: { data?: T[]; isLoading: boolean; error: Error | null; refetch: () => unknown }[]): Section<T> {
  return {
    rows: results.flatMap((r) => r.data ?? []),
    isLoading: results.some((r) => r.isLoading),
    error: results.find((r) => r.error)?.error ?? undefined,
    refetch: () => results.forEach((r) => void r.refetch()),
  }
}

/** Queue of Radarr and Sonarr with titles; every 5 s while something is in it. */
export function useQueueRows(): Section<QueueRow> {
  return useQueries({
    queries: configuredKinds().map((kind) => ({
      queryKey: ['arr-queue-full', kind],
      queryFn: () => getQueue(kind),
      refetchInterval: (query: { state: { data?: QueueRow[] } }) => (query.state.data?.length ? 5_000 : 30_000),
    })),
    combine,
  })
}

/** Titles being searched right now, from the commands the status polling already loads. */
export function useSearchRows(): Section<DownloadRow> {
  const radarr = useArrActivity('radarr')
  const sonarr = useArrActivity('sonarr')
  const activity = { radarr: radarr.data, sonarr: sonarr.data }
  return useQueries({
    queries: configuredKinds().map((kind) => {
      const commands = activity[kind]?.commands ?? []
      return {
        queryKey: ['arr-searches', kind, commands.map((c) => JSON.stringify(c.body ?? {})).join('|')],
        queryFn: () => getSearches(kind, commands),
        enabled: commands.length > 0,
        staleTime: Infinity,
      }
    }),
    combine,
  })
}

export function useWantedRows(): Section<WantedRow> {
  return useQueries({
    queries: configuredKinds().map((kind) => ({ queryKey: ['arr-wanted', kind], queryFn: () => getWanted(kind), staleTime: 60_000 })),
    combine,
  })
}

/** Newest first across both. */
export function useHistoryRows(): Section<HistoryRow> {
  const section = useQueries({
    queries: configuredKinds().map((kind) => ({
      queryKey: ['arr-history', kind],
      queryFn: () => getHistory(kind),
      staleTime: 30_000,
      refetchInterval: 60_000,
    })),
    combine,
  })
  return { ...section, rows: [...section.rows].sort((a, b) => b.date.localeCompare(a.date)) }
}

/** For the tab badge: downloads in the queues right now. */
export function useActiveDownloadCount() {
  const radarr = useArrActivity('radarr')
  const sonarr = useArrActivity('sonarr')
  return (radarr.data?.queue.length ?? 0) + (sonarr.data?.queue.length ?? 0)
}
