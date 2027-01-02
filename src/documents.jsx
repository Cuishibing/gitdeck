import { useEffect, useRef, useState } from 'react'
import { request } from './transport'
import { t } from './i18n'

export const docKey = (path, id = '') => id + '\0' + path
export const bufferText = (d) => (d?.dirty ? d.memory.buffer : d?.original)
export const normalize = (text) => text.replaceAll('\r\n', '\n')
export function useDocuments(repo, revision, notify, refresh, switchView, allowFiles) {
  const [tabs, setTabs] = useState([])
  const [target, setTarget] = useState(null)
  const [ref, setRef] = useState('')
  const [palette, setPalette] = useState(null)
  const [trail, setTrail] = useState({ back: [], next: [] })
  const current = tabs.find((d) => d.key === target?.key)
  const dirty = tabs.some((d) => d.dirty)
  const owner = useRef()
  const saving = useRef(new Set())
  function reset(dir) {
    if (owner.current === dir) return
    owner.current = dir
    setTabs([])
    setTarget(null)
    setRef('')
    setPalette(null)
    setTrail({ back: [], next: [] })
  }
  function ensure(path, id = '') {
    if (!allowFiles()) return
    const key = docKey(path, id)
    setTabs((list) =>
      list.some((d) => d.key === key) ? list : [...list, { key, path, id, memory: {} }]
    )
    return key
  }
  function open(path, id = '', line, column = 0, record = true) {
    if (!switchView('files')) return
    const key = ensure(path, id)
    if (current && record && (key !== current.key || line)) {
      setTrail({ back: [...trail.back.slice(-99), location(current)], next: [] })
    }
    setTarget({ key, line, column })
    setRef(id)
    setPalette(null)
  }
  function location(d) {
    return { path: d.path, id: d.id, line: d.memory.line || 1, column: d.memory.column || 0 }
  }
  function travel(dir) {
    const items = trail[dir]
    if (!items.length) return
    const other = dir === 'back' ? 'next' : 'back'
    const { path, id, line, column } = items.at(-1)
    setTrail({
      [dir]: items.slice(0, -1),
      [other]: current ? [...trail[other], location(current)] : trail[other],
    })
    open(path, id, line, column, false)
  }
  function show(mode) {
    if (!switchView('files')) return
    setPalette({ mode })
  }
  function close(d) {
    if (d.saving || (d.dirty && !confirm(t('放弃对 {path} 的未保存修改？', { path: d.path })))) return
    const rest = tabs.filter((tab) => tab !== d)
    setTabs(rest)
    if (current === d) {
      const next = rest.at(-1)
      setTarget(next ? { key: next.key } : null)
      if (next) setRef(next.id)
    }
  }
  function change(d, values) {
    setTabs((list) => list.map((tab) => (tab.memory === d.memory ? { ...tab, ...values } : tab)))
  }
  function edit(d, text) {
    const dirty = text !== d.original
    d.memory.buffer = text
    if (dirty !== d.dirty) change(d, { dirty })
  }
  async function save(d) {
    if (!d?.dirty || d.id || saving.current.has(d.key)) return
    saving.current.add(d.key)
    change(d, { saving: true })
    try {
      const content = d.memory.buffer
      const text = d.crlf ? content.replaceAll('\n', '\r\n') : content
      const { token } = await request('saveFile', { dir: repo.dir, path: d.path, text, token: d.token })
      setTabs((list) =>
        list.map((tab) =>
          tab.memory === d.memory
            ? { ...tab, token, original: content, dirty: tab.memory.buffer !== content }
            : tab
        )
      )
      notify(t('已保存 {path}', { path: d.path }))
      await refresh(true)
    } catch (e) {
      notify(e.message, true)
    } finally {
      saving.current.delete(d.key)
      change(d, { saving: false })
    }
  }
  // Refresh clean buffers only. Keep the original token of a draft for conflict detection.
  useEffect(() => {
    if (!repo) return
    let stopped = false
    const pending = tabs.filter((d) => !d.dirty && !d.saving && d.loaded !== (d.id ? 0 : revision))
    async function load() {
      for (const d of pending) {
        if (stopped) return
        const loaded = d.id ? 0 : revision
        let update
        try {
          const { text: raw, token } = await request('readFile', {
            dir: repo.dir,
            path: d.path,
            id: d.id,
          })
          const text = normalize(raw)
          update = {
            loaded,
            original: text,
            token,
            error: null,
            crlf: raw.includes('\r\n') && !/(^|[^\r])\n/.test(raw),
          }
        } catch (e) {
          update = { loaded, error: e.message }
        }
        if (stopped) return
        setTabs((list) =>
          list.map((tab) =>
            tab.memory === d.memory && !tab.dirty && !tab.saving ? { ...tab, ...update } : tab
          )
        )
      }
    }
    load()
    return () => {
      stopped = true
    }
  }, [repo?.dir, revision, JSON.stringify(tabs.map((d) => [d.key, d.dirty, d.saving]))])
  useEffect(() => {
    if (!dirty) return
    const warn = (e) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  return {
    tabs,
    current,
    ref,
    setRef,
    target,
    trail,
    travel,
    palette,
    setPalette,
    show,
    open,
    close,
    save,
    edit,
    ensure,
    dirty,
    reset,
    owner,
  }
}
