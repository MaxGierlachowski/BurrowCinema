// Invites one person to the external TestFlight group "Extern": creates the group if needed, adds the newest build
// with test notes, sends it to Beta App Review once and adds the tester. Apple mails the invitation as soon as the
// build passes the review. Needs ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 and TESTER_EMAIL. Never prints the address.
import { createPrivateKey, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'

const config = JSON.parse(readFileSync('store/store.json', 'utf8'))
const reviewNotes = readFileSync('store/metadata/ios/review_notes.txt', 'utf8').trim()
const email = process.env.TESTER_EMAIL.trim().toLowerCase()
const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1)
const [local, domain] = email.split('@')
const tester = { email, firstName: capital(local.split(/[._+]/)[0]), lastName: capital(domain.split('.')[0]) }
const WHAT_TO_TEST = {
  'de-DE': 'Bitte alles ausprobieren, vor allem Abspielen, Downloads und den Demo Modus. Feedback gern direkt über TestFlight.',
  'en-US': 'Please try everything, especially playback, downloads and the demo mode. Feedback is welcome through TestFlight.',
}
// Beta app description: first paragraph of the store description
const description = (locale) => readFileSync(`store/metadata/ios/${locale}/description.txt`, 'utf8').split('\n\n')[0].trim()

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
  if (!res.ok) throw new Error(`${method} ${path.split('?')[0]}: ${res.status} ${(await res.text()).replaceAll(email, '<email>')}`)
  return res.status === 204 ? null : res.json()
}
const data = (type, attributes, relationships, id) => ({ data: { type, id, attributes, relationships } })
const rel = (type, id) => ({ data: { type, id } })

const app = (await api('GET', `/v1/apps?filter[bundleId]=${config.bundleId}`)).data[0]

let group = (await api('GET', `/v1/apps/${app.id}/betaGroups`)).data.find((g) => g.attributes.name === 'Extern')
group ??= (await api('POST', '/v1/betaGroups', data('betaGroups', { name: 'Extern' }, { app: rel('apps', app.id) }))).data
console.log('Group Extern ready')

const appLocs = (await api('GET', `/v1/apps/${app.id}/betaAppLocalizations`)).data
for (const locale of Object.keys(WHAT_TO_TEST)) {
  const attributes = { description: description(locale) }
  const existing = appLocs.find((l) => l.attributes.locale === locale)
  if (existing) await api('PATCH', `/v1/betaAppLocalizations/${existing.id}`, data('betaAppLocalizations', attributes, undefined, existing.id))
  else await api('POST', '/v1/betaAppLocalizations', data('betaAppLocalizations', { ...attributes, locale }, { app: rel('apps', app.id) }))
}

const build = (await api('GET', `/v1/builds?filter[app]=${app.id}&filter[processingState]=VALID&sort=-uploadedDate&limit=1`)).data[0]
const buildLocs = (await api('GET', `/v1/builds/${build.id}/betaBuildLocalizations`)).data
for (const [locale, whatsNew] of Object.entries(WHAT_TO_TEST)) {
  const existing = buildLocs.find((l) => l.attributes.locale === locale)
  if (existing) await api('PATCH', `/v1/betaBuildLocalizations/${existing.id}`, data('betaBuildLocalizations', { whatsNew }, undefined, existing.id))
  else await api('POST', '/v1/betaBuildLocalizations', data('betaBuildLocalizations', { whatsNew, locale }, { build: rel('builds', build.id) }))
}
await api('POST', `/v1/betaGroups/${group.id}/relationships/builds`, { data: [{ type: 'builds', id: build.id }] })
console.log(`Build ${build.attributes.version} in group Extern`)

const submission = await api('GET', `/v1/builds/${build.id}/betaAppReviewSubmission`).catch(() => null)
if (submission?.data) {
  console.log(`Beta App Review: ${submission.data.attributes.betaReviewState}`)
} else {
  // Apple needs the review contact (TestFlight, Test Information) before it accepts the notes and the submission.
  const detail = (await api('GET', `/v1/apps/${app.id}/betaAppReviewDetail`)).data
  await api('PATCH', `/v1/betaAppReviewDetails/${detail.id}`, data('betaAppReviewDetails', { notes: reviewNotes, demoAccountRequired: false }, undefined, detail.id))
    .then(() => api('POST', '/v1/betaAppReviewSubmissions', data('betaAppReviewSubmissions', undefined, { build: rel('builds', build.id) })))
    .then(() => console.log('Sent to Beta App Review'))
    .catch((err) => console.log(`Beta App Review not sent, review contact missing? ${err.message.split('\n')[0]}`))
}

const existing = (await api('GET', `/v1/betaTesters?filter[email]=${encodeURIComponent(email)}`)).data[0]
if (existing) await api('POST', `/v1/betaGroups/${group.id}/relationships/betaTesters`, { data: [{ type: 'betaTesters', id: existing.id }] })
else await api('POST', '/v1/betaTesters', data('betaTesters', tester, { betaGroups: { data: [{ type: 'betaGroups', id: group.id }] } }))
console.log('Tester added to group Extern')
