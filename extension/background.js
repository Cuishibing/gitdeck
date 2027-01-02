import { HOST, EXPECTED_ID } from './host.js' // Generated for the distribution channel.
import { CHANNEL, PROTOCOL, METHODS, MAX_REQUEST, FILE_METHODS, helperStatus } from './protocol.js'

const pageUrl = chrome.runtime.getURL('index.html')
const clients = new Set()
const pending = new Map()
let native,
  nextId = 0,
  ready = false,
  helperVersion,
  handshakeTimer

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: pageUrl }))

function post(client, msg) {
  if (!clients.has(client)) return
  try {
    client.postMessage(msg)
  } catch {
    /* tab was closed */
  }
}
function stop(reason, mismatch) {
  clearTimeout(handshakeTimer)
  const old = native
  native = undefined
  ready = false
  old?.disconnect()
  for (const req of pending.values()) clearTimeout(req.timer)
  pending.clear()
  if (reason) {
    for (const client of clients) post(client, { disconnected: reason, mismatch })
  }
}
function release() {
  if (!clients.size && !pending.size) stop()
}
function send(req) {
  if (FILE_METHODS.includes(req.message.method) && helperStatus(helperVersion) === 'required') {
    clearTimeout(req.timer)
    pending.delete(req.message.id)
    post(req.client, { id: req.id, error: '请更新本地助手以使用项目文件功能。' })
    return
  }
  try {
    native.postMessage(req.message)
    req.message = null
  } catch {
    stop('本地助手消息发送失败。')
  }
}
function connect() {
  if (EXPECTED_ID && chrome.runtime.id !== EXPECTED_ID)
    return stop('扩展 ID 与助手不匹配，请检查安装的版本。')
  const port = chrome.runtime.connectNative(HOST)
  native = port
  handshakeTimer = setTimeout(() => stop('本地助手启动超时。'), 15000)
  port.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError?.message
    if (native === port) stop(error || '本地助手已断开。')
  })
  port.onMessage.addListener((msg) => {
    if (native !== port) return
    if (!ready) {
      if (!msg.hello || msg.protocol !== PROTOCOL)
        return stop('协议不匹配，请更新扩展和本地助手。', {
          version: msg.version,
          protocol: msg.protocol,
        })
      helperVersion = msg.version
      clearTimeout(handshakeTimer)
      ready = true
      for (const req of pending.values()) send(req)
      return
    }
    const req = pending.get(msg.id)
    if (!req) return
    post(req.client, { ...msg, id: req.id })
    if (!msg.chunk || msg.done) {
      clearTimeout(req.timer)
      pending.delete(msg.id)
      release()
    }
  })
}

// No external messaging or content scripts. One shared helper serializes writes
// across tabs. Keep in-flight operations alive after their original tab closes.
chrome.runtime.onConnect.addListener((client) => {
  if (
    client.name !== CHANNEL ||
    client.sender?.id !== chrome.runtime.id ||
    client.sender.url !== pageUrl
  ) {
    client.disconnect()
    return
  }
  clients.add(client)
  client.onDisconnect.addListener(() => {
    clients.delete(client)
    release()
  })
  client.onMessage.addListener(({ id, method, params }) => {
    if (!Number.isSafeInteger(id) || !METHODS.includes(method))
      return post(client, { id, error: '请求无效' })
    if (pending.size >= 64) return post(client, { id, error: '当前请求过多，请稍后重试。' })
    const key = ++nextId
    const message = { id: key, method, params, protocol: PROTOCOL }
    if (new TextEncoder().encode(JSON.stringify(message)).length > MAX_REQUEST)
      return post(client, { id, error: '请求超过 1 MB，请缩小操作范围。' })
    const timer = setTimeout(() => {
      pending.delete(key)
      post(client, { id, error: '操作超时，请检查仓库状态后再操作。' })
      release()
    }, 180000)
    const req = { id, client, message, timer }
    pending.set(key, req)
    if (!native) {
      try {
        connect()
      } catch {
        stop('无法启动本地助手，请检查扩展权限。')
      }
    } else if (ready) send(req)
  })
})
