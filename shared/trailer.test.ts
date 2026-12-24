import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { pickTrailer, youtubeId, youtubeUrl, type RawVideo } from './trailer.ts'

const video = (key: string, extra: Partial<RawVideo> = {}): RawVideo => ({ key, site: 'YouTube', type: 'Trailer', ...extra })

describe('pickTrailer', () => {
  it('prefers the language, then English, then official ones', () => {
    const en = video('en', { iso_639_1: 'en', official: true })
    const de = video('de', { iso_639_1: 'de' })
    const deOfficial = video('de2', { iso_639_1: 'de', official: true })
    assert.equal(pickTrailer([en, de, deOfficial], 'de'), youtubeUrl('de2'))
    assert.equal(pickTrailer([de, en], 'fr'), youtubeUrl('en'))
  })

  it('skips teasers and other sites', () => {
    assert.equal(pickTrailer([video('a', { type: 'Teaser' }), video('b', { site: 'Vimeo' })]), undefined)
    assert.equal(pickTrailer(undefined), undefined)
  })
})

describe('youtubeId', () => {
  it('reads the usual addresses', () => {
    for (const url of ['https://www.youtube.com/watch?v=abcdefghi-1', 'https://youtu.be/abcdefghi-1?t=3', 'https://www.youtube.com/embed/abcdefghi-1']) {
      assert.equal(youtubeId(url), 'abcdefghi-1')
    }
    assert.equal(youtubeId('https://vimeo.com/12345'), undefined)
  })
})
