import { access, mkdir, writeFile, mkdtemp, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { home, demo, run } from './git.mjs'

const authors = ['Alex Chen', 'Sophie Li', 'Ryan Wang', 'Mia Zhang', 'Kevin Liu']
const commits = [
  ['feat: 支持自定义仪表盘布局', 0, 12, [1]],
  ['fix: 修复深色模式下图表配色异常', 1, 48, [2]],
  ["Merge branch 'feature/analytics' into main", 0, 102, [4, 3]],
  ['feat: 新增流量来源分析图表', 2, 125, [5]],
  ['perf: 优化首页资源加载速度', 3, 186, [7]],
  ['feat: 添加访问趋势统计组件', 2, 230, [6]],
  ['refactor: 抽离通用图表配置', 2, 303, [9]],
  ["Merge branch 'develop' into main", 0, 400, [11, 8]],
  ['fix: 修复日期选择器时区偏移', 1, 459, [10]],
  ['feat: 接入数据分析 API', 2, 561, [11]],
  ['feat: 添加多语言切换功能', 4, 612, [12]],
  ['chore: 发布 v1.3.0 版本', 0, 940, [13]],
  ['style: 更新导航栏图标与间距', 1, 1170, [13]],
  ["Merge branch 'feature/auth' into main", 0, 1420, [16, 14]],
  ['feat: 支持 GitHub 账号登录', 3, 1530, [15]],
  ['fix: 处理登录状态过期问题', 3, 1720, [17]],
  ['docs: 更新项目开发指南', 4, 1890, [19]],
  ['feat: 实现用户登录与注册页面', 3, 2140, [19]],
  ['feat: 添加快捷键设置页面', 1, 2470, [20]],
  ['refactor: 重构全局状态管理', 0, 2920, [21]],
  ['feat: 新增偏好设置模块', 1, 3570, [21]],
  ['chore: 更新项目依赖版本', 4, 4170, [22]],
  ['feat: 添加通知中心', 2, 4800, [23]],
  ['fix: 修复侧边栏折叠动画', 0, 5250, [24]],
  ['feat: 新增可复用的表格组件', 1, 5890, [25]],
  ['style: 统一按钮和表单样式', 3, 6430, [26]],
  ['feat: 初始化路由与页面布局', 0, 7250, [27]],
  ['chore: 初始化 Orbit Web 项目', 0, 8160, []],
]
const layout = `import { useState, useCallback } from 'react'
import type { Widget } from '../types/dashboard'

const STORAGE_KEY = 'dashboard.layout'

export function useLayout(defaults: Widget[]) {
  const [items, setItems] = useState<Widget[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (!saved) return defaults
    try {
      return JSON.parse(saved)
    } catch {
      return defaults
    }
  })

  const update = useCallback((next: Widget[]) => {
    setItems(next)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }, [])

  function reset() {
    localStorage.removeItem(STORAGE_KEY)
    setItems(defaults)
  }

  return { items, update, reset }
}
`
const dashboard = `import { useLayout } from '../hooks/useLayout'
import { GridLayout } from '../components/GridLayout'
import { WidgetCard } from '../components/WidgetCard'
import { defaultWidgets } from '../data'

export function Dashboard() {
  const { items, update, reset } = useLayout(defaultWidgets)

  return (
    <main className="dashboard">
      <header>
        <h1>数据概览</h1>
        <button onClick={reset}>重置布局</button>
      </header>
      <GridLayout items={items} onChange={update}>
        {items.map(item => (
          <WidgetCard key={item.id} widget={item} />
        ))}
      </GridLayout>
    </main>
  )
}
`
const readme = '# Orbit Web\n\n用于探索 GitDeck 功能的本地示例项目。\n'
const base = {
  'README.md': readme,
  'package.json': '{\n  "name": "orbit-web",\n  "version": "1.3.0"\n}\n',
  'src/pages/Dashboard.tsx':
    'import { Chart } from "../components/Chart"\n\nexport function Dashboard() {\n  return <Chart />\n}\n',
  'src/components/WidgetCard.tsx':
    'export function WidgetCard({ title }) {\n  return <section>{title}</section>\n}\n',
  'src/types/dashboard.ts': 'export type Widget = { id: string; title: string }\n',
  'src/styles/dashboard.css': '.dashboard {\n  display: flex;\n  gap: 12px;\n}\n',
  'src/components/Chart.tsx': 'export const Chart = () => <div />\n',
}
const latest = {
  'src/pages/Dashboard.tsx': dashboard,
  'src/hooks/useLayout.ts': layout,
  'src/components/GridLayout.tsx': `import { Children, ReactNode } from 'react'
import type { Widget } from '../types/dashboard'

type Props = {
  items: Widget[]
  onChange: (items: Widget[]) => void
  children: ReactNode
}

export function GridLayout({ items, children, onChange }: Props) {
  function move(from: number, to: number) {
    if (from === to) return
    const next = items.slice()
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    onChange(next)
  }

  return (
    <div className="grid">
      {Children.map(children, (child, index) => (
        <div
          key={items[index].id}
          draggable
          onDragStart={event => {
            event.dataTransfer.setData('index', String(index))
          }}
          onDragOver={event => event.preventDefault()}
          onDrop={event => {
            const from = Number(event.dataTransfer.getData('index'))
            move(from, index)
          }}
        >
          {child}
        </div>
      ))}
    </div>
  )
}
`,
  'src/components/WidgetCard.tsx': `import type { Widget } from '../types/dashboard'
import { Chart } from './Chart'

export function WidgetCard({ widget }: { widget: Widget }) {
  return (
    <section className="widget">
      <h2>{widget.title}</h2>
      <Chart />
    </section>
  )
}
`,
  'src/types/dashboard.ts': `export interface Widget {
  id: string
  title: string
  width: number
  height: number
  visible: boolean
}
`,
  'src/styles/dashboard.css': `.dashboard {
  padding: 24px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  gap: 16px;
}

.widget {
  border-radius: 8px;
  padding: 16px;
  background: var(--surface);
}

.widget h2 {
  margin: 0 0 12px;
  font-weight: 500;
}
`,
}
export function demoRecipe(now) {
  let input = ''
  const data = (str) => 'data ' + Buffer.byteLength(str) + '\n' + str + '\n'
  for (let i = commits.length - 1; i >= 0; i--) {
    const [title, who, minutes, parents] = commits[i]
    const name = authors[who]
    input +=
      'commit refs/heads/main\nmark :' +
      (i + 1) +
      '\ncommitter ' +
      name +
      ' <' +
      name.split(' ')[0].toLowerCase() +
      '@orbit.dev> ' +
      (now - minutes * 60) +
      ' +0800\n' +
      data(title + '\n')
    parents.forEach((p, n) => {
      input += (n ? 'merge' : 'from') + ' :' + (p + 1) + '\n'
    })
    const edits = !i
      ? latest
      : !parents.length
        ? base
        : { ['docs/changes/' + (28 - i) + '.md']: '# ' + title + '\n\n' + name + '\n' }
    for (const [path, value] of Object.entries(edits))
      input += 'M 100644 inline ' + path + '\n' + data(value)
    input += '\n'
  }
  for (const [branch, i] of Object.entries({
    develop: 8,
    'feature/analytics': 3,
    'feature/settings': 18,
    'feature/auth': 14,
  }))
    input += 'reset refs/heads/' + branch + '\nfrom :' + (i + 1) + '\n\n'
  for (const [tag, i] of Object.entries({ 'v1.3.0': 11, 'v1.2.0': 21, 'v1.1.0': 25 }))
    input += 'reset refs/tags/' + tag + '\nfrom :' + (i + 1) + '\n\n'
  const changes = {}
  const edit = (p, v) => {
    changes[p] = v
  }

  edit(
    'src/pages/Dashboard.tsx',
    dashboard
      .replace('数据概览', '工作台概览')
      .replace('重置布局', '恢复默认布局')
      .replace('      </header>', '        <span>{items.length} 个组件</span>\n      </header>')
  )
  edit(
    'src/styles/dashboard.css',
    latest['src/styles/dashboard.css'].replace('24px', '32px').replace('16px', '20px')
  )
  edit('src/hooks/useLayout.ts', layout.replace('dashboard.layout', 'orbit.dashboard.layout'))
  edit('README.md', readme + '\n## 仪表盘\n\n拖动卡片可以调整布局。\n')
  edit('src/components/EmptyState.tsx', 'export function EmptyState() {\n  return <p>暂无数据</p>\n}\n')

  return {
    input,
    changes,
    stashed: readme + '\n## 主题设置\n',
    message: '主题设置草稿',
    author: authors[0],
  }
}
export async function ensureDemo() {
  await mkdir(home, { recursive: true })
  if (
    await access(demo).then(
      () => true,
      () => false
    )
  )
    return
  const temp = await mkdtemp(join(home, 'sample-'))
  const git = (...args) => run(temp, args)
  try {
    await git('init', '-b', 'main')
    await git('config', 'user.name', authors[0])
    await git('config', 'user.email', 'alex@orbit.dev')
    await git('config', 'commit.gpgsign', 'false')
    await git('config', 'core.hooksPath', '/dev/null')
    const { input, changes, stashed, message } = demoRecipe(Math.floor(Date.now() / 1000))
    await run(temp, ['fast-import', '--quiet'], { input })
    await git('reset', '--hard', 'HEAD')
    const origin = join(temp, '.git', 'sample-origin.git')
    await git('clone', '--bare', '--no-local', '.', origin)
    await run(origin, ['update-ref', 'refs/heads/main', 'main~1'])
    await run(origin, ['branch', '-D', 'feature/analytics', 'feature/settings', 'feature/auth'])
    await git('remote', 'add', 'origin', origin)
    await git('fetch', 'origin')
    await git('branch', '--set-upstream-to=origin/main', 'main')
    await git('branch', '--set-upstream-to=origin/develop', 'develop')
    await git('remote', 'set-url', 'origin', join(demo, '.git', 'sample-origin.git'))
    await writeFile(join(temp, 'README.md'), stashed)
    await git('stash', 'push', '-m', message)
    for (const [path, content] of Object.entries(changes)) await writeFile(join(temp, path), content)
    await rename(temp, demo)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}
