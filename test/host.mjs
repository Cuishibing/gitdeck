import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { unzipSync } from 'fflate'
import { frame, readMessages } from './framing.mjs'
import { origin } from '../scripts/identity.mjs'
import { HELPER_VERSION as version, PROTOCOL } from '../extension/protocol.js'

export async function run(cwd, args) {
  return (
    await promisify(execFile)('git', args, {
      cwd,
      env: { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' },
    })
  ).stdout
}

export async function executable(t) {
  const home = await mkdtemp(join(tmpdir(), 'gitdeck-host-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const bundle = JSON.parse(await readFile('dist-helper/index.json', 'utf8'))
  const pkg = bundle.packages.find(
    (p) =>
      p.platform === ({ win32: 'windows' }[process.platform] || process.platform) &&
      p.arch === (process.arch === 'x64' ? 'amd64' : process.arch)
  )
  assert.ok(pkg, 'Missing native build')
  const archive = await readFile(join('dist-helper', pkg.file))
  assert.equal(createHash('sha256').update(archive).digest('hex'), pkg.sha256)
  const path = join(home, pkg.executable)
  await writeFile(path, unzipSync(archive)[pkg.executable], { mode: 0o700 })
  return { home, path }
}

// Each test owns its own host, data directory and sequential request stream.
export async function connect(t) {
  const { home, path } = await executable(t)
  const child = spawn(path, [origin], { env: { ...process.env, GITDECK_HOME: home } })
  const closed = once(child, 'close')
  t.after(async () => {
    child.stdin.end()
    assert.equal((await closed)[0], 0)
  })
  const messages = readMessages(child.stdout)
  assert.deepEqual((await messages.next()).value, {
    hello: true,
    protocol: PROTOCOL,
    version,
    engine: 'Go',
  })
  let id = 0
  return async (method, params = {}, protocol = PROTOCOL) => {
    child.stdin.write(frame({ id: ++id, method, params, protocol }))
    const { value } = await messages.next()
    assert.equal(value?.id, id)
    if (value.error) throw Error(value.error)
    return value.result
  }
}
