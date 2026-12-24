import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { appStoreUpdate, installSource, isNewer, mayAsk, testFlightUpdate } from './storeUpdate.ts'

describe('installSource', () => {
  it('knows Google Play only for the Play build installed by Play', () => {
    assert.equal(installSource('android', { installer: 'com.android.vending' }, true), 'play')
    assert.equal(installSource('android', { installer: 'com.android.vending' }, false), null)
    assert.equal(installSource('android', { installer: 'com.google.android.packageinstaller' }, true), null)
    assert.equal(installSource('android', { installer: null }, true), null)
  })

  it('tells TestFlight, App Store and development apart', () => {
    assert.equal(installSource('ios', { environment: 'Sandbox', development: false }, false), 'testflight')
    assert.equal(installSource('ios', { environment: 'Production', development: false }, false), 'appstore')
    assert.equal(installSource('ios', { environment: 'Sandbox', development: true }, false), null)
    assert.equal(installSource('ios', { environment: 'Xcode', development: false }, false), null)
    assert.equal(installSource('ios', { development: false }, false), null)
  })
})

describe('isNewer', () => {
  it('compares number by number', () => {
    assert.equal(isNewer('1.10.0', '1.9.3'), true)
    assert.equal(isNewer('1.9.3', '1.10.0'), false)
    assert.equal(isNewer('45', '44'), true)
    assert.equal(isNewer('049', '48'), true)
    assert.equal(isNewer('1.0.1', '1.0'), true)
  })

  it('is false for the same version and for anything that is no version', () => {
    assert.equal(isNewer('1.0', '1.0.0'), false)
    assert.equal(isNewer(undefined, '1.0'), false)
    assert.equal(isNewer('', '1.0'), false)
    assert.equal(isNewer('2.0-beta', '1.0'), false)
    assert.equal(isNewer('2.0', ''), false)
  })
})

describe('mayAsk', () => {
  const HOUR = 60 * 60 * 1000
  const at = Date.UTC(2026, 11, 24)

  it('asks once a day per version', () => {
    assert.equal(mayAsk(null, '45', at), true)
    assert.equal(mayAsk({ version: '45', at }, '45', at + HOUR), false)
    assert.equal(mayAsk({ version: '45', at }, '45', at + 24 * HOUR), true)
  })

  it('asks at once for a newer version and after the clock was set back', () => {
    assert.equal(mayAsk({ version: '45', at }, '46', at + HOUR), true)
    assert.equal(mayAsk({ version: '45', at }, '45', at - HOUR), true)
  })
})

describe('testFlightUpdate', () => {
  const published = { appId: '123', testflight: { ios: '45', tvos: '44' } }

  it('looks at the build of the own platform', () => {
    assert.deepEqual(testFlightUpdate(published, '44', false), { build: '45', appId: '123' })
    assert.equal(testFlightUpdate(published, '44', true), null)
  })

  it('stays silent with an incomplete file', () => {
    assert.equal(testFlightUpdate({}, '44', false), null)
    assert.equal(testFlightUpdate({ appId: 'x/../y', testflight: { ios: '45' } }, '44', false), null)
  })
})

describe('appStoreUpdate', () => {
  const lookup = (version: string, minimumOsVersion = '26.0') => ({ results: [{ version, trackId: 123, minimumOsVersion }] })

  it('offers a newer version', () => {
    assert.deepEqual(appStoreUpdate(lookup('1.1.0'), '1.0.0', '26.1'), { version: '1.1.0', appId: '123' })
    assert.equal(appStoreUpdate(lookup('1.0.0'), '1.0.0', '26.1'), null)
  })

  it('stays silent while the app is not published or needs a newer system', () => {
    assert.equal(appStoreUpdate({ results: [] }, '1.0.0', '26.1'), null)
    assert.equal(appStoreUpdate(lookup('1.1.0', '27.0'), '1.0.0', '26.1'), null)
  })
})
