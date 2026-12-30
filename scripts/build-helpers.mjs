import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { origin, version } from '../helper/identity.mjs'
import { HOST, PROTOCOL } from '../extension/protocol.js'
import { demoRecipe } from '../sample.mjs'

const output = resolve('helper/packages')
await mkdir(output, { recursive: true })
const work = await mkdtemp(join(tmpdir(), 'gitdeck-build-'))
const demoData = Buffer.from(JSON.stringify(demoRecipe(0))).toString('base64')
const flags = Object.entries({ host: HOST, origin, version, demoData })
  .map(([key, value]) => '-X main.' + key + '=' + value)
  .join(' ')
const packages = []
try {
  const goroot = execFileSync('go', ['env', 'GOROOT'], { encoding: 'utf8' }).trim()
  const license = 'Go-LICENSE.txt'
  await copyFile(join(goroot, 'LICENSE'), join(work, license))
  await utimes(join(work, license), 946684800, 946684800)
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
      await utimes(target, 946684800, 946684800)
      execFileSync('zip', ['-X', '-q', file, executable, license], {
        cwd: work,
        env: { ...process.env, TZ: 'UTC' },
      })
      const data = await readFile(join(work, file))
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
    JSON.stringify({ version, origin, host: HOST, protocol: PROTOCOL, packages }, null, 2) + '\n'
  )
} finally {
  await rm(work, { recursive: true, force: true })
}
