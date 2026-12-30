import { once } from 'node:events'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { METHODS, PROTOCOL } from '../extension/protocol.js'
import { origin, version } from './identity.mjs'
import { readMessages, frame, responseFrames } from './framing.mjs'

if (process.argv[2] !== origin) {
  console.error('GitDeck: 拒绝未知的扩展来源')
  process.exit(1)
}
process.env.GITDECK_HOME ||= join(homedir(), '.gitdeck', 'extension')
const { createApi, errorMessage } = await import('../api.mjs')
const dispatch = await createApi({ native: true })

// stdout is reserved exclusively for Native Messaging frames.
let sending = Promise.resolve()
function send(messages) {
  sending = sending.then(async () => {
    for (const bytes of messages) {
      if (!process.stdout.write(bytes)) await once(process.stdout, 'drain')
    }
  })
  return sending
}
async function handle({ id, method, params, protocol }) {
  let result
  try {
    if (protocol !== PROTOCOL) throw Error('协议版本不一致，请更新扩展和本地助手。')
    if (!METHODS.includes(method)) throw Error('未知操作')
    result = await dispatch(method, params)
  } catch (e) {
    return send([frame({ id, error: errorMessage(e) })])
  }
  await send(responseFrames(id, result))
}

const tasks = new Set()
try {
  await send([frame({ hello: true, version, protocol: PROTOCOL })])
  for await (const msg of readMessages(process.stdin)) {
    if (!Number.isSafeInteger(msg?.id)) throw Error('无效请求编号')
    const task = handle(msg)
    tasks.add(task)
    task.then(
      () => tasks.delete(task),
      () => {
        tasks.delete(task)
        process.exitCode = 1
        process.stdin.destroy()
      }
    )
    if (tasks.size >= 12) await Promise.race(tasks)
  }
  await Promise.all(tasks)
} catch {
  console.error('GitDeck: 本地消息流中断或格式无效')
  process.exitCode = 1
}
