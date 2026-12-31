// Shared by the worker, native host, installer and extension UI.
export const PROTOCOL = 1
export const CHANNEL = 'gitdeck-v1'
export const MAX_REQUEST = 1024 * 1024
export const MAX_RESPONSE = 32 * 1024 * 1024
export const CHUNK = 384 * 1024
export const REPOSITORY_METHODS = [
  'info',
  'log',
  'details',
  'patch',
  'action',
  'projectFiles',
  'searchFiles',
  'fileHistory',
  'blame',
  'readFile',
  'saveFile',
  'external',
]
export const METHODS = ['recent', 'browse', 'init', 'open', ...REPOSITORY_METHODS]
