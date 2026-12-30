import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { join, extname } from 'node:path'
import { readFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { createApi, errorMessage } from './api.mjs'

const dist = fileURLToPath(new URL('./dist/', import.meta.url))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
}
const api = await createApi({ quit: () => setTimeout(() => server.close(), 150) })
const server = createServer(async (req, res) => {
  const host = '127.0.0.1:' + server.address().port
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
  )
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-GitDeck-App', '1')
  if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://' + host))
    return res.writeHead(403).end()
  const path = req.url.split('?')[0]
  if (path.startsWith('/api/')) {
    if (
      req.method !== 'POST' ||
      req.headers['x-gitdeck'] !== '1' ||
      req.headers['content-type'] !== 'application/json'
    )
      return res.writeHead(403).end()
    res.setHeader('Content-Type', 'application/json')
    try {
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 1024 * 1024) throw Error('请求过大')
      }
      res.end(JSON.stringify(await api(path.slice(5), JSON.parse(raw))))
    } catch (e) {
      res.writeHead(400).end(JSON.stringify({ error: errorMessage(e) }))
    }
  } else {
    const file = path === '/' ? 'index.html' : path.slice(1)
    if (!/^(assets\/)?[\w.-]+$/.test(file) || !types[extname(file)]) return res.writeHead(404).end()
    try {
      const bytes = await readFile(join(dist, file))
      res.writeHead(200, { 'Content-Type': types[extname(file)] }).end(bytes)
    } catch {
      res.writeHead(404).end()
    }
  }
})
const launchApp = process.argv.includes('--app')
const launchBrowser = launchApp || process.argv.includes('--open')
const port = Number(process.env.PORT || 4317)
function openBrowser(url) {
  const mac = process.platform === 'darwin',
    win = process.platform === 'win32'
  const args =
    launchApp && mac
      ? ['-na', 'Google Chrome', '--args', '--app=' + url]
      : mac
        ? ['-a', 'Google Chrome', url]
        : win
          ? ['/c', 'start', '', url]
          : [url]
  execFile(mac ? 'open' : win ? 'cmd' : 'xdg-open', args, (err) => {
    if (err) console.log('请在 Chrome 打开 ' + url)
  })
}
server.on('error', async (err) => {
  if (err.code === 'EADDRINUSE' && launchBrowser) {
    const url = 'http://127.0.0.1:' + port
    const response = await fetch(url, {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(1500),
    }).catch(() => null)
    if (response?.headers.get('X-GitDeck-App') === '1') return openBrowser(url)
    return server.listen(0, '127.0.0.1')
  }
  console.error(err.message)
  process.exitCode = 1
})
server.on('listening', () => {
  const url = 'http://127.0.0.1:' + server.address().port
  console.log('GitDeck  ' + url + '   Ctrl+C 停止服务')
  if (launchBrowser) openBrowser(url)
})
server.listen(port, '127.0.0.1')
