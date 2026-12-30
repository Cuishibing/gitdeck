import en from './locales/en.json' with { type: 'json' }
import ja from './locales/ja.json' with { type: 'json' }
import ko from './locales/ko.json' with { type: 'json' }

export const languages = { 'zh-CN': '简体中文', en: 'English', ja: '日本語', ko: '한국어' }
const dictionaries = { 'zh-CN': {}, en, ja, ko }

export let language
let relative, date, timestamp

export function setLanguage(value) {
  language = Object.hasOwn(languages, value) ? value : 'zh-CN'
  relative = new Intl.RelativeTimeFormat(language, { style: 'short' })
  const calendar = { year: 'numeric', month: '2-digit', day: '2-digit' }
  date = new Intl.DateTimeFormat(language, calendar)
  timestamp = new Intl.DateTimeFormat(language, {
    ...calendar,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
}
setLanguage('zh-CN')

// Simplified Chinese is the source language. Only interpolate named fields in
// the translation itself, never in values such as paths and commit subjects.
export function t(source, values) {
  const dictionary = dictionaries[language]
  const text = Object.hasOwn(dictionary, source) ? dictionary[source] : source
  if (!values) return text
  return text.replace(/\{(\w+)\}/g, (match, key) => (Object.hasOwn(values, key) ? values[key] : match))
}

export function relativeTime(time) {
  const min = Math.floor((Date.now() - time) / 60000)
  if (min < 0 || min >= 43200) return date.format(time)
  if (!min) return t('刚刚')
  if (min < 60) return relative.format(-min, 'minute')
  if (min < 1440) return relative.format(-Math.floor(min / 60), 'hour')
  return relative.format(-Math.floor(min / 1440), 'day')
}
export function dateTime(time) {
  return timestamp.format(time)
}
