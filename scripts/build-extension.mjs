import { build } from 'vite'
import { cp, readFile, rename } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { extensionId, origin, version } from '../helper/identity.mjs'
import { HOST, PROTOCOL } from '../extension/protocol.js'
import bundle from '../helper/packages/index.json' with { type: 'json' }

const outDir = resolve('dist-extension')
if (
  bundle.origin !== origin ||
  bundle.version !== version ||
  bundle.host !== HOST ||
  bundle.protocol !== PROTOCOL
)
  throw Error('助手版本与扩展不匹配，请运行 npm run build:helpers')
for (const entry of bundle.packages) {
  const bytes = await readFile(resolve('helper/packages', entry.file))
  if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256)
    throw Error('助手文件校验失败 ' + entry.file)
}
await build({ mode: 'extension', base: './', build: { outDir, emptyOutDir: true } })
await cp(resolve('helper/packages'), resolve(outDir, 'helpers'), { recursive: true })
for (const file of ['manifest.json', 'background.js', 'protocol.js', 'icon.png', '_locales']) {
  await cp(resolve('extension', file), resolve(outDir, file), { recursive: true })
}
console.log('GitDeck 扩展', extensionId, '\n加载目录', outDir)

if (process.argv.includes('--zip')) {
  execFileSync('zip', ['-q', '-r', '-X', 'GitDeck-Chrome.zip', '.'], { cwd: outDir })
  await rename(resolve(outDir, 'GitDeck-Chrome.zip'), resolve('GitDeck-Chrome.zip'))
  console.log('已生成 GitDeck-Chrome.zip')
}
