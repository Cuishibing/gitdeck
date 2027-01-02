import { HELPER_VERSION, MIN_HELPER_VERSION, PROTOCOL, compareVersions } from '../extension/protocol.js'
import { storeHost, version } from './identity.mjs'
import { allTargets } from './build-helpers.mjs'
import distribution from './store.json' with { type: 'json' }

export const helperTag = 'v' + HELPER_VERSION
export const reuseHelpers = version !== HELPER_VERSION
export const downloadBase =
  'https://github.com/' + distribution.repository + '/releases/download/' + helperTag + '/'

if (
  ![0, 1].includes(compareVersions(version, HELPER_VERSION)) ||
  ![0, 1].includes(compareVersions(HELPER_VERSION, MIN_HELPER_VERSION))
) {
  throw Error('版本设置无效。扩展版本应 ≥ 推荐助手版本 ≥ 最低助手版本。')
}

// Extension-only releases use metadata from the published binaries, never
// hashes from a different local compiler or a rebuilt copy.
export function publishedPackages(index) {
  if (
    index.version !== HELPER_VERSION ||
    index.protocol !== PROTOCOL ||
    index.host !== storeHost ||
    index.origin !== 'chrome-extension://' + distribution.extensionId + '/' ||
    !Array.isArray(index.packages) ||
    index.packages.length !== allTargets.length
  )
    throw Error('已发布的助手清单与当前扩展不匹配。')
  return allTargets.map((target) => {
    const pkg = index.packages.find((p) => p.file === target.file)
    if (
      !pkg ||
      pkg.platform !== target.platform ||
      pkg.arch !== target.arch ||
      pkg.executable !== target.executable ||
      !/^[0-9a-f]{64}$/.test(pkg.sha256) ||
      !Number.isSafeInteger(pkg.size) ||
      pkg.size <= 0
    )
      throw Error('无效的助手包信息 ' + target.file)
    return { ...target, sha256: pkg.sha256, size: pkg.size }
  })
}

export async function fetchPackages() {
  const response = await fetch(downloadBase + 'index.json', { signal: AbortSignal.timeout(30000) })
  if (!response.ok)
    throw Error('无法读取助手清单 ' + response.status + ' ' + downloadBase + 'index.json')
  return publishedPackages(await response.json())
}
