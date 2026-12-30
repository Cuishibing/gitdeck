import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { join, extname, dirname } from 'node:path'
import { readFile, writeFile, readdir, mkdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { execFile } from 'node:child_process'
import { ensureDemo } from './sample.mjs'
import { action, history, patch, details, info, rootOf, home, demo, expand, run } from './git.mjs'

const dist = fileURLToPath(new URL('./dist/', import.meta.url))
const recentFile = join(home, 'recent.json')
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
}
await mkdir(home, { recursive: true })
let recent = await readFile(recentFile, 'utf8')
  .then(JSON.parse)
  .catch(() => [])
let registered = new Set()
const busy = new Set()
async function api(route, p) {
  if (route === 'quit') {
    if (busy.size) throw Error('Git 操作尚未完成，请稍后再试。')
    setTimeout(() => server.close(), 150)
    return { done: true }
  }
  if (route === 'recent') return { recent, demo, home: homedir() }
  if (route === 'browse') {
    const dir = expand(p.dir || homedir())
    const files = (await readdir(dir, { withFileTypes: true }))
      .filter((f) => f.isDirectory() && !f.name.startsWith('.'))
      .map((f) => ({ name: f.name, path: join(dir, f.name) }))
    return { dir, files: files.sort((a, b) => a.name.localeCompare(b.name)), parent: dirname(dir) }
  }
  if (route === 'init') {
    const dir = expand(p.dir)
    if (await rootOf(dir).catch(() => false)) throw Error('该目录已在 Git 仓库中，请直接打开。')
    if (!(await stat(dir)).isDirectory()) throw Error('请选择一个文件夹。')
    await run(dir, ['init'])
    return { dir }
  }
  if (route === 'open') {
    if (p.dir === demo) await ensureDemo()
    const dir = await rootOf(p.dir)
    const data = await info(dir)
    registered.add(dir)
    if (recent[0] !== dir) {
      recent = [dir, ...recent.filter((x) => x !== dir)].slice(0, 15)
      await writeFile(recentFile, JSON.stringify(recent), { mode: 0o600 })
    }
    return data
  }
  if (!registered.has(p.dir)) throw Error('请重新打开仓库')
  if (route === 'action') {
    if (busy.has(p.dir)) throw Error('当前仓库有操作正在执行')
    busy.add(p.dir)
    try {
      await action(p.dir, p)
      return { done: true }
    } finally {
      busy.delete(p.dir)
    }
  }
  if (route === 'info') return info(p.dir)
  if (route === 'log') return history(p.dir, p)
  if (route === 'details') return details(p.dir, p)
  if (route === 'patch') return patch(p.dir, p)
  throw Error('未知请求')
}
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
      const message = e.message.includes('not a git repository')
        ? '该文件夹不是 Git 仓库，请选择包含 .git 的项目或初始化仓库。'
        : e.message
      res.writeHead(400).end(JSON.stringify({ error: message }))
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
