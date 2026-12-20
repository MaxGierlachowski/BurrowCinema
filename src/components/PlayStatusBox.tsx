import { CalendarClock, CircleCheck, LoaderCircle, TriangleAlert } from 'lucide-react'
import type { BoxAction, PlayBox } from '@shared/playFlow'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const STEPS = ['Suchen', 'Bereitstellen', 'Jellyfin']

/** One part of the track: full when done, the progress (or a sweep) while running, empty when ahead. */
function Segment({ fill, running, problem }: { fill: number; running: boolean; problem: boolean }) {
  return (
    <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
      <div
        className={cn(
          'h-full w-full origin-left rounded-full transition-transform duration-600 ease-[cubic-bezier(0.2,0,0,1)]',
          problem ? 'bg-destructive' : 'bg-primary',
          running && fill === 0 && 'animate-[play-sweep_1.2s_cubic-bezier(0.2,0,0,1)_infinite]',
        )}
        style={running && fill === 0 ? undefined : { transform: `scaleX(${fill})` }}
      />
    </div>
  )
}

const TONE_ICON = { busy: LoaderCircle, problem: TriangleAlert, ready: CircleCheck, info: CalendarClock }

type Props = { box: PlayBox; tag?: string; release?: string; onAction?: (action: BoxAction) => void; actionBusy?: boolean }

/**
 * Detail page box while Abspielen brings a title into Jellyfin: search → provide → Jellyfin, with the live state of
 * Radarr/Sonarr and one action when something needs the user. Same states as the app's PlayStatusBox.
 */
export function PlayStatusBox({ box, tag, release, onAction, actionBusy }: Props) {
  const problem = box.tone === 'problem'
  const Icon = TONE_ICON[box.tone]
  return (
    <div
      aria-live="polite"
      className={cn(
        'animate-in fade-in slide-in-from-bottom-2 space-y-3 rounded-2xl border bg-card p-4 duration-200',
        problem ? 'border-destructive/40' : box.tone === 'ready' ? 'border-emerald-400/30' : 'border-border',
      )}
    >
      <div className="flex items-center gap-3">
        <span
          className={cn(
            'grid size-7 shrink-0 place-items-center rounded-full',
            problem
              ? 'bg-destructive/15 text-destructive'
              : box.tone === 'ready'
                ? 'bg-emerald-400/15 text-emerald-400'
                : 'bg-primary/15 text-primary',
          )}
        >
          <Icon className={cn('size-4', box.tone === 'busy' && 'animate-spin')} />
        </span>
        <div key={box.title} className="animate-in fade-in min-w-0 flex-1 duration-200">
          <p className="font-semibold">{box.title}</p>
          {box.detail && <p className="text-sm text-muted-foreground">{box.detail}</p>}
        </div>
        {tag && <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">{tag}</span>}
      </div>
      {box.step !== undefined && (
        <div className="space-y-1.5">
          <div className="flex gap-1.5">
            {STEPS.map((name, index) => (
              <Segment
                key={name}
                fill={index < box.step! ? 1 : index === box.step ? (box.progress ?? (problem ? 1 : 0)) : 0}
                running={index === box.step && box.tone === 'busy'}
                problem={problem && index === box.step}
              />
            ))}
          </div>
          <div className="flex gap-1.5 text-xs">
            {STEPS.map((name, index) => (
              <span key={name} className={cn('flex-1', index === box.step ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                {name}
              </span>
            ))}
          </div>
        </div>
      )}
      {box.message && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{box.message}</p>}
      {release && <p className="truncate text-xs text-muted-foreground">{release}</p>}
      {box.action && box.actionLabel && onAction && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={problem ? 'default' : 'secondary'} disabled={actionBusy} onClick={() => onAction(box.action!)}>
            {box.actionLabel}
          </Button>
          {box.secondary && (
            <Button size="sm" variant="secondary" onClick={() => onAction(box.secondary!)}>
              {box.secondaryLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
