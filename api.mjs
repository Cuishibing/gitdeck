import { join, dirname } from 'node:path'
import { readFile, writeFile, readdir, mkdir, stat, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { ensureDemo } from './sample.mjs'
import { action, history, patch, details, info, rootOf, home, demo, expand, run } from './git.mjs'

export function errorMessage(error) {
  const message = error?.message || '操作失败'
  return message.includes('not a git repository')
    ? '该文件夹不是 Git 仓库，请选择包含 .git 的项目或初始化仓库。'
    : message
}

export async function createApi({ native = false, quit } = {}) {
  const recentFile = join(home, 'recent.json')
  await mkdir(home, { recursive: true })
  let recent = await readFile(recentFile, 'utf8')
    .then(JSON.parse)
    .catch(() => [])
  // A native connection only accepts repository IDs minted by this helper.
  const registered = new Map()
  const repositoryIds = new Map()
  let saving = Promise.resolve()
  async function saveRecent() {
    const tmp = recentFile + '.' + randomUUID()
    try {
      await writeFile(tmp, JSON.stringify(recent), { mode: 0o600 })
      await rename(tmp, recentFile)
    } finally {
      await rm(tmp, { force: true })
    }
  }
  let preparingDemo
  const busy = new Set()
  return async function api(route, p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) throw Error('请求格式无效')
    if (route === 'quit' && quit) {
      if (busy.size) throw Error('Git 操作尚未完成，请稍后再试。')
      quit()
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
      if (p.dir === demo) {
        preparingDemo ??= ensureDemo().finally(() => {
          preparingDemo = undefined
        })
        await preparingDemo
      }
      const dir = await rootOf(p.dir)
      const data = await info(dir)
      const id = native ? (repositoryIds.get(dir) ?? randomUUID()) : dir
      registered.set(id, dir)
      if (native) {
        repositoryIds.set(dir, id)
        data.repositoryId = id
      }
      if (recent[0] !== dir) {
        recent = [dir, ...recent.filter((x) => x !== dir)].slice(0, 15)
        saving = saving.then(saveRecent, saveRecent)
        await saving
      }
      return data
    }
    const dir = registered.get(native ? p.repositoryId : p.dir)
    if (!dir) throw Error('请重新打开仓库')
    if (route === 'action') {
      if (busy.has(dir)) throw Error('当前仓库有操作正在执行')
      busy.add(dir)
      try {
        await action(dir, p)
        return { done: true }
      } finally {
        busy.delete(dir)
      }
    }
    if (route === 'info') return info(dir)
    if (route === 'log') return history(dir, p)
    if (route === 'details') return details(dir, p)
    if (route === 'patch') return patch(dir, p)
    throw Error('未知请求')
  }
}
