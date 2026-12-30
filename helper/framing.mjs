import { endianness } from 'node:os'
import { CHUNK, MAX_REQUEST, MAX_RESPONSE } from '../extension/protocol.js'

const littleEndian = endianness() === 'LE'

// Chrome uses a four-byte native-endian length followed by UTF-8 JSON.
// A read may contain part of one frame, or several complete frames.
export async function* readMessages(input) {
  const header = Buffer.alloc(4)
  let payload,
    offset = 0
  for await (const bytes of input) {
    let cursor = 0
    while (cursor < bytes.length) {
      const target = payload || header
      const n = bytes.copy(target, offset, cursor, cursor + target.length - offset)
      cursor += n
      offset += n
      if (offset !== target.length) continue
      offset = 0
      if (!payload) {
        const size = littleEndian ? header.readUInt32LE() : header.readUInt32BE()
        if (!size || size > MAX_REQUEST) throw Error('无效的消息长度')
        payload = Buffer.allocUnsafe(size)
      } else {
        const value = JSON.parse(payload.toString('utf8'))
        payload = undefined
        yield value
      }
    }
  }
  if (offset || payload) throw Error('消息不完整')
}

export function frame(value) {
  const data = Buffer.from(JSON.stringify(value))
  const bytes = Buffer.allocUnsafe(4 + data.length)
  if (littleEndian) bytes.writeUInt32LE(data.length)
  else bytes.writeUInt32BE(data.length)
  data.copy(bytes, 4)
  return bytes
}

export function* responseFrames(id, result) {
  const raw = Buffer.from(JSON.stringify(result))
  if (raw.length > MAX_RESPONSE) {
    yield frame({ id, error: '结果过大，请缩小查询范围。' })
    return
  }
  if (raw.length <= CHUNK) {
    yield frame({ id, result })
    return
  }
  // Encode byte slices independently so a multibyte character may straddle frames.
  for (let offset = 0; offset < raw.length; offset += CHUNK) {
    yield frame({
      id,
      offset,
      total: raw.length,
      done: offset + CHUNK >= raw.length,
      chunk: raw.subarray(offset, offset + CHUNK).toString('base64'),
    })
  }
}
