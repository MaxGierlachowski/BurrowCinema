# Burrow Cinema TV design

Design spec for the Android TV app, built from research on Google TV, Apple tvOS, Fire TV guidelines and praised
streaming UIs (Google TV, Apple TV app, Disney+, Prime Video 2024, Netflix 2025, Dribbble TV concepts).
Canvas: a 1080p TV renders 960 × 540 dp. All numbers are dp.

## Principles

1. **Cinematic, not cloud.** Full bleed artwork behind the content, dark warm scrims, one accent colour (amber)
   reserved for focus and the main action. No pure white surfaces.
2. **Focus is the hero.** Exactly one element looks focused. It lifts (scale), gets a ring with air around it and
   never touches or crosses anything else.
3. **Focus stays put, content moves.** Rows slide under a fixed keyline instead of focus wandering to the edges.
4. **Calm motion.** Transform and opacity only, 150 to 300 ms, ease out. Nothing animates layout, blur or shadows.
5. **Fast first frame.** Show the page shell instantly, data is usually already prefetched on focus, secondary
   rows mount after the transition.

## Layout tokens

| Token | Value | Why |
|---|---|---|
| Safe area | 48 left/right, 27 top/bottom for content; backgrounds bleed | Android TV 5 % overscan |
| Sidebar rail | 72 collapsed (icons), 248 expanded over a scrim | Google TV navigation drawer |
| Card gap | 20 | Google cards / tvOS grids |
| Row gap | 32 plus the row title | room for the focus growth |
| Poster | 2:3, 124 wide in rows, grid fills 5 columns | Google 5-up card |
| Landscape card | 16:9, 228 wide | Continue watching, episodes |
| Person | round, 80 wide in rows | cast, people in search |
| Radii | posters 10, landscape 12, panels 16, buttons and chips fully round | |
| Type | hero 34 bold, page title 28, row title 19 semibold, body 15, meta 13, min 12 | Compose TV type scale |

## Focus system

* **Cards**: the artwork scales to 1.08 and a 3 dp cream ring appears 4 dp outside the artwork
  (ring radius = card radius + 4). The title under the card turns bright. 160 ms, bezier(0.2, 0, 0, 1).
* **Buttons and chips**: pill shape. Unfocused translucent dark, focused they invert to cream with dark text and
  scale to 1.05.
* **Sidebar items**: icon plus label pill, focused pill in cream, the active page marked amber.
* **Free space**: every row and grid keeps 16 dp around cards for scale and ring, so nothing gets clipped.
* **Apple TV** follows the system instead: the tvOS sidebar on the left (search with the system keyboard), and cards
  whose artwork floats natively while focused (`FocusFrame artwork`: lift, tilt with the touch surface, Liquid Glass
  highlight, overlays float along; modules/tv-artwork). A card's title that does not fit scrolls while the card is
  focused (`CardTitle`, UILabel marquee). Collages keep scale and ring.

## Scrolling

* react-native-tvos snaps the focused item to a keyline (`snapToAlignment="item"`):
  * horizontal rows keep the focused card at the left safe edge (48) and slide underneath, the next card peeks;
  * vertical pages put the focused row at a fixed offset from the top, so the ring never touches the screen edge;
  * 280 ms ease out scroll animation.
* Every scroll container has extra end padding, so the last row can reach the keyline too.

## Screens

* **Sidebar**: collapsed icon rail. When focus enters it expands over the content with a dark gradient scrim and
  labels fade in; leaving collapses it.
* **Start (immersive list)**: the top 45 % shows the focused title: backdrop (crossfade 400 ms after 200 ms of
  rest), logo or title, meta line, two lines of overview. The hero item has Play and Details buttons. Rows below
  slide up under the hero, the focused row stays right below it.
* **Detail**: full screen backdrop fixed behind a left and bottom scrim. Logo or title, meta, genres, three lines
  of overview, pill buttons with Play focused. Below: seasons, cast, similar titles, each a keyline row. They mount
  after the page appeared.
* **Library**: page title, poster grid with 20 dp gaps, the focused row stays at a third of the screen height.
* **Search**: big search field with a microphone button next to it (voice search), results as rows: library,
  episodes, people, Radarr and Sonarr.
* **Player**: unchanged layout, pill buttons with the shared focus style.

## Motion

| What | How |
|---|---|
| Focus | scale + ring opacity, 160 ms ease out |
| Press | quick dip to 0.96, back with the focus curve |
| Backdrop change | crossfade 400 ms, starts 200 ms after focus rests |
| Hero text | fade and 8 dp rise, 220 ms |
| Sidebar | width and scrim 220 ms, labels fade 160 ms |
| Page enter | native fade, 200 ms |
| Sections | fade in when mounted, staggered 60 ms |

Too heavy for low end TVs and left out: live blur, animated shadows, autoplaying video, parallax.

## Performance

* Detail data and backdrop are prefetched when a card keeps the focus for 400 ms.
* Images are requested at the size they are shown (posters 300 px, backdrops 1280 px).
* Secondary rows (cast, similar) mount after the page transition.
* Focus animations run on the UI thread (Reanimated), focus changes do not re-render lists.
