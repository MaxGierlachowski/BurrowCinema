// The newest builds in TestFlight and on Google Play, for the update prompts of the apps (docs/in-app-updates.md).
// Only reads from the stores. Needs ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 and PLAY_SERVICE_ACCOUNT_JSON.
//   node updates.mjs write <file>                  writes the numbers as JSON
//   node updates.mjs wait <build> <ios,tvos>       returns once testers can install that build
import { createPrivateKey, sign } from 'node:crypto'
import { writeFileSync } from 'node:fs'

const APP = 'io.mxgi.burrowcinema'
const PUBLISHED = 'https://maxgierlachowski.github.io/burrow-cinema/updates.json'
const PLATFORMS = { ios: 'IOS', tvos: 'TV_OS' }
const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8, PLAY_SERVICE_ACCOUNT_JSON } = process.env

function jwt(header, claims, key) {
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const body = `${b64({ typ: 'JWT', ...header })}.${b64({ iat: now, exp: now + 1200, ...claims })}`
  return `${body}.${sign('sha256', Buffer.from(body), { key: createPrivateKey(key), dsaEncoding: 'ieee-p1363' }).toString('base64url')}`
}

async function json(url, options) {
  const res = await fetch(url, options)
  if (!res.ok) throw new Error(`${url.split('?')[0]}: ${res.status} ${await res.text()}`)
  return res.json()
}

// A new token per call: waiting for Apple can take longer than one lives.
const apple = (path) =>
  json(`https://api.appstoreconnect.apple.com${path}`, {
    headers: { Authorization: `Bearer ${jwt({ alg: 'ES256', kid: ASC_KEY_ID }, { iss: ASC_ISSUER_ID, aud: 'appstoreconnect-v1' }, ASC_KEY_P8)}` },
  })

const newest = (builds) => (builds.length ? String(Math.max(...builds.map(Number))) : undefined)

async function appId() {
  const app = (await apple(`/v1/apps?filter[bundleId]=${APP}`)).data.find((a) => a.attributes.bundleId === APP)
  if (!app) throw new Error(`${APP} not found in App Store Connect`)
  return app.id
}

/** The newest processed build that internal testers can install. */
async function testFlight(app, platform) {
  const { data, included = [] } = await apple(
    `/v1/builds?filter[app]=${app}&filter[preReleaseVersion.platform]=${PLATFORMS[platform]}&filter[processingState]=VALID&filter[expired]=false&include=buildBetaDetail&sort=-uploadedDate&limit=20`,
  )
  const testing = new Set(included.filter((d) => d.attributes?.internalBuildState === 'IN_BETA_TESTING').map((d) => d.id))
  return newest(data.filter((build) => testing.has(build.relationships?.buildBetaDetail?.data?.id)).map((build) => build.attributes.version))
}

/** The version code on Google Play: production once it exists, so its users never hear of a test version. */
async function play() {
  const account = JSON.parse(PLAY_SERVICE_ACCOUNT_JSON)
  const claims = { iss: account.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token' }
  const assertion = jwt({ alg: 'RS256' }, claims, account.private_key)
  const { access_token } = await json('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  })
  for (const track of ['production', 'internal']) {
    const { releases = [] } = await json(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${APP}/tracks/${track}/releases`, {
      headers: { Authorization: `Bearer ${access_token}` },
    })
    const published = releases.filter((r) => r.releaseLifecycleState === 'RELEASE_LIFECYCLE_STATE_PUBLISHED')
    const version = newest(published.flatMap((r) => r.activeArtifacts ?? []).map((a) => a.versionCode))
    if (version) return version
  }
}

/** A store that cannot be read keeps its last numbers; the website must not fail because of it. */
async function write(file) {
  const result = await json(PUBLISHED).catch(() => ({}))
  const keep = (store) => (err) => console.log(`::warning::${store} not read, keeping the last numbers: ${err.message}`)
  if (ASC_KEY_P8) {
    await appId()
      .then(async (app) => Object.assign(result, { appId: app, testflight: { ios: await testFlight(app, 'ios'), tvos: await testFlight(app, 'tvos') } }))
      .catch(keep('App Store Connect'))
  }
  if (PLAY_SERVICE_ACCOUNT_JSON) await play().then((version) => Object.assign(result, { play: version })).catch(keep('Google Play'))
  writeFileSync(file, `${JSON.stringify(result)}\n`)
  console.log(JSON.stringify(result))
}

async function wait(build, platforms) {
  if (!ASC_KEY_P8) return
  const app = await appId()
  const deadline = Date.now() + 60 * 60 * 1000
  let open = platforms.split(',')
  while (open.length) {
    for (const platform of open) {
      // A failed request only costs one round.
      const latest = await testFlight(app, platform).catch((err) => console.log(err.message))
      if (Number(latest) >= Number(build)) {
        console.log(`Build ${build} is in TestFlight (${platform})`)
        open = open.filter((p) => p !== platform)
      }
    }
    if (!open.length) return
    if (Date.now() > deadline) throw new Error(`Build ${build} is not in TestFlight after an hour: ${open.join(', ')}`)
    await new Promise((resolve) => setTimeout(resolve, 60_000))
  }
}

const [command, ...args] = process.argv.slice(2)
if (command === 'write') await write(args[0])
else if (command === 'wait') await wait(args[0], args[1])
else throw new Error('updates.mjs write <file> | wait <build> <platforms>')
