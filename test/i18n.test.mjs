import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { languages, language, setLanguage, t, relativeTime, dateTime } from '../src/i18n.js'

test('All UI strings and application errors have translations with matching fields', async () => {
  const sources = new Set()
  const fields = (text) => (text.match(/\{\w+\}/g) || []).sort()
  const files = (await readdir('src')).filter((f) => f.endsWith('.jsx')).map((f) => 'src/' + f)
  for (const file of [...files, 'src/i18n.js']) {
    const code = await readFile(file, 'utf8')
    for (const [, source] of code.matchAll(/\bt\(\s*'([^']+)'/gu)) sources.add(source)
  }
  // Match the stable error messages returned by the worker and Go helper.
  for (const file of ['src/transport.js', 'extension/background.js']) {
    const code = await readFile(file, 'utf8')
    for (const [, source] of code.matchAll(/'([^'\n]*\p{Script=Han}[^'\n]*)'/gu)) sources.add(source)
  }
  for (const file of ['api', 'git', 'diff', 'main', 'files']) {
    const code = await readFile('native/' + file + '.go', 'utf8')
    for (const [, source] of code.matchAll(
      /(?:errors\.New\(|"error": |msg = )"([^"\n]*\p{Script=Han}[^"\n]*)"/gu
    ))
      sources.add(source)
  }
  for (const lang of Object.keys(languages)) {
    if (lang === 'zh-CN') continue
    const messages = JSON.parse(await readFile('src/locales/' + lang + '.json', 'utf8'))
    assert.deepEqual(new Set(Object.keys(messages)), sources, lang)
    for (const source of sources) {
      const value = messages[source]
      assert.ok(value.trim(), lang + ' ' + source)
      assert.deepEqual(fields(value), fields(source), lang + ' ' + source)
    }
  }
})

test('Language fallback, relative times, dates and literal Git data', () => {
  setLanguage('en')
  assert.equal(t('删除分支'), 'Delete branch')
  const ref = 'feat/{ref}/$&'
  assert.equal(t('已提交到 {branch}', { branch: ref }), 'Committed to ' + ref)
  assert.equal(t('fatal: invalid ref'), 'fatal: invalid ref')
  assert.match(relativeTime(Date.now() - 3600000), /1 hr. ago/)
  setLanguage('ja')
  assert.equal(t('设置'), '設定')
  assert.match(relativeTime(Date.now() - 3600000), /時間前/)
  setLanguage('ko')
  assert.equal(t('设置'), '설정')
  assert.match(dateTime(Date.now()), /\d{2}:\d{2}:\d{2}/)
  setLanguage('unknown')
  assert.equal(language, 'zh-CN')
  assert.equal(t('设置'), '设置')
})
