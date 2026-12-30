/** Download incoming QQ files/videos/stickers and save them inside the world room. */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const DEFAULT_FILES_DIR = 'qq收到的文件'
export const DEFAULT_VIDEOS_DIR = 'qq收到的视频'
export const DEFAULT_STICKERS_DIR = 'qq收到的表情'
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i

export function insideRoom(roomDir, target) {
  const root = resolve(roomDir)
  const rel = relative(root, resolve(target))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

export function safeRoomSubdir(roomDir, name, fallback) {
  const raw = String(name ?? '').trim() || fallback
  if (isAbsolute(raw) || /^[a-zA-Z]:/.test(raw) || raw.split(/[\\/]+/).some(part => part === '..' || part === '')) {
    return resolve(roomDir, fallback)
  }
  const target = resolve(roomDir, raw)
  return insideRoom(roomDir, target) ? target : resolve(roomDir, fallback)
}

export function safeFilename(name, fallback = 'file') {
  let value = String(name ?? '').replace(/^.*[\\/]/, '').replace(/[\u0000-\u001f<>:"|?*]/g, '_').trim()
  value = value.replace(/[. ]+$/g, '')
  if (!value || value === '.' || value === '..' || WINDOWS_RESERVED.test(value)) value = fallback
  if (value.length > 120) {
    const ext = extname(value).slice(0, 16)
    value = value.slice(0, Math.max(1, 120 - ext.length)) + ext
  }
  return value
}

export function extensionForUrl(url) {
  try {
    const pathname = new URL(url).pathname
    return extname(pathname).slice(0, 16)
  } catch {
    return ''
  }
}

export function saveRoomFile(roomDir, dirName, fileName, data) {
  const directory = safeRoomSubdir(roomDir, dirName, 'qq收到的文件')
  mkdirSync(directory, { recursive: true })
  let name = safeFilename(fileName)
  let target = join(directory, name)
  if (existsSync(target)) {
    const ext = extname(name)
    const stem = name.slice(0, name.length - ext.length)
    name = `${stem}-${Date.now()}${ext}`
    target = join(directory, name)
  }
  writeFileSync(target, data)
  return target
}

async function fetchLimited(url, maxBytes, timeoutMs) {
  let parsed
  try { parsed = new URL(url) } catch { throw new Error('QQ 文件链接格式无效') }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('QQ 文件链接不受支持')
  const response = await fetch(parsed, {
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; dsh-world-qq)' },
  })
  if (!response.ok || !response.body) throw new Error(`QQ 文件响应无效（HTTP ${response.status}）`)
  const length = Number(response.headers.get('content-length'))
  if (Number.isFinite(length) && length > maxBytes) throw new Error('QQ 文件超过大小限制')
  const chunks = []
  let total = 0
  for await (const chunk of response.body) {
    const bytes = Buffer.from(chunk)
    total += bytes.length
    if (total > maxBytes) throw new Error('QQ 文件超过大小限制')
    chunks.push(bytes)
  }
  return Buffer.concat(chunks, total)
}

function decodeBase64(value, maxBytes) {
  const text = String(value ?? '')
  const raw = text.startsWith('base64://') ? text.slice('base64://'.length) : (text.startsWith('data:') ? text.slice(text.indexOf(',') + 1) : text)
  let bytes
  try { bytes = Buffer.from(raw, 'base64') } catch { throw new Error('QQ 文件 base64 无法解析') }
  if (bytes.length > maxBytes) throw new Error('QQ 文件超过大小限制')
  return bytes
}

function readLocalFile(path, maxBytes) {
  const target = resolve(String(path))
  if (!existsSync(target)) return undefined
  const info = statSync(target)
  if (!info.isFile()) return undefined
  if (info.size > maxBytes) throw new Error('QQ 文件超过大小限制')
  return readFileSync(target)
}

async function fromReturnedValue(value, maxBytes, timeoutMs) {
  if (typeof value !== 'string' || !value) return undefined
  if (/^https?:\/\//i.test(value)) return fetchLimited(value, maxBytes, timeoutMs)
  if (/^base64:\/\//i.test(value) || /^data:.*;base64,/i.test(value)) return decodeBase64(value, maxBytes)
  if (/^file:\/\//i.test(value)) {
    try { return readLocalFile(fileURLToPath(value), maxBytes) } catch { return undefined }
  }
  return readLocalFile(value, maxBytes)
}

/**
 * Resolve one OneBot file/video segment and return its bytes.
 * Tries get_file, then platform file URL APIs, then the inline URL.
 */
export async function fetchInboundFile(options) {
  const {
    client, groupId, userId, fileId, fileHash, busid, inlineUrl, fileName,
    maxBytes, timeoutMs = 30000, logger,
  } = options
  let lastError
  const tryValue = async (value) => {
    try {
      const bytes = await fromReturnedValue(value, maxBytes, timeoutMs)
      if (bytes) return bytes
    } catch (error) {
      lastError = error
    }
    return undefined
  }
  if (fileId) {
    try {
      const data = await client.call('get_file', { file_id: String(fileId) }, timeoutMs)
      if (data?.base64) {
        const bytes = decodeBase64(String(data.base64), maxBytes)
        if (bytes) return bytes
      }
      const value = typeof data === 'string' ? data : (data?.file || data?.url || data?.base64 || '')
      const bytes = await tryValue(value)
      if (bytes) return bytes
    } catch (error) {
      lastError = error
    }
  }
  if (fileId) {
    try {
      let data
      if (groupId) {
        const params = { group_id: Number(groupId), file_id: String(fileId) }
        if (busid !== undefined && busid !== '') params.busid = Number.isFinite(Number(busid)) ? Number(busid) : String(busid)
        data = await client.call('get_group_file_url', params, timeoutMs)
      } else if (userId) {
        const params = { user_id: Number(userId), file_id: String(fileId) }
        if (fileHash) params.file_hash = String(fileHash)
        data = await client.call('get_private_file_url', params, timeoutMs)
      }
      const value = typeof data === 'string' ? data : (data?.url || data?.file || '')
      const bytes = await tryValue(value)
      if (bytes) return bytes
    } catch (error) {
      lastError = error
    }
  }
  if (inlineUrl) {
    const bytes = await tryValue(inlineUrl)
    if (bytes) return bytes
  }
  logger?.debug?.(`dsh-world-qq: 文件未下载成功 ${fileName || fileId || ''}：${lastError instanceof Error ? lastError.message : String(lastError ?? '没有可用链接')}`)
  throw new Error(lastError instanceof Error ? lastError.message : 'QQ 文件没有可用下载链接')
}
