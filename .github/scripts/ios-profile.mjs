// Finds or creates the App Store provisioning profile for a bundle id with the team's Apple Distribution
// certificate(s), installs it for Xcode, switches the Release configuration of the app target (only that one,
// packages keep their settings) to manual signing with it and prints its name. Creates no certificate.
// Needs ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 and APPLE_TEAM_ID. Run in app/ios:
// node ios-profile.mjs <bundle id> <project.xcodeproj> <target> [ios|tvos]
import { createPrivateKey, sign } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'

const [bundleId, projectPath, targetName, platform = 'ios'] = process.argv.slice(2)
const tv = platform === 'tvos'
const name = `${bundleId} App Store CI${tv ? ' tvOS' : ''}`

function token() {
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const body = `${b64({ alg: 'ES256', kid: process.env.ASC_KEY_ID, typ: 'JWT' })}.${b64({ iss: process.env.ASC_ISSUER_ID, iat: now, exp: now + 1200, aud: 'appstoreconnect-v1' })}`
  return `${body}.${sign('sha256', Buffer.from(body), { key: createPrivateKey(process.env.ASC_KEY_P8), dsaEncoding: 'ieee-p1363' }).toString('base64url')}`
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

// Registers the bundle id on first use (an iOS bundle id also covers tvOS).
const bundle = (await api('GET', `/v1/bundleIds?filter[identifier]=${bundleId}&filter[platform]=IOS`)).data.find((b) => b.attributes.identifier === bundleId)
  ?? (await api('POST', '/v1/bundleIds', { data: { type: 'bundleIds', attributes: { identifier: bundleId, name: bundleId.replaceAll('.', ' '), platform: 'IOS' } } })).data
const certificates = (await api('GET', '/v1/certificates?filter[certificateType]=DISTRIBUTION,IOS_DISTRIBUTION&limit=200')).data
if (!bundle || !certificates.length) throw new Error(`bundle id or distribution certificate missing (${!!bundle}, ${certificates.length})`)

// The bundle id needs every capability the app's entitlements ask for (expo-notifications adds push).
const entitlements = `${targetName}/${targetName}.entitlements`
const wanted = { 'aps-environment': 'PUSH_NOTIFICATIONS', 'com.apple.security.application-groups': 'APP_GROUPS', 'com.apple.developer.user-management': 'USER_MANAGEMENT' }
const text = existsSync(entitlements) ? readFileSync(entitlements, 'utf8') : ''
const enabled = (await api('GET', `/v1/bundleIds/${bundle.id}/bundleIdCapabilities`)).data.map((c) => c.attributes.capabilityType)
let added = false
for (const [key, capabilityType] of Object.entries(wanted)) {
  if (!text.includes(`<key>${key}</key>`) || enabled.includes(capabilityType)) continue
  await api('POST', '/v1/bundleIdCapabilities', {
    data: { type: 'bundleIdCapabilities', attributes: { capabilityType }, relationships: { bundleId: { data: { type: 'bundleIds', id: bundle.id } } } },
  })
  added = true
}

// An existing profile only counts while it is active, holds every current distribution certificate and was made
// before any capability was added.
// filter[name] also matches longer names ("… App Store CI tvOS" for "… App Store CI"), so take the exact one.
let profile = (await api('GET', `/v1/profiles?filter[name]=${encodeURIComponent(name)}&limit=200`)).data.find((p) => p.attributes.name === name)
if (profile) {
  const held = (await api('GET', `/v1/profiles/${profile.id}/certificates`)).data.map((c) => c.id)
  if (added || profile.attributes.profileState !== 'ACTIVE' || certificates.some((c) => !held.includes(c.id))) {
    await api('DELETE', `/v1/profiles/${profile.id}`)
    profile = undefined
  }
}
profile ??= (await api('POST', '/v1/profiles', {
  data: {
    type: 'profiles',
    attributes: { name, profileType: tv ? 'TVOS_APP_STORE' : 'IOS_APP_STORE' },
    relationships: {
      bundleId: { data: { type: 'bundleIds', id: bundle.id } },
      certificates: { data: certificates.map((c) => ({ type: 'certificates', id: c.id })) },
    },
  },
})).data

// Apple's API can switch App Groups on but not say which group a bundle id uses: that is done once by hand.
const content = Buffer.from(profile.attributes.profileContent, 'base64')
for (const [group] of text.matchAll(/group\.[\w.]+/g)) {
  if (!content.includes(`<string>${group}</string>`)) {
    throw new Error(`${bundleId} is not in the App Group ${group}: add it at developer.apple.com, Identifiers, ${bundleId}, App Groups`)
  }
}

const dir = `${homedir()}/Library/MobileDevice/Provisioning Profiles`
mkdirSync(dir, { recursive: true })
writeFileSync(`${dir}/${profile.attributes.uuid}.mobileprovision`, content)

const xcode = createRequire(`${process.cwd()}/`)('xcode')
const project = xcode.project(`${projectPath}/project.pbxproj`).parseSync()
const target = project.pbxTargetByName(targetName)
for (const { value } of project.pbxXCConfigurationList()[target.buildConfigurationList].buildConfigurations) {
  const config = project.pbxXCBuildConfigurationSection()[value]
  if (config.name !== 'Release') continue
  Object.assign(config.buildSettings, {
    CODE_SIGN_STYLE: 'Manual',
    CODE_SIGN_IDENTITY: '"Apple Distribution"',
    [`"CODE_SIGN_IDENTITY[sdk=${tv ? 'appletvos' : 'iphoneos'}*]"`]: '"Apple Distribution"',
    DEVELOPMENT_TEAM: process.env.APPLE_TEAM_ID,
    PROVISIONING_PROFILE_SPECIFIER: `"${name}"`,
  })
}
writeFileSync(`${projectPath}/project.pbxproj`, project.writeSync())
console.log(name)
