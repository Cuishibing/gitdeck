import { t } from './i18n'
import { CHANNEL, MAX_RESPONSE, REPOSITORY_METHODS } from '../extension/protocol.js'

export const isExtension = import.meta.env.MODE === 'extension'
let port,
  sequence = 0,
  disconnected
const pending = new Map()
const repos = new Map()

function fail(reason) {
  if (disconnected) return
  disconnected = reason
  const uncertain = [...pending.values()].some((req) => req.write)
  for (const req of pending.values()) req.reject(Error(reason))
  pending.clear()
  repos.clear()
  window.dispatchEvent(new CustomEvent('gitdeck-disconnected', { detail: { reason, uncertain } }))
}

// Reopen only the transport. Never replay an interrupted operation.
export async function reconnectHelper() {
  if (disconnected) {
    const previous = port
    port = undefined
    previous?.disconnect()
    disconnected = undefined
  }
  return request('recent')
}

function receive(message) {
  if (message.disconnected) return fail(message.disconnected)
  const req = pending.get(message.id)
  if (!req) return
  try {
    if (message.error) throw Error(message.error)
    let result = message.result
    if (message.chunk) {
      const { total, offset, chunk } = message
      if (!Number.isSafeInteger(total) || total <= 0 || total > MAX_RESPONSE || offset !== req.offset)
        throw Error('本地消息大小或顺序无效')
      req.buffer ??= new Uint8Array(total)
      if (req.buffer.length !== total) throw Error('本地消息长度不匹配')
      const bytes = atob(chunk)
      if (offset + bytes.length > total) throw Error('本地消息超出长度')
      for (let i = 0; i < bytes.length; i++) req.buffer[offset + i] = bytes.charCodeAt(i)
      req.offset += bytes.length
      if (!message.done) return
      if (req.offset !== total) throw Error('本地消息不完整')
      result = JSON.parse(new TextDecoder().decode(req.buffer))
    }
    pending.delete(message.id)
    req.resolve(result)
  } catch (error) {
    pending.delete(message.id)
    req.reject(error)
  }
}
async function nativeRequest(method, params) {
  if (disconnected) throw Error(disconnected)
  if (!port) {
    const connection = chrome.runtime.connect({ name: CHANNEL })
    port = connection
    connection.onMessage.addListener((msg) => {
      if (port === connection) receive(msg)
    })
    connection.onDisconnect.addListener(() => {
      const reason = chrome.runtime.lastError?.message
      if (port === connection) fail(reason || '扩展已断开连接。')
    })
  }
  if (REPOSITORY_METHODS.includes(method)) {
    const { dir, ...rest } = params
    const repositoryId = repos.get(dir)
    if (!repositoryId) throw Error('请重新打开仓库。')
    params = { ...rest, repositoryId }
  }
  const id = ++sequence
  const result = await new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, offset: 0, write: method === 'action' || method === 'init' })
    try {
      port.postMessage({ id, method, params })
    } catch {
      fail('无法连接 GitDeck 扩展，请重新加载页面。')
    }
  })
  if (method === 'open') repos.set(result.dir, result.repositoryId)
  return result
}

async function httpRequest(route, params) {
  const res = await fetch('/api/' + route, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-gitdeck': '1' },
    body: JSON.stringify(params),
  })
  const data = await res.json()
  if (!res.ok) throw Error(data.error || '请求失败')
  return data
}

export async function request(route, params = {}) {
  try {
    return await (isExtension ? nativeRequest(route, params) : httpRequest(route, params))
  } catch (error) {
    // The helper and HTTP server share the same application error messages.
    // Unknown messages (e.g. Git stderr) pass through unchanged.
    throw new Error(t(error.message), { cause: error })
  }
}
