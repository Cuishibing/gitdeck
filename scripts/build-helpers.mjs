import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { zipSync } from 'fflate'
import { tmpdir } from 'node:os'
import { devHost, origin as devOrigin } from './identity.mjs'
import { HELPER_VERSION as version, PROTOCOL } from '../extension/protocol.js'
import { demoRecipe } from './sample.mjs'

export const allTargets = ['darwin', 'windows', 'linux'].flatMap((platform) =>
  ['amd64', 'arm64'].map((arch) => ({
    file: 'GitDeck-Setup-' + platform + '-' + arch + '.zip',
    platform,
    arch,
    executable: 'GitDeck-Setup' + (platform === 'windows' ? '.exe' : ''),
  }))
)

export function localTarget() {
  const platform = process.platform === 'win32' ? 'windows' : process.platform
  const arch = process.arch === 'x64' ? 'amd64' : process.arch
  const target = allTargets.find((t) => t.platform === platform && t.arch === arch)
  if (!target) throw Error('暂不支持为本机编译助手 ' + platform + '-' + arch)
  return target
}

function goToolchain() {
  const local = resolve('.tools/go/bin', process.platform === 'win32' ? 'go.exe' : 'go')
  for (const go of ['go', local]) {
    try {
      const root = execFileSync(go, ['env', 'GOROOT'], { encoding: 'utf8' }).trim()
      return { go, root }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  throw Error('构建助手需要 Go 1.25+。请安装 Go 并确保 go 在 PATH 中，或将工具链解压至 .tools/go。')
}

export async function buildHelpers(output, origin, host, { local = false } = {}) {
  const targets = local ? [localTarget()] : allTargets
  const { go, root } = goToolchain()
  const license = await readFile(join(root, 'LICENSE'))
  await mkdir(output, { recursive: true })
  const demoData = Buffer.from(JSON.stringify(demoRecipe(0))).toString('base64')
  const flags = Object.entries({ host, origin, version, demoData })
    .map(([key, value]) => '-X main.' + key + '=' + value)
    .join(' ')
  const packages = []
  const work = await mkdtemp(join(tmpdir(), 'gitdeck-build-'))
  try {
    for (const target of targets) {
      const { platform, arch, file, executable } = target
      const binary = join(work, executable)
      execFileSync(
        go,
        ['build', '-trimpath', '-buildvcs=false', '-ldflags', '-s -w ' + flags, '-o', binary, '.'],
        {
          cwd: 'native',
          stdio: 'inherit',
          env: { ...process.env, CGO_ENABLED: '0', GOOS: platform, GOARCH: arch },
        }
      )
      const data = zipSync(
        {
          [executable]: [await readFile(binary), { os: 3, attrs: (0o100755 << 16) >>> 0 }],
          'Go-LICENSE.txt': license,
        },
        { level: 6, mtime: new Date(2000, 0, 1) }
      )
      if (local) await copyFile(binary, join(output, executable))
      await writeFile(join(output, file), data)
      packages.push({
        ...target,
        size: data.length,
        sha256: createHash('sha256').update(data).digest('hex'),
      })
      console.log(file, data.length)
    }
    const bundle = { version, origin, host, protocol: PROTOCOL, packages }
    await writeFile(join(output, 'index.json'), JSON.stringify(bundle, null, 2) + '\n')
    return bundle
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const local = process.argv.includes('--local')
  await buildHelpers(resolve(local ? 'dist-helper' : 'dist-helper/offline'), devOrigin, devHost, {
    local,
  })
}
