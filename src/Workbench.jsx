import React, { useEffect, useLayoutEffect, useRef, useState, useMemo } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  ArrowRight,
  Save,
  FileSearch,
  Search,
  History,
  GitCommitHorizontal,
  GitBranch,
  ChevronDown,
  Braces,
  LocateFixed,
  Rows3,
  UserRound,
  ExternalLink,
  X,
  FolderTree,
  FileCode2,
  Lock,
  FileText,
  ChevronsDownUp,
  ChevronsUpDown,
  TextCursorInput,
  CornerDownRight,
} from 'lucide-react'
import {
  FileTree,
  FileIcon,
  FileName,
  IconButton,
  Item,
  Modal,
  Pop,
  useApp,
  useData,
  request,
} from './ui'
import { RefMenu } from './RefSearch'
import { t, relativeTime } from './i18n'
import { grammar } from './symbols'
import { normalize, bufferText } from './documents'
import CodeEditor, { cursor, tools } from './CodeEditor'
import './workbench.css'

function ProjectTree({ paths, error }) {
  const { docs, repo } = useApp()
  const [filter, setFilter] = useState('')
  const [closed, setClosed] = useState(new Map())
  const [folded, setFold] = useState(null)
  const fold = folded ?? paths?.length > 1000
  const selected = docs.current
  const tree = useRef()
  useEffect(() => {
    if (!selected || selected.id !== docs.ref) return
    const dirs = selected.path.split('/')
    setClosed((old) => {
      const next = new Map(old)
      while (dirs.length > 1) {
        dirs.pop()
        next.set(dirs.join('/'), false)
      }
      return next
    })
    const frame = requestAnimationFrame(() =>
      tree.current?.querySelector('.selected')?.scrollIntoView({ block: 'nearest' })
    )
    return () => cancelAnimationFrame(frame)
  }, [selected?.key, docs.ref, paths])
  const files = useMemo(() => {
    const changed = new Map(repo.changes.map((f) => [f.path, f.y.trim() || f.x]))
    return (
      paths
        ?.filter((path) => path.toLowerCase().includes(filter.toLowerCase()))
        .map((path) => ({ path, type: docs.ref ? '' : changed.get(path) || '' })) || []
    )
  }, [paths, repo, filter, docs.ref])
  const refs = [{ id: '', name: t('当前工作区'), full: 'worktree', kind: 'worktree' }, ...repo.refs]
  const picked = refs.find((r) => r.id === docs.ref)
  return (
    <>
      <div className="project-controls">
        <div className="row">
          <Pop
            className="select"
            label={t('浏览版本')}
            trigger={
              <>
                <GitBranch size={14} />
                <span className="ellipsis">{picked?.name || docs.ref.slice(0, 8)}</span>
                <ChevronDown size={14} />
              </>
            }
          >
            <RefMenu
              refs={refs}
              allowAll={false}
              selected={picked?.full}
              choose={(full) => {
                docs.setRef(refs.find((r) => r.full === full).id)
                setFilter('')
              }}
            />
          </Pop>
          <IconButton
            icon={fold ? ChevronsUpDown : ChevronsDownUp}
            label={fold ? t('全部展开') : t('全部折叠')}
            onClick={() => {
              setFold(!fold)
              setClosed(new Map())
            }}
          />
        </div>
        <label className="row search">
          <Search size={14} />
          <input
            placeholder={t('筛选文件')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {filter && <IconButton icon={X} label={t('清空搜索')} onClick={() => setFilter('')} />}
        </label>
      </div>
      <div className="project-list" ref={tree}>
        {error || !paths || !files.length ? (
          <div className="ref-empty">{error || (!paths ? '…' : t('没有匹配的文件'))}</div>
        ) : (
          <FileTree
            files={files}
            tree={{
              flat: !!filter,
              closed,
              collapsed: fold,
              toggleDir: (path, value) => setClosed(new Map(closed).set(path, !value)),
            }}
            render={(f, depth) => (
              <button
                key={f.path}
                className={
                  'file row ' + (f.path === selected?.path && docs.ref === selected.id ? 'selected' : '')
                }
                title={f.path}
                style={{ '--depth': depth }}
                onClick={() => docs.open(f.path, docs.ref)}
              >
                <FileName file={f} flat={!!filter} />
              </button>
            )}
          />
        )}
      </div>
    </>
  )
}

function fuzzy(path, query) {
  let pos = 0
  for (const c of query.toLowerCase()) {
    pos = path.indexOf(c, pos)
    if (pos < 0) return false
    pos++
  }
  return true
}

function Finder({ paths }) {
  const { docs, repo } = useApp()
  const { mode } = docs.palette
  const [query, setQuery] = useState('')
  const [needle, setNeedle] = useState('')
  const [index, setIndex] = useState(0)
  const ref = useRef()
  const search = mode === 'search'
  const title = search ? t('全局搜索') : t('快速打开文件')
  useEffect(() => {
    const timer = setTimeout(() => setNeedle(query.trim()), 200)
    return () => clearTimeout(timer)
  }, [query])
  const { data, loading, error } = useData(
    'searchFiles',
    search && needle ? { dir: repo.dir, id: docs.ref, query: needle } : null
  )
  const files = useMemo(() => {
    if (search) return []
    const q = query.toLowerCase()
    return (paths || [])
      .filter((p) => fuzzy(p.toLowerCase(), q))
      .sort((a, b) => Number(b.toLowerCase().includes(q)) - Number(a.toLowerCase().includes(q)))
      .slice(0, 100)
      .map((path) => ({ path }))
  }, [paths, query, search])
  const items = search ? (query.trim() === needle ? data?.items || [] : []) : files
  function choose(item) {
    if (item) docs.open(item.path, docs.ref, item.line || 1)
  }
  useLayoutEffect(() => {
    ref.current?.querySelector('.selected')?.scrollIntoView({ block: 'nearest' })
  }, [index])
  return (
    <Modal title={title} close={() => docs.setPalette(null)} width={630} className="finder">
      <label className="row search">
        <Search size={16} />
        <input
          autoFocus
          aria-label={title}
          value={query}
          placeholder={search ? t('搜索文件内容') : t('输入文件名或路径')}
          onChange={(e) => {
            setQuery(e.target.value)
            setIndex(0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') choose(items[index])
            if (items.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
              e.preventDefault()
              setIndex((index + items.length + (e.key === 'ArrowDown' ? 1 : -1)) % items.length)
            }
          }}
        />
      </label>
      <div className="finder-list" ref={ref}>
        {items.map((item, i) => (
          <button className={index === i ? 'selected' : ''} key={i} onClick={() => choose(item)}>
            <FileIcon path={item.path} />
            <div className="ellipsis">
              {item.path}
              {item.line ? ' · ' + item.line : ''}
              {item.label && <small className="ellipsis">{item.label}</small>}
            </div>
          </button>
        ))}
        {error ? (
          <div className="ref-empty danger">{error}</div>
        ) : loading ? (
          <div className="ref-empty">…</div>
        ) : (
          !items.length &&
          query.trim() === needle &&
          needle && <div className="ref-empty">{t('没有匹配结果')}</div>
        )}
      </div>
      <div className="row muted">
        <span className="ellipsis">{docs.ref ? docs.ref.slice(0, 8) : t('当前工作区')}</span>
        <span className="grow" />
        {data?.more && t('仅展示部分结果')} ↑ ↓　↵
      </div>
    </Modal>
  )
}

function SideResults({ panel, close, choose }) {
  const { docs, jumpCommit } = useApp()
  return (
    <section className="code-results">
      <div className="row">
        <strong className="ellipsis" title={panel.title}>
          {panel.title}
        </strong>
        {panel.items && <span className="count">{panel.items.length}</span>}
        <span className="grow" />
        <IconButton icon={X} label={t('关闭')} onClick={close} />
      </div>
      <div className="result-scroll">
        {panel.error ? (
          <div className="ref-empty">{panel.error}</div>
        ) : !panel.items ? (
          <div className="ref-empty">…</div>
        ) : !panel.items.length ? (
          <div className="ref-empty">{t('没有匹配结果')}</div>
        ) : (
          panel.items.map((item, i) =>
            item.id ? (
              <div className="history-result" key={item.id}>
                <button title={item.summary} onClick={() => docs.open(panel.path, item.id)}>
                  <span className="ellipsis">{item.summary}</span>
                  <small className="ellipsis">
                    {item.id.slice(0, 8)} · {item.author} · {relativeTime(item.time)}
                  </small>
                </button>
                <IconButton
                  icon={GitCommitHorizontal}
                  label={t('提交详情')}
                  onClick={() => jumpCommit(item.id)}
                />
              </div>
            ) : (
              <button key={i} title={item.path + ' · ' + item.line} onClick={() => choose(item)}>
                <span className="ellipsis">
                  {item.name} <small>· {item.line}</small>
                </span>
                <small className="ellipsis">{item.path}</small>
                <code className="ellipsis">{item.label}</code>
              </button>
            )
          )
        )}
        {panel.more && <div className="ref-empty">{t('仅展示部分结果')}</div>}
      </div>
    </section>
  )
}

function relativeFile(current, at, paths) {
  const match = [...at.source.matchAll(/['"]([.][^'"]+)['"]/g)].find(
    (m) => at.column >= m.index && at.column <= m.index + m[0].length
  )
  if (!match) return
  const base = current.path.split('/').slice(0, -1)
  for (const part of match[1].split('/')) {
    if (part === '..') base.pop()
    else if (part !== '.') base.push(part)
  }
  const path = base.join('/')
  return paths?.find((p) => p === path || p.replace(/(?:\/index)?\.(?:[jt]sx?|json|py)$/, '') === path)
}

export default function Workbench() {
  const { docs, repo, revision, notify } = useApp()
  const doc = docs.current
  const [sidebar, setSidebar] = useState(null)
  const [panel, setPanel] = useState(null)
  const [annotate, setAnnotate] = useState(false)
  const editor = useRef(),
    job = useRef(),
    tabs = useRef()
  const dir = repo.dir
  const { data: paths, error } = useData('projectFiles', { dir, id: docs.ref }, docs.ref ? 0 : revision)
  const ready = bufferText(doc) !== undefined && !doc.error
  const { data: blame, error: blameError } = useData(
    'blame',
    annotate && ready && !doc.dirty ? { dir, path: doc.path, id: doc.id } : null,
    revision
  )
  useLayoutEffect(() => {
    setSidebar(document.getElementById('project-tree'))
  })
  useEffect(() => {
    tabs.current.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [doc?.key])
  useEffect(() => {
    if (blameError) {
      notify(blameError, true)
      setAnnotate(false)
    }
  }, [blameError])
  useEffect(() => {
    if (doc?.dirty) setAnnotate(false)
  }, [doc?.dirty])
  useEffect(
    () => () => {
      job.current?.abort()
    },
    [doc?.key]
  )
  useEffect(() => {
    setPanel((p) => (p && !p.items ? null : p))
  }, [doc?.key])
  function close() {
    job.current?.abort()
    setPanel(null)
  }
  async function lookup(kind, at = cursor(editor.current)) {
    const word = kind === 'symbols' ? '' : at.word
    const id = doc.id,
      path = doc.path
    if (kind === 'definition') {
      const file = doc.id === docs.ref && relativeFile(doc, at, paths)
      if (file) return docs.open(file, id, 1)
    }
    if (!word && !['symbols', 'history'].includes(kind)) return notify(t('请将光标放在标识符上'))
    const title =
      {
        history: t('文件历史'),
        symbols: t('文件符号'),
        definition: t('跳转到定义'),
        uses: t('查找使用地点'),
      }[kind] +
      ' · ' +
      (word && kind !== 'history' ? word : path.split('/').pop())
    close()
    const signal = (job.current = new AbortController()).signal
    setPanel({ title })
    try {
      if (kind === 'history') {
        const items = await request('fileHistory', { dir, path, id })
        if (!signal.aborted) setPanel({ title, path, items })
        return
      }
      if (!grammar(path)) throw Error(t('该语言暂不支持符号导航，请使用全局搜索。'))
      const result = word
        ? await request('searchFiles', { dir, id, query: word, namesOnly: true })
        : { items: [] }
      const candidates = [
        ...new Set([
          path,
          ...(word
            ? docs.tabs
                .filter((d) => d.id === id && d.dirty && bufferText(d).includes(word))
                .map((d) => d.path)
            : []),
          ...result.items.map((i) => i.path),
        ]),
      ].filter((p) => grammar(p))
      if (signal.aborted) return
      const worker = new Worker(new URL('./parser.worker.js', import.meta.url), { type: 'module' })
      signal.addEventListener('abort', () => worker.terminate(), { once: true })
      const items = []
      let more = result.more || candidates.length > 100
      try {
        for (const file of candidates.slice(0, 100)) {
          const buffer = docs.tabs.find((d) => d.path === file && d.id === id)
          let text = bufferText(buffer)
          if (text === undefined) {
            try {
              text = normalize((await request('readFile', { dir, id, path: file })).text)
            } catch {
              more = true
              continue
            }
          }
          if (signal.aborted) return
          const matches = await new Promise((resolve, reject) => {
            worker.onmessage = ({ data }) =>
              data.error ? reject(Error(data.error)) : resolve(data.items)
            worker.onerror = (e) => reject(Error(e.message || t('无法解析文件')))
            signal.onabort = () => reject(Error())
            worker.postMessage({ language: grammar(file), text, word, uses: kind === 'uses' })
          })
          items.push(...matches.map((m) => ({ ...m, path: file, idRef: id })))
          if (items.length >= 500) {
            more = true
            break
          }
        }
      } finally {
        signal.onabort = null
        worker.terminate()
      }
      if (signal.aborted) return
      if (kind === 'definition' && items.length === 1 && !more) {
        choose(items[0])
        setPanel(null)
      } else setPanel({ title, items: items.slice(0, 500), more })
    } catch (e) {
      if (!signal.aborted) setPanel({ title, error: e.message })
    }
  }
  function choose(item) {
    docs.open(item.path, item.idRef, item.line, item.column)
  }
  async function external(name) {
    try {
      await request('external', { dir, name, path: doc.path, line: cursor(editor.current).line })
    } catch (e) {
      notify(e.message, true)
    }
  }
  const nav = [
    ['definition', LocateFixed, t('跳转到定义') + ' (F12)'],
    ['uses', Rows3, t('查找使用地点') + ' (Shift+F12)'],
    ['symbols', Braces, t('文件符号')],
    ['history', History, t('文件历史')],
  ]
  return (
    <section className="workbench">
      {sidebar && createPortal(<ProjectTree paths={paths} error={error} />, sidebar)}
      <div className="row doc-tabs">
        <IconButton
          icon={ArrowLeft}
          label={t('后退')}
          disabled={!docs.trail.back.length}
          onClick={() => docs.travel('back')}
        />
        <IconButton
          icon={ArrowRight}
          label={t('前进')}
          disabled={!docs.trail.next.length}
          onClick={() => docs.travel('next')}
        />
        <div ref={tabs} className="row tab-strip">
          {docs.tabs.map((d) => (
            <div className={'row doc-tab ' + (doc === d ? 'active' : '')} key={d.key}>
              <button title={d.path} onClick={() => docs.open(d.path, d.id)}>
                <FileIcon path={d.path} />
                <span className="ellipsis">{d.path.split('/').pop()}</span>
                {d.id && <small>{d.id.slice(0, 7)}</small>}
                {d.dirty && <i className="dot" />}
              </button>
              <IconButton
                size={13}
                icon={X}
                label={t('关闭 {path}', { path: d.path })}
                onClick={() => docs.close(d)}
              />
            </div>
          ))}
        </div>
        <IconButton
          icon={FileSearch}
          label={t('快速打开文件') + ' (⌘ P)'}
          onClick={() => docs.show('files')}
        />
      </div>
      {!doc ? (
        <div className="pick-file empty">
          <FolderTree size={42} strokeWidth={1.4} />
          <h2>{t('项目文件')}</h2>
          <button onClick={() => docs.show('files')}>
            <FileCode2 size={16} />
            {t('快速打开文件')}
            <kbd>⌘ P</kbd>
          </button>
          <button onClick={() => docs.show('search')}>
            <Search size={16} />
            {t('全局搜索')}
            <kbd>⌘ ⇧ F</kbd>
          </button>
        </div>
      ) : (
        <>
          <div className="editor-tools row">
            <FileText size={15} />
            <span title={doc.path} className="ellipsis">
              {doc.path}
            </span>
            {doc.id && (
              <small className="row">
                <Lock size={12} />
                {t('只读')}
              </small>
            )}
            <span className="grow" />
            {ready && (
              <>
                {doc.id && (
                  <IconButton
                    icon={CornerDownRight}
                    label={t('打开工作区文件')}
                    onClick={() => docs.open(doc.path, '', cursor(editor.current).line)}
                  />
                )}
                <IconButton
                  icon={Search}
                  label={t('查找和替换')}
                  onClick={() => tools(editor.current, 'search')}
                />
                <IconButton
                  icon={TextCursorInput}
                  label={t('跳转到行')}
                  onClick={() => tools(editor.current, 'line')}
                />
                <i className="divider" />
                {nav.map(([key, icon, label]) => (
                  <IconButton key={key} label={label} icon={icon} onClick={() => lookup(key)} />
                ))}
                <IconButton
                  icon={UserRound}
                  disabled={doc.dirty}
                  label={t('逐行追溯') + ' (Git Blame)'}
                  className={annotate ? 'active' : ''}
                  onClick={() => setAnnotate(!annotate)}
                />
                {!doc.id && (
                  <>
                    <Pop
                      align="right"
                      label={t('在外部编辑器打开')}
                      disabled={doc.dirty}
                      className="icon"
                      trigger={<ExternalLink size={16} />}
                    >
                      {Object.entries({
                        code: 'VS Code',
                        cursor: 'Cursor',
                        idea: 'IntelliJ IDEA',
                        goland: 'GoLand',
                      }).map(([name, label]) => (
                        <Item key={name} label={label} onClick={() => external(name)} />
                      ))}
                    </Pop>
                    <i className="divider" />
                    <IconButton
                      label={t('保存') + ' (⌘ S)'}
                      icon={Save}
                      disabled={!doc.dirty || doc.saving}
                      className={doc.dirty ? 'active' : ''}
                      onClick={() => docs.save(doc)}
                    />
                  </>
                )}
              </>
            )}
          </div>
          <div className="editor-body">
            {ready ? (
              <CodeEditor
                key={doc.key}
                doc={doc}
                lookup={lookup}
                editor={editor}
                target={docs.target}
                blame={blame}
              />
            ) : (
              <div className="empty grow">{doc.error || '…'}</div>
            )}
            {panel && <SideResults panel={panel} close={close} choose={choose} />}
          </div>
        </>
      )}
      {docs.palette && <Finder paths={paths} />}
    </section>
  )
}
