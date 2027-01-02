import { t } from './i18n'
import React, { useState, useMemo, useEffect, useRef } from 'react'
import {
  ArrowLeftRight,
  Pencil,
  Save,
  FolderOpen,
  ArrowRight,
  Files,
  RefreshCw,
  Tag,
  Cloud,
  Columns2,
  Rows2,
  ChevronDown,
  ChevronRight,
  Plus,
  Minus,
  Undo2,
  GitCommitHorizontal,
  FileDiff,
  FileCheck2,
  GitBranch,
  RemoveFormatting,
  UnfoldVertical,
  FoldVertical,
} from 'lucide-react'
import hljs from 'highlight.js/lib/common'
import {
  useApp,
  IconButton,
  FileName,
  FileIcon,
  FileTree,
  FileTreeControls,
  useFileTree,
  Modal,
  Pop,
  useData,
} from './ui'

import { docKey, normalize } from './documents'
const CodeEditor = React.lazy(() => import('./CodeEditor'))
import { RefMenu } from './RefSearch'

export const WORKTREE = {
  id: 'worktree',
  full: 'worktree',
  kind: 'worktree',
  get name() {
    return t('当前工作区')
  },
}

function parseDiff(raw) {
  const result = []
  let a = 0,
    b = 0,
    hunk = false
  const lines = raw.split('\n')
  for (const line of lines) {
    const match = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
    if (match) {
      hunk = true
      a = Number(match[1])
      b = Number(match[2])
      result.push({ hunk: line })
      continue
    }
    if (!hunk || !line) continue
    const op = line[0],
      content = line.slice(1)
    if (op === ' ') result.push({ a: a++, b: b++, content, op })
    if (op === '-') result.push({ a: a++, content, op })
    if (op === '+') result.push({ b: b++, content, op })
    if (op === '\\') result.push({ hunk: line })
  }
  return result
}
function sideBySide(lines) {
  const rows = []
  let minus = [],
    plus = []
  function flush() {
    for (let i = 0; i < Math.max(minus.length, plus.length); i++)
      rows.push({ left: minus[i], right: plus[i] })
    minus = []
    plus = []
  }
  for (const line of lines) {
    if (line.op === '-') minus.push(line)
    else if (line.op === '+') plus.push(line)
    else {
      flush()
      rows.push(line.hunk ? line : { left: line, right: line })
    }
  }
  flush()
  return rows
}
function Code({ line, lang }) {
  if (!line) return null
  if (!lang || line.content.length > 1500) return line.content
  return (
    <span
      dangerouslySetInnerHTML={{
        __html: hljs.highlight(line.content, { language: lang, ignoreIllegals: true }).value,
      }}
    />
  )
}
function changeClass(line) {
  return !line ? 'missing' : line.op === '-' ? 'removed' : line.op === '+' ? 'added' : ''
}
function useDiffOptions() {
  const [full, setFull] = useState(false)
  const [ignoreSpace, setIgnore] = useState(false)
  return { full, setFull, ignoreSpace, setIgnore }
}
function Diff({ file, id, base, staged = false, comparison, options, refreshKey }) {
  const { repo: r, revision, settings, configure, dialog, act, busy } = useApp()
  const { docs, diff } = useApp()
  const workLeft = base === WORKTREE.id
  const workRight = id === WORKTREE.id || (!id && !staged)
  const canEdit =
    (workLeft || workRight) && !file.binary && !file.conflict && file.type !== (workLeft ? 'A' : 'D')
  function openAt(side, number) {
    const rev = side === 'left' ? base || diff?.parent || (staged ? r.head : '') : id
    docs.open(file.path, rev === WORKTREE.id ? '' : rev || '', number)
  }
  const [editPath, setEditPath] = useState(null)
  const editing = canEdit && editPath === file.path
  const doc = docs.tabs.find((d) => d.key === docKey(file.path))
  const other = workLeft ? id : base || 'index'
  const snapshot = useData(
    'readFile',
    editing ? { dir: r.dir, id: other, path: file.path, optional: true } : null,
    revision
  )
  const { full, setFull, ignoreSpace, setIgnore } = options
  const unified = settings.unified
  const { data, error } = useData(
    'patch',
    { dir: r.dir, path: file.path, id, base, staged, full, ignoreSpace },
    [refreshKey, revision]
  )
  const ref = useRef()
  useEffect(() => {
    ref.current?.scrollTo(0, 0)
  }, [file.path, staged, id, base])
  const lines = useMemo(() => (data?.raw?.length < 2000000 ? parseDiff(data.raw) : []), [data])
  const rows = useMemo(() => (unified ? lines : sideBySide(lines)), [lines, unified])
  const ext = file.path.split('.').pop().toLowerCase()
  const language = { tsx: 'typescript', jsx: 'javascript' }[ext] || ext
  const lang = lines.length < 2000 && hljs.getLanguage(language) ? language : null
  const added = lines.filter((x) => x.op === '+').length,
    deleted = lines.filter((x) => x.op === '-').length
  const left = comparison ? comparison.left.name : id ? t('父提交') : staged ? 'HEAD' : t('暂存区')
  const right = comparison
    ? comparison.right.name
    : id
      ? id.slice(0, 8)
      : staged
        ? t('暂存区')
        : t('工作区')
  return (
    <div className="diff">
      <div className="pane-head">
        <FileIcon path={file.path} />
        <strong className="ellipsis" title={file.path}>
          {file.path}
        </strong>
        <span className="add">+{added}</span>
        <span className="del">−{deleted}</span>
        <span className="grow" />
        <IconButton
          label={t('在项目文件中打开')}
          icon={FolderOpen}
          onClick={() => openAt(file.type === 'D' || (workLeft && file.type !== 'A') ? 'left' : 'right')}
        />
        {canEdit && (
          <IconButton
            label={editing ? t('返回差异视图') : t('编辑工作区文件')}
            className={editing ? 'active' : ''}
            icon={Pencil}
            onClick={() => {
              if (!editing && !docs.ensure(file.path)) return
              setEditPath(editing ? null : file.path)
            }}
          />
        )}
        {editing ? (
          <IconButton
            icon={Save}
            label={t('保存') + ' (⌘ S)'}
            disabled={!doc?.dirty || doc.saving}
            className={doc?.dirty ? 'active' : ''}
            onClick={() => docs.save(doc)}
          />
        ) : (
          <>
            <IconButton
              icon={RemoveFormatting}
              label={t('忽略空白变更')}
              className={ignoreSpace ? 'active' : ''}
              onClick={() => setIgnore(!ignoreSpace)}
            />
            <IconButton
              icon={full ? FoldVertical : UnfoldVertical}
              label={full ? t('仅显示差异附近') : t('展开全部上下文')}
              className={full ? 'active' : ''}
              onClick={() => setFull(!full)}
            />
            <i className="divider" />
            <IconButton
              icon={Columns2}
              label={t('并排视图')}
              className={!unified ? 'active' : ''}
              onClick={() => configure('unified', false)}
            />
            <IconButton
              icon={Rows2}
              label={t('统一视图')}
              className={unified ? 'active' : ''}
              onClick={() => configure('unified', true)}
            />
          </>
        )}
      </div>
      {editing ? (
        <>
          <div className="diff-labels row">
            <span>
              {left}
              {workLeft ? ' ✎' : ''}
            </span>
            <span>
              {right}
              {workRight ? ' ✎' : ''}
            </span>
          </div>
          {doc?.error || snapshot.error ? (
            <div className="empty">{doc?.error || snapshot.error}</div>
          ) : doc?.original !== undefined && snapshot.data ? (
            <React.Suspense fallback={<div className="empty">…</div>}>
              <CodeEditor
                key={file.path}
                doc={doc}
                reverse={workLeft}
                other={normalize(snapshot.data.text)}
              />
            </React.Suspense>
          ) : (
            <div className="empty">…</div>
          )}
        </>
      ) : data?.conflict ? (
        <div className="conflict">
          <p>{t('请在本地编辑器处理冲突后暂存文件，或选用一侧的完整文件再暂存。')}</p>
          <div className="row">
            {['ours', 'theirs'].map((op, i) => (
              <button
                className="secondary"
                key={op}
                onClick={() =>
                  dialog({
                    op,
                    paths: [file.path],
                    title: t('解决冲突'),
                    text: i
                      ? t('用传入版本覆盖 {path} 的工作区内容？', { path: file.path })
                      : t('用当前版本覆盖 {path} 的工作区内容？', { path: file.path }),
                    ok: t('覆盖'),
                    danger: true,
                  })
                }
              >
                {i ? t('使用传入版本') : t('使用当前版本')}
              </button>
            ))}
            <button
              className="primary"
              disabled={busy}
              onClick={() => act({ op: 'stage', paths: [file.path] }, t('已暂存文件'))}
            >
              {t('标记为已解决')}
            </button>
          </div>
          <pre>{data.content}</pre>
        </div>
      ) : (
        <>
          {!!lines.length && (
            <div className="diff-labels row">
              {unified ? (
                <span>
                  {left} → {right}
                </span>
              ) : (
                <>
                  <span title={left}>{left}</span>
                  <span title={right}>{right}</span>
                </>
              )}
            </div>
          )}
          <div className="code-scroll" ref={ref}>
            {error ? (
              <div className="empty danger">{error}</div>
            ) : !lines.length ? (
              <div className="empty">
                <FileDiff size={32} />
                {!data
                  ? t('正在读取差异…')
                  : data.raw?.includes('Binary files')
                    ? t('二进制文件无法显示文本差异')
                    : data.raw?.length >= 2000000
                      ? t('差异超过 2 MB，请使用本地编辑器查看')
                      : data.submodule
                        ? t('嵌套仓库或子模块')
                        : t('没有可显示的文本差异')}
              </div>
            ) : (
              <table className="code-table">
                <colgroup>
                  <col style={{ width: 47 }} />
                  {unified ? <col style={{ width: 47 }} /> : <col />}
                  {!unified && <col style={{ width: 47 }} />}
                  <col />
                </colgroup>
                <tbody>
                  {rows.map((row, i) =>
                    row.hunk ? (
                      <tr key={i}>
                        <td colSpan={unified ? 3 : 4} className="hunk">
                          {row.hunk}
                        </td>
                      </tr>
                    ) : unified ? (
                      <tr
                        className={changeClass(row)}
                        key={i}
                        onDoubleClick={() => openAt(row.b ? 'right' : 'left', row.b || row.a)}
                      >
                        <td className="ln">{row.a}</td>
                        <td className="ln">{row.b}</td>
                        <td>
                          <b>{row.op}</b>
                          <Code line={row} lang={lang} />
                        </td>
                      </tr>
                    ) : (
                      <tr key={i}>
                        {[row.left, row.right].map((line, j) => (
                          <React.Fragment key={j}>
                            <td className={'ln ' + changeClass(line)}>{j ? line?.b : line?.a}</td>
                            <td
                              className={changeClass(line)}
                              onDoubleClick={() =>
                                line && openAt(j ? 'right' : 'left', j ? line.b : line.a)
                              }
                            >
                              <b>{line?.op}</b>
                              <Code line={line} lang={lang} />
                            </td>
                          </React.Fragment>
                        ))}
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  )
}
function CompareEndpoint({ side, value, other, change }) {
  const { repo } = useApp()
  const refs = other.id === WORKTREE.id ? repo.refs : [WORKTREE, ...repo.refs]
  const Icon =
    { worktree: Files, commit: GitCommitHorizontal, remotes: Cloud, tags: Tag }[value.kind] || GitBranch
  return (
    <Pop
      className="select compare-select"
      label={side}
      title={value.name + (value.kind === 'worktree' ? '' : ' · ' + value.id)}
      trigger={
        <>
          <Icon size={15} />
          <span className="ellipsis">{value.name}</span>
          <ChevronDown size={13} />
        </>
      }
    >
      <RefMenu
        refs={refs}
        selected={value.full}
        allowAll={false}
        choose={(full) => change(refs.find((item) => item.full === full))}
      />
    </Pop>
  )
}

function CompareHeader({ diff, setDiff, refresh }) {
  const { left, right } = diff
  return (
    <div className="row compare-header">
      <CompareEndpoint
        side={t('左侧比较对象')}
        value={left}
        other={right}
        change={(value) => setDiff({ ...diff, left: value })}
      />
      <ArrowRight size={17} className="muted" />
      <CompareEndpoint
        side={t('右侧比较对象')}
        value={right}
        other={left}
        change={(value) => setDiff({ ...diff, right: value })}
      />
      <button className="swap" onClick={() => setDiff({ ...diff, left: right, right: left })}>
        <ArrowLeftRight size={15} />
        {t('交换方向')}
      </button>
      {(left.id === WORKTREE.id || right.id === WORKTREE.id) && (
        <IconButton icon={RefreshCw} label={t('刷新工作区比较')} onClick={refresh} />
      )}
    </div>
  )
}

export function DiffModal() {
  const { diff, setDiff, repo, revision } = useApp()
  const [refreshKey, refresh] = useState(0)
  const options = useDiffOptions()
  const tree = useFileTree()
  const comparing = !!diff.left
  const base = diff.left?.id
  const id = diff.right?.id || diff.id
  const { data, error, loading } = useData('details', comparing ? { dir: repo.dir, id, base } : null, [
    refreshKey,
    revision,
  ])
  const files = diff.files || data?.files || []
  const file = files.find((f) => f.path === diff.path) || files[0]
  const selectedRow = useRef(null)
  React.useLayoutEffect(() => {
    selectedRow.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [file, tree.flat, tree.collapsed])
  return (
    <Modal
      title={comparing ? diff.left.name + ' → ' + diff.right.name : id.slice(0, 8) + ' · ' + diff.title}
      header={
        comparing ? (
          <CompareHeader diff={diff} setDiff={setDiff} refresh={() => refresh((n) => n + 1)} />
        ) : null
      }
      className="diff-modal"
      width="94vw"
      close={() => setDiff(null)}
    >
      {!file ? (
        <div className={'empty ' + (error ? 'danger' : '')}>
          <FileDiff size={32} />
          {error || (loading ? t('正在比较…') : t('两侧文件内容相同'))}
        </div>
      ) : (
        <div className="diff-layout">
          <div className="diff-files">
            <div className="compare-summary">
              <div className="row">
                <strong>{t('变更文件')}</strong>
                <span className="count">{files.length}</span>
                <span className="grow" />
                <FileTreeControls tree={tree} selectedPath={file.path} />
              </div>
              <div className="row compare-stats">
                <span className="add">+{files.reduce((n, f) => n + f.add, 0)}</span>
                <span className="del">−{files.reduce((n, f) => n + f.del, 0)}</span>
              </div>
            </div>
            <div className="diff-file-scroll">
              <div className={tree.flat ? 'flat-list' : 'diff-tree'}>
                <FileTree
                  files={files}
                  tree={tree}
                  render={(f, depth) => (
                    <button
                      ref={f === file ? selectedRow : null}
                      className={'file row ' + (f.path === file.path ? 'selected' : '')}
                      style={{ '--depth': depth }}
                      aria-current={f === file ? 'true' : undefined}
                      title={f.path}
                      onClick={() => setDiff({ ...diff, path: f.path })}
                    >
                      <FileName flat={tree.flat} file={f} />
                    </button>
                  )}
                />
              </div>
            </div>
          </div>
          <Diff
            file={file}
            id={id}
            base={base}
            comparison={comparing ? diff : null}
            options={options}
            refreshKey={refreshKey}
          />
        </div>
      )}
    </Modal>
  )
}
function ChangeGroup({ name, items, selected, select, stage, conflict = false }) {
  const { dialog, act, busy } = useApp()
  const [fold, setFold] = useState(false)
  const Arrow = fold ? ChevronRight : ChevronDown
  const toggle = (list) =>
    act(
      { op: stage ? 'unstage' : 'stage', paths: list.map((f) => f.path) },
      stage ? t('已取消暂存') : t('已暂存更改')
    )
  return (
    <div className="change-group">
      <div className="row">
        <button className="grow" onClick={() => setFold(!fold)}>
          <Arrow size={14} />
          {name}
          <span className="count">{items.length}</span>
        </button>
        {!conflict && (
          <IconButton
            icon={stage ? Minus : Plus}
            label={stage ? t('全部取消暂存') : t('全部暂存')}
            disabled={!items.length || busy}
            onClick={() => toggle(items)}
          />
        )}
      </div>
      {!fold &&
        items.map((f) => (
          <div className={'change row ' + (selected === f ? 'selected' : '')} key={f.path}>
            {!conflict && (
              <input
                aria-label={
                  stage ? t('取消暂存 {path}', { path: f.path }) : t('暂存 {path}', { path: f.path })
                }
                type="checkbox"
                checked={!!stage}
                disabled={busy}
                onChange={() => {
                  select({ path: f.path, staged: !stage })
                  toggle([f])
                }}
              />
            )}
            <button className="file row" title={f.path} onClick={() => select(f)}>
              <FileName flat file={f} />
            </button>
            {!conflict && !stage && f.type !== '?' && (
              <IconButton
                icon={Undo2}
                size={14}
                label={t('回滚未暂存的更改')}
                onClick={() =>
                  dialog({
                    op: 'discard',
                    paths: [f.path],
                    title: t('回滚更改'),
                    text: t('丢弃 {path} 中未暂存的修改？此操作无法撤销。', { path: f.path }),
                    danger: true,
                    ok: t('回滚'),
                  })
                }
              />
            )}
          </div>
        ))}
    </div>
  )
}
export function Changes() {
  const { repo: r, act, busy } = useApp()
  const options = useDiffOptions()
  const key = 'draft:' + r.dir
  const [message, setMessage] = useState(() => sessionStorage.getItem(key) || '')
  const [choice, select] = useState(null)
  const staged = [],
    work = [],
    conflicts = []
  for (const f of r.changes) {
    if (f.conflict) {
      conflicts.push({ ...f, type: 'U' })
      continue
    }
    if (![' ', '?'].includes(f.x)) staged.push({ ...f, type: f.x, staged: true })
    if (f.y !== ' ') work.push({ ...f, type: f.y })
  }
  const all = [...conflicts, ...work, ...staged]
  const selected =
    all.find((f) => f.path === choice?.path && !!f.staged === !!choice?.staged) ||
    all.find((f) => f.path === choice?.path) ||
    conflicts[0] ||
    work.find((f) => /\.(tsx|js|java|py|ts|vue)$/.test(f.path)) ||
    all[0]
  function update(s) {
    setMessage(s)
    sessionStorage.setItem(key, s)
  }
  async function commit(e) {
    e.preventDefault()
    if (!staged.length || !message.trim() || busy || conflicts.length) return
    if (await act({ op: 'commit', message }, t('已提交到 {branch}', { branch: r.current || 'HEAD' })))
      update('')
  }
  return (
    <section className="changes">
      <div className="commit-pane">
        <div className="pane-head">
          <h1>{t('本地更改')}</h1>
          <span className="count">{r.changes.length}</span>
        </div>
        <div className="groups">
          {!!conflicts.length && (
            <ChangeGroup
              items={conflicts}
              conflict
              name={t('合并冲突')}
              selected={selected}
              select={select}
            />
          )}
          <ChangeGroup items={work} name={t('未暂存')} selected={selected} select={select} />
          <ChangeGroup items={staged} stage name={t('已暂存')} selected={selected} select={select} />
        </div>
        <form className="commit-form" onSubmit={commit}>
          <div className="row">
            <GitBranch size={15} />
            <span className="ellipsis">{r.current || r.head.slice(0, 8)}</span>
            <span className="grow" />
            <small>{t('已暂存 {count} 个文件', { count: staged.length })}</small>
          </div>
          <textarea
            value={message}
            placeholder={t('输入提交信息…')}
            onChange={(e) => update(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') commit(e)
            }}
          />
          <button
            className="primary"
            disabled={!staged.length || !message.trim() || busy || !!conflicts.length}
          >
            <GitCommitHorizontal size={17} />
            {t('提交')}
            <span>⌘ ↵</span>
          </button>
        </form>
      </div>
      {selected ? (
        <Diff file={selected} staged={selected.staged} options={options} />
      ) : (
        <div className="empty grow">
          <FileCheck2 size={40} />
          {t('工作区干净，没有待提交的更改')}
        </div>
      )}
    </section>
  )
}
