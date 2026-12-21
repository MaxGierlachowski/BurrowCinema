import { t } from './i18n'
// Made-up library of the demo mode (demo.ts). Artwork and clips are generated from it by
// .github/scripts/make-demo-media.mjs into public/demo/, served by GitHub Pages.
// `art`: hue of the sky, motif of the scene; stars and a moon make it a night scene.

export type DemoArt = { hue: number; motif: 'mountains' | 'sea' | 'forest' | 'city' | 'desert'; night?: boolean }

export type DemoTitle = {
  id: string
  name: string
  year: number
  genres: string[]
  rating: number
  overview: string
  tagline: string
  cast: string[]
  art: DemoArt
}

export type DemoSeries = DemoTitle & { seasons: string[][] }

export const demoMovies: DemoTitle[] = [
  {
    id: 'dm1', name: 'Fuchsbau', year: 2024, genres: [t('Thriller'), t('Krimi')], rating: 7.8,
    overview: t('Eine Kommissarin kehrt in ihr Heimatdorf zurück, wo jeder ein Geheimnis hütet und der Wald mehr weiß als die Menschen.'),
    tagline: t('Jeder Bau hat einen zweiten Ausgang.'), cast: ['Lena Hartmann', 'Jonas Weber', 'Mira Okafor'],
    art: { hue: 22, motif: 'forest', night: true },
  },
  {
    id: 'dm2', name: 'Sternenstaub', year: 2023, genres: ['Science Fiction', t('Abenteuer')], rating: 8.1,
    overview: t('Zwei Geschwister finden in der Scheune ihres Großvaters ein Funkgerät, das Nachrichten aus der Zukunft empfängt.'),
    tagline: t('Manche Signale kommen von sehr weit her.'), cast: ['Tom Lindqvist', 'Paula Brandt', 'Jonas Weber'],
    art: { hue: 250, motif: 'desert', night: true },
  },
  {
    id: 'dm3', name: 'Die Leuchtturmwärterin', year: 2022, genres: ['Drama'], rating: 7.4,
    overview: t('Auf einer kleinen Nordseeinsel hält eine alte Frau seit vierzig Jahren das Licht am Brennen. Dann kommt der Brief vom Amt.'),
    tagline: t('Ein Licht für die, die heimkehren.'), cast: ['Mira Okafor', 'Hanne Vogt'],
    art: { hue: 190, motif: 'sea' },
  },
  {
    id: 'dm4', name: 'Nachtfalter', year: 2021, genres: ['Mystery', t('Thriller')], rating: 6.9,
    overview: t('Ein Taxifahrer nimmt jede Nacht denselben Fahrgast mit, der nie sagt, wohin er will.'),
    tagline: t('Die Stadt schläft nie. Er auch nicht.'), cast: ['Jonas Weber', 'Lena Hartmann'],
    art: { hue: 300, motif: 'city', night: true },
  },
  {
    id: 'dm5', name: 'Kurs Nord', year: 2020, genres: [t('Abenteuer'), 'Drama'], rating: 7.6,
    overview: t('Drei Freunde segeln ein altes Boot von Kiel bis zum Polarkreis und merken unterwegs, wovor sie eigentlich weglaufen.'),
    tagline: t('Der Wind fragt nicht nach Plänen.'), cast: ['Tom Lindqvist', 'Paula Brandt', 'Emil Sander'],
    art: { hue: 205, motif: 'mountains' },
  },
  {
    id: 'dm6', name: 'Ein Sommer am See', year: 2024, genres: [t('Komödie'), 'Drama'], rating: 7.2,
    overview: t('Eine Großfamilie, ein Ferienhaus, ein Badesteg und viel zu viele Meinungen über alles.'),
    tagline: t('Sechs Wochen. Ein Bad. Keine Ausreden.'), cast: ['Hanne Vogt', 'Emil Sander', 'Paula Brandt'],
    art: { hue: 35, motif: 'sea' },
  },
  {
    id: 'dm7', name: 'Funkstille', year: 2019, genres: ['Science Fiction', t('Thriller')], rating: 7.0,
    overview: t('Als alle Sender gleichzeitig verstummen, ist eine Funkerin in der Wüste die Einzige, die noch etwas hört.'),
    tagline: t('Hörst du das auch?'), cast: ['Lena Hartmann', 'Tom Lindqvist'],
    art: { hue: 10, motif: 'desert' },
  },
  {
    id: 'dm8', name: 'Der letzte Zug', year: 2018, genres: ['Drama'], rating: 7.9,
    overview: t('Ein Lokführer fährt seine letzte Schicht durch die Berge und hat dabei einen ungewöhnlichen Fahrgast.'),
    tagline: t('Endstation ist nur ein Wort.'), cast: ['Emil Sander', 'Mira Okafor'],
    art: { hue: 45, motif: 'mountains', night: true },
  },
]

export const demoSeries: DemoSeries[] = [
  {
    id: 'ds1', name: 'Kaninchenbau', year: 2023, genres: ['Mystery', 'Drama'], rating: 8.3,
    overview: t('Unter einer Kleinstadt liegt ein Netz aus Tunneln, und wer einmal hinabsteigt, kommt verändert zurück.'),
    tagline: t('Wie tief willst du gehen?'), cast: ['Paula Brandt', 'Jonas Weber', 'Hanne Vogt'],
    art: { hue: 140, motif: 'forest' },
    seasons: [
      [t('Der Eingang'), t('Erde und Wurzeln'), t('Licht am Ende'), t('Zurück nach oben')],
      [t('Neue Gänge'), t('Die Karte'), t('Tiefer')],
    ],
  },
  {
    id: 'ds2', name: 'Hafenlichter', year: 2022, genres: ['Drama', t('Krimi')], rating: 7.7,
    overview: t('Eine Hafenmeisterin, ein verschwundener Frachter und eine Stadt, die lieber wegsieht.'),
    tagline: t('Im Hafen ist nichts, wie es scheint.'), cast: ['Mira Okafor', 'Emil Sander'],
    art: { hue: 215, motif: 'city', night: true },
    seasons: [[t('Ankunft'), t('Ladung'), t('Ebbe')]],
  },
]

/** Length of every demo clip in seconds. */
export const DEMO_CLIP_SECONDS = 60
