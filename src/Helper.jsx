import React, { useEffect, useRef, useState } from 'react'
import { Check, Download, Monitor, Plug, RefreshCw, ShieldCheck } from 'lucide-react'
import { t } from './i18n'
import { Modal, useApp } from './ui'
import { reconnectHelper, request } from './transport'
const bundle = __GITDECK_HELPERS__

const systems = { darwin: 'macOS', windows: 'Windows', linux: 'Linux' }
function MacHelp() {
  return (
    <div className="mac-help">
      <strong className="row">
        <ShieldCheck size={16} />
        {t('macOS 提示无法验证开发者？')}
      </strong>
      <p>{t('仅在确认来源可信且文件未被篡改后继续。若提示含恶意软件或文件已损坏，请停止安装。')}</p>
      <p>
        {t(
          '尝试打开后的一小时内，进入「系统设置 → 隐私与安全性」，在「安全性」下找到 GitDeck-Setup，点击「仍要打开」，按提示验证身份并确认。'
        )}
      </p>
      <a href="https://support.apple.com/102445" target="_blank" rel="noreferrer">
        {t('查看 Apple 官方说明')} ↗
      </a>
    </div>
  )
}
function platformLabel({ platform, arch }) {
  const cpu =
    platform === 'darwin'
      ? arch === 'amd64'
        ? 'Intel'
        : 'Apple Silicon'
      : arch === 'amd64'
        ? 'x64'
        : 'ARM64'
  return systems[platform] + ' · ' + cpu
}
function Status({ online, checking, onClick }) {
  return (
    <button
      className={'row helper-status ' + (online ? 'online' : 'offline')}
      onClick={onClick}
      disabled={checking}
    >
      <i className="dot" />
      <span>{t('本地助手')}</span>
      <span>{checking ? t('检测中…') : online ? t('已连接') : t('未连接')}</span>
    </button>
  )
}

export function ConnectedHelper() {
  const { dialog } = useApp()
  return <Status online onClick={() => dialog({ type: 'helper' })} />
}

export function HelperDetails() {
  const { recent, close } = useApp()
  const [test, setTest] = useState('')
  async function verify() {
    setTest('pending')
    try {
      await request('recent')
      setTest('ok')
    } catch (e) {
      setTest(e.message)
    }
  }
  return (
    <Modal title={t('本地助手')} close={close}>
      <div className="row helper-ok">
        <ShieldCheck size={18} />
        {t('已连接')} · {recent.engine || 'Native Messaging'} {recent.helperVersion}
      </div>
      <p>{t('通过 Chrome Native Messaging 连接，无需 HTTP 服务')}</p>
      <div className="actions">
        {test === 'ok' ? (
          <span className="row helper-ok">
            <Check size={15} />
            {t('连接正常')}
          </span>
        ) : (
          test !== 'pending' && <span className="danger">{test}</span>
        )}
        <button className="secondary" disabled={test === 'pending'} onClick={verify}>
          <RefreshCw size={15} />
          {test === 'pending' ? t('检测中…') : t('检测连接')}
        </button>
      </div>
    </Modal>
  )
}

export function HelperSetup({ reason, uncertain, languageMenu, onConnected }) {
  const [setup, setSetup] = useState(false)
  const [choice, choose] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [checking, setChecking] = useState(false)
  const [failed, setFailed] = useState('')
  const probing = useRef(false)
  const entry = bundle.packages.find((p) => p.file === choice)
  useEffect(() => {
    chrome.runtime
      .getPlatformInfo()
      .then(({ os, arch }) => {
        const platform = { mac: 'darwin', win: 'windows', linux: 'linux' }[os]
        const cpu = { 'x86-64': 'amd64', arm64: 'arm64' }[arch]
        const match = bundle.packages.find((p) => p.platform === platform && p.arch === cpu)
        if (match) choose((previous) => previous || match.file)
      })
      .catch(() => {})
  }, [])
  async function probe() {
    if (probing.current) return
    probing.current = true
    setChecking(true)
    try {
      const recent = await reconnectHelper()
      setWaiting(false)
      onConnected(recent)
    } catch (e) {
      setFailed(e.message)
    } finally {
      setChecking(false)
      probing.current = false
    }
  }
  const check = useRef()
  check.current = probe
  useEffect(() => {
    if (!waiting) return
    const retry = () => {
      if (!document.hidden) check.current()
    }
    const interval = setInterval(retry, 3000)
    const timeout = setTimeout(() => setWaiting(false), 120000)
    window.addEventListener('focus', retry)
    return () => {
      clearInterval(interval)
      clearTimeout(timeout)
      window.removeEventListener('focus', retry)
    }
  }, [waiting])
  const start = () => {
    setFailed('')
    setSetup(true)
  }
  const reconnect = (
    <button className="secondary" disabled={checking} onClick={probe}>
      <RefreshCw size={15} />
      {checking ? t('检测中…') : t('重新连接')}
    </button>
  )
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
        <section className="helper-error">
          <div className="row setup-title">
            <span className="setup-icon">
              <Plug size={22} />
            </span>
            <h2>{setup ? t('初始化助手') : t('GitDeck 本地助手未连接')}</h2>
          </div>
          {uncertain && (
            <p className="danger">
              {t('连接中断时有写入操作正在执行。请重新连接并检查仓库状态，GitDeck 不会自动重试。')}
            </p>
          )}
          {!setup ? (
            <>
              <p>
                {t('本地助手让 GitDeck 可以读写本机仓库。首次使用需要安装一次，已有助手可以直接重连。')}
              </p>
              <div className="actions">
                {reconnect}
                <button className="primary" onClick={start}>
                  {t('初始化助手')}
                </button>
              </div>
            </>
          ) : (
            <>
              <p>
                {bundle.downloadBase
                  ? t(
                      '请先安装 Git。助手从 GitHub Releases 下载，仅为当前用户注册，无需 Node.js 或 Go。'
                    )
                  : t('请先安装 Git。助手随扩展提供，仅为当前用户注册，无需 Node.js 或 Go。')}
              </p>
              <ol className="setup-steps">
                <li>
                  <strong>{t('下载适用于本机的助手')}</strong>
                  <div className="row setup-download">
                    <Monitor size={16} />
                    <select
                      aria-label={t('操作系统与处理器')}
                      value={choice}
                      onChange={(e) => {
                        choose(e.target.value)
                        setWaiting(false)
                      }}
                    >
                      <option disabled value="">
                        {t('操作系统与处理器')}
                      </option>
                      {bundle.packages.map((p) => (
                        <option value={p.file} key={p.file}>
                          {platformLabel(p)}
                        </option>
                      ))}
                    </select>
                    {entry && (
                      <a
                        className="primary"
                        href={
                          bundle.downloadBase
                            ? bundle.downloadBase.replace('{id}', chrome.runtime.id) + entry.file
                            : chrome.runtime.getURL('helpers/' + entry.file)
                        }
                        download={bundle.downloadBase ? undefined : entry.file}
                        target={bundle.downloadBase ? '_blank' : undefined}
                        rel="noreferrer"
                        onClick={() => {
                          setWaiting(true)
                          setFailed('')
                        }}
                      >
                        <Download size={15} />
                        {t('下载助手')}
                      </a>
                    )}
                  </div>
                </li>
                <li>
                  <strong>{t('解压并运行安装程序')}</strong>
                  <p>
                    {t('打开压缩包中的 {file}，按系统提示确认安装。', {
                      file: entry?.executable || 'GitDeck-Setup',
                    })}
                  </p>
                  {entry?.platform === 'darwin' && <MacHelp />}
                  {entry?.platform === 'linux' && (
                    <p>{t('如果无法启动，请在文件属性中允许作为程序执行。')}</p>
                  )}
                </li>
                <li>
                  <strong>{t('返回 GitDeck')}</strong>
                  <p role="status">
                    {waiting
                      ? t('正在等待安装完成，将自动检测连接…')
                      : t('安装后返回此页，点击重新连接即可打开仓库。')}
                  </p>
                  {reconnect}
                </li>
              </ol>
            </>
          )}
          {failed && !waiting && (
            <p className="danger" role="alert">
              {t('连接失败，请确认已安装适用于本机的助手。')}
            </p>
          )}
          <details>
            <summary>{t('连接详情')}</summary>
            <pre>{t(failed || reason)}</pre>
            {setup && entry?.sha256 && (
              <pre>
                {entry.file} · v{bundle.version}
                {'\n'}SHA-256 {entry.sha256}
              </pre>
            )}
            <p>{t('如果刚更新过扩展，请在 chrome://extensions 重新加载 GitDeck，再打开此页面。')}</p>
          </details>
        </section>
      </main>
      <footer>
        <span className="grow" />
        <Status checking={checking} onClick={start} />
      </footer>
    </div>
  )
}
