// Uploads the App Store texts, URLs, categories, review notes and screenshots from store/appstore and
// store/graphics (ios-*, apple-tv) to App Store Connect, for the iPhone and the Apple TV version. It creates an App
// Store version if needed and submits nothing. Apple TV texts that differ are in <locale>/tv_<name>.txt.
// Needs ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY_P8. Run from the repository root: node .github/scripts/store/appstore.mjs
import { createHash, createPrivateKey, sign } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const config = JSON.parse(readFileSync('store/appstore/app.json', 'utf8'))
const locales = readdirSync('store/appstore', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
const text = (locale, name) => {
  const file = `store/appstore/${locale}/${name}.txt`
  return existsSync(file) ? readFileSync(file, 'utf8').trim() : undefined
}

function token() {
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const body = `${b64({ alg: 'ES256', kid: process.env.ASC_KEY_ID, typ: 'JWT' })}.${b64({ iss: process.env.ASC_ISSUER_ID, iat: now, exp: now + 1200, aud: 'appstoreconnect-v1' })}`
  const key = createPrivateKey(process.env.ASC_KEY_P8)
  return `${body}.${sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`
}

const auth = token()
async function api(method, path, body) {
  const res = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`)
  return res.status === 204 ? null : res.json()
}
const data = (type, attributes, relationships, id) => ({ data: { type, id, attributes, relationships } })
const rel = (type, id) => ({ data: { type, id } })
const clean = (attributes) => Object.fromEntries(Object.entries(attributes).filter(([, v]) => v !== undefined))

const app = (await api('GET', `/v1/apps?filter[bundleId]=${config.bundleId}`)).data[0]
console.log(`App ${app.attributes.name}`)

// PLATFORM=TV_OS: only the Apple TV version, the iPhone version and the shared app info stay as they are.
const only = process.env.PLATFORM
if (!only) await appInfo()

async function appInfo() {
  // App info: categories, name, subtitle and privacy policy per language
  const info = (await api('GET', `/v1/apps/${app.id}/appInfos`)).data.find((i) => i.attributes.state !== 'READY_FOR_DISTRIBUTION') ?? (await api('GET', `/v1/apps/${app.id}/appInfos`)).data[0]
  await api('PATCH', `/v1/appInfos/${info.id}`, data('appInfos', undefined, {
    primaryCategory: rel('appCategories', config.primaryCategory),
    secondaryCategory: rel('appCategories', config.secondaryCategory),
  }, info.id))
  const infoLocs = (await api('GET', `/v1/appInfos/${info.id}/appInfoLocalizations`)).data
  for (const locale of locales) {
    const attributes = clean({ name: text(locale, 'name'), subtitle: text(locale, 'subtitle'), privacyPolicyUrl: config.privacyPolicyUrl })
    const existing = infoLocs.find((l) => l.attributes.locale === locale)
    if (existing) await api('PATCH', `/v1/appInfoLocalizations/${existing.id}`, data('appInfoLocalizations', attributes, undefined, existing.id))
    else await api('POST', '/v1/appInfoLocalizations', data('appInfoLocalizations', { locale, ...attributes }, { appInfo: rel('appInfos', info.id) }))
    console.log(`App info ${locale}`)
  }
}

// The iPhone version first: the Apple TV version takes over its review contact and release type.
let iosReview, iosRelease
if (only === 'TV_OS') {
  const ios = (await api('GET', `/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=1`)).data[0]
  iosRelease = ios?.attributes.releaseType
  iosReview = ios && (await api('GET', `/v1/appStoreVersions/${ios.id}/appStoreReviewDetail`).catch(() => null))?.data?.attributes
}
for (const [platform, sets] of Object.entries(config.screenshots)) if (!only || only === platform) await upload(platform, sets)

async function upload(platform, sets) {
  const versionText = (locale, name) => (platform === 'TV_OS' ? text(locale, `tv_${name}`) : undefined) ?? text(locale, name)
  // App Store version in preparation, created or renamed to the version of the repo
  const versions = (await api('GET', `/v1/apps/${app.id}/appStoreVersions?filter[platform]=${platform}&filter[appStoreState]=PREPARE_FOR_SUBMISSION`)).data
  let version = versions[0]
  if (!version) {
    version = (await api('POST', '/v1/appStoreVersions', data('appStoreVersions', { platform, versionString: config.version }, { app: rel('apps', app.id) }))).data
  } else if (version.attributes.versionString !== config.version) {
    await api('PATCH', `/v1/appStoreVersions/${version.id}`, data('appStoreVersions', { versionString: config.version }, undefined, version.id))
  }
  if (config.copyright) await api('PATCH', `/v1/appStoreVersions/${version.id}`, data('appStoreVersions', { copyright: config.copyright }, undefined, version.id))
  console.log(`${platform} version ${config.version}`)
  if (platform === 'IOS') iosRelease = version.attributes.releaseType
  else if (iosRelease && iosRelease !== 'SCHEDULED' && version.attributes.releaseType !== iosRelease) {
    await api('PATCH', `/v1/appStoreVersions/${version.id}`, data('appStoreVersions', { releaseType: iosRelease }, undefined, version.id))
  }

  // Version texts and screenshots per language
  const versionLocs = (await api('GET', `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`)).data
  for (const locale of locales) {
    const attributes = clean({
      description: versionText(locale, 'description'),
      keywords: versionText(locale, 'keywords'),
      promotionalText: versionText(locale, 'promotional_text'),
      whatsNew: versionText(locale, 'release_notes'), // not allowed for the first version, so the file is left out until then
      supportUrl: config.supportUrl,
      marketingUrl: config.marketingUrl,
    })
    let loc = versionLocs.find((l) => l.attributes.locale === locale)
    if (loc) await api('PATCH', `/v1/appStoreVersionLocalizations/${loc.id}`, data('appStoreVersionLocalizations', attributes, undefined, loc.id))
    else loc = (await api('POST', '/v1/appStoreVersionLocalizations', data('appStoreVersionLocalizations', { locale, ...attributes }, { appStoreVersion: rel('appStoreVersions', version.id) }))).data
    console.log(`Texts ${locale}`)
    await screenshots(loc.id, locale, sets)
  }

  const contact = clean(Object.fromEntries(['contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail'].map((k) => [k, iosReview?.[k] ?? undefined])))
  // Notes for App Review; contact details are entered in App Store Connect
  const review = await api('GET', `/v1/appStoreVersions/${version.id}/appStoreReviewDetail`).catch(() => null)
  const reviewAttributes = { ...contact, notes: config.reviewNotes, demoAccountRequired: false }
  // Apple only accepts changes once the review contact (name, phone, email) is filled in by hand, see the open list.
  if (!review?.data) await api('POST', '/v1/appStoreReviewDetails', data('appStoreReviewDetails', reviewAttributes, { appStoreVersion: rel('appStoreVersions', version.id) }))
  else if (review.data.attributes.notes !== config.reviewNotes || (contact.contactEmail && !review.data.attributes.contactEmail)) {
    await api('PATCH', `/v1/appStoreReviewDetails/${review.data.id}`, data('appStoreReviewDetails', reviewAttributes, undefined, review.data.id))
      .catch((err) => console.log(`Review notes not updated, review contact missing in App Store Connect (${err.message.split('\n')[0]})`))
  }
  console.log('Review notes')
  if (platform === 'IOS') iosReview = review?.data?.attributes
}

async function screenshots(localizationId, locale, folders) {
  const sets = (await api('GET', `/v1/appStoreVersionLocalizations/${localizationId}/appScreenshotSets`)).data
  for (const [displayType, root] of Object.entries(folders)) {
    const dir = `${root}/${locale}`
    if (!existsSync(dir)) continue
    const files = readdirSync(dir).filter((f) => f.endsWith('.png')).sort()
    let set = sets.find((s) => s.attributes.screenshotDisplayType === displayType)
    if (set) {
      for (const old of (await api('GET', `/v1/appScreenshotSets/${set.id}/appScreenshots`)).data) await api('DELETE', `/v1/appScreenshots/${old.id}`)
    } else {
      set = (await api('POST', '/v1/appScreenshotSets', data('appScreenshotSets', { screenshotDisplayType: displayType }, { appStoreVersionLocalization: rel('appStoreVersionLocalizations', localizationId) }))).data
    }
    for (const file of files) {
      const bytes = readFileSync(`${dir}/${file}`)
      const shot = (await api('POST', '/v1/appScreenshots', data('appScreenshots', { fileName: file, fileSize: bytes.length }, { appScreenshotSet: rel('appScreenshotSets', set.id) }))).data
      for (const op of shot.attributes.uploadOperations) {
        const headers = Object.fromEntries(op.requestHeaders.map((h) => [h.name, h.value]))
        const res = await fetch(op.url, { method: op.method, headers, body: bytes.subarray(op.offset, op.offset + op.length) })
        if (!res.ok) throw new Error(`upload ${file}: ${res.status}`)
      }
      await api('PATCH', `/v1/appScreenshots/${shot.id}`, data('appScreenshots', { uploaded: true, sourceFileChecksum: createHash('md5').update(bytes).digest('hex') }, undefined, shot.id))
    }
    console.log(`Screenshots ${locale} ${displayType}: ${files.length}`)
  }
}

// TestFlight: the newest build, how far App Store Connect has processed it and which groups have it
const build = (await api('GET', `/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=1&include=betaGroups`))
const latest = build.data[0]
if (latest) {
  const groups = (build.included ?? []).map((g) => g.attributes.name).join(', ') || 'none'
  console.log(`Build ${latest.attributes.version}: ${latest.attributes.processingState}, export compliance ${latest.attributes.usesNonExemptEncryption === false ? 'answered (no encryption)' : 'open'}, groups ${groups}`)
}
console.log('Done. Nothing was submitted.')
