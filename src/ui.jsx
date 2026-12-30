import React, { useEffect, useState, useRef, useContext, createContext } from 'react'
import {
  X,
  Copy,
  Check,
  ChevronRight,
  ChevronDown,
  FolderOpen,
  List,
  ListTree,
  ChevronsDownUp,
  ChevronsUpDown,
  Folder,
  FileText,
  Atom,
  FileCode2,
  Hash,
  FileJson,
  File,
  Image,
  FileType2,
  GitBranch,
  Cloud,
  Tag,
} from 'lucide-react'

export const Context = createContext()
export const useApp = () => useContext(Context)

export async function request(route, params = {}) {
  const res = await fetch('/api/' + route, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-gitdeck': '1' },
    body: JSON.stringify(params),
  })
  const data = await res.json()
  if (!res.ok) throw Error(data.error || '请求失败')
  return data
}
export function useData(route, params, version = 0) {
  const [state, set] = useState({})
  const key = JSON.stringify([params, version])
  useEffect(() => {
    if (!params) return
    let valid = true
    request(route, params)
      .then((data) => valid && set({ data, key }))
      .catch((e) => valid && set({ error: e.message, key }))
    return () => {
      valid = false
    }
  }, [route, key])
  return key === state.key ? state : { loading: !!params }
}
export function IconButton({ icon: Icon, label, size = 16, className = '', ...props }) {
  return (
    <button title={label} aria-label={label} className={'icon ' + className} {...props}>
      <Icon size={size} />
    </button>
  )
}
export function Modal({ title, header, children, close, width = 440, className = '' }) {
  useEffect(() => {
    const escape = (e) => {
      if (e.key === 'Escape' && !e.target.closest('.menu')) close()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [close])
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section role="dialog" aria-label={title} style={{ width }} className={'modal ' + className}>
        <div className="modal-head">
          {header ?? <h2>{title}</h2>}
          <IconButton label="关闭" icon={X} onClick={close} />
        </div>
        {children}
      </section>
    </div>
  )
}
export function Pop({
  label,
  trigger,
  children,
  className = '',
  align = 'left',
  title,
  disabled = false,
}) {
  const [open, set] = useState(false)
  const ref = useRef()
  React.useLayoutEffect(() => {
    if (!open || align !== 'branch-menu') return
    const menu = ref.current.querySelector('.menu')
    const anchor = ref.current.getBoundingClientRect()
    menu.style.top = Math.max(6, Math.min(innerHeight - menu.offsetHeight - 8, anchor.bottom)) + 'px'
    menu.style.left = Math.max(6, anchor.left - 10) + 'px'
    const dismiss = () => set(false)
    window.addEventListener('resize', dismiss)
    const sidebar = ref.current.closest('.side-scroll')
    sidebar?.addEventListener('scroll', dismiss)
    return () => {
      sidebar?.removeEventListener('scroll', dismiss)
      window.removeEventListener('resize', dismiss)
    }
  }, [open, align])
  useEffect(() => {
    if (!open) return
    function click(e) {
      if (!ref.current?.contains(e.target) || e.key === 'Escape') set(false)
    }
    document.addEventListener('mousedown', click)
    document.addEventListener('keydown', click)
    return () => {
      document.removeEventListener('mousedown', click)
      document.removeEventListener('keydown', click)
    }
  }, [open])
  return (
    <div ref={ref} className="pop">
      <button
        title={title || label}
        aria-label={label}
        className={className + (open ? ' opened' : '')}
        disabled={disabled}
        onClick={() => set(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div
          className={'menu ' + align}
          onClick={(e) => {
            if (e.target.closest('button')) set(false)
          }}
        >
          {children}
        </div>
      )}
    </div>
  )
}
export function Item({ icon: Icon, label, children, danger, ...props }) {
  return (
    <button className={'item ' + (danger ? 'danger' : '')} {...props}>
      {Icon && <Icon size={15} />}
      <span className="ellipsis">{label}</span>
      {children}
    </button>
  )
}
export function CopyButton({ value, label = '复制哈希' }) {
  const [done, set] = useState(false)
  const { notify } = useApp()
  return (
    <IconButton
      size={14}
      icon={done ? Check : Copy}
      label={done ? '已复制' : label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set(true)
          setTimeout(() => set(false), 1300)
        } catch {
          notify('无法访问剪贴板', true)
        }
      }}
    />
  )
}
export function Avatar({ name, large = false }) {
  const { settings } = useApp()
  const palette =
    settings.theme === 'light'
      ? ['#006951', '#6737a6', '#125a99', '#9a431c', '#99296b', '#836003', '#3f54a4']
      : ['#59d8b1', '#b39bff', '#75baff', '#ffa77d', '#ed9acf', '#e4c56d', '#9eb7ff']
  const index =
    { 'Alex Chen': 0, 'Sophie Li': 1, 'Ryan Wang': 2, 'Mia Zhang': 3, 'Kevin Liu': 4 }[name] ??
    Array.from(name).reduce((n, c) => n + c.codePointAt(0), 0) % 7
  const color = palette[index]
  const parts = name.trim().split(/\s+/)
  const text = parts.length > 1 ? parts[0][0] + parts.at(-1)[0] : name.slice(0, 2)
  return (
    <span className={'avatar ' + (large ? 'large' : '')} style={{ background: color + '28', color }}>
      {text.toUpperCase()}
    </span>
  )
}
export function relativeTime(time) {
  const min = Math.floor((Date.now() - time) / 60000)
  if (min < 0) return dateTime(time).slice(5, 10)
  if (min < 1) return '刚刚'
  if (min < 60) return min + ' 分钟前'
  if (min < 1440) return Math.floor(min / 60) + ' 小时前'
  if (min < 43200) return Math.floor(min / 1440) + ' 天前'
  return dateTime(time).slice(0, 10)
}
export function dateTime(t) {
  const d = new Date(t)
  const pad = (n) => String(n).padStart(2, '0')
  return (
    [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-') +
    ' ' +
    [d.getHours(), d.getMinutes(), d.getSeconds()].map(pad).join(':')
  )
}
export function Badge({ r, color }) {
  const Icon = r.kind === 'tags' ? Tag : r.kind === 'remotes' ? Cloud : GitBranch
  return (
    <span
      className="badge"
      title={r.name}
      style={{
        '--tint':
          r.kind === 'tags'
            ? 'light-dark(#915700, #e9b65d)'
            : r.kind === 'remotes'
              ? 'light-dark(#155da3, #76b6fc)'
              : color || 'var(--accent)',
      }}
    >
      <Icon size={12} />
      <span className="ellipsis">{r.name}</span>
    </span>
  )
}
export function FileIcon({ path }) {
  const ext = path.split('.').pop().toLowerCase()
  if (['ts', 'js', 'py', 'go', 'rs', 'md', 'vue'].includes(ext))
    return (
      <b className={'ext ' + ext}>{ext === 'vue' ? 'V' : ext === 'md' ? 'M↓' : ext.toUpperCase()}</b>
    )
  const [Icon, color] = {
    tsx: [Atom, 'light-dark(#187bae, #62c6fa)'],
    jsx: [Atom, 'light-dark(#187bae, #62c6fa)'],
    css: [Hash, 'light-dark(#7a4ac5, #b08cff)'],
    scss: [Hash, 'light-dark(#b93483, #ed8ac1)'],
    json: [FileJson, 'light-dark(#9f6303, #e6bd70)'],
    html: [FileCode2, 'light-dark(#c05619, #f29968)'],
    svg: [Image, 'light-dark(#b26104, #f4ae65)'],
    png: [Image, 'light-dark(#8241bd, #cf95ff)'],
    txt: [FileText],
    java: [FileType2, 'light-dark(#c0521f, #ed976f)'],
  }[ext] || [File, '#929eaf']
  return <Icon size={16} style={{ color }} />
}
export function useFileTree() {
  const { settings, configure } = useApp()
  const [collapsed, setCollapsed] = useState(false)
  const [closed, setClosed] = useState(new Map())
  function toggleDir(path, folded) {
    setClosed((previous) => new Map(previous).set(path, !folded))
  }
  function toggleAll() {
    setCollapsed(!collapsed)
    setClosed(new Map())
  }
  function toggleView(selectedPath) {
    if (settings.flat && selectedPath) {
      const paths = selectedPath.split('/')
      const next = new Map(closed)
      for (let i = 1; i < paths.length; i++) next.set(paths.slice(0, i).join('/'), false)
      setClosed(next)
    }
    configure('flat', !settings.flat)
  }
  return { flat: settings.flat, collapsed, closed, toggleDir, toggleAll, toggleView }
}

export function FileTreeControls({ tree, selectedPath }) {
  return (
    <>
      <IconButton
        icon={tree.flat ? ListTree : List}
        label={tree.flat ? '切换为树状视图' : '切换为列表视图'}
        onClick={() => tree.toggleView(selectedPath)}
      />
      {!tree.flat && (
        <IconButton
          icon={tree.collapsed ? ChevronsUpDown : ChevronsDownUp}
          label={tree.collapsed ? '全部展开' : '全部折叠'}
          onClick={tree.toggleAll}
        />
      )}
    </>
  )
}

export function FileTree({ files, tree, render }) {
  const { flat, collapsed, closed, toggleDir } = tree
  function nodes(group, depth = 0) {
    const dirs = new Map(),
      leaves = []
    for (const f of group) {
      const parts = f.path.split('/')
      if (flat || depth === parts.length - 1) leaves.push(f)
      else {
        const dir = parts.slice(0, depth + 1).join('/')
        if (!dirs.has(dir)) dirs.set(dir, [])
        dirs.get(dir).push(f)
      }
    }
    return (
      <>
        {[...dirs].map(([dir, items]) => {
          const folded = closed.get(dir) ?? collapsed
          const Arrow = folded ? ChevronRight : ChevronDown
          const FolderIcon = folded ? Folder : FolderOpen
          return (
            <div key={dir}>
              <button
                className="dir row"
                title={dir}
                aria-expanded={!folded}
                style={{ '--depth': depth }}
                onClick={() => toggleDir(dir, folded)}
              >
                <Arrow size={13} />
                <FolderIcon size={16} className="folder-icon" />
                {dir.split('/').pop()}
              </button>
              {!folded && nodes(items, depth + 1)}
            </div>
          )
        })}
        {leaves.map((f) => (
          <React.Fragment key={f.path}>{render(f, depth)}</React.Fragment>
        ))}
      </>
    )
  }
  return nodes(files)
}
export function FileName({ file, flat = false }) {
  const parts = file.path.split('/'),
    name = parts.pop()
  return (
    <>
      <FileIcon path={file.path} />
      <span className="ellipsis file-name">{name}</span>
      {flat && <small className="ellipsis">{parts.join('/')}</small>}
      <b className={'file-type ' + file.type}>{file.type}</b>
    </>
  )
}
