// Uploads the Play store listing from store/play and store/graphics to Google Play: texts per language, icon,
// feature graphic, phone and TV screenshots, TV banner and the website. Commits the edit without sending it for
// review, unless PLAY_SEND_FOR_REVIEW=true (needed while managed publishing is off, Google refuses the other way).
// Needs PLAY_SERVICE_ACCOUNT_JSON. Run from the repository root: node .github/scripts/store/play.mjs
import { createSign } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const PACKAGE = 'io.mxgi.burrowcinema'
const WEBSITE = 'https://github.com/MaxGierlachowski/burrow-cinema'
// Screenshots per language (store/graphics/phone/de-DE, …), the rest is the same for every language.
const images = (locale) => ({
  icon: ['store/graphics/icon-512.png'],
  featureGraphic: ['store/graphics/feature-graphic.png'],
  phoneScreenshots: pngs(`store/graphics/phone/${locale}`),
  tvScreenshots: pngs(`store/graphics/tv/${locale}`),
  tvBanner: ['store/graphics/tv-banner-1280.png'],
})
const locales = readdirSync('store/play', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
const text = (locale, name) => readFileSync(`store/play/${locale}/${name}.txt`, 'utf8').trim()

function pngs(dir) {
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.png')).sort().map((f) => `${dir}/${f}`) : []
}

async function accessToken() {
  const account = JSON.parse(process.env.PLAY_SERVICE_ACCOUNT_JSON)
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: account.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  })}`
  const signature = createSign('RSA-SHA256').update(body).sign(account.private_key, 'base64url')
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${body}.${signature}` }),
  })
  if (!res.ok) throw new Error(`token: ${res.status} ${await res.text()}`)
  return (await res.json()).access_token
}

const auth = await accessToken()
const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/edits`
async function api(method, url, body, contentType = 'application/json') {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${auth}`, 'Content-Type': contentType },
    body: contentType === 'application/json' && body ? JSON.stringify(body) : body,
  })
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${await res.text()}`)
  return res.status === 204 ? null : res.json()
}

const edit = await api('POST', base)
const editUrl = `${base}/${edit.id}`

const details = await api('GET', `${editUrl}/details`)
await api('PUT', `${editUrl}/details`, { ...details, contactWebsite: WEBSITE })

for (const language of locales) {
  await api('PUT', `${editUrl}/listings/${language}`, {
    language,
    title: text(language, 'title'),
    shortDescription: text(language, 'short_description'),
    fullDescription: text(language, 'full_description'),
  })
  const files = images(language)
  for (const [type, paths] of Object.entries(files)) {
    if (!paths.length) continue
    await api('DELETE', `${editUrl}/listings/${language}/${type}`)
    for (const file of paths) {
      const upload = `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PACKAGE}/edits/${edit.id}/listings/${language}/${type}?uploadType=media`
      await api('POST', upload, readFileSync(file), 'image/png')
    }
  }
  console.log(`Listing ${language}: ${Object.entries(files).map(([type, paths]) => `${type} ${paths.length}`).join(', ')}`)
}

if (process.env.PLAY_SEND_FOR_REVIEW === 'true') {
  await api('POST', `${editUrl}:commit`)
  console.log('Committed and sent for review.')
} else {
  await api('POST', `${editUrl}:commit?changesNotSentForReview=true`)
  console.log('Committed. Not sent for review.')
}
