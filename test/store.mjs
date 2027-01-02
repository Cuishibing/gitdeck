import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { reuseHelpers, fetchPackages, downloadBase } from '../scripts/helper-release.mjs'
import { HELPER_VERSION, PROTOCOL } from '../extension/protocol.js'
import { origin as devOrigin, storeHost, version } from '../scripts/identity.mjs'
import distribution from '../scripts/store.json' with { type: 'json' }
import { frame, readMessages } from './framing.mjs'

const dir = join('release', 'v' + HELPER_VERSION)
const origin = 'chrome-extension://' + distribution.extensionId + '/'
const bundle = reuseHelpers
  ? { packages: await fetchPackages() }
  : JSON.parse(await readFile(join(dir, 'index.json'), 'utf8'))
const files = unzipSync(await readFile('GitDeck-Store.zip'))

test('Store ZIP and six installers refer to the same release and extension', async () => {
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  assert.equal(manifest.version, version)
  assert.equal(manifest.manifest_version, 3)
  assert.equal(manifest.key, undefined)
  assert.deepEqual(manifest.permissions, ['nativeMessaging'])
  assert.equal(manifest.host_permissions, undefined)
  assert.ok(files[manifest.background.service_worker])
  assert.ok(Object.keys(files).every((name) => /\.(js|css|html|json|png|svg|wasm)$/.test(name)))
  const worker = Object.keys(files).find(
    (name) => name.includes('parser.worker-') && name.endsWith('.js')
  )
  assert.ok(worker)
  assert.doesNotMatch(strFromU8(files[worker]), /\beval\s*\(/)
  assert.ok(
    Object.keys(files).some((name) => name.includes('web-tree-sitter-') && name.endsWith('.wasm'))
  )
  const hostScript = strFromU8(files['host.js'])
  assert.ok(hostScript.includes(JSON.stringify(distribution.extensionId)))
  assert.ok(hostScript.includes(JSON.stringify(storeHost)))
  if (!reuseHelpers) {
    assert.equal(bundle.origin, origin)
    assert.equal(bundle.protocol, PROTOCOL)
    assert.equal(bundle.host, storeHost)
    assert.equal(bundle.version, HELPER_VERSION)
  }
  const code = Object.keys(files)
    .filter((name) => name.endsWith('.js'))
    .map((name) => strFromU8(files[name]))
    .join('\n')
  assert.ok(
    code.includes(
      'https://github.com/' + distribution.repository + '/releases/download/v' + HELPER_VERSION + '/'
    )
  )
  const targets = new Set(
    ['darwin', 'linux', 'windows'].flatMap((os) => ['arm64', 'amd64'].map((arch) => os + '-' + arch))
  )
  for (const pkg of bundle.packages) {
    const target = pkg.platform + '-' + pkg.arch
    assert.ok(targets.delete(target))
    assert.equal(pkg.file, 'GitDeck-Setup-' + target + '.zip')
    assert.ok(code.includes(pkg.file) && code.includes(pkg.sha256))
    let bytes
    if (reuseHelpers) {
      const response = await fetch(downloadBase + pkg.file, { signal: AbortSignal.timeout(60000) })
      assert.ok(response.ok, pkg.file + ' ' + response.status)
      bytes = Buffer.from(await response.arrayBuffer())
    } else {
      bytes = await readFile(join(dir, pkg.file))
    }
    assert.equal(bytes.length, pkg.size)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), pkg.sha256)
    const executable = Buffer.from(unzipSync(bytes)[pkg.executable])
    assert.ok(executable.includes(origin))
    assert.ok(executable.includes(storeHost))
    assert.ok(!executable.includes(devOrigin))
  }
  assert.equal(targets.size, 0)
})

// The Windows installer uses the real HKCU registry even under a temporary HOME.
test(
  'Store installer registers only the assigned origin and serves native requests',
  {
    skip: reuseHelpers || !['darwin', 'linux'].includes(process.platform),
  },
  async (t) => {
    const home = await mkdtemp(join(tmpdir(), 'gitdeck-store-test-'))
    t.after(() => rm(home, { recursive: true, force: true }))
    const env = {
      ...process.env,
      HOME: home,
      XDG_CONFIG_HOME: join(home, '.config'),
      GITDECK_HOME: join(home, 'data'),
    }
    const pkg = bundle.packages.find(
      (p) =>
        p.platform === process.platform && p.arch === (process.arch === 'x64' ? 'amd64' : process.arch)
    )
    const installer = join(home, pkg.executable)
    const archive = await readFile(join(dir, pkg.file))
    await writeFile(installer, unzipSync(archive)[pkg.executable], { mode: 0o700 })
    execFileSync(installer, ['--install'], { env })
    const profile =
      process.platform === 'darwin'
        ? 'Library/Application Support/Google/Chrome'
        : '.config/google-chrome'
    const path = join(home, profile, 'NativeMessagingHosts', storeHost + '.json')
    const entry = JSON.parse(await readFile(path, 'utf8'))
    assert.equal(entry.name, storeHost)
    assert.deepEqual(entry.allowed_origins, [origin])
    assert.equal(entry.path, join(home, '.gitdeck', 'native-go-store', 'gitdeck-helper'))
    const denied = spawnSync(entry.path, [devOrigin], { env, input: '' })
    assert.equal(denied.status, 1)
    assert.equal(denied.stdout.length, 0)
    const input = frame({ id: 1, protocol: PROTOCOL, method: 'recent', params: {} })
    const response = execFileSync(entry.path, [origin], { env, input })
    const packets = []
    for await (const value of readMessages([response])) packets.push(value)
    assert.deepEqual(packets[0], {
      hello: true,
      version: HELPER_VERSION,
      protocol: PROTOCOL,
      engine: 'Go',
    })
    assert.equal(packets[1].result.helperVersion, HELPER_VERSION)
    execFileSync(installer, ['--uninstall'], { env })
    await assert.rejects(readFile(path), { code: 'ENOENT' })
    await assert.rejects(readFile(entry.path), { code: 'ENOENT' })
  }
)
