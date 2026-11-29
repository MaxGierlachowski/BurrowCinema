import { useMutation } from '@tanstack/react-query'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  EyeOff,
  FolderInput,
  Layers,
  Loader2,
  PackageOpen,
  Pause,
  Search,
  SearchX,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { ArrKind } from '@shared/arr'
import { canSearch, searchArrNow, type ArrPhase, type ArrStatus } from '@shared/arrStatus'
import { useArrStatus, useRefreshArrStatus } from '@shared/hooks/useArrStatus'
import { cn } from '@/lib/utils'

const ICON: Record<ArrPhase, LucideIcon> = {
  none: Download,
  searching: Search,
  queued: Clock,
  paused: Pause,
  downloading: Download,
  extracting: PackageOpen,
  pending: FolderInput,
  importing: FolderInput,
  warning: AlertTriangle,
  failed: XCircle,
  downloaded: CheckCircle2,
  partial: Layers,
  missing: SearchX,
  unreleased: CalendarClock,
  unmonitored: EyeOff,
}

const isProblem = (phase: ArrPhase) => phase === 'warning' || phase === 'failed'

/** Small status on posters (search results, folders). Shows the fallback until Radarr/Sonarr answered. */
export function ArrStatusBadge({ kind, id, fallback = 'Nicht geladen' }: { kind: ArrKind; id: string; fallback?: string }) {
  const status = useArrStatus(kind, id)
  const label = status && status.phase !== 'none' ? status.label : fallback
  const variant = status && isProblem(status.phase) ? 'destructive' : status?.phase === 'downloading' ? 'default' : 'secondary'
  return (
    <Badge variant={variant} className={cn(variant === 'secondary' && 'bg-black/70 backdrop-blur')}>
      {label}
    </Badge>
  )
}

/**
 * Detail page card: what Radarr/Sonarr does right now, live, with "Jetzt suchen" where that helps.
 * For titles already in Jellyfin only while something happens (a replacement downloads) or went wrong.
 */
export function ArrStatusCard({ kind, id, inLibrary = false }: { kind: ArrKind; id: string; inLibrary?: boolean }) {
  const status = useArrStatus(kind, id)
  if (!status || status.phase === 'none') return null
  if (inLibrary && !status.active && !isProblem(status.phase)) return null
  return <StatusCard kind={kind} id={id} status={status} />
}

function StatusCard({ kind, id, status }: { kind: ArrKind; id: string; status: ArrStatus }) {
  const refresh = useRefreshArrStatus()
  const search = useMutation({
    mutationFn: () => searchArrNow(kind, status.entryId!),
    onSuccess: () => refresh(kind, id),
    onError: (e) => toast.error(e.message),
  })
  const Icon = ICON[status.phase]
  const problem = isProblem(status.phase)

  return (
    <div aria-live="polite" className={cn('space-y-3 rounded-2xl border bg-card p-4', problem ? 'border-destructive/40' : 'border-border')}>
      <div className="flex items-center gap-3">
        <Icon className={cn('size-5 shrink-0', problem ? 'text-destructive' : 'text-primary')} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{status.label}</p>
          {status.detail && <p className="text-sm text-muted-foreground">{status.detail}</p>}
        </div>
      </div>
      {status.progress !== undefined && (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${Math.round(status.progress * 100)}%` }} />
        </div>
      )}
      {status.release && <p className="line-clamp-2 text-xs break-all text-muted-foreground">{status.release}</p>}
      {canSearch(status) && (
        <Button variant="secondary" disabled={search.isPending} onClick={() => search.mutate()}>
          {search.isPending ? <Loader2 className="animate-spin" /> : <Search />} Jetzt suchen
        </Button>
      )}
    </div>
  )
}
