import { chromium } from 'playwright-core'
import { mkdtemp, rm, writeFile, mkdir, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { strict as assert } from 'node:assert'
import { run, info } from '../git.mjs'
import { install } from '../helper/install.mjs'
import { origin } from '../helper/identity.mjs'

const home = await mkdtemp(join(tmpdir(), 'gitdeck-browser-'))
const extension = process.argv.includes('--extension')
const go = process.argv.includes('--go')
const sandbox = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config') }
const installation = { profile: join(home, 'profile'), dir: join(home, "GitDeck 助手's files") }
if (go) {
  assert.ok(['darwin', 'linux'].includes(process.platform))
  installation.profile =
    process.platform === 'darwin'
      ? join(home, 'Library/Application Support/Google/Chrome')
      : join(home, '.config/google-chrome')
}
let browser, proc
try {
  let url, page
  const viewport = { width: 1280, height: 800 }
  if (extension) {
    const bundle = resolve('dist-extension')
    browser = await chromium.launchPersistentContext(installation.profile, {
      channel: 'chromium',
      headless: true,
      viewport,
      env: { ...process.env, GITDECK_HOME: home },
      args: ['--disable-extensions-except=' + bundle, '--load-extension=' + bundle],
    })
    url = origin + 'index.html'
    page = await browser.newPage()
  } else {
    proc = spawn(process.execPath, ['server.mjs'], {
      env: { ...process.env, PORT: '0', GITDECK_HOME: home },
    })
    const [out] = await once(proc.stdout, 'data')
    url = out.toString().match(/http:\/\/\S+/)[0]
    assert.equal((await fetch(url + '/api/recent', { method: 'POST' })).status, 403)
    assert.equal(
      (
        await fetch(url + '/api/recent', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-GitDeck': '1',
            Origin: 'https://example.org',
          },
        })
      ).status,
      403
    )
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    page = await browser.newPage({ viewport })
  }
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text())
  })
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const get = (s) => page.locator(s)
  const external = []
  if (extension)
    page.on('request', (r) => {
      if (!r.url().startsWith(origin)) external.push(r.url())
    })
  await page.goto(url)
  if (extension) {
    await get('.helper-error').waitFor()
    await get('.language-button').click()
    await btn('English').click()
    await btn('Reconnect').waitFor()
    await get('.language-button').click()
    await btn('简体中文').click()
    await get('footer .helper-status.offline').waitFor()
    await btn('重新连接').click()
    await get('.setup-page [role=alert]').waitFor()
    if (go) {
      await btn('初始化助手').click()
      const link = get('.setup-download a')
      await link.waitFor()
      if (process.env.GITDECK_SCREENSHOTS)
        await page.screenshot({ path: join(process.env.GITDECK_SCREENSHOTS, 'setup.png') })
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 7000 }),
        link.click(),
      ])
      const filename = download.suggestedFilename()
      assert.equal(
        filename,
        'GitDeck-Setup-' + process.platform + '-' + (process.arch === 'x64' ? 'amd64' : 'arm64') + '.zip'
      )
      await download.saveAs(join(home, filename))
      execFileSync('unzip', ['-q', filename], { cwd: home })
      execFileSync(join(home, 'GitDeck-Setup'), [], { env: sandbox, input: '\n' })
    } else {
      await get('footer .helper-status').click()
      await get('.setup-steps').waitFor()
      await install(installation)
      await btn('重新连接').click()
    }
    await get('footer .helper-status.online').waitFor({ timeout: 25000 })
    await get('footer .helper-status').click()
    await get('.modal .helper-ok')
      .filter({ hasText: go ? 'Go' : 'Node.js' })
      .waitFor()
    await btn('检测连接').click()
    await page.getByText('连接正常').waitFor()
    await btn('关闭').click()
  }
  await page.setViewportSize({ width: 934, height: 928 })
  await get('.details .file').first().waitFor()
  const capture = async (name) => {
    if (process.env.GITDECK_SCREENSHOTS)
      await page.screenshot({ path: join(process.env.GITDECK_SCREENSHOTS, name + '.png') })
  }
  const sidebar = get('.sidebar-search input')
  await capture('dark')
  const subject = await get('.details h3').innerText()
  const languageButton = get('header .language-button')
  const chooseLanguage = async (lang) => {
    await languageButton.click()
    const options = get('.language-button + .menu .item')
    assert.deepEqual(await options.allTextContents(), ['简体中文', 'English', '日本語', '한국어'])
    assert.equal(
      await get('header .menu [aria-pressed=true]').getAttribute('lang'),
      await get('html').getAttribute('lang')
    )
    if (lang === 'en') await capture('language-menu')
    await get(`header .menu .item[lang="${lang}"]`).click()
    await get('header .menu').waitFor({ state: 'hidden' })
    assert.equal(await get('html').getAttribute('lang'), lang)
  }
  await btn('语言').click()
  await page.keyboard.press('Escape')
  await get('header .menu').waitFor({ state: 'hidden' })
  const languages = [
    ['en', 'Settings', 'Close', 'Commit history', 'Compare with working tree', 'Current working tree'],
    ['ja', '設定', '閉じる', 'コミット履歴', '作業ツリーと比較', '現在の作業ツリー'],
    ['ko', '설정', '닫기', '커밋 기록', '작업 트리와 비교', '현재 작업 트리'],
  ]
  for (const [lang, settings, close, history, compare, worktree] of languages) {
    await chooseLanguage(lang)
    await btn(settings).click()
    await page.getByRole('dialog', { name: settings }).waitFor()
    assert.equal(await get('.modal select').count(), 0)
    await capture(lang + '-settings')
    await btn(close).click()
    await btn(history).waitFor()
    assert.equal(await get('.details h3').innerText(), subject)
    await capture(lang + '-history')
    const overflow = await get(
      'header, .workspace button, .open-repo, .section-title, .details .pane-head, footer'
    ).evaluateAll((nodes) =>
      nodes
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => [el.textContent, el.scrollWidth, el.clientWidth])
    )
    assert.deepEqual(overflow, [], lang + ' layout ' + JSON.stringify(overflow))
    await get('.branch.current').click({ button: 'right' })
    await btn(compare).click()
    await get('.diff-modal .code-table').waitFor()
    assert.deepEqual(await get('.diff-labels span').allTextContents(), ['main', worktree])
    await capture(lang + '-diff')
    await btn(close).click()
    if (lang === 'en') {
      await get('.open-repo').click()
      await get('.modal input').fill(home)
      await get('.actions .primary').click()
      await get('.modal .danger').filter({ hasText: 'This folder is not a Git repository' }).waitFor()
      await btn('Cancel').click()
    }
    await page.reload()
    await btn(settings).waitFor()
    assert.equal(await languageButton.locator('span').getAttribute('lang'), lang)
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await languageButton.locator('span').waitFor()
  await chooseLanguage('zh-CN')
  await page.setViewportSize({ width: 934, height: 928 })
  await get('.remote > button').click()
  await sidebar.fill(' MAIN ')
  assert.equal(await get('.branch').count(), 2)
  await sidebar.fill('ORIGIN/dev')
  assert.equal(await get('.branch').count(), 1)
  assert.equal(await get('.branch').innerText(), 'develop')
  await sidebar.fill('v1.3')
  assert.equal(await get('.branch').innerText(), 'v1.3.0')
  await sidebar.fill('missing-ref')
  await get('aside .ref-empty').waitFor()
  assert.equal(await get('.stash').count(), 1)
  await sidebar.press('Escape')
  assert.equal(await get('.remote .branch').count(), 0)
  await get('.remote > button').click()
  await sidebar.fill('Feature/')
  assert.equal(await get('.branch').count(), 3)
  await btn('筛选分支').click()
  const dropdown = get('.ref-menu input')
  assert.ok(await dropdown.evaluate((input) => document.activeElement === input))
  await dropdown.fill('origin')
  await capture('menu')
  assert.equal(await get('.ref-menu .item').count(), 2)
  await get('.ref-menu .icon').click()
  assert.equal(await dropdown.inputValue(), '')
  await dropdown.fill('v1.2')
  await dropdown.press('Enter')
  await get('.select').filter({ hasText: 'v1.2.0' }).waitFor()
  assert.equal(await sidebar.inputValue(), 'Feature/')
  await sidebar.fill('')
  await btn('筛选分支').click()
  assert.equal(await dropdown.inputValue(), '')
  await dropdown.press('ArrowDown')
  await page.keyboard.press('Enter')
  await get('.select').filter({ hasText: '所有分支' }).waitFor()
  await btn('设置').click()
  await btn('明亮').click()
  await capture('settings')
  await btn('关闭').click()
  await page.reload()
  await get('.details .file').first().waitFor()
  assert.equal(await get('html').getAttribute('data-theme'), 'light')
  assert.equal(
    await get('.app').evaluate((el) => getComputedStyle(el).backgroundColor),
    'rgb(255, 255, 255)'
  )
  await capture('light')
  const pushDialog = page.getByRole('dialog', { name: '推送分支' })
  const pushRemote = pushDialog.getByRole('combobox')
  const longName = 'upstream-with-a-long-remote-name'
  const demoDir = join(home, 'orbit-web')
  await run(demoDir, ['remote', 'add', longName, '.'])
  await page.reload()
  await page.getByTitle('推送 (Push)').click()
  assert.equal(await pushRemote.inputValue(), 'origin')
  const remoteWidth = async () => pushRemote.evaluate((el) => el.offsetWidth)
  const normalWidth = await remoteWidth()
  assert.ok(normalWidth >= 100)
  await capture('push-origin')
  await pushRemote.selectOption(longName)
  assert.ok((await remoteWidth()) > normalWidth)
  assert.ok(await pushDialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert.equal(await pushDialog.getByRole('textbox').inputValue(), 'main')
  await capture('push-long')
  await btn('取消').click()
  await run(demoDir, ['remote', 'remove', longName])
  await page.reload()
  await get('.details .file').first().waitFor()
  await page.setViewportSize({ width: 1280, height: 800 })
  await capture('wide')
  await get('.workspace button').first().click()
  await get('.code-table').waitFor()
  await capture('diff')
  await get('.workspace button').last().click()
  await btn('设置').click()
  await btn('暗色').click()
  await btn('关闭').click()
  assert.equal(await get('html').getAttribute('data-theme'), 'dark')
  await get('.details .file').first().click()
  await get('.code-table').waitFor()
  assert.ok(
    await get('.ln')
      .first()
      .evaluate((el) => el.offsetWidth < 60)
  )
  const treeButton = (name) => get('.diff-files').getByRole('button', { name, exact: true })
  const folder = (path) => get('.diff-files .dir[title="' + path + '"]')
  const selected = () => get('.diff-files .selected').getAttribute('title')
  const commitPath = await selected()
  await folder('src/components').click()
  assert.equal(await get('.diff-files .selected').count(), 0)
  await treeButton('切换为列表视图').click()
  assert.equal(await get('.diff-files .dir').count(), 0)
  assert.equal(await selected(), commitPath)
  await treeButton('切换为树状视图').click()
  assert.equal(await selected(), commitPath)
  await treeButton('全部折叠').click()
  assert.equal(await folder('src').getAttribute('aria-expanded'), 'false')
  await treeButton('全部展开').click()
  assert.equal(await selected(), commitPath)
  await capture('commit-tree')
  await btn('统一视图').click()
  await btn('并排视图').click()
  await btn('关闭').click()
  await get('.history-head > .search input').fill('GitHub')
  await get('.commit').filter({ hasText: 'GitHub' }).first().waitFor()
  await get('.commit').nth(1).waitFor({ state: 'detached' })
  await btn('清空搜索').click()
  await get('.commit').nth(1).waitFor()
  await get('.branch').nth(1).click({ button: 'right' })
  await btn('切换到此分支').waitFor()
  await btn('与当前分支比较').click()
  await get('.diff-modal .code-table').waitFor()
  const swap = btn('交换方向')
  const sides = () => get('.diff-modal .diff-labels span').allTextContents()
  const stats = () => get('.compare-summary .add, .compare-summary .del').allTextContents()
  await folder('src').click()
  const originalFile = await selected()
  const counts = await stats()
  assert.deepEqual(await sides(), ['main', 'develop'])
  await swap.click()
  await get('.diff-modal .code-table').waitFor()
  assert.deepEqual(await sides(), ['develop', 'main'])
  assert.deepEqual(await stats(), ['+' + counts[1].slice(1), '−' + counts[0].slice(1)])
  assert.equal(await selected(), originalFile)
  assert.equal(await folder('src').getAttribute('aria-expanded'), 'false')
  await folder('src').click()
  await capture('compare-branches')
  await btn('右侧比较对象').click()
  await get('.ref-menu input').fill('origin/main')
  await get('.ref-menu input').press('Enter')
  await get('.diff-modal .code-table').waitFor()
  assert.deepEqual(await sides(), ['develop', 'origin/main'])
  await btn('关闭').click()
  await page.setViewportSize({ width: 934, height: 928 })
  await get('.branch.current').click({ button: 'right' })
  await btn('与当前工作区比较').click()
  await get('.diff-modal .code-table').waitFor()
  assert.deepEqual(await sides(), ['main', '当前工作区'])
  assert.equal(await get('.compare-summary .count').innerText(), '5')
  await get('.diff-files .file[title="src/styles/dashboard.css"]').waitFor()
  const untracked = get('.diff-files .file[title="src/components/EmptyState.tsx"]')
  await untracked.click()
  await get('.diff-modal .code-table td.added').first().waitFor()
  assert.equal(await untracked.locator('.file-type').innerText(), 'A')
  await treeButton('切换为列表视图').click()
  assert.equal(await selected(), 'src/components/EmptyState.tsx')
  await treeButton('切换为树状视图').click()
  await capture('worktree')
  await folder('src/hooks').click()
  await swap.click()
  await get('.diff-modal .code-table td.removed').first().waitFor()
  assert.equal(await untracked.locator('.file-type').innerText(), 'D')
  assert.equal(await folder('src/hooks').getAttribute('aria-expanded'), 'false')
  assert.equal(await selected(), 'src/components/EmptyState.tsx')
  assert.deepEqual(await sides(), ['当前工作区', 'main'])
  await btn('统一视图').click()
  await capture('worktree-reverse')
  await swap.click()
  await get('.diff-modal .code-table tr.added').first().waitFor()
  assert.deepEqual(await sides(), ['main → 当前工作区'])
  await btn('并排视图').click()
  const extra = join(home, 'orbit-web', 'during-comparison.txt')
  await writeFile(extra, 'refresh\n')
  await btn('刷新工作区比较').click()
  await get('.diff-files .file[title="during-comparison.txt"]').waitFor()
  assert.equal(await folder('src/hooks').getAttribute('aria-expanded'), 'false')
  assert.equal(await selected(), 'src/components/EmptyState.tsx')
  await rm(extra)
  await btn('关闭').click()
  await page.setViewportSize({ width: 1280, height: 800 })
  await get('.commit')
    .nth(1)
    .click({ modifiers: ['Shift'] })
  await get('.diff-modal .code-table').waitFor()
  await btn('关闭').click()
  await get('.workspace button').first().click()
  await get('.code-table').waitFor()
  await get('.change input').first().click()
  await get('.change input:checked').waitFor()
  await get('textarea').fill('docs: 测试提交')
  await get('.commit-form button').click()
  await page.getByText('已提交到 main').waitFor()
  assert.equal((await info(join(home, 'orbit-web'))).changes.length, 4)
  await btn('新建分支').click()
  await get('.modal input').fill('feature/browser')
  await btn('创建并切换').click()
  await page.locator('.branch.current').filter({ hasText: 'feature/browser' }).waitFor()
  await get('.branch').filter({ hasText: 'main' }).first().click({ button: 'right' })
  await btn('切换到此分支').click()
  await btn('切换').click()
  await page.locator('.branch.current').filter({ hasText: 'main' }).waitFor()
  const bare = join(demoDir, '.git', 'sample-origin.git')
  assert.equal(
    await realpath((await run(demoDir, ['remote', 'get-url', '--push', 'origin'])).trim()),
    await realpath(bare)
  )
  await page.getByTitle('推送 (Push)').click()
  assert.equal(await pushRemote.inputValue(), 'origin')
  await pushDialog.getByRole('button', { name: '推送', exact: true }).click()
  await page.getByText('推送分支成功').waitFor()
  assert.equal(await run(bare, ['rev-parse', 'main']), await run(demoDir, ['rev-parse', 'HEAD']))
  const project = join(home, '本地项目')
  await mkdir(project)
  await run(project, ['init', '-b', 'main'])
  await writeFile(join(project, 'new.txt'), 'Hello GitDeck')
  await get('.open-repo').click()
  await get('.modal input').fill(project)
  await get('.actions .primary').click()
  await get('.repo-pick').filter({ hasText: '本地项目' }).waitFor()
  await get('.workspace button').first().click()
  await get('.code-table').getByText('Hello GitDeck', { exact: false }).first().waitFor()
  if (extension) {
    const second = await browser.newPage()
    await second.goto(url)
    await second.locator('.repo-pick').filter({ hasText: '本地项目' }).waitFor()
    await second.close()
    const large = ('中'.repeat(10000) + '\n').repeat(42) + 'GitDeck-chunk-end\n'
    await writeFile(join(project, 'large.txt'), large)
    await btn('刷新仓库 (⌘R)').click()
    await get('.change .file[title="large.txt"]').click()
    const table = get('.code-table').filter({ hasText: 'GitDeck-chunk-end' })
    await table.waitFor()
    assert.equal((await table.textContent()).split('中').length - 1, 420000)
    if (go) execFileSync(join(home, 'GitDeck-Setup'), ['--uninstall'], { env: sandbox })
    else await install({ ...installation, uninstall: true })
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(external, [])
  console.log('Chrome workflow passed')
} finally {
  await browser?.close()
  proc?.kill()
  await rm(home, { recursive: true, force: true })
}
