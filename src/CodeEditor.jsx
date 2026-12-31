import React, { useLayoutEffect, useRef } from 'react'
import { basicSetup } from 'codemirror'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, keymap, gutter, GutterMarker } from '@codemirror/view'
import { indentWithTab } from '@codemirror/commands'
import { openSearchPanel, gotoLine } from '@codemirror/search'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { MergeView } from '@codemirror/merge'
import { useApp } from './ui'
import { t, relativeTime, dateTime } from './i18n'
import { bufferText } from './documents'
import './editor.css'

function phrases() {
  return EditorState.phrases.of({
    Find: t('查找'),
    Replace: t('替换'),
    replace: t('替换'),
    'replace all': t('全部替换'),
    next: t('下一个'),
    previous: t('上一个'),
    all: t('全部'),
    'match case': t('区分大小写'),
    regexp: t('正则表达式'),
    'by word': t('全词匹配'),
    close: t('关闭'),
    'Go to line': t('跳转到行'),
    go: t('跳转'),
  })
}

function mode(path) {
  const ext = path.split('.').pop().toLowerCase()
  switch (ext) {
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
    case 'ts':
    case 'mts':
    case 'cts':
    case 'tsx':
      return import('@codemirror/lang-javascript').then((m) =>
        m.javascript({
          jsx: ext.endsWith('x') || ext === 'js',
          typescript: ['ts', 'tsx', 'mts', 'cts'].includes(ext),
        })
      )
    case 'go':
      return import('@codemirror/lang-go').then((m) => m.go())
    case 'rs':
      return import('@codemirror/lang-rust').then((m) => m.rust())
    case 'java':
      return import('@codemirror/lang-java').then((m) => m.java())
    case 'py':
      return import('@codemirror/lang-python').then((m) => m.python())
    case 'cpp':
    case 'cc':
    case 'h':
    case 'hpp':
    case 'c':
      return import('@codemirror/lang-cpp').then((m) => m.cpp())
    case 'html':
      return import('@codemirror/lang-html').then((m) => m.html())
    case 'css':
      return import('@codemirror/lang-css').then((m) => m.css())
    case 'json':
      return import('@codemirror/lang-json').then((m) => m.json())
    case 'md':
      return import('@codemirror/lang-markdown').then((m) => m.markdown())
    default:
      return Promise.resolve([])
  }
}
const colors = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.controlKeyword], color: 'var(--lane-1)' },
  { tag: [tags.string, tags.regexp, tags.url], color: 'var(--accent)' },
  {
    tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.heading],
    color: 'var(--blue)',
  },
  {
    tag: [tags.number, tags.bool, tags.null, tags.typeName, tags.className, tags.tagName],
    color: 'var(--orange)',
  },
  { tag: [tags.propertyName, tags.attributeName], color: 'var(--lane-5)' },
  { tag: tags.comment, color: 'var(--muted)', fontStyle: 'italic' },
])
class Annotation extends GutterMarker {
  constructor(id, info) {
    super()
    this.id = id
    this.info = info
  }
  eq(other) {
    return this.id === other.id
  }
  toDOM() {
    const el = document.createElement('span')
    if (/^0+$/.test(this.id)) {
      el.textContent = t('未提交')
      return el
    }
    const { author, time, summary } = this.info
    el.textContent = author + ' · ' + relativeTime(time)
    el.title = [this.id.slice(0, 8), author, dateTime(time), summary].join(' · ')
    el.dataset.commit = this.id
    return el
  }
}
function annotations(blame, jump) {
  return gutter({
    class: 'cm-blame',
    lineMarker(view, line) {
      const id = blame.lines[view.state.doc.lineAt(line.from).number - 1]
      return id ? new Annotation(id, blame.commits[id]) : null
    },
    domEventHandlers: {
      mousedown(view, line, e) {
        const id = e.target.dataset.commit
        if (id) jump(id)
        return true
      },
    },
  })
}
export function cursor(view, pos = view.state.selection.main.head) {
  const doc = view.state.doc
  const line = doc.lineAt(pos)
  const word = view.state.wordAt(pos)
  return {
    line: line.number,
    column: pos - line.from,
    word: word ? doc.sliceString(word.from, word.to) : '',
    source: line.text,
  }
}
export function tools(view, action) {
  if (!view) return
  view.focus()
  if (action === 'search') openSearchPanel(view)
  else if (action === 'line') gotoLine(view)
}
const language = new Compartment(),
  notes = new Compartment()

export default function CodeEditor({ doc, other, reverse = false, blame, target, editor, lookup }) {
  const { docs, jumpCommit, notify, settings } = useApp()
  const root = useRef(),
    ref = useRef(),
    live = useRef()
  live.current = { doc, docs, jumpCommit, lookup }
  const merge = other !== undefined
  useLayoutEffect(() => {
    let alive = true
    const base = [
      basicSetup,
      phrases(),
      syntaxHighlighting(colors),
      language.of([]),
      EditorView.contentAttributes.of({ 'aria-label': doc.path, spellcheck: 'false' }),
    ]
    const readOnly = [EditorState.readOnly.of(true), EditorView.editable.of(false)]
    function navigate(view, kind, pos) {
      if (!live.current.lookup) return false
      live.current.lookup(kind, cursor(view, pos))
      return true
    }
    const writable = {
      doc: bufferText(doc),
      extensions: [
        base,
        notes.of([]),
        doc.id ? readOnly : [],
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              live.current.docs.save(live.current.doc)
              return true
            },
          },
          { key: 'F12', run: (v) => navigate(v, 'definition') },
          { key: 'Shift-F12', run: (v) => navigate(v, 'uses') },
          indentWithTab,
        ]),
        EditorView.domEventHandlers({
          mousedown(e, view) {
            if ((e.metaKey || e.ctrlKey) && e.button === 0) {
              const pos = view.posAtCoords(e)
              if (pos !== null) return navigate(view, e.shiftKey ? 'uses' : 'definition', pos)
            }
            return false
          },
        }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) live.current.docs.edit(live.current.doc, update.state.doc.toString())
          if (update.selectionSet || update.docChanged) {
            const { line, column } = cursor(update.view)
            Object.assign(doc.memory, { line, column })
          }
        }),
      ],
    }
    let pair, view
    if (merge) {
      const frozen = { doc: other, extensions: [base, readOnly] }
      pair = new MergeView({
        a: reverse ? writable : frozen,
        b: reverse ? frozen : writable,
        parent: root.current,
        diffConfig: { scanLimit: 1500 },
      })
      view = reverse ? pair.a : pair.b
    } else {
      view = new EditorView({ ...writable, parent: root.current })
    }
    ref.current = view
    if (editor) editor.current = view
    const memory = doc.memory
    if (memory.line) move(view, memory)
    mode(doc.path)
      .then((ext) => {
        if (alive)
          for (const v of pair ? [pair.a, pair.b] : [view])
            v.dispatch({ effects: language.reconfigure(ext) })
      })
      .catch((e) => notify(e.message, true))
    return () => {
      alive = false
      if (editor) editor.current = null
      if (pair) pair.destroy()
      else view.destroy()
    }
  }, [doc.memory, other, reverse, settings.language])
  useLayoutEffect(() => {
    const view = ref.current
    if (!doc.dirty && doc.original !== view.state.doc.toString()) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: doc.original } })
    }
  }, [doc.original])
  useLayoutEffect(() => {
    ref.current.dispatch({
      effects: notes.reconfigure(blame ? annotations(blame, (id) => live.current.jumpCommit(id)) : []),
    })
  }, [blame, doc.memory, settings.language])
  useLayoutEffect(() => {
    if (target?.line) {
      move(ref.current, target)
      ref.current.focus()
    }
  }, [target])
  return <div className={'code-editor' + (merge ? ' code-pair' : '')} ref={root} />
}
function move(view, target) {
  const doc = view.state.doc
  const line = doc.line(Math.min(doc.lines, Math.max(1, target.line)))
  const anchor = Math.min(line.to, line.from + (target.column || 0))
  view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) })
}
