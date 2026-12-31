import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect, run } from './host.mjs'

const sessions = new Map()
const call = (dir, method, params) => sessions.get(dir)(method, params)
const info = (dir) => call(dir, 'info')
const files = async (dir) => (await info(dir)).changes
const history = (dir, p) => call(dir, 'log', p)
const details = (dir, p) => call(dir, 'details', p)
const patch = (dir, p) => call(dir, 'patch', p)
const action = (dir, p) => call(dir, 'action', p)

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'gitdeck-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const git = (...args) => run(dir, args)
  await git('init', '-b', 'main')
  await git('config', 'user.name', '测试')
  await git('config', 'user.email', 'test@example.com')
  await git('config', 'commit.gpgsign', 'false')
  await git('config', 'core.hooksPath', '/dev/null')
  const send = await connect(t)
  const { repositoryId } = await send('open', { dir })
  sessions.set(dir, (method, params) => send(method, { ...params, repositoryId }))
  t.after(() => sessions.delete(dir))
  const file = (path, value) => writeFile(join(dir, path), value)
  const doAction = (op, params = {}) => action(dir, { op, ...params })
  const commit = async (path, value) => {
    await file(path, value)
    await doAction('stage', { paths: [path] })
    await doAction('commit', { message: 'add ' + path })
    return (await info(dir)).head
  }
  return { dir, git, file, doAction, commit }
}

test('empty repository, untracked diff and first commit with a literal filename', async (t) => {
  const { dir, file, doAction } = await fixture(t)
  const path = '-目录 [*]中文.txt'
  assert.equal((await info(dir)).head, '')
  assert.deepEqual((await history(dir, {})).list, [])
  await file(path, 'hello\n')
  assert.match((await patch(dir, { path })).raw, /\+hello/)
  await doAction('stage', { paths: [path] })
  assert.match((await patch(dir, { path, staged: true })).raw, /\+hello/)
  await doAction('unstage', { paths: [path] })
  assert.equal((await files(dir))[0].x, '?')
  await doAction('stage', { paths: [path] })
  await doAction('commit', { message: '第一条提交\n\n说明' })
  const id = (await info(dir)).head
  const detail = await details(dir, { id })
  assert.equal(detail.body, '说明')
  assert.deepEqual(detail.files, [{ type: 'A', path, add: 1, del: 0, binary: false }])
  assert.match((await patch(dir, { id, path })).raw, /\+hello/)
  assert.equal((await history(dir, { query: '测试' })).list[0].id, id)
})
test('commit keeps unstaged edits to the same file, stash and restore', async (t) => {
  const { dir, git, file, doAction, commit } = await fixture(t)
  await commit('a', 'base')
  await file('a', 'staged')
  await doAction('stage', { paths: ['a'] })
  await file('a', 'working')
  await file('untracked', 'sample')
  await doAction('commit', { message: '只提交暂存内容' })
  assert.equal(await git('show', 'HEAD:a'), 'staged')
  assert.equal(await readFile(join(dir, 'a'), 'utf8'), 'working')
  await doAction('stash', { message: '保存' })
  assert.deepEqual(await files(dir), [])
  const { id, index } = (await info(dir)).stashes[0]
  await doAction('apply', { id })
  await doAction('drop', { id, index })
  assert.equal((await files(dir)).length, 2)
  await doAction('discard', { paths: ['a'] })
  assert.equal((await files(dir)).length, 1)
})
test('branch, switch, tag, merge, delete and revert', async (t) => {
  const { dir, doAction, commit } = await fixture(t)
  const start = await commit('a', 'base')
  await doAction('branch', { name: 'feature/test', id: start })
  const id = await commit('new.txt', 'text')
  await doAction('tag', { id, name: 'v1' })
  await doAction('switch', { name: 'main' })
  await doAction('merge', { id })
  await doAction('delete', { name: 'feature/test' })
  assert.equal((await info(dir)).head, id)
  await doAction('revert', { id })
  assert.equal((await history(dir, { branch: 'refs/tags/v1' })).list.length, 2)
  assert.equal((await history(dir, {})).list.length, 3)
  await assert.rejects(doAction('commit', { head: start, message: 'stale' }), /刷新/)
  await assert.rejects(doAction('stage', { paths: ['../secret'] }))
  await assert.rejects(doAction('branch', { name: '--invalid' }))
})
test('local remote: push, fetch, fast-forward pull and track', async (t) => {
  const { dir, git, doAction, commit } = await fixture(t)
  await commit('a', '1')
  const remote = join(dir, '.git', 'origin.git')
  await git('init', '--bare', '-b', 'main', remote)
  await git('remote', 'add', 'origin', remote)
  await doAction('push', { name: 'main', remote: 'origin', destination: 'main' })
  const second = await fixture(t)
  await second.git('remote', 'add', 'origin', remote)
  await second.git('pull', 'origin', 'main')
  const id = await second.commit('b', '2')
  await second.git('push', 'origin', 'main', 'main:refs/heads/review')
  await doAction('fetch')
  await doAction('pull')
  assert.equal((await info(dir)).head, id)
  await doAction('track', { name: 'origin/review' })
  assert.equal((await info(dir)).current, 'review')
})
test('compare revisions, resolve a merge conflict and commit the result', async (t) => {
  const { dir, doAction, commit } = await fixture(t)
  await commit('file.txt', 'base\n')
  await doAction('branch', { name: 'topic' })
  const id = await commit('file.txt', 'topic\n')
  await doAction('switch', { name: 'main' })
  const main = await commit('file.txt', 'main\n')
  const comparison = await details(dir, { base: main, id })
  assert.equal(comparison.files[0].add, 1)
  assert.match((await patch(dir, { base: main, id, path: 'file.txt' })).raw, /-main\n\+topic/)
  await assert.rejects(doAction('merge', { id }))
  assert.equal((await info(dir)).operation, 'MERGE_HEAD')
  assert.equal((await files(dir))[0].conflict, true)
  assert.match((await patch(dir, { path: 'file.txt' })).content, /<<<<<<< HEAD/)
  await doAction('theirs', { paths: ['file.txt'] })
  await doAction('stage', { paths: ['file.txt'] })
  await doAction('commit', { message: 'resolve merge' })
  assert.equal((await history(dir, {})).list[0].parents.length, 2)
  assert.equal((await info(dir)).operation, '')
  assert.equal(await readFile(join(dir, 'file.txt'), 'utf8'), 'topic\n')
})

test('compare a branch with the live worktree both ways without touching the index', async (t) => {
  const { dir, git, file, doAction, commit } = await fixture(t)
  const initial = await commit('shared', 'first\n')
  const path = '-new [1] 中文.txt'
  await doAction('branch', { name: 'topic' })
  const topic = await commit('other', 'topic only\n')
  await doAction('switch', { name: 'main' })
  await file('shared', 'index\n')
  await doAction('stage', { paths: ['shared'] })
  await file('shared', 'working\nmore\n')
  await file(path, 'new\n')
  await file('other', 'untracked here\n')
  await file('.gitignore', 'ignore-me\n')
  await file('ignore-me', 'ignored')
  const before = await readFile(join(dir, '.git/index'))
  const forward = { base: topic, id: 'worktree' }
  const reverse = { base: 'worktree', id: topic }
  const ahead = (await details(dir, forward)).files
  const behind = (await details(dir, reverse)).files
  assert.deepEqual(
    ahead.map((f) => [f.path, f.type, f.add, f.del]),
    [
      [path, 'A', 1, 0],
      ['.gitignore', 'A', 1, 0],
      ['other', 'M', 1, 1],
      ['shared', 'M', 2, 1],
    ]
  )
  assert.deepEqual(
    behind,
    ahead.map((f) => ({ ...f, type: f.type === 'A' ? 'D' : 'M', add: f.del, del: f.add }))
  )
  assert.match((await patch(dir, { ...reverse, path })).raw, /-new\n/)
  assert.match((await patch(dir, { ...forward, path: 'other' })).raw, /-topic only\n\+untracked here/)
  assert.match((await patch(dir, { ...reverse, path: 'shared' })).raw, /-working\n-more\n\+first/)
  assert.match((await patch(dir, { ...forward, path: 'shared' })).raw, /-first\n\+working\n\+more/)
  assert.equal((await details(dir, { base: initial, id: topic })).files[0].type, 'A')
  assert.equal((await details(dir, { base: topic, id: initial })).files[0].type, 'D')
  assert.deepEqual(await readFile(join(dir, '.git/index')), before)
  assert.equal(await git('show', ':shared'), 'index\n')
  assert.equal((await info(dir)).head, initial)
})

test('documents, index, versioned search, history, blame and checked writes', async (t) => {
  const { dir, file, git, commit } = await fixture(t)
  const path = '-test [x].go'
  const first = await commit(path, 'package main\nfunc Example() {}\n')
  const edit = (method, p = {}) => call(dir, method, { path, ...p })
  await file(path, 'package main\nfunc Example() {}\n// change\n')
  await file('extra.go', '// Example\n')
  await file('.gitignore', 'ignored.go\n')
  await file('ignored.go', 'Example')
  assert.deepEqual(await edit('projectFiles', { id: first }), [path])
  assert.deepEqual(await edit('projectFiles'), [path, '.gitignore', 'extra.go'])
  assert.equal((await edit('searchFiles', { query: 'example', id: first })).items[0].line, 2)
  assert.equal((await edit('searchFiles', { query: 'Example', namesOnly: true })).items.length, 2)
  assert.equal((await edit('fileHistory'))[0].id, first)
  const b = await edit('blame')
  assert.deepEqual(b.lines, [first, first, '0'.repeat(40)])
  assert.equal(b.commits[first].author, '测试')
  assert.equal((await edit('blame', { id: first })).lines.length, 2)
  const snap = await edit('readFile', { id: first })
  assert.equal((await edit('readFile', { id: 'index' })).text, snap.text)
  const { token } = await edit('readFile')
  const text = 'package main\nfunc Saved() {}\n'
  const saved = await edit('saveFile', { text, token })
  assert.notEqual(saved.token, token)
  assert.equal((await edit('readFile')).text, text)
  assert.equal(await git('diff', '--cached'), '')
  await assert.rejects(edit('saveFile', { id: first, text, token: saved.token }))
  await file(path, 'updated outside')
  await assert.rejects(edit('saveFile', { text, token: saved.token }), /磁盘文件/)
  assert.equal((await edit('readFile')).text, 'updated outside')
  await assert.rejects(edit('readFile', { path: '../bad' }))
  await assert.rejects(edit('readFile', { path: '.git/config' }))
  await assert.rejects(edit('external', { name: 'other', line: 1 }))
  await file(path, 'a\0b')
  await assert.rejects(edit('readFile'), /UTF-8/)
  if (process.platform !== 'win32') {
    const { symlink } = await import('node:fs/promises')
    await symlink('.git', join(dir, 'link'))
    await assert.rejects(edit('readFile', { path: 'link/config' }), /符号链接/)
  }
})
