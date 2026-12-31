import React, { useEffect, useState, useMemo, useRef } from 'react'
import {
  GitCompareArrows,
  Search,
  GitBranch,
  ChevronDown,
  SlidersHorizontal,
  Check,
  PanelRight,
  Ellipsis,
  GitBranchPlus,
  Tag,
  Undo2,
  Cherry,
  X,
  History as HistoryIcon,
} from 'lucide-react'
import {
  useApp,
  IconButton,
  FileTree,
  useFileTree,
  FileTreeControls,
  FileName,
  Badge,
  Avatar,
  CopyButton,
  Item,
  Pop,
  useData,
} from './ui'

import { t, relativeTime, dateTime } from './i18n'
import { RefMenu } from './RefSearch'
const colors = Array.from({ length: 6 }, (_, index) => 'var(--lane-' + index + ')')
export function graphRows(list) {
  // Each active lane points to the next parent commit expected in that column.
  const lanes = []
  return list.map((c) => {
    let lane = lanes.indexOf(c.id)
    const incoming = lane >= 0
    if (!incoming) {
      lane = lanes.findIndex((x) => !x)
      if (lane < 0) lane = lanes.length
    }
    const edges = []
    lanes.forEach((id, x) => {
      if (id && lane !== x) edges.push([x, x, x, 0, 2])
    })
    if (incoming) edges.push([lane, lane, lane, 0, 1])
    lanes[lane] = null
    c.parents.forEach((p, i) => {
      let dest = lanes.indexOf(p)
      const exists = dest >= 0
      if (!exists) {
        dest = i === 0 ? lane : lanes.findIndex((x) => !x)
        if (dest < 0) dest = lanes.length
        lanes[dest] = p
      }
      edges.push([lane, dest, exists ? lane : dest, 1, 2])
    })
    return { lane, edges, width: lanes.length }
  })
}
function Graph({ row, selected, height, width, merge, filtered, step }) {
  const { edges, lane } = row
  const cy = height / 2,
    x = (i) => 26 + i * step
  const color = colors[lane % colors.length]
  return (
    <svg width={width} height={height} className="graph">
      {!filtered &&
        edges.map(([a, b, t, y, z], i) => (
          <path
            key={i}
            stroke={colors[t % colors.length]}
            strokeWidth={2}
            fill="none"
            d={
              a === b
                ? 'M' + x(a) + ' ' + cy * y + 'V' + cy * z
                : 'M' +
                  x(a) +
                  ' ' +
                  cy +
                  ' C' +
                  x(a) +
                  ' ' +
                  cy * 1.62 +
                  ' ' +
                  x(b) +
                  ' ' +
                  cy * 1.38 +
                  ' ' +
                  x(b) +
                  ' ' +
                  height
            }
          />
        ))}
      {selected && <circle cx={x(lane)} cy={cy} r={9} fill={color} opacity=".22" />}
      <circle
        cx={x(lane)}
        cy={cy}
        r={selected ? 5.1 : 4.2}
        stroke={color}
        strokeWidth={2.1}
        fill={selected || merge ? color : 'var(--main)'}
      />
      {merge && <circle cx={x(lane)} cy={cy} r={1.8} fill="var(--main)" />}
    </svg>
  )
}
function CommitActions({ c }) {
  const { repo: r, dialog, compare } = useApp()
  return (
    <>
      <Item
        icon={GitBranchPlus}
        label={t('从此提交新建分支')}
        onClick={() => dialog({ op: 'branch', id: c.id, title: t('新建分支') })}
      />
      {c.id !== r.head && (
        <Item icon={GitCompareArrows} label={t('与 HEAD 比较')} onClick={() => compare(r.head, c.id)} />
      )}
      <Item
        icon={Tag}
        label={t('创建标签')}
        onClick={() => dialog({ op: 'tag', id: c.id, title: t('创建标签') })}
      />
      {c.parents.length < 2 && (
        <>
          <hr />
          <Item
            icon={Cherry}
            label={t('拣选到当前分支')}
            disabled={c.id === r.head}
            onClick={() =>
              dialog({
                op: 'pick',
                title: t('拣选提交'),
                id: c.id,
                text: t('将 “{title}” 的更改应用到 {branch} 并创建提交。', {
                  title: c.title,
                  branch: r.current,
                }),
                ok: t('拣选'),
              })
            }
          />
          <Item
            icon={Undo2}
            label={t('还原此提交')}
            onClick={() =>
              dialog({
                op: 'revert',
                title: t('还原提交'),
                id: c.id,
                text: t('创建新提交以撤销 “{title}” 的更改。', { title: c.title }),
                ok: t('还原'),
              })
            }
          />
        </>
      )}
    </>
  )
}

function CommitContextMenu({ at, close, children }) {
  const ref = useRef()
  React.useLayoutEffect(() => {
    const menu = ref.current
    const { offsetWidth: width, offsetHeight: height } = menu
    const x = at.x + width + 8 <= innerWidth ? at.x : at.x - width
    const y = at.y + height + 8 <= innerHeight ? at.y : at.y - height
    menu.style.left = Math.max(8, x) + 'px'
    menu.style.top = Math.max(8, y) + 'px'
    menu.querySelector('button:enabled')?.focus({ preventScroll: true })
  }, [at])

  useEffect(() => {
    function outside(e) {
      if (!ref.current?.contains(e.target)) close()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    window.addEventListener('resize', close)
    window.addEventListener('blur', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('resize', close)
      window.removeEventListener('blur', close)
    }
  }, [close])

  function key(e) {
    if (e.key === 'Escape') {
      e.preventDefault()
      at.anchor.focus({ preventScroll: true })
      close()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const items = [...ref.current.querySelectorAll('button:enabled')]
      const next = items.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)
      items[(next + items.length) % items.length].focus()
    }
  }

  return (
    <div
      ref={ref}
      className="menu commit-menu"
      role="group"
      aria-label={t('更多提交操作')}
      onKeyDown={key}
      onClick={(e) => {
        if (e.target.closest('button:enabled')) close()
      }}
    >
      {children}
    </div>
  )
}

function Detail({ c, select, hide }) {
  const { repo: r, setDiff } = useApp()
  const { data, error } = useData('details', c ? { dir: r.dir, id: c.id } : null)
  const tree = useFileTree()
  const flat = tree.flat
  const files = data?.files || []
  const add = files.reduce((sum, f) => sum + f.add, 0),
    del = files.reduce((sum, f) => sum + f.del, 0)
  const total = add + del
  return (
    <section className="details">
      <div className="pane-head">
        <h2>{t('提交详情')}</h2>
        <span className="grow" />
        {c && (
          <Pop className="icon" align="right" label={t('更多提交操作')} trigger={<Ellipsis size={18} />}>
            <CommitActions c={c} />
          </Pop>
        )}
        <IconButton icon={PanelRight} label={t('收起提交详情')} onClick={hide} />
      </div>
      {!c ? (
        <div className="empty">{t('请选择一条提交')}</div>
      ) : (
        <div className="detail-scroll">
          <div className="summary">
            <h3>{c.title}</h3>
            {data?.body && <pre>{data.body}</pre>}
            <div className="person row">
              <Avatar large name={c.name} />
              <div>
                <strong>{c.name}</strong>
                <div className="muted">{c.email}</div>
              </div>
            </div>
            <dl>
              <dt>{t('哈希')}</dt>
              <dd>
                <code className="accent" title={c.id}>
                  {c.id.slice(0, 8)}
                </code>
                <CopyButton value={c.id} />
              </dd>
              <dt>{t('时间')}</dt>
              <dd>{dateTime(c.time)}</dd>
              {!!c.parents.length && (
                <>
                  <dt>{t('父提交')}</dt>
                  <dd>
                    {c.parents.map((p) => (
                      <button key={p} title={p} className="hash-link" onClick={() => select(p)}>
                        {p.slice(0, 8)}
                      </button>
                    ))}
                  </dd>
                </>
              )}
            </dl>
          </div>
          <div className="files-head row">
            <h2>{t('变更文件')}</h2>
            <span className="count">{files.length}</span>
            <span className="grow" />
            <FileTreeControls tree={tree} />
          </div>
          {error && <p className="danger">{error}</p>}
          {data && !!files.length && (
            <>
              <div className="stats row">
                <span className="add">+{add}</span>
                <span className="del">−{del}</span>
                {!!total && (
                  <div className="bar">
                    <i style={{ flex: add }} />
                    <i style={{ flex: del }} />
                  </div>
                )}
              </div>
              <div className="file-tree">
                <FileTree
                  files={files}
                  tree={tree}
                  render={(f, depth) => (
                    <button
                      className="file row"
                      style={{ paddingLeft: flat ? 18 : 34 + depth * 16 }}
                      onClick={() =>
                        setDiff({ files, id: c.id, parent: c.parents[0], path: f.path, title: c.title })
                      }
                      title={f.path + '  +' + f.add + ' −' + f.del}
                    >
                      <FileName file={f} flat={flat} />
                    </button>
                  )}
                />
              </div>
            </>
          )}
          {data && !files.length && <p className="muted">{t('相对第一父提交没有文件变更')}</p>}
        </div>
      )}
    </section>
  )
}
export default function History() {
  const { repo: r, branch, filter, revision, settings, d, diff, notify, compare } = useApp()
  const { commitQuery } = useApp()
  const [query, setQuery] = useState(commitQuery),
    [q, setQ] = useState(commitQuery),
    [noMerge, setNoMerge] = useState(false),
    [mine, setMine] = useState(false)
  const [limit, setLimit] = useState(250),
    [selected, setSelected] = useState(''),
    [hidden, setHidden] = useState(false)
  const [menu, setMenu] = useState(null)
  const closeMenu = React.useCallback(() => setMenu(null), [])
  function openMenu(e, id) {
    e.preventDefault()
    const anchor = e.currentTarget
    let { clientX: x, clientY: y } = e
    if (!x && !y) {
      const rect = anchor.querySelector('.subject').getBoundingClientRect()
      x = rect.left
      y = rect.bottom
    }
    setSelected(id)
    setMenu({ id, x, y, anchor })
  }
  const search = useRef(),
    scroll = useRef()
  const filtered = !!q || noMerge
  const { data, error } = useData(
    'log',
    { dir: r.dir, query: q, branch: mine ? 'refs/heads/' + r.current : branch, merges: noMerge, limit },
    revision
  )
  const [last, setLast] = useState(null)
  useEffect(() => {
    if (data) setLast(data)
  }, [data])
  const result = data || last
  const list = result?.list || []
  const rows = useMemo(() => graphRows(list), [list])
  const refs = useMemo(() => {
    const map = new Map()
    r.refs.forEach((b) => {
      if (!map.has(b.id)) map.set(b.id, [])
      map.get(b.id).push(b)
    })
    return map
  }, [r.refs])
  const current = list.find((c) => c.id === selected) || list[0]
  const height = settings.compact ? 34 : 44
  const lanes = Math.max(1, ...rows.map((row) => row.width))
  const width = filtered ? 66 : Math.max(90, Math.min(190, lanes * 20 + 42))
  const step = Math.min(20, (width - 46) / Math.max(1, lanes - 1))
  useEffect(() => {
    const id = setTimeout(() => {
      setQ(query.trim())
      setLimit(250)
    }, 200)
    return () => clearTimeout(id)
  }, [query])
  useEffect(() => {
    scroll.current.scrollTop = 0
    setSelected('')
  }, [q, noMerge, mine])
  useEffect(closeMenu, [closeMenu, result, revision, d, diff])
  function select(id) {
    const index = list.findIndex((c) => c.id === id)
    if (index === -1) {
      setQuery(id)
      setNoMerge(false)
      setMine(false)
      notify(t('正在按提交哈希查找'))
      return
    }
    setSelected(id)
    const box = scroll.current
    if (box.scrollTop > index * height) box.scrollTop = index * height
    if (box.scrollTop + box.clientHeight < (index + 1) * height)
      box.scrollTop = (index + 1) * height - box.clientHeight
  }
  useEffect(() => {
    function key(e) {
      if (d || diff) return
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === 'f') {
        e.preventDefault()
        search.current.focus()
        search.current.select()
        return
      }
      if (
        e.target.tagName === 'INPUT' ||
        e.target.tagName === 'TEXTAREA' ||
        document.querySelector('.menu')
      )
        return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const index = list.indexOf(current) + (e.key === 'ArrowDown' ? 1 : -1)
        if (list[index]) select(list[index].id)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const branchName = r.refs.find((b) => b.full === branch)?.name || t('所有分支')
  return (
    <>
      <section className="history">
        <div className="pane-head history-head">
          <h1>{t('提交历史')}</h1>
          <Pop
            label={t('筛选分支')}
            className="select"
            trigger={
              <>
                <GitBranch size={14} />
                <span className="ellipsis">{mine ? r.current : branchName}</span>
                <ChevronDown size={13} />
              </>
            }
          >
            <RefMenu
              refs={r.refs}
              selected={mine ? 'refs/heads/' + r.current : branch}
              choose={(value) => {
                setMine(false)
                filter(value)
              }}
            />
          </Pop>
          <div className="grow" />
          <label className="search row">
            <Search size={15} />
            <input
              value={query}
              ref={search}
              aria-label={t('搜索提交、作者或哈希')}
              placeholder={t('搜索提交、作者或哈希')}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setQuery('')
                  e.target.blur()
                }
              }}
            />
            {query ? (
              <IconButton icon={X} size={13} label={t('清空搜索')} onClick={() => setQuery('')} />
            ) : (
              <span className="key">⌘ F</span>
            )}
          </label>
          <Pop
            label={t('筛选提交')}
            align="right"
            className={'icon ' + (noMerge || mine ? 'active' : '')}
            trigger={<SlidersHorizontal size={17} />}
          >
            <Item label={t('隐藏合并提交')} onClick={() => setNoMerge(!noMerge)}>
              {noMerge && <Check size={14} />}
            </Item>
            <Item
              label={t('仅当前分支')}
              disabled={!r.current || !r.head}
              onClick={() => setMine(!mine)}
            >
              {mine && <Check size={14} />}
            </Item>
            <hr />
            <Item
              label={t('清除筛选')}
              onClick={() => {
                setNoMerge(false)
                setMine(false)
                setQuery('')
                filter('')
              }}
            />
          </Pop>
          {hidden && (
            <IconButton label={t('展开提交详情')} icon={PanelRight} onClick={() => setHidden(false)} />
          )}
        </div>
        <div className="history-table" style={{ '--graph': width + 'px', '--height': height + 'px' }}>
          <div className="columns labels">
            <span>{t('分支图')}</span>
            <span>{t('提交信息')}</span>
            <span>{t('作者')}</span>
            <span className="short-hash">{t('哈希')}</span>
            <span>{t('时间')}</span>
          </div>
          <div className="history-scroll" ref={scroll} onScroll={menu ? closeMenu : undefined}>
            {error ? (
              <div className="empty danger">{error}</div>
            ) : !list.length ? (
              <div className="empty">
                <HistoryIcon size={34} />
                {!result ? t('读取历史…') : filtered ? t('没有匹配的提交') : t('暂无提交')}
                {filtered && (
                  <button
                    className="link"
                    onClick={() => {
                      setQuery('')
                      setNoMerge(false)
                    }}
                  >
                    {t('清除筛选')}
                  </button>
                )}
              </div>
            ) : (
              list.map((c, i) => {
                const active = c === current,
                  row = filtered ? { lane: 0, edges: [] } : rows[i]
                const badges = refs.get(c.id) || []
                const shown = badges.find((b) => b.kind === 'heads' && b.name === r.current) || badges[0]
                return (
                  <button
                    className={'columns commit ' + (active ? 'chosen' : '')}
                    key={c.id}
                    onClick={(e) =>
                      e.shiftKey && current?.id !== c.id ? compare(current.id, c.id) : setSelected(c.id)
                    }
                    onContextMenu={(e) => openMenu(e, c.id)}
                    onDoubleClick={() => setHidden(false)}
                  >
                    <Graph
                      step={step}
                      height={height}
                      selected={active}
                      width={width}
                      row={row}
                      merge={c.parents.length > 1}
                      filtered={filtered}
                    />
                    <span
                      className="subject row"
                      title={
                        (badges.length ? badges.map((b) => b.name).join(', ') + ' · ' : '') + c.title
                      }
                    >
                      {shown && <Badge r={shown} color={colors[row.lane % colors.length]} />}
                      <span className="ellipsis">{c.title}</span>
                    </span>
                    <span className="author row" title={c.name + ' <' + c.email + '>'}>
                      <Avatar name={c.name} />
                      <span className="ellipsis">{c.name}</span>
                    </span>
                    <code className="short-hash">{c.id.slice(0, 7)}</code>
                    <span className="time" title={dateTime(c.time)}>
                      {relativeTime(c.time)}
                    </span>
                  </button>
                )
              })
            )}
            {result?.more && (
              <button className="more" onClick={() => setLimit((n) => n + 250)}>
                {t('加载更多提交')}
              </button>
            )}
          </div>
        </div>
      </section>
      {menu && menu.id === current?.id && (
        <CommitContextMenu at={menu} close={closeMenu}>
          <CommitActions c={current} />
        </CommitContextMenu>
      )}
      {!hidden && <Detail c={current} select={select} hide={() => setHidden(true)} />}
    </>
  )
}
