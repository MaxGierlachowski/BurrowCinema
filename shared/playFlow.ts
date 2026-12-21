/**
 * The "Abspielen" flow for titles that are not in Jellyfin yet: which quality profile a single press uses, and what
 * the status box on the detail page shows at each step. Pure functions (no requests), so they are unit tested.
 */
import type { ArrKind } from './arr'
import type { ArrPhase } from './arrStatus'
import { t } from './i18n.ts'

/** What the screen can show: 4K or Full HD and below. */
export type ScreenClass = 'uhd' | 'hd'

/** A Radarr/Sonarr quality profile with the resolutions it allows (0 = unknown source). */
export type ProfileInfo = { id: number; name: string; resolutions: number[] }

/** A quality profile as Radarr/Sonarr send it: qualities, or groups of qualities, each allowed or not. */
export type RawProfile = { id: number; name: string; items: RawProfileItem[] }
type RawProfileItem = { quality?: { resolution: number }; items?: RawProfileItem[]; allowed: boolean }

/** The profile with the resolutions it allows, low to high. */
export function profileInfo({ id, name, items }: RawProfile): ProfileInfo {
  const allowed = (list: RawProfileItem[], parentAllowed = false): number[] =>
    list.flatMap((item) => {
      const on = item.allowed || parentAllowed
      return [...(item.quality && on ? [item.quality.resolution] : []), ...allowed(item.items ?? [], on)]
    })
  return { id, name, resolutions: [...new Set(allowed(items))].sort((a, b) => a - b) }
}

/** The user's own defaults per Radarr/Sonarr; unset entries are chosen automatically. */
export type KindDefaults = {
  uhd?: number
  hd?: number
  /** Films from this length on use another profile. Off until the user sets it. */
  long?: { minutes: number; profileId: number }
}

/** The "Abspielen" settings of a user (they follow the Jellyfin user to every device). */
export type PlayDefaults = {
  radarr?: KindDefaults
  sonarr?: KindDefaults
  /** Load instead of streaming on demand. */
  download?: boolean
  /** Open the player as soon as the title can play, while its page is still open. */
  autoStart?: boolean
  /** Show "Andere Wahl" before every request instead of using the defaults. */
  askFirst?: boolean
  /** Prepare the next episode On Demand while one plays. */
  prepareNext?: boolean
}

/** The settings with their defaults filled in. */
export const resolvePlayDefaults = (settings: PlayDefaults = {}) => ({
  ...settings,
  download: settings.download ?? false,
  autoStart: settings.autoStart ?? true,
  askFirst: settings.askFirst ?? false,
  prepareNext: settings.prepareNext ?? true,
})

const TARGET: Record<ScreenClass, number> = { uhd: 2160, hd: 1080 }

const highest = (profile: ProfileInfo) => Math.max(...profile.resolutions)

/**
 * The profile a press on Abspielen uses: the long film rule, then the profile set for the screen class, then the
 * profile made for the screen (only its resolution allowed, the last used one first, else the lowest id), else the
 * best profile below the screen.
 */
export function defaultProfile(
  profiles: ProfileInfo[],
  screen: ScreenClass,
  defaults: KindDefaults = {},
  context: { runtimeMinutes?: number; lastUsed?: number } = {},
): ProfileInfo | undefined {
  const byId = (id?: number) => (id === undefined ? undefined : profiles.find((p) => p.id === id))
  const { long } = defaults
  if (long && context.runtimeMinutes !== undefined && context.runtimeMinutes >= long.minutes) {
    const profile = byId(long.profileId)
    if (profile) return profile
  }
  const chosen = byId(defaults[screen])
  if (chosen) return chosen

  // Profiles that allow a single resolution first: mixed ones like "Any" take the first release they find.
  const exact = profiles.filter((p) => p.resolutions.every((r) => r === highest(p)))
  const candidates = closest(exact.length ? exact : profiles, TARGET[screen]).sort((a, b) => a.id - b.id)
  return candidates.find((p) => p.id === context.lastUsed) ?? candidates[0]
}

/** The profiles whose top resolution is the target, else the best below it. */
function closest(profiles: ProfileInfo[], target: number) {
  const fitting = profiles.filter((p) => highest(p) <= target)
  const best = Math.max(...fitting.map(highest))
  return fitting.filter((p) => highest(p) === best)
}

/** The next profile down from the given one (for "In HD-1080p abspielen" when nothing was found). */
export function lowerProfile(profiles: ProfileInfo[], current: ProfileInfo) {
  return defaultProfile(
    profiles.filter((p) => highest(p) < highest(current)),
    'hd',
  )
}

/** Why a queue entry has a problem, when Radarr/Sonarr tell it. */
export type ProblemReason = 'clientUnavailable' | 'importBlocked'

export type BoxInput = {
  kind: ArrKind
  phase: ArrPhase
  /** Streamed when played (no "download" tag), instead of loaded. */
  onDemand: boolean
  profileName?: string
  /** Label and detail from the Radarr/Sonarr status (kept for Download, used as message for problems). */
  label?: string
  detail?: string
  progress?: number
  reason?: ProblemReason
  /** Versions that failed and were replaced by Radarr/Sonarr since the request. */
  failedAttempts?: number
  lastFailure?: string
  /** This press requested the title, so "missing" means nothing was found. */
  requested?: boolean
  lowerProfileName?: string
  /** When Radarr/Sonarr imported the file (ms). */
  fileAddedAt?: number
  /** Since when the user waits (the press, or Weiter warten), for the question after SLOW_MS. */
  waitingSince?: number
  inJellyfin?: boolean
  /** Only Jellyfin admins may start a library scan; unknown counts as allowed. */
  canRefreshJellyfin?: boolean
  now: number
}

export type BoxAction = 'pickVersion' | 'otherVersion' | 'lowerQuality' | 'download' | 'refreshJellyfin' | 'wait'

export type PlayBox = {
  /** 0 search, 1 provide, 2 Jellyfin, 3 ready; undefined: no steps (for example not released). */
  step?: 0 | 1 | 2 | 3
  tone: 'busy' | 'problem' | 'ready' | 'info'
  title: string
  detail?: string
  /** 0..1 within the current step. */
  progress?: number
  /** Radarr's or Sonarr's own words for a problem. */
  message?: string
  action?: BoxAction
  actionLabel?: string
  /** A second, quieter choice next to the action ("Weiter warten"). */
  secondary?: BoxAction
  secondaryLabel?: string
}

/** How long Jellyfin may take after the import before the box offers a library refresh. */
export const JELLYFIN_GRACE_MS = 2 * 60_000

/** How long On Demand may search or provide before the box offers to load the title instead. */
export const SLOW_MS = 90_000

const ACTION_LABEL: Record<BoxAction, string> = {
  pickVersion: t('Version selbst wählen'),
  otherVersion: t('Andere Version'),
  lowerQuality: t('Niedrigere Qualität'),
  download: t('Stattdessen herunterladen'),
  refreshJellyfin: t('Jellyfin-Bibliothek aktualisieren'),
  wait: t('Weiter warten'),
}

const withAction = (box: PlayBox, action: BoxAction, label = ACTION_LABEL[action]): PlayBox => ({ ...box, action, actionLabel: label })

const percent = (progress?: number) => (progress === undefined ? undefined : `${Math.floor(progress * 100)} %`)

/**
 * What the status box shows for the current Radarr/Sonarr state of the title. On Demand that still searches or
 * provides after SLOW_MS asks whether to load the title instead (the user decides, nothing switches by itself).
 */
export function playBox(input: BoxInput): PlayBox {
  const box = stateBox(input)
  const slow = input.waitingSince !== undefined && input.now - input.waitingSince >= SLOW_MS
  if (!input.requested || !input.onDemand || !slow || box.tone !== 'busy' || (box.step ?? 0) > 1) return box
  return {
    ...box,
    tone: 'problem',
    title: t('Das dauert gerade länger'),
    detail: t('Ganz laden dauert länger, danach läuft es ohne Wartezeit'),
    action: 'download',
    actionLabel: t('Stattdessen laden'),
    secondary: 'wait',
    secondaryLabel: ACTION_LABEL.wait,
  }
}

function stateBox(input: BoxInput): PlayBox {
  const { kind, phase, onDemand } = input
  const what = kind === 'radarr' ? t('den Film') : t('die Folge')
  const service = kind === 'radarr' ? 'Radarr' : 'Sonarr'

  if (input.inJellyfin) return { step: 3, tone: 'ready', title: t('Bereit') }

  switch (phase) {
    case 'searching':
      return input.failedAttempts
        ? withAction(
            { step: 0, tone: 'busy', title: t('Version war defekt, nächste wird probiert'), detail: describeFailure(input) },
            'pickVersion',
          )
        : { step: 0, tone: 'busy', title: t('Wird gesucht'), detail: t`${service} fragt die Indexer` }
    case 'queued':
    case 'paused':
    case 'downloading':
    case 'extracting':
      if (!onDemand) return { step: 1, tone: 'busy', title: input.label ?? t('Lädt'), detail: input.detail, progress: input.progress }
      return {
        step: 1,
        tone: 'busy',
        title: t('Wird bereitgestellt'),
        detail: [t('Der On Demand Dienst prüft die Datei'), percent(input.progress)].filter(Boolean).join(' · '),
        progress: input.progress,
      }
    case 'pending':
    case 'importing':
      return onDemand
        ? { step: 2, tone: 'busy', title: t('Wird in Jellyfin aufgenommen'), detail: t`${service} übernimmt die Datei` }
        : { step: 2, tone: 'busy', title: input.label ?? t('Wird importiert'), detail: input.detail }
    case 'downloaded':
    case 'partial':
      if (input.fileAddedAt !== undefined && input.now - input.fileAddedAt > JELLYFIN_GRACE_MS) {
        if (input.canRefreshJellyfin === false) {
          return {
            step: 2,
            tone: 'problem',
            title: t`Jellyfin hat ${what} noch nicht`,
            detail: t('Ein Jellyfin-Admin kann die Bibliothek aktualisieren'),
          }
        }
        return withAction(
          {
            step: 2,
            tone: 'problem',
            title: t`Jellyfin hat ${what} noch nicht`,
            detail: t`${service} hat die Datei, die Bibliothek prüfen?`,
          },
          'refreshJellyfin',
        )
      }
      return { step: 2, tone: 'busy', title: t('Wird in Jellyfin aufgenommen'), detail: t('Jellyfin sieht die Datei gleich') }
    case 'warning':
      if (input.reason === 'clientUnavailable') {
        const box: PlayBox = {
          step: 1,
          tone: 'problem',
          title: onDemand ? t('Der On Demand Dienst antwortet nicht') : t('Der Download-Client antwortet nicht'),
          detail: t`${service} versucht es weiter`,
        }
        return onDemand ? withAction(box, 'download') : withAction(box, 'otherVersion')
      }
      if (input.reason === 'importBlocked') {
        return withAction(
          { step: 1, tone: 'problem', title: t`${service} kann die Datei nicht übernehmen`, message: input.detail },
          'otherVersion',
        )
      }
      return withAction({ step: 1, tone: 'problem', title: t('Problem mit dieser Version'), message: input.detail }, 'otherVersion')
    case 'failed':
      return withAction({ step: 1, tone: 'problem', title: t('Version war defekt'), message: input.detail }, 'otherVersion')
    case 'missing':
    case 'none':
      if (!input.requested) return { step: 0, tone: 'busy', title: t('Wird angefragt') }
      if (input.lowerProfileName) {
        return withAction(
          { step: 0, tone: 'problem', title: notFound(input), detail: t`${service} sucht regelmäßig weiter` },
          'lowerQuality',
          t`In ${input.lowerProfileName} abspielen`,
        )
      }
      return withAction({ step: 0, tone: 'problem', title: notFound(input), detail: t`${service} sucht regelmäßig weiter` }, 'pickVersion')
    case 'unreleased':
      return { tone: 'info', title: t('Noch nicht erschienen'), detail: input.detail }
    case 'unmonitored':
      return withAction({ step: 0, tone: 'problem', title: t('Nicht überwacht'), detail: input.detail }, 'pickVersion')
  }
}

const notFound = (input: BoxInput) => (input.profileName ? t`Keine Version in ${input.profileName} gefunden` : t('Keine Version gefunden'))

function describeFailure({ failedAttempts = 0, lastFailure }: BoxInput) {
  const attempt = t`Versuch ${failedAttempts + 1}`
  return lastFailure ? `${attempt} · ${lastFailure}` : attempt
}

export type SonarrEpisodeInfo = { id: number; seasonNumber: number; episodeNumber: number; hasFile: boolean; airDateUtc?: string }

/**
 * The episode after the current one, to prepare On Demand while the current one plays: the next one of the season,
 * else the first of the next season. Nothing when it is there already, has not aired or is a special.
 */
export function nextEpisodeToPrepare(episodes: SonarrEpisodeInfo[], current: { season: number; episode: number }, now: number) {
  if (current.season < 1) return undefined
  const order = (e: SonarrEpisodeInfo) => e.seasonNumber * 10_000 + e.episodeNumber
  const position = current.season * 10_000 + current.episode
  const next = episodes.filter((e) => e.seasonNumber > 0 && order(e) > position).sort((a, b) => order(a) - order(b))[0]
  if (!next || next.hasFile) return undefined
  const aired = next.airDateUtc !== undefined && Date.parse(next.airDateUtc) <= now
  return aired ? next : undefined
}
