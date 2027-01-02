import React, { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderSearch,
  RefreshCw,
  Terminal,
} from 'lucide-react'
import { t } from './i18n'
import { useApp, Modal, CopyButton, request } from './ui'

const systems = { darwin: 'macOS', windows: 'Windows', linux: 'Linux' }

export function GitGuideLink({ platform }) {
  const page = { darwin: 'mac', windows: 'windows', linux: 'linux' }[platform] || ''
  return (
    <a
      className="git-guide"
      href={'https://git-scm.com/install/' + page}
      target="_blank"
      rel="noreferrer"
    >
      {t('Git 官方安装指南')} <ExternalLink size={13} />
    </a>
  )
}

function InstallHelp({ platform }) {
  const commands = {
    darwin: [
      ['Xcode Command Line Tools', 'xcode-select --install'],
      ['Homebrew', 'brew install git'],
    ],
    linux: [
      ['Debian / Ubuntu', 'sudo apt-get install git'],
      ['Fedora', 'sudo dnf install git'],
    ],
  }
  return (
    <div className="git-install">
      <p>
        {platform === 'windows'
          ? t(
              '请从 Git 官网下载适合本机架构的 Git for Windows 安装程序，安装时允许其他程序通过 PATH 使用 Git。'
            )
          : platform === 'darwin'
            ? t('在终端安装 Xcode 命令行工具，或使用已安装的 Homebrew。任选一种方式即可。')
            : t('请使用发行版的包管理器安装 Git。其他发行版的命令见官方指南。')}
      </p>
      {commands[platform]?.map(([name, command]) => (
        <div className="row git-command" key={name}>
          <small>{name}</small>
          <code>{command}</code>
          <CopyButton value={command} label={t('复制命令')} />
        </div>
      ))}
      <p>{t('安装后点击「重新检测」。如果修改了 PATH，请完全退出并重新启动 Chrome。')}</p>
    </div>
  )
}

export function GitStatus() {
  const { repo, recent, dialog } = useApp()
  const env = recent.git
  const version = env ? env.version : repo?.version
  const label = version
    ? version.split(' (')[0].replace(/^git version /, 'Git ')
    : env
      ? t('Git 不可用')
      : 'Git'
  return (
    <button
      className={'row git-status ' + (env && !env.path ? 'missing' : '')}
      title={[t('Git 环境'), env?.path].filter(Boolean).join(' · ')}
      aria-label={t('Git 环境')}
      onClick={() => dialog({ type: 'git' })}
    >
      <Terminal size={14} />
      {label}
    </button>
  )
}

function PathList({ paths, title, active = false }) {
  if (!paths.length) return null
  return (
    <section className="git-locations">
      <h3>{title}</h3>
      {paths.map((path) => (
        <div className={'row git-path' + (active ? ' chosen' : '')} key={path}>
          <code>{path}</code>
          <CopyButton value={path} label={t('复制路径')} />
        </div>
      ))}
    </section>
  )
}

function Report({ onReady }) {
  const { recent, setRecent, dialog, notify, refresh, repo, busy } = useApp()
  const env = recent.git
  const [checking, setChecking] = useState(false)
  const [checked, setChecked] = useState(false)
  async function check() {
    setChecking(true)
    try {
      const data = await request('recent', { checkGit: true })
      setRecent(data)
      setChecked(true)
      if (data.git?.path) {
        if (onReady) onReady(data)
        else if (repo) await refresh(true)
      }
    } catch (e) {
      notify(e.message, true)
    } finally {
      setChecking(false)
    }
  }
  if (!env)
    return (
      <>
        <p>{t('请更新本地助手以检测 Git 并查看安装路径。')}</p>
        <div className="actions">
          <GitGuideLink />
          <button className="primary" onClick={() => dialog({ type: 'helper' })}>
            {t('更新助手')}
          </button>
        </div>
      </>
    )
  const active = !!env.path
  const Icon = active ? CheckCircle2 : AlertTriangle
  return (
    <>
      <div className={'row git-summary ' + (active ? '' : 'missing')} role="status">
        <Icon size={18} />
        <strong>
          {active
            ? env.version.replace(/^git version /, 'Git ')
            : env.failed.length
              ? t('找到 Git，但无法运行')
              : t('未找到 Git')}
        </strong>
        <span className="grow" />
        <small>{systems[env.platform]}</small>
      </div>
      {active ? (
        <PathList title={t('当前使用的 Git')} paths={[env.path]} active />
      ) : (
        <InstallHelp platform={env.platform} />
      )}
      <PathList title={t('其他候选路径（未运行）')} paths={env.other} />
      <PathList title={t('检测未通过的路径')} paths={env.failed} />
      <details className="git-directories">
        <summary>
          <FolderSearch size={15} />
          {t('已检查的目录')} <span className="count">{env.directories.length}</span>
        </summary>
        <ol>
          {env.directories.map((dir) => (
            <li key={dir}>
              <code>{dir}</code>
            </li>
          ))}
        </ol>
      </details>
      <div className="actions">
        <GitGuideLink platform={env.platform} />
        <span className="grow" />
        {checked && !checking && <small role="status">{t('检测完成')}</small>}
        <button className="primary" disabled={checking || busy} onClick={check}>
          <RefreshCw size={14} />
          {checking ? t('检测中…') : t('重新检测')}
        </button>
      </div>
    </>
  )
}

export function GitDetails() {
  const { close } = useApp()
  return (
    <Modal className="git-report" title={t('Git 环境')} width={540} close={close}>
      <Report />
    </Modal>
  )
}

export function GitSetup({ languageMenu, helper, onReady }) {
  return (
    <div className="app setup-page">
      <header>
        <div className="brand">
          <img src="/logo.svg" width="30" />
          GitDeck
        </div>
        <span className="grow" />
        {languageMenu}
      </header>
      <main>
        <section className="helper-error git-report">
          <h2>{t('Git 环境')}</h2>
          <Report onReady={onReady} />
        </section>
      </main>
      <footer>
        <span className="grow" />
        {helper}
        <i className="divider" />
        <span className="row git-status missing">
          <Terminal size={14} />
          {t('Git 不可用')}
        </span>
      </footer>
    </div>
  )
}
