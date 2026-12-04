/**
 * Spinning wheel for the random pick at the end of a draw. Angles are degrees, clockwise from the top, where the
 * pointer sits. Shared by web and app, they only draw it.
 */
export const WHEEL_SPIN_MS = 5200

/** Segment colours, alternating so neighbours stay apart; text colour per segment. */
export const WHEEL_COLORS = [
  { fill: '#f3bd5c', text: '#271a09' },
  { fill: '#2d2620', text: '#f6f1e9' },
  { fill: '#d9963d', text: '#271a09' },
  { fill: '#3d342c', text: '#f6f1e9' },
]

export const wheelColor = (index: number, count: number) =>
  // With an odd count the last segment would touch the first one in the same colour.
  WHEEL_COLORS[count % 2 === 1 && index === count - 1 ? 1 : index % WHEEL_COLORS.length]

export const pickIndex = (count: number) => Math.floor(Math.random() * count)

/** Final rotation that stops the middle of segment `index` under the pointer, after a few full turns from `from`. */
export function spinRotation(index: number, count: number, from = 0, turns = 6) {
  const slice = 360 / count
  const center = index * slice + slice / 2
  return from - (from % 360) + turns * 360 + (360 - center)
}

/** SVG path of segment `index` in a wheel of radius r centred at (r, r). */
export function segmentPath(index: number, count: number, r: number) {
  const point = (share: number) => {
    const angle = share * 2 * Math.PI - Math.PI / 2
    return `${r + r * Math.cos(angle)} ${r + r * Math.sin(angle)}`
  }
  const large = count === 2 ? 1 : 0
  return `M ${r} ${r} L ${point(index / count)} A ${r} ${r} 0 ${large} 1 ${point((index + 1) / count)} Z`
}

/** Rotation of a label lying along the middle of segment `index`, read from the centre outwards. */
export const labelRotation = (index: number, count: number) => ((index + 0.5) * 360) / count - 90

/** Wheel labels are short, the winner shows the full title. */
export const wheelLabel = (title: string) => (title.length > 18 ? `${title.slice(0, 17)}…` : title)

/** The titles with the most likes: the pick starts with them selected. */
export function topGroup<T extends { likes: number }>(rows: T[]) {
  const best = Math.max(0, ...rows.map((r) => r.likes))
  return best > 0 ? rows.filter((r) => r.likes === best) : []
}
