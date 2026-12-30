import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { zipSync } from 'fflate'
import { tmpdir } from 'node:os'
import { devHost, origin as devOrigin, version } from './identity.mjs'
import { PROTOCOL } from '../extension/protocol.js'
import { demoRecipe } from './sample.mjs'

export async function buildHelpers(output, origin, host) {
  await mkdir(output, { recursive: true })
  const work = await mkdtemp(join(tmpdir(), 'gitdeck-build-'))
  const demoData = Buffer.from(JSON.stringify(demoRecipe(0))).toString('base64')
  const flags = Object.entries({ host, origin, version, demoData })
    .map(([key, value]) => '-X main.' + key + '=' + value)
    .join(' ')
  const packages = []
  try {
    const goroot = execFileSync('go', ['env', 'GOROOT'], { encoding: 'utf8' }).trim()
    const license = await readFile(join(goroot, 'LICENSE'))
    for (const platform of ['darwin', 'windows', 'linux']) {
      for (const arch of ['amd64', 'arm64']) {
        const file = 'GitDeck-Setup-' + platform + '-' + arch + '.zip'
        const executable = 'GitDeck-Setup' + (platform === 'windows' ? '.exe' : '')
        const target = join(work, executable)
        execFileSync(
          'go',
          ['build', '-trimpath', '-buildvcs=false', '-ldflags', '-s -w ' + flags, '-o', target, '.'],
          {
            cwd: 'native',
            stdio: 'inherit',
            env: { ...process.env, CGO_ENABLED: '0', GOOS: platform, GOARCH: arch },
          }
        )
        const data = zipSync(
          {
            [executable]: [await readFile(target), { os: 3, attrs: (0o100755 << 16) >>> 0 }],
            'Go-LICENSE.txt': license,
          },
          { level: 6, mtime: new Date(2000, 0, 1) }
        )
        await writeFile(join(output, file), data)
        packages.push({
          file,
          platform,
          arch,
          executable,
          size: data.length,
          sha256: createHash('sha256').update(data).digest('hex'),
        })
        console.log(file, data.length)
      }
    }
    await writeFile(
      join(output, 'index.json'),
      JSON.stringify({ version, origin, host, protocol: PROTOCOL, packages }, null, 2) + '\n'
    )
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await buildHelpers(resolve('helper/packages'), devOrigin, devHost)
