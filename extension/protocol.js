// Wire compatibility is separate from the release supplying the file APIs.
export const PROTOCOL = 1
export const HELPER_VERSION = '1.1.0'
export const MIN_HELPER_VERSION = '1.1.0'
export const CHANNEL = 'gitdeck-v1'
export const MAX_REQUEST = 1024 * 1024
export const MAX_RESPONSE = 32 * 1024 * 1024
export const CHUNK = 384 * 1024
export const FILE_METHODS = [
  'projectFiles',
  'searchFiles',
  'fileHistory',
  'blame',
  'readFile',
  'saveFile',
  'external',
]
export const REPOSITORY_METHODS = ['info', 'log', 'details', 'patch', 'action', ...FILE_METHODS]
export const METHODS = ['recent', 'browse', 'init', 'open', ...REPOSITORY_METHODS]

export function compareVersions(a, b) {
  const valid = (v) => typeof v === 'string' && /^\d{1,5}(?:\.\d{1,5}){2,3}$/.test(v)
  if (!valid(a) || !valid(b)) return null
  const left = a.split('.').map(Number),
    right = b.split('.').map(Number)
  for (let i = 0; i < 4; i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0)
    if (diff) return Math.sign(diff)
  }
  return 0
}

// Called only after a successful protocol handshake. A missing/invalid version
// cannot establish support for the newer editor operations.
export function helperStatus(installed, minimum = MIN_HELPER_VERSION, recommended = HELPER_VERSION) {
  const support = compareVersions(installed, minimum)
  if (support === null || support < 0) return 'required'
  return compareVersions(installed, recommended) < 0 ? 'available' : 'online'
}
