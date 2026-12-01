/** December: the rabbit wears a Santa hat and a sleigh crosses the screen now and then. */
export const isChristmasSeason = (date = new Date()) => date.getMonth() === 11

/** The hat drawn over the burrow mark (24 × 24 view box), shared by app and web. */
export const SANTA_HAT = {
  cap: 'M8.4 6.4C8.6 3 10.6 1 13 1.2c2.2.2 3.6 2 4.6 4.4l1.6 3.4l-2.4-1.2l-1.2-1.8Z',
  band: { x: 7.6, y: 5.6, width: 9, height: 2.4, rx: 1.2, rotate: 'rotate(-6 12 6.8)' },
  pompom: { cx: 19.4, cy: 9.2, r: 1.4 },
  red: '#e0414f',
  white: '#f6f1e9',
}
