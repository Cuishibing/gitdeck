import { execFileSync } from 'node:child_process'
import { mkdtemp, cp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

if (process.platform !== 'darwin') throw Error('请在 macOS 上打包')
const temp = await mkdtemp(join(tmpdir(), 'gitdeck-app-'))
const app = join(temp, 'GitDeck.app')
const resources = join(app, 'Contents/Resources')
const execute = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' })
try {
  const source = `set appPath to POSIX path of (path to me)
set serverFile to appPath & "Contents/Resources/server.mjs"
set runner to "export PATH=/usr/local/bin:/opt/homebrew/bin:$PATH; mkdir -p ~/.gitdeck; cd ~; nohup node " & quoted form of serverFile & " --app >> ~/.gitdeck/launcher.log 2>&1 </dev/null &"
do shell script runner`
  execute('osacompile', '-o', app, '-e', source)
  for (const file of ['dist', 'git.mjs', 'api.mjs', 'server.mjs', 'sample.mjs'])
    await cp(file, join(resources, file), { recursive: true })
  const iconset = join(temp, 'GitDeck.iconset')
  await mkdir(iconset)
  const logo = (await readFile('public/logo.svg', 'utf8'))
    .replace('width="36" height="36"', 'width="1024" height="1024"')
    .replace('viewBox="0 0 36 36"', 'viewBox="-4 -4 44 44"')
    .replace('<path', '<rect x="-2" y="-2" width="40" height="40" rx="9" fill="#191d23"/><path')
  await writeFile(join(temp, 'logo.svg'), logo)
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const file = 'icon_' + size + 'x' + size + (scale === 2 ? '@2x' : '') + '.png'
      execFileSync('sips', [
        '-s',
        'format',
        'png',
        '-Z',
        String(size * scale),
        join(temp, 'logo.svg'),
        '--out',
        join(iconset, file),
      ])
    }
  }
  execute('iconutil', '-c', 'icns', iconset, '-o', join(resources, 'applet.icns'))
  execute('codesign', '--force', '--sign', '-', app)
  const dest = 'GitDeck.app'
  await rm(join(dest, 'Contents/Resources/dist'), { recursive: true, force: true })
  await cp(app, dest, { recursive: true })
  execute('codesign', '--verify', dest)
  console.log('已生成 GitDeck.app')
} finally {
  await rm(temp, { recursive: true, force: true })
}
