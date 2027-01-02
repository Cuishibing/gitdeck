import assert from 'node:assert/strict'
import test from 'node:test'
import { helperStatus, compareVersions, HELPER_VERSION, PROTOCOL } from '../extension/protocol.js'
import { allTargets } from '../scripts/build-helpers.mjs'
import { storeHost } from '../scripts/identity.mjs'
import distribution from '../scripts/store.json' with { type: 'json' }
import { publishedPackages, downloadBase } from '../scripts/helper-release.mjs'

test('helper compatibility compares numeric segments and never requests a downgrade', () => {
  const status = (v) => helperStatus(v, '1.1.0', '1.10.0')
  for (const v of [null, undefined, '', '1.0.0', '1.0.99', '1.2.x', '1.10.0-rc'])
    assert.equal(status(v), 'required')
  for (const v of ['1.1.0', '1.2.0', '1.9.99.4']) assert.equal(status(v), 'available')
  for (const v of ['1.10.0', '1.10.0.0', '1.10.0.1', '2.0.0']) assert.equal(status(v), 'online')
  assert.equal(compareVersions('2.0.0.0', '2.0.0'), 0)
  assert.equal(helperStatus(HELPER_VERSION), 'online')
  assert.equal(helperStatus('1.0.0'), 'required')
})

test('reuse requires a complete Release index with matching origin, protocol and digests', () => {
  const index = {
    version: HELPER_VERSION,
    protocol: PROTOCOL,
    host: storeHost,
    origin: 'chrome-extension://' + distribution.extensionId + '/',
    packages: allTargets.map((t) => ({ ...t, size: 123, sha256: 'a'.repeat(64) })),
  }
  assert.equal(
    downloadBase,
    'https://github.com/' + distribution.repository + '/releases/download/v' + HELPER_VERSION + '/'
  )
  assert.deepEqual(publishedPackages(index), index.packages)
  for (const change of [
    { version: '0.1.0' },
    { host: 'wrong' },
    { origin: 'other' },
    { protocol: -1 },
    { packages: index.packages.slice(1) },
  ]) {
    assert.throws(() => publishedPackages({ ...index, ...change }))
  }
  for (const change of [{ file: 'invalid.zip' }, { sha256: 'bad' }, { size: 0 }, { arch: 'other' }]) {
    const copy = structuredClone(index)
    Object.assign(copy.packages[0], change)
    assert.throws(() => publishedPackages(copy))
  }
})
