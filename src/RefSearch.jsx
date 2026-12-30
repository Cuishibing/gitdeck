import { t } from './i18n'
import React, { useRef, useState } from 'react'
import { Search, X, GitBranch, Check, Tag, Cloud, Files } from 'lucide-react'
import { IconButton, Item } from './ui'

export function matchingRefs(refs, query) {
  const needle = query.trim().toLowerCase()
  return needle ? refs.filter((ref) => ref.name.toLowerCase().includes(needle)) : refs
}

export function RefSearch({ value, onChange, autoFocus = false }) {
  const input = useRef()
  return (
    <div className="search row ref-search">
      <Search size={14} />
      <input
        ref={input}
        value={value}
        autoFocus={autoFocus}
        aria-label={autoFocus ? t('搜索下拉列表中的分支或标签') : t('搜索侧栏中的分支或标签')}
        placeholder={t('搜索分支或标签')}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Escape' && !autoFocus) onChange('')
        }}
      />
      {value && (
        <IconButton
          label={t('清空分支搜索')}
          icon={X}
          size={14}
          onClick={(event) => {
            event.stopPropagation()
            onChange('')
            input.current.focus()
          }}
        />
      )}
    </div>
  )
}

export function RefMenu({ refs, selected, choose, allowAll = true }) {
  const [query, setQuery] = useState('')
  const results = matchingRefs(refs, query)
  const list = useRef()
  function navigate(event) {
    if (event.nativeEvent.isComposing || !['Enter', 'ArrowDown', 'ArrowUp'].includes(event.key)) return
    const buttons = [...list.current.querySelectorAll('button')]
    const index = buttons.indexOf(event.target)
    if (event.key === 'Enter' && event.target.tagName === 'INPUT' && query.trim()) {
      buttons[0]?.click()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const input = event.currentTarget.querySelector('input')
      const targets = [input, ...buttons]
      const delta = event.key === 'ArrowDown' ? 1 : -1
      targets[(index + 1 + delta + targets.length) % targets.length].focus()
    }
  }
  return (
    <div className="ref-menu" onKeyDown={navigate}>
      <RefSearch
        value={query}
        onChange={(value) => {
          setQuery(value)
          list.current.scrollTop = 0
        }}
        autoFocus
      />
      <div className="ref-results" ref={list}>
        {allowAll && !query.trim() && (
          <>
            <Item label={t('所有分支')} onClick={() => choose('')}>
              {!selected && <Check size={14} />}
            </Item>
            <hr />
          </>
        )}
        {results.map((b) => (
          <Item
            key={b.full}
            label={b.name}
            title={b.name}
            icon={
              b.kind === 'worktree'
                ? Files
                : b.kind === 'tags'
                  ? Tag
                  : b.kind === 'remotes'
                    ? Cloud
                    : GitBranch
            }
            onClick={() => choose(b.full)}
          >
            {b.full === selected && <Check size={14} />}
          </Item>
        ))}
        {!results.length && (query.trim() || !allowAll) && (
          <div className="ref-empty">{t('没有匹配的分支或标签')}</div>
        )}
      </div>
    </div>
  )
}
