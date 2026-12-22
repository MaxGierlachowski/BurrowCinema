// Brings one person into the internal TestFlight group "Intern": invites them to App Store Connect (role Marketing,
// only this app) and adds them to the group once they have accepted. Run it again after they accepted.
// Needs ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 and TESTER_EMAIL. Never prints the address.
import { createPrivateKey, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'

const { bundleId } = JSON.parse(readFileSync('store/appstore/app.json', 'utf8'))
const email = process.env.TESTER_EMAIL.trim().toLowerCase()
const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1)
const [local, domain] = email.split('@')
const firstName = capital(local.split(/[._+]/)[0])
const lastName = capital(domain.split('.')[0])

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
const query = encodeURIComponent(email)

const app = (await api('GET', `/v1/apps?filter[bundleId]=${bundleId}`)).data[0]
const group = (await api('GET', `/v1/apps/${app.id}/betaGroups`)).data.find((g) => g.attributes.name === 'Intern')
const user = (await api('GET', `/v1/users?filter[username]=${query}`)).data[0]

if (user) {
  await api('POST', '/v1/betaTesters', {
    data: { type: 'betaTesters', attributes: { email, firstName, lastName }, relationships: { betaGroups: { data: [{ type: 'betaGroups', id: group.id }] } } },
  })
  console.log('User exists, added to TestFlight group Intern.')
} else if ((await api('GET', `/v1/userInvitations?filter[email]=${query}`)).data.length) {
  console.log('Invitation is still open. Run again once it is accepted.')
} else {
  await api('POST', '/v1/userInvitations', {
    data: {
      type: 'userInvitations',
      attributes: { email, firstName, lastName, roles: ['MARKETING'], allAppsVisible: false, provisioningAllowed: false },
      relationships: { visibleApps: { data: [{ type: 'apps', id: app.id }] } },
    },
  })
  console.log('Invited to App Store Connect. Run again once the invitation is accepted.')
}
