import { spawn } from 'node:child_process'
import { resolve, isAbsolute, relative, join, basename } from 'node:path'
import {
  realpath,
  lstat,
  readFile,
  access,
  mkdtemp,
  copyFile,
  rm,
  mkdir,
  stat,
  utimes,
} from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'

export const home = process.env.GITDECK_HOME || join(homedir(), '.gitdeck')
export const demo = join(home, 'orbit-web')
export function run(
  cwd,
  args,
  { input = '', ok = [0], timeout = 30000, binary = false, indexFile, objectDir } = {}
) {
  return new Promise((resolve, reject) => {
    // Keep literal path handling scoped to file commands. Inherited literal mode
    // interferes with the internal clean step of git stash -u on Git 2.39.
    const proc = spawn(
      'git',
      [
        '--no-pager',
        ...(indexFile ? ['-c', 'core.hooksPath=/dev/null', '-c', 'core.splitIndex=false'] : []),
        ...(['add', 'restore', 'checkout', 'reset', 'diff', 'diff-tree', 'ls-files'].includes(args[0])
          ? ['--literal-pathspecs']
          : []),
        '-c',
        'color.ui=false',
        ...args,
      ],
      {
        cwd,
        env: {
          ...process.env,
          ...(indexFile ? { GIT_INDEX_FILE: indexFile } : {}),
          ...(objectDir
            ? {
                GIT_OBJECT_DIRECTORY: objectDir.temp,
                GIT_ALTERNATE_OBJECT_DIRECTORIES: JSON.stringify(objectDir.repo),
              }
            : {}),
          GIT_TERMINAL_PROMPT: '0',
          GIT_EDITOR: 'true',
          GIT_MERGE_AUTOEDIT: 'no',
          GIT_OPTIONAL_LOCKS: '0',
          LC_ALL: 'C',
        },
      }
    )
    const out = [],
      err = []
    let size = 0,
      problem
    const stop = (message) => {
      problem = message
      proc.kill('SIGKILL')
    }
    const timer = setTimeout(() => stop('操作超时，请检查网络或 Git 配置。'), timeout)
    proc.on('error', reject)
    for (const [stream, buffer] of [
      [proc.stdout, out],
      [proc.stderr, err],
    ])
      stream.on('data', (chunk) => {
        size += chunk.length
        if (size > 24 * 1024 * 1024) stop('输出超过 24 MB，请缩小查询范围。')
        else buffer.push(chunk)
      })
    proc.on('close', (code) => {
      clearTimeout(timer)
      const bytes = Buffer.concat(out)
      if (problem || !ok.includes(code)) {
        const message =
          problem || Buffer.concat(err).toString().trim() || bytes.toString().trim() || 'Git 操作失败'
        reject(new Error(message.replace(/(https?:\/\/)[^/\s@]+@/g, '$1***@').slice(0, 3000)))
      } else resolve(binary ? bytes : bytes.toString())
    })
    proc.stdin.on('error', () => {})
    proc.stdin.end(input)
  })
}
function assert(condition, message = '参数无效') {
  if (!condition) throw new Error(message)
}
const splitZ = (s) => s.split('\0').filter(Boolean)
const lines = (s) => s.trimEnd().split('\n').filter(Boolean)
export function expand(path) {
  assert(typeof path === 'string' && path)
  return path === '~'
    ? homedir()
    : path.startsWith('~/')
      ? join(homedir(), path.slice(2))
      : resolve(path)
}
export async function rootOf(path) {
  const folder = await realpath(expand(path))
  const root = (await run(folder, ['rev-parse', '--show-toplevel'])).replace(/\n$/, '')
  return realpath(root)
}
export async function files(dir) {
  const entries = splitZ(await run(dir, ['status', '--porcelain=v1', '-z', '-uall', '--no-renames']))
  return entries.map((line) => {
    const xy = line.slice(0, 2)
    return {
      x: xy[0],
      y: xy[1],
      path: line.slice(3),
      conflict: ['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'].includes(xy),
    }
  })
}
const hashPattern = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/
function oid(value) {
  assert(hashPattern.test(value))
  return value
}
function ref(value) {
  assert(
    typeof value === 'string' &&
      value.length > 0 &&
      !value.startsWith('-') &&
      !/[\s~^:?*\[\\]/.test(value) &&
      !value.includes('..') &&
      !value.includes('@{')
  )
  return value
}
function safePath(dir, path) {
  assert(
    typeof path === 'string' &&
      path &&
      !isAbsolute(path) &&
      !path.split('/').some((p) => p === '..' || p === '.' || !p || p.toLowerCase() === '.git')
  )
  return join(dir, path)
}
async function headOf(dir) {
  return (await run(dir, ['rev-parse', '--verify', '-q', 'HEAD'], { ok: [0, 1] })).trim()
}
async function refsOf(dir) {
  const refs = lines(
    await run(dir, [
      'for-each-ref',
      '--sort=refname',
      '--format=%(refname)%09%(objectname)%09%(*objectname)%09%(upstream:short)%09%(upstream:track,nobracket)%09%(symref)',
      'refs/heads',
      'refs/remotes',
      'refs/tags',
    ])
  )
  return refs
    .map((line) => {
      const [full, id, peeled, upstream, track, sym] = line.split('\t')
      const [, kind, ...name] = full.split('/')
      return { full, kind, name: name.join('/'), id: peeled || id, upstream, track, sym }
    })
    .filter((r) => !r.sym)
}
export async function info(dir) {
  const [head, current, refs, changes, remotes, stashes, gitDir, version] = await Promise.all([
    headOf(dir),
    run(dir, ['symbolic-ref', '--short', '-q', 'HEAD'], { ok: [0, 1] }),
    refsOf(dir),
    files(dir),
    run(dir, ['remote']),
    run(dir, ['stash', 'list', '--format=%H%x09%gs']),
    run(dir, ['rev-parse', '--absolute-git-dir']),
    run(dir, ['--version']),
  ])
  const stateFiles = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply']
  const operations = await Promise.all(
    stateFiles.map(async (name) =>
      access(join(gitDir.trim(), name))
        .then(() => name)
        .catch(() => null)
    )
  )
  return {
    dir,
    name: basename(dir),
    isDemo: dir === demo,
    version: version.trim().split(' (')[0],
    head,
    current: current.trim(),
    refs,
    changes,
    remotes: lines(remotes),
    operation: operations.find(Boolean),
    stashes: lines(stashes).map((line, index) => ({
      index,
      id: line.slice(0, line.indexOf('\t')),
      name: line.slice(line.indexOf('\t') + 1),
    })),
  }
}
export async function history(dir, { branch, limit, query, author, merges }) {
  const head = await headOf(dir)
  const count = Math.max(1, Math.min(5000, Number(limit) || 250))
  let range = ['--branches', '--tags', '--remotes', ...(head ? ['HEAD'] : [])]
  if (branch) {
    assert(/^refs\/(heads|remotes|tags)\//.test(ref(branch)))
    range = [branch]
  }
  const format = '%H%x00%P%x00%an%x00%ae%x00%at%x00%s'
  const s = await run(dir, [
    'log',
    '--date-order',
    '--no-show-signature',
    '-z',
    '--format=' + format,
    '-n',
    String(query ? 15000 : count + 1),
    ...(merges ? ['--no-merges'] : []),
    ...range,
    '--',
  ])
  const data = s.split('\0'),
    result = []
  const q = (query || '').toLowerCase().trim()
  for (let i = 0; i + 5 < data.length; i += 6) {
    const [id, parents, name, email, time, title] = data.slice(i, i + 6)
    if (author && email !== author) continue
    if (q && ![id, name, email, title].some((s) => s.toLowerCase().includes(q))) continue
    result.push({
      id,
      parents: parents.split(' ').filter(Boolean),
      name,
      email,
      time: Number(time) * 1000,
      title,
    })
    if (result.length > count) break
  }
  return { list: result.slice(0, count), more: result.length > count && count < 5000 }
}
async function diffBase(dir, id, base) {
  if (id === 'worktree') return ['diff', oid(base)]
  if (base === 'worktree') return ['diff', '-R', oid(id)]
  if (base) return ['diff', oid(base), oid(id)]
  const [hash, parent] = (await run(dir, ['rev-list', '--parents', '-1', oid(id), '--']))
    .trim()
    .split(' ')
  assert(hash === id)
  return parent ? ['diff', parent, id] : ['diff-tree', '-r', '--root', '--no-commit-id', id]
}
const flags = ['--no-ext-diff', '--no-textconv', '--no-renames']
// A separate index lets Git include untracked paths in the same comparison as
// tracked files, even when a path already exists on the other branch.
async function withDiffIndex(dir, id, base, path, fn) {
  if (id !== 'worktree' && base !== 'worktree') return fn()
  const untracked = await run(
    dir,
    ['ls-files', '--others', '--exclude-standard', '-z', '--', ...(path ? [path] : [])],
    { binary: true }
  )
  if (!untracked.length) return fn()
  const temp = await mkdtemp(join(tmpdir(), 'gitdeck-compare-'))
  const indexFile = join(temp, 'index')
  try {
    // Intent-to-add writes an empty blob. Keep even this object outside the repository.
    const gitPath = async (name) =>
      (await run(dir, ['rev-parse', '--git-path', name])).replace(/\n$/, '')
    const [source, objects] = await Promise.all([gitPath('index'), gitPath('objects')])
    const objectDir = { temp: join(temp, 'objects'), repo: resolve(dir, objects) }
    await mkdir(objectDir.temp)
    const sourceIndex = resolve(dir, source)
    try {
      const { mtimeMs } = await stat(sourceIndex)
      await copyFile(sourceIndex, indexFile)
      // Git uses the index timestamp to recheck same-size edits made during
      // the same second. A fresh timestamp on the copy can hide those edits.
      const timestamp = Math.floor(mtimeMs / 1000)
      await utimes(indexFile, timestamp, timestamp)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    await run(dir, ['add', '--intent-to-add', '--pathspec-from-file=-', '--pathspec-file-nul'], {
      indexFile,
      objectDir,
      input: untracked,
    })
    return await fn(indexFile, objectDir)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

export async function details(dir, { id, base }) {
  const args = await diffBase(dir, id, base)
  return withDiffIndex(dir, id, base, null, async (indexFile, objectDir) => {
    const [stats, status, body] = await Promise.all([
      run(dir, [...args, ...flags, '--numstat', '-z', '--'], { indexFile, objectDir }),
      run(dir, [...args, ...flags, '--name-status', '-z', '--'], { indexFile, objectDir }),
      base ? '' : run(dir, ['show', '--no-patch', '--format=%b', id]),
    ])
    const types = splitZ(status)
    return {
      body: body.trim(),
      files: splitZ(stats).map((line, i) => {
        const [a, d, ...parts] = line.split('\t')
        const path = parts.join('\t')
        assert(types[2 * i + 1] === path, '文件在比较期间发生变化，请刷新比较。')
        return {
          type: types[2 * i],
          path,
          add: Number(a) || 0,
          del: Number(d) || 0,
          binary: a === '-',
        }
      }),
    }
  })
}
export async function patch(dir, { id, base, path, staged, ignoreSpace, full }) {
  const abs = safePath(dir, path)
  const args = id ? await diffBase(dir, id, base) : ['diff', ...(staged ? ['--cached'] : [])]
  const opts = [...flags, '--patch', full ? '-U100000' : '-U5', ...(ignoreSpace ? ['-w'] : [])]
  if (!id && !staged) {
    const file = (await files(dir)).find((f) => f.path === path)
    if (file?.y === '?' || file?.conflict) {
      const stat = await lstat(abs).catch(() => null)
      if (!stat) return { raw: '', conflict: file.conflict }
      if (stat.isDirectory()) return { raw: '', submodule: true }
      const parent = relative(await realpath(dir), await realpath(resolve(abs, '..')))
      assert(parent !== '..' && !parent.startsWith('../'))
      if (file.conflict && !stat.isSymbolicLink()) {
        assert(stat.size < 2e6, '冲突文件过大，请使用外部编辑器')
        return { conflict: true, content: await readFile(abs, 'utf8') }
      }
      return {
        raw: await run(dir, ['diff', '--no-index', ...opts, '--', '/dev/null', path], { ok: [0, 1] }),
      }
    }
  }
  return withDiffIndex(dir, id, base, path, async (indexFile, objectDir) => ({
    raw: await run(dir, [...args, ...opts, '--', path], { indexFile, objectDir }),
  }))
}
export async function action(dir, p) {
  const { op, name, id, message, paths, head } = p
  if (head !== undefined) assert(head === (await headOf(dir)), '分支已更新，请刷新后重试。')
  const git = (...args) => run(dir, args, { timeout: 120000 })
  if (['stage', 'unstage', 'discard', 'ours', 'theirs'].includes(op)) {
    assert(Array.isArray(paths) && paths.length)
    for (const path of paths) safePath(dir, path)
    if (op === 'stage') return git('add', '-A', '--', ...paths)
    if (op === 'unstage') return git('reset', '-q', '--', ...paths)
    if (op === 'discard') return git('restore', '--worktree', '--', ...paths)
    return git('checkout', '--' + op, '--', ...paths)
  }
  switch (op) {
    case 'commit':
      assert(typeof message === 'string' && message.trim(), '请填写提交信息。')
      return run(dir, ['commit', '-F', '-'], { input: message, timeout: 120000 })
    case 'switch':
      return git('switch', '--', ref(name))
    case 'track':
      return git('switch', '--track', ref(name))
    case 'branch':
      return git('switch', '-c', ref(name), ...(id ? [oid(id)] : []))
    case 'delete':
      return git('branch', '-d', '--', ref(name))
    case 'merge':
      return git('merge', '--no-edit', '--', oid(id))
    case 'pick':
      return git('cherry-pick', oid(id))
    case 'revert':
      return git('revert', '--no-edit', oid(id))
    case 'tag':
      return git('tag', '--', ref(name), oid(id))
    case 'stash':
      return git('stash', 'push', '-u', ...(message ? ['-m', message] : []))
    case 'apply':
      return git('stash', 'apply', oid(id))
    case 'drop': {
      const stash = 'stash@{' + Number(p.index) + '}'
      assert((await git('rev-parse', '--verify', stash)).trim() === oid(id), '贮藏列表已更新，请刷新。')
      return git('stash', 'drop', stash)
    }
    case 'fetch':
      return git('fetch', '--all')
    case 'pull':
      return git('pull', '--ff-only')
    case 'push': {
      const current = (await git('symbolic-ref', '--short', 'HEAD')).trim()
      assert(name === current, '当前分支已改变，请刷新。')
      assert(lines(await git('remote')).includes(p.remote), '请选择已配置的远程仓库。')
      return git('push', '-u', ref(p.remote), 'HEAD:refs/heads/' + ref(p.destination))
    }
    default:
      throw new Error('不支持的操作')
  }
}
