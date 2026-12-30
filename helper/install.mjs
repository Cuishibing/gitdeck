import { chmod, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { HOST } from '../extension/protocol.js'
import { origin } from './identity.mjs'

const source = fileURLToPath(new URL('../', import.meta.url))
const defaultDir = join(homedir(), '.gitdeck', 'native-host')
const chromeProfile =
  process.platform === 'darwin'
    ? join(homedir(), 'Library', 'Application Support', 'Google', 'Chrome')
    : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'google-chrome')
const files = [
  'git.mjs',
  'api.mjs',
  'sample.mjs',
  'helper/host.mjs',
  'helper/identity.mjs',
  'helper/framing.mjs',
  'extension/protocol.js',
  'extension/manifest.json',
]
const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'"

export async function install({ dir = defaultDir, profile = chromeProfile, uninstall = false } = {}) {
  if (!['darwin', 'linux'].includes(process.platform)) throw Error('安装脚本仅支持 macOS 和 Linux')
  const manifest = join(profile, 'NativeMessagingHosts', HOST + '.json')
  const launcher = join(dir, 'gitdeck-helper')
  const current = await readFile(manifest, 'utf8')
    .then(JSON.parse)
    .catch((error) => {
      if (error.code !== 'ENOENT') throw error
    })
  if (current && current.path !== launcher) throw Error('已存在其他 GitDeck 助手，请先确认 ' + manifest)
  const deploy = [...files, 'package.json']
  if (uninstall) {
    await rm(manifest, { force: true })
    for (const file of [...deploy, 'gitdeck-helper']) await rm(join(dir, file), { force: true })
    return
  }
  await mkdir(dir, { recursive: true, mode: 0o700 })
  for (const file of files) {
    const dest = join(dir, file)
    await mkdir(dirname(dest), { recursive: true })
    await copyFile(join(source, file), dest)
  }
  await writeFile(join(dir, 'package.json'), '{"type":"module","private":true}\n')
  const script = [
    '#!/bin/sh',
    'export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"',
    'exec ' + quote(process.execPath) + ' ' + quote(join(dir, 'helper', 'host.mjs')) + ' "$@"',
    '',
  ].join('\n')
  await writeFile(launcher, script, { mode: 0o700 })
  await chmod(launcher, 0o700)
  await mkdir(dirname(manifest), { recursive: true })
  await writeFile(
    manifest,
    JSON.stringify(
      {
        name: HOST,
        description: 'GitDeck 本地 Git 助手',
        path: launcher,
        type: 'stdio',
        allowed_origins: [origin],
      },
      null,
      2
    ) + '\n',
    { mode: 0o600 }
  )
  return manifest
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const uninstall = process.argv.includes('--uninstall')
  const path = await install({ uninstall })
  console.log(uninstall ? '已卸载本地助手，保留仓库和最近记录。' : '已注册 GitDeck 本地助手 ' + path)
}
