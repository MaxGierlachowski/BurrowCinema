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
  PackageOpen,
  Pause,
  Search,
  SearchX,
  XCircle,
  type LucideIcon,
} from 'lucide-react-native'
import { View } from 'react-native'
import { toast } from 'sonner-native'
import type { ArrKind } from '@shared/arr'
import { canSearch, searchArrNow, type ArrPhase, type ArrStatus } from '@shared/arrStatus'
import { useArrStatus, useRefreshArrStatus } from '@shared/hooks/useArrStatus'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Text } from '@/components/ui/text'
import { cn } from '@/lib/utils'
import { t } from '@shared/i18n'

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
export function ArrStatusBadge({ kind, id, fallback = t('Nicht geladen') }: { kind: ArrKind; id: string; fallback?: string }) {
  const status = useArrStatus(kind, id)
  const label = status && status.phase !== 'none' ? status.label : fallback
  const variant = status && isProblem(status.phase) ? 'destructive' : status?.phase === 'downloading' ? 'default' : 'secondary'
  return (
    <Badge variant={variant} className={cn(variant === 'secondary' && 'bg-black/70')}>
      {label}
    </Badge>
  )
}

function ProgressBar({ value }: { value: number }) {
  return (
    <View className="h-1.5 overflow-hidden rounded-full bg-muted">
      <View className="h-full rounded-full bg-primary" style={{ width: `${Math.round(value * 100)}%` }} />
    </View>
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
  const problem = isProblem(status.phase)

  return (
    <View
      accessibilityLiveRegion="polite"
      className={cn('gap-3 rounded-2xl border bg-card p-4', problem ? 'border-destructive/40' : 'border-border')}
    >
      <View className="flex-row items-center gap-3">
        <Icon as={ICON[status.phase]} color={problem ? 'destructive' : 'primary'} size={20} />
        <View className="min-w-0 flex-1">
          <Text className="font-semibold">{status.label}</Text>
          {status.detail && <Text className="text-sm text-muted-foreground">{status.detail}</Text>}
        </View>
      </View>
      {status.progress !== undefined && <ProgressBar value={status.progress} />}
      {status.release && (
        <Text className="text-xs text-muted-foreground" numberOfLines={2}>
          {status.release}
        </Text>
      )}
      {canSearch(status) && (
        <Button variant="secondary" icon={Search} loading={search.isPending} onPress={() => search.mutate()} className="self-start">
          {t('Jetzt suchen')}
        </Button>
      )}
    </View>
  )
}
