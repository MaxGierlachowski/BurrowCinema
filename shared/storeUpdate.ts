/** Which updates the store versions of the app offer and when they ask. The app part is app/src/lib/storeUpdate.ts. */

const PLAY_STORE = 'com.android.vending'
const DAY = 24 * 60 * 60 * 1000

/** What the native module (app/modules/store-update) knows about this copy. */
export type InstallFacts = {
  /** Android: package that installed the app. */
  installer?: string | null
  /** Apple: StoreKit environment, "Production", "Sandbox" (TestFlight) or "Xcode". */
  environment?: string
  /** Apple: simulator, Xcode, ad hoc or enterprise install. */
  development?: boolean
}
export type InstallSource = 'play' | 'testflight' | 'appstore'

/** Where updates of this copy come from, null for GitHub APKs, sideloaded and development builds. */
export function installSource(os: string, facts: InstallFacts, playBuild: boolean): InstallSource | null {
  if (os === 'android') return playBuild && facts.installer === PLAY_STORE ? 'play' : null
  if (os !== 'ios' || facts.development) return null
  if (facts.environment === 'Sandbox') return 'testflight'
  return facts.environment === 'Production' ? 'appstore' : null
}

/** Compares dotted numbers ("1.10" is newer than "1.9"); anything else is never newer. */
export function isNewer(candidate: string | undefined, installed: string): boolean {
  const parts = (version = '') => (/^\d+(\.\d+)*$/.test(version) ? version.split('.').map(Number) : null)
  const [a, b] = [parts(candidate), parts(installed)]
  if (!a || !b) return false
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0)
    if (difference) return difference > 0
  }
  return false
}

/** The last version the app asked about, and when. */
export type Asked = { version: string; at: number } | null

/** After "Später" the same version rests for a day; a newer one may ask at once. */
export function mayAsk(asked: Asked, version: string, now: number): boolean {
  if (asked?.version !== version) return true
  // A clock set back must not silence it for longer.
  return now < asked.at || now - asked.at >= DAY
}

/** updates.json next to the website, written by .github/scripts/store/updates.mjs. */
export type PublishedBuilds = {
  /** App Store id. */
  appId?: string
  testflight?: { ios?: string; tvos?: string }
  /** Version code on Google Play, for Android TV. */
  play?: string
}

/** The newest TestFlight build when it is newer than the installed one. iPhone and Apple TV count on their own. */
export function testFlightUpdate(published: PublishedBuilds, installedBuild: string, tv: boolean) {
  const build = published.testflight?.[tv ? 'tvos' : 'ios']
  if (!build || !isNewer(build, installedBuild) || !/^\d+$/.test(published.appId ?? '')) return null
  return { build, appId: published.appId! }
}

/** Answer of https://itunes.apple.com/lookup; no results while the app is not published. */
export type StoreLookup = { results?: { version?: string; trackId?: number; minimumOsVersion?: string }[] }

/** The App Store version when it is newer and runs on this system. */
export function appStoreUpdate(lookup: StoreLookup, installedVersion: string, osVersion: string) {
  const app = lookup.results?.[0]
  if (!app?.version || !app.trackId || !isNewer(app.version, installedVersion)) return null
  if (isNewer(app.minimumOsVersion, osVersion)) return null
  return { version: app.version, appId: String(app.trackId) }
}
