import { Dices, Info, RotateCw, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Poster } from '@/components/PosterCard'
import { itemLink } from '@shared/folders'
import type { DrawItem } from '@shared/draws'
import { labelRotation, pickIndex, segmentPath, spinRotation, WHEEL_SPIN_MS, wheelColor, wheelLabel } from '@shared/wheel'
import { BurrowMark } from './BurrowMark'

const R = 100

/** Full screen wheel with the selected titles: spins a few turns, eases out and shows the title it landed on. */
export function SpinWheel({ items, onClose }: { items: DrawItem[]; onClose: () => void }) {
  const [rotation, setRotation] = useState(0)
  const [winner, setWinner] = useState<DrawItem>()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const spin = () => {
    const index = pickIndex(items.length)
    setWinner(undefined)
    setRotation((from) => spinRotation(index, items.length, from))
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setWinner(items[index]), WHEEL_SPIN_MS)
  }
  useEffect(() => {
    // A frame later, so the transition runs from the resting wheel.
    const start = setTimeout(spin, 60)
    return () => {
      clearTimeout(start)
      clearTimeout(timer.current)
    }
  }, [])

  return (
    <div role="dialog" aria-label="Glücksrad" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-black/85 p-4 backdrop-blur-sm">
      <Button variant="ghost" size="icon" aria-label="Schließen" onClick={onClose} className="absolute top-[calc(env(safe-area-inset-top)+0.75rem)] right-3">
        <X />
      </Button>
      <div className="relative aspect-square w-[min(86vw,26rem)]">
        <svg
          viewBox={`0 0 ${2 * R} ${2 * R}`}
          className="size-full drop-shadow-2xl"
          style={{ transform: `rotate(${rotation}deg)`, transition: `transform ${WHEEL_SPIN_MS}ms cubic-bezier(0.12, 0.8, 0.1, 1)` }}
        >
          {items.map((item, i) => {
            const color = wheelColor(i, items.length)
            return (
              <g key={item.key}>
                <path d={segmentPath(i, items.length, R)} fill={color.fill} stroke="#110d0a" strokeWidth={1} />
                <text
                  x={R * 1.58}
                  y={R}
                  fill={color.text}
                  fontSize={items.length > 8 ? 7 : 9}
                  fontWeight={600}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  transform={`rotate(${labelRotation(i, items.length)} ${R} ${R})`}
                >
                  {wheelLabel(item.title)}
                </text>
              </g>
            )
          })}
        </svg>
        {/* Hub and pointer stay still while the wheel turns. */}
        <div className="absolute inset-0 m-auto grid size-14 place-items-center rounded-full border-4 border-primary bg-background text-primary">
          <BurrowMark className="size-7" />
        </div>
        <div className="absolute -top-3 left-1/2 size-0 -translate-x-1/2 border-x-[14px] border-t-[24px] border-x-transparent border-t-foreground drop-shadow" />
      </div>

      <div className="flex min-h-40 flex-col items-center gap-3 text-center">
        {winner ? (
          <div className="flex animate-in flex-col items-center gap-3 duration-500 fade-in zoom-in-90">
            <div className="flex items-center gap-4">
              <div className="aspect-[2/3] w-20 overflow-hidden rounded-lg bg-muted ring-2 ring-primary">
                <Poster src={winner.poster} title={winner.title} />
              </div>
              <div className="text-left">
                <p className="text-sm text-primary">Heute schaut ihr</p>
                <p className="text-2xl font-bold tracking-tight">{winner.title}</p>
                {winner.year && <p className="text-sm text-muted-foreground">{winner.year}</p>}
              </div>
            </div>
            <div className="flex gap-2">
              <Button asChild>
                <Link to={itemLink(winner)}>
                  <Info /> Details
                </Link>
              </Button>
              <Button variant="secondary" onClick={spin}>
                <RotateCw /> Nochmal drehen
              </Button>
            </div>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Dices className="size-5 animate-spin" /> Das Rad dreht sich …
          </p>
        )}
      </div>
    </div>
  )
}
