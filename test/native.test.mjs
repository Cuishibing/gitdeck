import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { dirname, isAbsolute } from 'node:path'
import { once } from 'node:events'
import { frame, readMessages, responseFrames } from './framing.mjs'

import { MAX_REQUEST } from '../extension/protocol.js'
import { connect, executable, run } from './host.mjs'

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
test('Host rejects an unknown Chrome origin before receiving commands', async (t) => {
  const { path } = await executable(t)
  const child = spawn(path, ['chrome-extension://invalid/'])
  const [code] = await once(child, 'close')
  assert.equal(code, 1)
  assert.equal(child.stdout.bytesRead, 0)
})
test('Host checks protocol, methods and connection-scoped IDs', { timeout: 15000 }, async (t) => {
  const send = await connect(t)
  const { home } = await executable(t)
  await run(home, ['init', '-b', 'main'])
  await assert.rejects(send('recent', {}, 0), /协议/)
  await assert.rejects(send('quit'), /重新打开|未知操作/)
  const result = await send('open', { dir: home })
  assert.ok(result.repositoryId)
  assert.notEqual(result.repositoryId, result.dir)
  await assert.rejects(send('info', { dir: result.dir }), /重新打开/)
  await assert.rejects(send('action', { repositoryId: 'unknown', op: 'commit' }), /重新打开/)
  await assert.rejects(send('quit', { repositoryId: result.repositoryId }), /未知操作/)
  const info = await send('info', { repositoryId: result.repositoryId })
  assert.equal(info.dir, result.dir)
  const { git } = await send('recent', { checkGit: true })
  assert.equal(git.platform, process.platform === 'win32' ? 'windows' : process.platform)
  assert.ok(isAbsolute(git.path))
  assert.ok(git.directories.includes(dirname(git.path)))
  assert.match(git.version, /^git version [0-9]+[.][0-9]+/)
  assert.equal(info.version, git.version.split(' (')[0])
})
