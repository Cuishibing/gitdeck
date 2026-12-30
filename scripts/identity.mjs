import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export const devHost = 'com.gitdeck.helper'
export const storeHost = devHost + '.store'
const manifest = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'))
const digest = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex')
export const extensionId = Array.from(digest.slice(0, 32), (digit) =>
  String.fromCharCode(97 + parseInt(digit, 16))
).join('')
export const origin = 'chrome-extension://' + extensionId + '/'
export const version = manifest.version
