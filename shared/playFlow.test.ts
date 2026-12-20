import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { defaultProfile, nextEpisodeToPrepare, playBox, profileInfo, type BoxInput, type ProfileInfo } from './playFlow.ts'

// The quality profiles of a typical Radarr, as /qualityprofile reports their allowed resolutions.
const PROFILES: ProfileInfo[] = [
  { id: 1, name: 'Any', resolutions: [0, 480, 576, 720, 1080, 2160] },
  { id: 3, name: 'HD-720p', resolutions: [720] },
  { id: 4, name: 'HD-1080p', resolutions: [1080] },
  { id: 5, name: 'Ultra-HD', resolutions: [2160] },
  { id: 6, name: 'HD - 720p/1080p', resolutions: [720, 1080] },
]

describe('defaultProfile', () => {
  it('takes the profile made for the screen when nothing is set', () => {
    assert.equal(defaultProfile(PROFILES, 'uhd')?.name, 'Ultra-HD')
    assert.equal(defaultProfile(PROFILES, 'hd')?.name, 'HD-1080p')
  })

  it('prefers the last used profile among the ones that fit the screen', () => {
    const profiles = [...PROFILES, { id: 9, name: 'HD-1080p Deutsch', resolutions: [1080] }]
    assert.equal(defaultProfile(profiles, 'hd', {}, { lastUsed: 9 })?.id, 9)
    assert.equal(defaultProfile(profiles, 'hd', {}, { lastUsed: 5 })?.id, 4)
  })

  it('falls back to the best profile below the screen', () => {
    assert.equal(
      defaultProfile(
        PROFILES.filter((p) => p.id !== 5),
        'uhd',
      )?.name,
      'HD-1080p',
    )
  })

  it('uses the profile set in the settings for the screen class', () => {
    assert.equal(defaultProfile(PROFILES, 'uhd', { uhd: 6 })?.id, 6)
    assert.equal(defaultProfile(PROFILES, 'hd', { uhd: 6 })?.id, 4)
  })

  it('ignores a set profile that no longer exists', () => {
    assert.equal(defaultProfile(PROFILES, 'uhd', { uhd: 42 })?.id, 5)
  })

  it('applies the long film rule only when the user set it and the film is long enough', () => {
    const defaults = { long: { minutes: 150, profileId: 4 } }
    assert.equal(defaultProfile(PROFILES, 'uhd', defaults, { runtimeMinutes: 166 })?.id, 4)
    assert.equal(defaultProfile(PROFILES, 'uhd', defaults, { runtimeMinutes: 120 })?.id, 5)
    assert.equal(defaultProfile(PROFILES, 'uhd', defaults)?.id, 5)
    assert.equal(defaultProfile(PROFILES, 'uhd', {}, { runtimeMinutes: 300 })?.id, 5)
  })
})

const base: BoxInput = { kind: 'radarr', phase: 'none', onDemand: true, profileName: 'Ultra-HD', now: 1_000_000 }

describe('playBox', () => {
  it('walks through search, preparing and Jellyfin for On Demand', () => {
    assert.deepEqual(pick(playBox({ ...base, phase: 'searching' })), { step: 0, tone: 'busy', title: 'Wird gesucht' })
    const preparing = playBox({ ...base, phase: 'downloading', progress: 0.42 })
    assert.deepEqual(pick(preparing), { step: 1, tone: 'busy', title: 'Wird bereitgestellt' })
    assert.equal(preparing.progress, 0.42)
    assert.match(preparing.detail ?? '', /Der On Demand Dienst prüft die Datei · 42 %/)
    assert.deepEqual(pick(playBox({ ...base, phase: 'importing' })), { step: 2, tone: 'busy', title: 'Wird in Jellyfin aufgenommen' })
    assert.deepEqual(pick(playBox({ ...base, phase: 'downloaded', fileAddedAt: base.now - 10_000 })), {
      step: 2,
      tone: 'busy',
      title: 'Wird in Jellyfin aufgenommen',
    })
    assert.deepEqual(pick(playBox({ ...base, phase: 'downloaded', inJellyfin: true })), { step: 3, tone: 'ready', title: 'Bereit' })
  })

  it('never speaks of downloading for On Demand, but keeps it for Download', () => {
    for (const phase of ['queued', 'downloading', 'extracting', 'pending', 'importing', 'downloaded'] as const) {
      const box = playBox({ ...base, phase, progress: 0.5 })
      assert.doesNotMatch(`${box.title} ${box.detail ?? ''}`, /lädt|download|geladen/i, phase)
    }
    const download = playBox({ ...base, onDemand: false, phase: 'downloading', progress: 0.42, label: 'Lädt 42 %', detail: 'noch 12 Min.' })
    assert.equal(download.title, 'Lädt 42 %')
    assert.equal(download.detail, 'noch 12 Min.')
    assert.equal(download.step, 1)
  })

  it('tells that a broken version is replaced while Radarr searches again', () => {
    const box = playBox({ ...base, phase: 'searching', failedAttempts: 1, lastFailure: 'Not on your server(s)' })
    assert.equal(box.title, 'Version war defekt, nächste wird probiert')
    assert.equal(box.tone, 'busy')
    assert.equal(box.action, 'pickVersion')
  })

  it('offers a lower quality or an own pick when nothing was found', () => {
    const box = playBox({ ...base, phase: 'missing', requested: true, lowerProfileName: 'HD-1080p' })
    assert.equal(box.title, 'Keine Version in Ultra-HD gefunden')
    assert.equal(box.tone, 'problem')
    assert.equal(box.action, 'lowerQuality')
    assert.equal(box.actionLabel, 'In HD-1080p abspielen')
    assert.equal(playBox({ ...base, phase: 'missing', requested: true }).action, 'pickVersion')
  })

  it('shows Radarr’s message when the import is blocked', () => {
    const box = playBox({ ...base, phase: 'warning', reason: 'importBlocked', detail: 'Not an upgrade for existing movie file' })
    assert.equal(box.title, 'Radarr kann die Datei nicht übernehmen')
    assert.equal(box.message, 'Not an upgrade for existing movie file')
    assert.equal(box.action, 'otherVersion')
    assert.equal(box.step, 1)
  })

  it('offers Download when the On Demand client does not answer', () => {
    const box = playBox({ ...base, phase: 'warning', reason: 'clientUnavailable' })
    assert.equal(box.title, 'Der On Demand Dienst antwortet nicht')
    assert.equal(box.action, 'download')
    assert.equal(playBox({ ...base, onDemand: false, phase: 'warning', reason: 'clientUnavailable' }).action, 'otherVersion')
  })

  it('asks for a Jellyfin refresh when the file is there for two minutes but Jellyfin has nothing', () => {
    const box = playBox({ ...base, phase: 'downloaded', fileAddedAt: base.now - 121_000 })
    assert.equal(box.title, 'Jellyfin hat den Film noch nicht')
    assert.equal(box.action, 'refreshJellyfin')
    assert.equal(playBox({ ...base, kind: 'sonarr', phase: 'downloaded', fileAddedAt: 0 }).title, 'Jellyfin hat die Folge noch nicht')
  })

  it('tells users without admin rights who can refresh Jellyfin, without a button they cannot use', () => {
    const box = playBox({ ...base, phase: 'downloaded', fileAddedAt: 0, canRefreshJellyfin: false })
    assert.equal(box.action, undefined)
    assert.equal(box.detail, 'Ein Jellyfin-Admin kann die Bibliothek aktualisieren')
  })

  it('says when an unreleased title comes', () => {
    const box = playBox({ ...base, phase: 'unreleased', detail: 'Radarr lädt, sobald er erscheint' })
    assert.equal(box.title, 'Noch nicht erschienen')
    assert.equal(box.tone, 'info')
    assert.equal(box.step, undefined)
  })

  it('reports a failed version without retry as a problem with its own pick', () => {
    const box = playBox({ ...base, phase: 'failed', detail: 'Not on your server(s)' })
    assert.equal(box.tone, 'problem')
    assert.equal(box.message, 'Not on your server(s)')
    assert.equal(box.action, 'otherVersion')
  })
})

describe('playBox after a long wait', () => {
  const waiting = { ...base, requested: true, phase: 'searching' as const }
  it('asks to load instead once On Demand takes longer than 90 s', () => {
    const box = playBox({ ...waiting, waitingSince: base.now - 91_000 })
    assert.deepEqual([box.title, box.action, box.secondary], ['Das dauert gerade länger', 'download', 'wait'])
  })
  it('stays quiet before, for downloads and once the file is in Jellyfin', () => {
    assert.equal(playBox({ ...waiting, waitingSince: base.now - 30_000 }).title, 'Wird gesucht')
    assert.equal(playBox({ ...waiting, onDemand: false, waitingSince: 0 }).title, 'Wird gesucht')
    assert.equal(playBox({ ...waiting, phase: 'importing', waitingSince: 0 }).title, 'Wird in Jellyfin aufgenommen')
  })
})

const pick = ({ step, tone, title }: ReturnType<typeof playBox>) => ({ step, tone, title })

describe('nextEpisodeToPrepare', () => {
  const day = 86_400_000
  const now = Date.parse('2026-12-18T12:00:00Z')
  const aired = new Date(now - day).toISOString()
  const episodes = [
    { id: 11, seasonNumber: 1, episodeNumber: 1, hasFile: true, airDateUtc: aired },
    { id: 12, seasonNumber: 1, episodeNumber: 2, hasFile: false, airDateUtc: aired },
    { id: 13, seasonNumber: 1, episodeNumber: 3, hasFile: false, airDateUtc: new Date(now + day).toISOString() },
    { id: 21, seasonNumber: 2, episodeNumber: 1, hasFile: false, airDateUtc: aired },
    { id: 1, seasonNumber: 0, episodeNumber: 1, hasFile: false, airDateUtc: aired },
  ]

  it('picks the next aired episode without a file', () => {
    assert.equal(nextEpisodeToPrepare(episodes, { season: 1, episode: 1 }, now)?.id, 12)
  })

  it('does nothing when the next episode has not aired or is already there', () => {
    assert.equal(nextEpisodeToPrepare(episodes, { season: 1, episode: 2 }, now), undefined)
    assert.equal(nextEpisodeToPrepare(episodes, { season: 0, episode: 9 }, now), undefined)
  })

  it('goes on with the first episode of the next season after the last one', () => {
    const season1 = episodes.filter((e) => e.id !== 13)
    assert.equal(nextEpisodeToPrepare(season1, { season: 1, episode: 2 }, now)?.id, 21)
  })
})

describe('profileInfo', () => {
  it('collects the allowed resolutions, also inside quality groups', () => {
    const raw = {
      id: 6,
      name: 'HD - 720p/1080p',
      items: [
        { quality: { id: 1, name: 'SDTV', resolution: 480 }, items: [], allowed: false },
        {
          id: 1001,
          name: 'WEB 1080p',
          allowed: true,
          items: [
            { quality: { id: 3, name: 'WEBDL-1080p', resolution: 1080 }, items: [], allowed: true },
            { quality: { id: 15, name: 'WEBRip-1080p', resolution: 1080 }, items: [], allowed: true },
          ],
        },
        { quality: { id: 6, name: 'Bluray-720p', resolution: 720 }, items: [], allowed: true },
      ],
    }
    assert.deepEqual(profileInfo(raw), { id: 6, name: 'HD - 720p/1080p', resolutions: [720, 1080] })
  })
})
