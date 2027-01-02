import { build } from 'vite'
import { cp, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { zipSync } from 'fflate'
import { devHost, extensionId, origin, storeHost } from './identity.mjs'
import distribution from './store.json' with { type: 'json' }
import manifest from '../extension/manifest.json' with { type: 'json' }
import { allTargets, buildHelpers, localTarget } from './build-helpers.mjs'
import { HELPER_VERSION } from '../extension/protocol.js'
import {
  helperTag as tag,
  reuseHelpers,
  downloadBase as releaseUrl,
  fetchPackages,
} from './helper-release.mjs'

const args = process.argv.slice(2)
const local = args[0] === '--dev'
const store = args[0] === '--store'
const draft = args[0] === '--draft'
const host = store || draft ? storeHost : devHost
const id = store ? distribution.extensionId : extensionId
if (store && (!/^[a-p]{32}$/.test(id) || id === extensionId))
  throw Error('请检查 scripts/store.json 中的商店扩展 ID。')
if (store && args.length > 1 && (args.length !== 2 || args[1] !== id))
  throw Error('传入的 ID 与 scripts/store.json 中绑定的商品不一致。')
if (!/^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(distribution.repository))
  throw Error('无效的 GitHub Release 仓库名。')
const reuse = store && reuseHelpers
const packagesDir = store
  ? resolve('release', tag)
  : resolve(local ? 'dist-helper' : 'dist-helper/offline')
const outDir = resolve(store ? 'dist-store' : draft ? 'dist-draft' : 'dist-extension')
const sourceOrigin = 'chrome-extension://' + id + '/'

// Offline builds always include locally compiled installers.
const packages = draft
  ? allTargets
  : reuse
    ? await fetchPackages()
    : (await buildHelpers(packagesDir, sourceOrigin, host, { local })).packages
const targets = new Set((local ? [localTarget()] : allTargets).map((t) => t.file))
for (const { file, sha256 } of packages) {
  if (!targets.delete(file)) throw Error('无效的助手包 ' + file)
  if (draft || reuse) continue
  const bytes = await readFile(join(packagesDir, file))
  if (createHash('sha256').update(bytes).digest('hex') !== sha256)
    throw Error('助手文件校验失败 ' + file)
}
if (targets.size) throw Error('缺少助手包 ' + [...targets].join(', '))
if (store && !reuse) {
  const sums = packages.map(({ sha256, file }) => sha256 + '  ' + file).join('\n')
  await writeFile(join(packagesDir, 'SHA256SUMS'), sums + '\n')
}

// Store uploads contain only extension code. Bind the helper to the actual
// dashboard ID, never to the development key or to an arbitrary caller.
const config = { ...manifest }
let downloadBase = ''
if (store || draft) {
  delete config.key
  downloadBase = releaseUrl
}
if (draft) {
  config.version = '0.0.0.1'
}
const helpers = {
  version: HELPER_VERSION,
  downloadBase,
  packages: packages.map(({ file, platform, arch, executable, sha256 }) => ({
    file,
    platform,
    arch,
    executable,
    sha256,
  })),
}
await build({
  base: './',
  define: { __GITDECK_HELPERS__: JSON.stringify(helpers) },
  build: { outDir, emptyOutDir: true },
})
for (const file of ['background.js', 'protocol.js', 'icon.png', '_locales']) {
  await cp(resolve('extension', file), join(outDir, file), {
    recursive: true,
    filter: (path) => !path.endsWith('.DS_Store'),
  })
}
await writeFile(
  join(outDir, 'host.js'),
  'export const HOST = ' +
    JSON.stringify(host) +
    '\nexport const EXPECTED_ID = ' +
    JSON.stringify(draft ? '' : id) +
    '\n'
)
await writeFile(join(outDir, 'manifest.json'), JSON.stringify(config, null, 2) + '\n')
if (!store && !draft) {
  await mkdir(join(outDir, 'helpers'))
  for (const { file } of packages) await cp(join(packagesDir, file), join(outDir, 'helpers', file))
  console.log('本地扩展', origin, '\n加载目录', outDir)
  if (local) {
    console.log('开发助手', join(packagesDir, packages[0].executable))
    console.log('首次使用或更新助手时，关闭 GitDeck 标签页后运行该安装程序。')
    console.log('在 chrome://extensions 加载或重新加载 dist-extension。')
  }
}

if (store || draft || args.includes('--zip')) {
  const files = {}
  for (const relative of (await readdir(outDir, { recursive: true })).sort()) {
    const name = relative.replaceAll('\\', '/')
    if (name.startsWith('.') || name.includes('/.')) continue
    const path = join(outDir, relative)
    if (!(await stat(path)).isFile()) continue
    if ((store || draft) && !/\.(?:js|json|css|html|png|svg|wasm)$/.test(name))
      throw Error('商店包包含不支持的文件 ' + name)
    files[name] = await readFile(path)
  }
  const filename = store ? 'GitDeck-Store.zip' : draft ? 'GitDeck-Store-Draft.zip' : 'GitDeck-Chrome.zip'
  await writeFile(filename, zipSync(files, { level: 6, mtime: new Date(2000, 0, 1) }))
  console.log('已生成', filename)
  if (draft) console.log('仅用于首次上传获取商品 ID，请勿提交审核。')
  if (reuse) console.log('复用已发布助手', downloadBase)
  else if (store) console.log('请在提交审核前发布助手目录', packagesDir, '\n下载位置', downloadBase)
}
