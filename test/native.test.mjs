import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { frame, readMessages, responseFrames } from '../helper/framing.mjs'
import { origin, version } from '../helper/identity.mjs'
import { PROTOCOL, MAX_REQUEST } from '../extension/protocol.js'
import { run } from '../git.mjs'

async function decode(chunks) {
  const items = []
  for await (const msg of readMessages(chunks)) items.push(msg)
  return items
}
test('Native messaging handles partial headers, UTF-8, multiple frames and invalid lengths', async () => {
  const items = [{ id: 2, name: '仓库' }, { id: 3 }]
  const data = Buffer.concat(items.map(frame))
  assert.deepEqual(await decode([data]), items)
  assert.deepEqual(await decode(Array.from(data, (b) => Buffer.from([b]))), items)
  await assert.rejects(decode([data.subarray(0, -1)]), /不完整/)
  await assert.rejects(decode([Buffer.alloc(4)]), /长度/)
  await assert.rejects(decode([frame('a'.repeat(MAX_REQUEST)).subarray(0, 4)]), /长度/)
})
test('Every native response packet stays below 1 MiB, even across multibyte boundaries', async () => {
  const value = { raw: '🍃'.repeat(400000) }
  const packets = [...responseFrames(7, value)]
  assert.ok(packets.length > 1 && packets.every((p) => p.length < 1024 * 1024))
  const parts = await decode(packets)
  const raw = Buffer.concat(parts.map((p) => Buffer.from(p.chunk, 'base64')))
  assert.equal(parts.at(-1).done, true)
  assert.equal(parts.at(-1).total, raw.length)
  assert.deepEqual(JSON.parse(raw.toString()), value)
})
test('Host rejects an unknown Chrome origin before receiving commands', async () => {
  const child = spawn(process.execPath, ['helper/host.mjs', 'chrome-extension://invalid/'])
  const [code] = await once(child, 'close')
  assert.equal(code, 1)
  assert.equal(child.stdout.bytesRead, 0)
})
test(
  'Native host checks protocol, methods and connection-scoped repository IDs',
  { timeout: 15000 },
  async (t) => {
    const home = await mkdtemp(join(tmpdir(), 'gitdeck-host-'))
    t.after(() => rm(home, { recursive: true, force: true }))
    await run(home, ['init', '-b', 'main'])
    const child = spawn(process.execPath, ['helper/host.mjs', origin], {
      env: { ...process.env, GITDECK_HOME: home },
    })
    t.after(() => child.kill())
    const closed = once(child, 'close')
    const messages = readMessages(child.stdout)
    assert.deepEqual((await messages.next()).value, { hello: true, version, protocol: PROTOCOL })
    let id = 0
    async function send(method, params = {}, protocol = PROTOCOL) {
      child.stdin.write(frame({ id: ++id, method, params, protocol }))
      const { value } = await messages.next()
      assert.equal(value.id, id)
      return value
    }
    assert.match((await send('recent', {}, 0)).error, /协议/)
    assert.match((await send('quit')).error, /未知操作/)
    const { result } = await send('open', { dir: home })
    assert.ok(result.repositoryId)
    assert.notEqual(result.repositoryId, result.dir)
    assert.match((await send('info', { dir: result.dir })).error, /重新打开/)
    assert.match((await send('action', { repositoryId: 'unknown', op: 'commit' })).error, /重新打开/)
    const info = await send('info', { repositoryId: result.repositoryId })
    assert.equal(info.result.dir, result.dir)
    child.stdin.end()
    assert.equal((await closed)[0], 0)
  }
)
