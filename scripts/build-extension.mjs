import { build } from 'vite'
import { cp } from 'node:fs/promises'
import { resolve } from 'node:path'
import { extensionId } from '../helper/identity.mjs'

const outDir = resolve('dist-extension')
await build({ mode: 'extension', base: './', build: { outDir, emptyOutDir: true } })
for (const file of ['manifest.json', 'background.js', 'protocol.js', 'icon.png', '_locales']) {
  await cp(resolve('extension', file), resolve(outDir, file), { recursive: true })
}
console.log('GitDeck 扩展', extensionId, '\n加载目录', outDir)
