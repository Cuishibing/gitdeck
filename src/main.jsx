import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Languages,
  FolderTree,
  Search,
  GitCompareArrows,
  GitBranch,
  GitMerge,
  GitBranchPlus,
  ArrowDown,
  ArrowUp,
  CloudDownload,
  RefreshCw,
  Settings,
  Sun,
  Moon,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  PanelLeft,
  History as HistoryIcon,
  Files,
  Plus,
  Check,
  Archive,
  ArchiveRestore,
  Cloud,
  Tag,
  Ellipsis,
  Trash2,
  Copy,
  Clock3,
  CheckCircle2,
  AlertCircle,
  X,
  FolderGit2,
  Home,
} from 'lucide-react'
import { Context, useApp, request, useData, Item, Pop, Modal, IconButton, CopyButton } from './ui'
import History from './History'
import { RefSearch, matchingRefs } from './RefSearch'
import { Changes, DiffModal, WORKTREE } from './Changes'
import { GitDetails, GitSetup, GitStatus } from './GitEnvironment'
import { helperStatus } from '../extension/protocol.js'
import { HelperSetup, ConnectedHelper, HelperDetails } from './Helper'
import { t, languages, language, setLanguage } from './i18n'
import './style.css'
import { useDocuments } from './documents'
const Workbench = React.lazy(() => import('./Workbench'))

const savedSettings = JSON.parse(localStorage.getItem('settings') || '{}')
setLanguage(savedSettings.language)

function LanguageMenu() {
  const { configure } = useApp()
  return (
    <Pop
      className="language-button"
      align="right"
      label={t('语言')}
      title={t('语言') + ' · ' + languages[language]}
      trigger={
        <>
          <Languages size={18} />
          <span lang={language}>{languages[language]}</span>
          <ChevronDown size={13} />
        </>
      }
    >
      {Object.entries(languages).map(([id, name]) => (
        <Item
          key={id}
          lang={id}
          label={name}
          aria-pressed={id === language}
          onClick={() => configure('language', id)}
        >
          {id === language && <Check size={15} />}
        </Item>
      ))}
    </Pop>
  )
}

// Allow each language to place the emphasized Git ref anywhere in the sentence.
function RefMessage({ message, name }) {
  const [before, after] = message.split('{ref}')
  return (
    <p className="break">
      {before}
      <strong>{name}</strong>
      {after}
    </p>
  )
}

function Toolbar() {
  const { repo: r, active, dialog, refresh, act, busy, openRepo, recent } = useApp()
  return (
    <header>
      <div className="brand">
        <img src="/logo.svg" width="30" />
        GitDeck
      </div>
      <i className="divider" />
      <Pop
        className="repo-pick"
        disabled={busy}
        label={t('切换仓库')}
        title={r.dir}
        trigger={
          <>
            <FolderOpen size={18} />
            <strong className="ellipsis">{r.name}</strong>
            <ChevronDown size={14} />
          </>
        }
      >
        <Item label={t('打开本地仓库')} icon={FolderOpen} onClick={() => dialog({ type: 'open' })} />
        <Item
          label={t('初始化仓库')}
          icon={FolderPlus}
          onClick={() => dialog({ type: 'open', init: true })}
        />
        <hr />
        <div className="subhead">{t('最近打开')}</div>
        {recent.recent.map((dir) => (
          <Item
            key={dir}
            label={dir.split(/[\\/]/).pop()}
            icon={FolderGit2}
            title={dir}
            onClick={() => openRepo(dir)}
          >
            {dir === r.dir && <Check size={15} />}
          </Item>
        ))}
        {!recent.recent.includes(recent.demo) && (
          <Item label={t('示例仓库')} icon={FolderGit2} onClick={() => openRepo(recent.demo)} />
        )}
      </Pop>
      <i className="divider" />
      <nav>
        <button
          title={t('获取远程更新 (Fetch)')}
          disabled={!r.remotes.length || busy}
          onClick={() => act({ op: 'fetch' }, t('已获取远程更新'))}
        >
          <CloudDownload />
          {t('获取')}
        </button>
        <button
          title={t('仅快进拉取 (Pull)')}
          disabled={!active?.upstream || busy}
          onClick={() =>
            dialog({
              op: 'pull',
              title: t('拉取更新'),
              text: t('从 {source} 拉取到 {target}。分支出现分叉时会停止。', {
                source: active.upstream,
                target: r.current,
              }),
              ok: t('拉取'),
            })
          }
        >
          <ArrowDown />
          {t('拉取')}
        </button>
        <button
          title={t('推送 (Push)')}
          disabled={!r.remotes.length || !r.head || !r.current || busy}
          onClick={() => dialog({ op: 'push', title: t('推送分支'), ok: t('推送') })}
        >
          <ArrowUp />
          {t('推送')}
          {active?.track?.match(/ahead (\d+)/) && (
            <span className="ahead">{active.track.match(/ahead (\d+)/)[1]}</span>
          )}
        </button>
        <i className="divider" />
        <button onClick={() => dialog({ op: 'branch', title: t('新建分支') })} disabled={!r.head}>
          <GitBranchPlus />
          {t('新建分支')}
        </button>
        <button
          onClick={() => dialog({ op: 'stash', title: t('贮藏更改'), ok: t('贮藏') })}
          disabled={!r.changes.length || !r.head}
        >
          <Archive />
          {t('贮藏')}
        </button>
      </nav>
      <span className="grow" />
      <IconButton
        icon={RefreshCw}
        size={17}
        label={t('刷新仓库 (⌘R)')}
        className={busy ? 'rotate' : ''}
        onClick={refresh}
        disabled={busy}
      />
      <LanguageMenu />
      <IconButton
        icon={Settings}
        size={18}
        label={t('设置')}
        onClick={() => dialog({ type: 'settings' })}
      />
    </header>
  )
}
function Section({ title, children, count, extra, search = '' }) {
  const [expanded, set] = useState(true)
  const [foldedInSearch, setFoldedInSearch] = useState(false)
  useEffect(() => setFoldedInSearch(false), [search])
  if (search && !count) return null
  const open = search ? !foldedInSearch : expanded
  const Arrow = open ? ChevronDown : ChevronRight
  return (
    <section className="section">
      <div className="section-title row">
        <button aria-expanded={open} onClick={() => (search ? setFoldedInSearch(open) : set(!open))}>
          <Arrow size={14} />
          {title}
          <small>{count}</small>
        </button>
        {extra}
      </div>
      {open && children}
    </section>
  )
}
function Sidebar() {
  const { docs } = useApp()
  const { repo: r, view, switchView, dialog, filter, branch, setStash, notify, compare, busy } = useApp()
  const [refQuery, setRefQuery] = useState('')
  const search = refQuery.trim()
  const matched = matchingRefs(r.refs, refQuery)
  const local = matched
    .filter((x) => x.kind === 'heads')
    .sort((a, b) => Number(b.name === r.current) - Number(a.name === r.current))
  const tags = matched.filter((x) => x.kind === 'tags').reverse()
  const remote = matched.filter((x) => x.kind === 'remotes')
  const [menu, setMenu] = useState(null)
  const [closed, setClosed] = useState({})
  const [searchClosed, setSearchClosed] = useState({})
  const folded = search ? searchClosed : closed
  function branchRow(b) {
    const current = b.kind === 'heads' && r.current === b.name
    const tracking = b.kind === 'remotes'
    const Icon = b.kind === 'tags' ? Tag : GitBranch
    return (
      <div
        className={
          'branch row ' +
          (current ? 'current ' : '') +
          (view === 'history' && branch === b.full ? 'filter-selected' : '')
        }
        key={b.full}
        onContextMenu={(e) => {
          e.preventDefault()
          setMenu(b.full)
        }}
      >
        <button
          title={
            b.name + (b.upstream ? ' → ' + b.upstream : '') + ' · ' + t('点击筛选提交，右键操作分支')
          }
          onClick={() => filter(b.full)}
        >
          <Icon size={15} />
          <span className="ellipsis">{tracking ? b.name.slice(b.name.indexOf('/') + 1) : b.name}</span>
          {current && <Check className="current-check" size={15} />}
        </button>
        <div className={'context ' + (menu === b.full ? 'force' : '')}>
          <Pop
            label={t('{name} 操作', { name: b.name })}
            className="icon"
            align="branch-menu"
            trigger={<Ellipsis size={16} />}
          >
            {b.kind !== 'tags' && !current && (
              <Item
                icon={GitBranch}
                label={t('切换到此分支')}
                onClick={() =>
                  dialog({
                    op: tracking ? 'track' : 'switch',
                    name: b.name,
                    title: t('切换分支'),
                    text: tracking
                      ? t('切换到 {name} 并建立本地跟踪分支。', { name: b.name })
                      : t('切换到 {name}。', { name: b.name }),
                    ok: t('切换'),
                  })
                }
              />
            )}
            <Item icon={HistoryIcon} label={t('查看提交历史')} onClick={() => filter(b.full)} />
            <Item
              icon={GitBranchPlus}
              label={t('从这里新建分支')}
              onClick={() => dialog({ op: 'branch', title: t('新建分支'), id: b.id, from: b.name })}
            />
            {!current && r.head && (
              <Item
                icon={GitCompareArrows}
                label={t('与当前分支比较')}
                onClick={() =>
                  compare(r.refs.find((x) => x.kind === 'heads' && x.name === r.current) || r.head, b)
                }
              />
            )}
            {b.kind !== 'tags' && (
              <Item icon={Files} label={t('与当前工作区比较')} onClick={() => compare(b, WORKTREE)} />
            )}
            {!current && r.current && (
              <Item
                icon={GitMerge}
                label={t('合并到 {branch}', { branch: r.current })}
                onClick={() =>
                  dialog({
                    op: 'merge',
                    id: b.id,
                    title: t('合并分支'),
                    text: t('将 {source} 合并到当前分支 {target}。', {
                      source: b.name,
                      target: r.current,
                    }),
                    ok: t('合并'),
                  })
                }
              />
            )}
            <Item
              icon={Copy}
              label={t('复制名称')}
              onClick={() => navigator.clipboard.writeText(b.name).then(() => notify(t('已复制名称')))}
            />
            {!current && b.kind === 'heads' && (
              <Item
                danger
                icon={Trash2}
                label={t('删除分支')}
                onClick={() =>
                  dialog({
                    op: 'delete',
                    title: t('删除分支'),
                    name: b.name,
                    text: t('删除本地分支 {name}？仅允许删除 Git 判定已合并的分支。', { name: b.name }),
                    ok: t('删除'),
                    danger: true,
                  })
                }
              />
            )}
          </Pop>
        </div>
      </div>
    )
  }
  useEffect(() => {
    if (menu) {
      const row = [...document.querySelectorAll('.context.force>.pop>button')][0]
      if (row && !row.classList.contains('opened')) row.click()
      setMenu(null)
    }
  }, [menu])
  return (
    <aside>
      <div className="side-scroll">
        <div className="workspace">
          <div className="subhead">{t('工作区')}</div>
          <button className={view === 'changes' ? 'selected' : ''} onClick={() => switchView('changes')}>
            <Files size={17} />
            {t('本地更改')}
            <span className="count">{r.changes.length}</span>
          </button>
          <button className={view === 'history' ? 'selected' : ''} onClick={() => filter('')}>
            <HistoryIcon size={17} />
            {t('提交历史')}
          </button>
          <button className={view === 'files' ? 'selected' : ''} onClick={() => switchView('files')}>
            <FolderTree size={17} />
            {t('项目文件')}
            {docs.dirty && (
              <span className="count" aria-hidden="true">
                ●
              </span>
            )}
          </button>
          <button onClick={() => docs.show('search')}>
            <Search size={17} />
            {t('全局搜索')}
          </button>
        </div>
        {view === 'files' ? (
          <div id="project-tree" />
        ) : (
          <>
            <div className="sidebar-search">
              <RefSearch
                value={refQuery}
                onChange={(value) => {
                  setRefQuery(value)
                  setSearchClosed({})
                }}
              />
            </div>
            {search && !matched.length && <div className="ref-empty">{t('没有匹配的分支或标签')}</div>}
            <Section
              search={search}
              title={t('本地分支')}
              count={local.length}
              extra={
                <IconButton
                  label={t('创建本地分支')}
                  icon={Plus}
                  onClick={() => dialog({ op: 'branch', title: t('新建分支') })}
                  disabled={!r.head}
                />
              }
            >
              {local.map(branchRow)}
            </Section>
            <Section search={search} title={t('远程分支')} count={remote.length}>
              {r.remotes.map((name) => {
                const children = remote.filter((b) => b.name.startsWith(name + '/'))
                if (search && !children.length) return null
                return (
                  <div className="remote" key={name}>
                    <button
                      onClick={() =>
                        (search ? setSearchClosed : setClosed)({ ...folded, [name]: !folded[name] })
                      }
                    >
                      {folded[name] ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                      <Cloud size={16} />
                      {name}
                    </button>
                    {!folded[name] && children.map(branchRow)}
                  </div>
                )
              })}
            </Section>
            <Section search={search} title={t('标签')} count={tags.length}>
              {tags.map(branchRow)}
            </Section>
            <Section title={t('贮藏')} count={r.stashes.length}>
              {r.stashes.map((s) => (
                <button
                  key={s.id + s.index}
                  className="stash"
                  title={s.name}
                  onClick={() => setStash(s)}
                >
                  <Archive size={15} />
                  <span className="ellipsis">{s.name.replace(/^On [^:]+: /, '')}</span>
                </button>
              ))}
            </Section>
          </>
        )}
      </div>
      <button className="open-repo" disabled={busy} onClick={() => dialog({ type: 'open' })}>
        <FolderOpen size={16} />
        {t('打开仓库')}
        <span className="key">⌘ O</span>
      </button>
    </aside>
  )
}
function RepoPicker({ init = false }) {
  const { recent, openRepo, close, busy } = useApp()
  const [dir, setDir] = useState(recent.home)
  const [path, setPath] = useState('')
  const [error, setError] = useState('')
  const [initializing, setInit] = useState(init)
  const [confirm, setConfirm] = useState(false)
  const { data, error: err } = useData('browse', { dir })
  function goto(next) {
    setPath(next)
    setDir(next)
    setError('')
    setConfirm(false)
  }
  async function submit(e) {
    e.preventDefault()
    const target = path || dir
    try {
      if (initializing) {
        if (!confirm) return setConfirm(true)
        await request('init', { dir: target })
      }
      await openRepo(target, true)
    } catch (e) {
      setError(e.message)
      setConfirm(false)
    }
  }
  return (
    <Modal width={580} title={initializing ? t('初始化仓库') : t('打开本地仓库')} close={close}>
      <form onSubmit={submit}>
        <div className="row field">
          <input
            autoFocus
            placeholder={t('输入本地项目的完整路径')}
            value={path}
            onChange={(e) => {
              setPath(e.target.value)
              setConfirm(false)
            }}
          />
          <button type="button" className="secondary" onClick={() => goto(path || dir)}>
            {t('前往')}
          </button>
        </div>
        <div className="row browse-head">
          <IconButton
            type="button"
            label={t('个人目录')}
            icon={Home}
            onClick={() => goto(recent.home)}
          />
          <IconButton
            type="button"
            label={t('上级目录')}
            icon={ArrowUp}
            onClick={() => goto(data.parent)}
            disabled={!data}
          />
          <code className="ellipsis">{dir}</code>
        </div>
        <div className="browser">
          {err ? (
            <p>{err}</p>
          ) : (
            data?.files.map((f) => (
              <Item type="button" key={f.path} label={f.name} icon={Folder} onClick={() => goto(f.path)}>
                <ChevronRight size={14} />
              </Item>
            ))
          )}
          {!data?.files.length && !err && <p>{t('没有子文件夹')}</p>}
        </div>
        <p className="muted">{t('仅打开你信任的项目。Git 操作会使用本机配置和仓库钩子。')}</p>
        {confirm && <p>{t('确定在 {path} 创建 .git 目录？', { path: path || dir })}</p>}
        {error && <p className="danger">{error}</p>}
        <div className="actions">
          <button
            type="button"
            className="link"
            onClick={() => {
              setInit(!initializing)
              setConfirm(false)
              setError('')
            }}
          >
            {initializing ? t('打开已有仓库') : t('初始化新仓库')}
          </button>
          <span className="grow" />
          <button type="button" className="secondary" onClick={close}>
            {t('取消')}
          </button>
          <button className="primary" disabled={busy}>
            {initializing ? (confirm ? t('确认初始化') : t('初始化')) : t('打开仓库')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
function Dialog({ d }) {
  const { repo: r, close, act, active, busy, settings, configure } = useApp()
  const [input, setInput] = useState('')
  const [remote, setRemote] = useState(
    r?.remotes.find((x) => active?.upstream?.startsWith(x + '/')) || r?.remotes[0]
  )
  const [target, setTarget] = useState(active?.upstream?.slice(remote?.length + 1) || r?.current)
  const [error, setError] = useState('')
  if (d.type === 'open') return <RepoPicker init={d.init} />
  if (d.type === 'git') return <GitDetails />
  if (d.type === 'helper') return <HelperDetails />
  if (d.type === 'settings')
    return (
      <Modal title={t('设置')} close={close}>
        <div className="theme-row row">
          <strong>{t('界面主题')}</strong>
          <div className="theme-options" role="group" aria-label={t('界面主题')}>
            <button aria-pressed={settings.theme === 'dark'} onClick={() => configure('theme', 'dark')}>
              <Moon size={15} />
              {t('暗色')}
            </button>
            <button
              aria-pressed={settings.theme === 'light'}
              onClick={() => configure('theme', 'light')}
            >
              <Sun size={15} />
              {t('明亮')}
            </button>
          </div>
        </div>
        <hr />
        <p className="muted">{t('当前仓库')}</p>
        <div className="row">
          <code className="break">{r.dir}</code>
          <CopyButton label={t('复制路径')} value={r.dir} />
        </div>
        <hr />
        {Object.entries({
          compact: t('紧凑显示提交历史'),
          auto: t('返回窗口时自动刷新'),
          flat: t('以列表显示变更文件'),
          unified: t('使用统一差异视图'),
        }).map(([key, label]) => (
          <label key={key} className="option">
            {label}
            <input
              type="checkbox"
              checked={!!settings[key]}
              onChange={() => configure(key, !settings[key])}
            />
          </label>
        ))}
        <hr />
        <p className="muted">
          GitDeck {chrome.runtime.getManifest().version} · {r.version}
          <br />
          {t('Chrome 扩展 · 通过本地助手调用系统 Git')}
        </p>
        <p className="muted">
          {t('⌘ O 打开仓库　 ⌘ F 搜索提交　 ⌘ ↵ 提交')}
          <br />
          {t('按住 Shift 点击另一条提交，比较两次提交之间的变化。')}
        </p>
      </Modal>
    )
  const named = ['branch', 'tag'].includes(d.op)
  const submit = async (e) => {
    e.preventDefault()
    const params = {
      op: d.op,
      id: d.id,
      paths: d.paths,
      index: d.index,
      name: named ? input.trim() : d.name,
      message: input,
    }
    if (d.op === 'push') Object.assign(params, { remote, name: r.current, destination: target })
    await act(params, t('{action}成功', { action: d.title }), setError)
  }
  return (
    <Modal title={d.title} close={() => !busy && close()}>
      <form onSubmit={submit}>
        {d.text && <p className="break">{d.text}</p>}
        {named && (
          <>
            <RefMessage
              message={d.op === 'branch' ? t('基于 {ref} 创建并切换到新分支') : t('基于 {ref} 创建标签')}
              name={d.from || d.id?.slice(0, 8) || r.current || r.head.slice(0, 8)}
            />
            <input
              autoFocus
              required
              placeholder={
                d.op === 'branch' ? t('分支名称，例如 feature/login') : t('标签名称，例如 v1.0.0')
              }
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </>
        )}
        {d.op === 'stash' && (
          <>
            <p>{t('贮藏已暂存、未暂存及未跟踪的文件，并清理工作区。')}</p>
            <input
              autoFocus
              placeholder={t('贮藏说明（可选）')}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </>
        )}
        {d.op === 'push' && (
          <>
            <RefMessage
              message={t('将本地分支 {ref} 推送到以下远程分支并建立跟踪关系。')}
              name={r.current}
            />
            <div className="push-fields">
              <label>
                {t('远程仓库')}
                <select title={remote} value={remote} onChange={(e) => setRemote(e.target.value)}>
                  {r.remotes.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                {t('目标分支')}
                <input required value={target} onChange={(e) => setTarget(e.target.value)} />
              </label>
            </div>
          </>
        )}
        {error && <pre className="danger">{error}</pre>}
        <div className="actions">
          <button type="button" className="secondary" disabled={busy} onClick={close}>
            {t('取消')}
          </button>
          <button
            className={d.danger ? 'destructive' : 'primary'}
            disabled={busy || (named && !input.trim())}
          >
            {busy ? t('正在执行…') : d.ok || (d.op === 'branch' ? t('创建并切换') : t('创建'))}
          </button>
        </div>
      </form>
    </Modal>
  )
}
function App() {
  const [failure, setFailure] = useState(null)
  useEffect(() => {
    const disconnected = (e) =>
      setFailure((old) => ({ ...e.detail, uncertain: old?.uncertain || e.detail.uncertain }))
    window.addEventListener('gitdeck-disconnected', disconnected)
    return () => window.removeEventListener('gitdeck-disconnected', disconnected)
  }, [])
  const [repo, setRepo] = useState(null),
    [recent, setRecent] = useState({})
  const [view, setView] = useState('history'),
    [branch, setBranch] = useState(''),
    [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false),
    [d, dialog] = useState(null),
    [toast, setToast] = useState(null)
  const [stash, setStash] = useState(null),
    [diff, setDiff] = useState(null),
    [hideSide, setHide] = useState(false)
  const [settings, setSettings] = useState(() => ({
    auto: true,
    theme: 'dark',
    ...savedSettings,
  }))
  React.useLayoutEffect(() => {
    document.documentElement.dataset.theme = settings.theme
    document.documentElement.lang = language
  }, [settings.theme, settings.language])
  function allowFiles() {
    if (helperStatus(recent.helperVersion) !== 'required') return true
    dialog({ type: 'helper' })
    return false
  }
  const docs = useDocuments(repo, revision, notify, refresh, switchView, allowFiles)
  const [commitQuery, setCommitQuery] = useState('')
  function jumpCommit(id) {
    filter('')
    setCommitQuery(id)
  }
  const [updated, setUpdated] = useState(null)
  const ticket = useRef(0),
    timer = useRef()
  const active = repo?.refs.find((x) => x.kind === 'heads' && x.name === repo.current)
  function configure(k, v) {
    if (k === 'language') {
      setLanguage(v)
      setToast(null)
    }
    const next = { ...settings, [k]: v }
    setSettings(next)
    localStorage.setItem('settings', JSON.stringify(next))
  }
  function notify(text, error = false) {
    clearTimeout(timer.current)
    setToast({ text, error })
    timer.current = setTimeout(() => setToast(null), error ? 12000 : 2700)
  }
  function close() {
    dialog(null)
  }
  function compare(left, right) {
    const endpoint = (value) =>
      typeof value === 'string' ? { id: value, name: value.slice(0, 8), kind: 'commit' } : value
    setDiff({ left: endpoint(left), right: endpoint(right) })
  }
  function switchView(next) {
    if (next === 'files' && !allowFiles()) return false
    setView(next)
    setCommitQuery('')
    docs.setPalette(null)
    setStash(null)
    setDiff(null)
    return true
  }
  function filter(b) {
    switchView('history')
    setBranch(b)
  }
  function accept(data) {
    setRepo(data)
    setRevision((n) => n + 1)
    setUpdated(new Date())
    document.title = data.name + ' · GitDeck'
  }
  async function openRepo(dir, throwError = false) {
    if (busy) return
    if (docs.dirty && dir !== docs.owner.current) {
      notify(t('请先保存或关闭已修改的文件。'), true)
      return
    }
    const id = ++ticket.current
    setBusy(true)
    try {
      const data = await request('open', { dir })
      if (ticket.current !== id) return
      docs.reset(data.dir)
      accept(data)
      filter('')
      close()
      setToast(null)
      setRecent(await request('recent'))
    } catch (e) {
      if (throwError) throw e
      notify(e.message, true)
    } finally {
      if (ticket.current === id) setBusy(false)
    }
  }
  async function refresh(silent = false) {
    if (!repo) return
    const id = ++ticket.current
    if (silent !== true) setBusy(true)
    try {
      const data = await request('info', { dir: repo.dir })
      if (ticket.current === id) {
        if (branch && !data.refs.some((r) => r.full === branch)) setBranch('')
        accept(data)
      }
    } catch (e) {
      notify(e.message, true)
    } finally {
      if (ticket.current === id) setBusy(false)
    }
  }
  async function act(params, success, onError) {
    if (busy) return false
    setBusy(true)
    try {
      await request('action', { ...params, dir: repo.dir, head: repo.head })
      close()
      setStash(null)
      setDiff(null)
      if (['branch', 'switch', 'track', 'merge', 'pick', 'revert', 'delete'].includes(params.op))
        filter('')
      notify(success || t('操作成功'))
      return true
    } catch (e) {
      if (onError) onError(e.message)
      else notify(e.message, true)
      return false
    } finally {
      await refresh()
    }
  }
  async function loadRecent(data) {
    setRecent(data)
    if (data.git && !data.git.path) return
    return openRepo(data.recent[0] || data.demo, true)
  }
  function openFailed(e) {
    notify(e.message, true)
    dialog({ type: 'open' })
  }
  function resume(data) {
    setFailure(null)
    close()
    setRepo(null)
    switchView('history')
    loadRecent(data).catch(openFailed)
  }
  useEffect(() => {
    request('recent').then(loadRecent).catch(openFailed)
  }, [])
  useEffect(() => {
    if (failure || (!repo && recent.git && !recent.git.path)) return
    const focus = () => {
      if (repo && settings.auto && !d && !busy && !diff && !document.querySelector('.menu'))
        refresh(true)
    }
    function key(e) {
      if ((e.ctrlKey || e.metaKey) && !d && !diff && !busy) {
        if (
          repo &&
          !e.target.closest('.modal') &&
          (e.key.toLowerCase() === 'p' || (e.shiftKey && e.key.toLowerCase() === 'f'))
        ) {
          e.preventDefault()
          docs.show(e.key.toLowerCase() === 'p' ? 'files' : 'search')
          return
        }
        if (e.key === 'o') {
          e.preventDefault()
          dialog({ type: 'open' })
        }
        if (e.key === 'r') {
          e.preventDefault()
          refresh()
        }
      }
    }
    window.addEventListener('focus', focus)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('focus', focus)
      window.removeEventListener('keydown', key)
    }
  })
  const toggleSidebar = () => setHide(!hideSide)
  if (failure)
    return (
      <Context.Provider value={{ configure }}>
        <HelperSetup {...failure} languageMenu={<LanguageMenu />} onConnected={resume} />
      </Context.Provider>
    )
  return (
    <Context.Provider
      value={{
        compare,
        docs,
        jumpCommit,
        commitQuery,
        repo,
        active,
        view,
        switchView,
        filter,
        branch,
        revision,
        dialog,
        close,
        d,
        act,
        notify,
        refresh,
        busy,
        settings,
        configure,
        toggleSidebar,
        openRepo,
        recent,
        setRecent,
        setDiff,
        diff,
        setStash,
      }}
    >
      {repo ? (
        <div
          className={'app ' + (settings.compact ? 'compact ' : '') + (hideSide ? 'hide-sidebar' : '')}
          key={repo.dir}
        >
          <Toolbar />
          <main>
            {!hideSide && <Sidebar />}
            {view === 'history' ? (
              <History key={branch + commitQuery} />
            ) : view === 'files' ? (
              <React.Suspense fallback={<div className="empty">…</div>}>
                <Workbench />
              </React.Suspense>
            ) : (
              <Changes />
            )}
          </main>
          <footer>
            <IconButton label={t('切换侧边栏')} size={15} icon={PanelLeft} onClick={toggleSidebar} />
            <i className="divider" />
            <span className="row">
              <GitBranch size={14} />
              {repo.current || repo.head.slice(0, 8)}
            </span>
            {active?.upstream && (
              <span className="row tracking">
                <ArrowDown size={12} />
                {active.track?.match(/behind (\d+)/)?.[1] || 0} <ArrowUp size={12} />
                {active.track?.match(/ahead (\d+)/)?.[1] || 0}
              </span>
            )}
            <i className="divider" />
            <span className="row">
              <i className="dot" />
              {busy
                ? t('正在处理…')
                : repo.operation
                  ? t('存在未完成的 Git 操作')
                  : repo.isDemo
                    ? t('示例仓库')
                    : t('本地仓库')}
            </span>
            <span className="grow" />
            <ConnectedHelper />
            <i className="divider" />
            <GitStatus />
            <i className="divider" />
            <span className="row">
              <Clock3 size={13} />
              {t('更新于 {time}', { time: updated?.toTimeString().slice(0, 8) || '' })}
            </span>
          </footer>
        </div>
      ) : recent.git && !recent.git.path ? (
        <GitSetup
          languageMenu={<LanguageMenu />}
          helper={<ConnectedHelper />}
          onReady={(data) => loadRecent(data).catch(openFailed)}
        />
      ) : (
        <div className="loading">
          <img src="/logo.svg" width="44" />
          <h2>GitDeck</h2>
          {recent.home ? (
            <div className="row">
              <ConnectedHelper />
              <GitStatus />
            </div>
          ) : (
            <span className="muted">{t('正在连接本地助手…')}</span>
          )}
          {!busy && (
            <button className="primary" onClick={() => dialog({ type: 'open' })}>
              {t('打开仓库')}
            </button>
          )}
        </div>
      )}
      {stash && (
        <Modal title={t('贮藏') + ' stash@{' + stash.index + '}'} close={() => setStash(null)}>
          <p>{stash.name}</p>
          <div className="actions">
            <button
              className="danger"
              onClick={() => {
                setStash(null)
                dialog({
                  op: 'drop',
                  id: stash.id,
                  index: stash.index,
                  title: t('删除贮藏'),
                  text: t('永久删除 {name}？', { name: stash.name }),
                  danger: true,
                  ok: t('删除'),
                })
              }}
            >
              {t('删除')}
            </button>
            <span className="grow" />
            <button className="secondary" onClick={() => setStash(null)}>
              {t('取消')}
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={() => act({ op: 'apply', id: stash.id }, t('已应用并保留贮藏'))}
            >
              <ArchiveRestore size={15} />
              {t('应用并保留')}
            </button>
          </div>
        </Modal>
      )}
      {diff && <DiffModal />}
      {d && <Dialog d={d} />}
      {toast && (
        <div className={'toast ' + (toast.error ? 'error' : '')} role="status">
          {toast.error ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
          <pre>{toast.text}</pre>
          <IconButton icon={X} label={t('关闭提示')} onClick={() => setToast(null)} />
        </div>
      )}
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
