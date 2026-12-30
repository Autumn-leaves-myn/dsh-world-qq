/** Convert parsed reply blocks into OneBot message segments and send them. */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chunkText, parseReply, splitIntoSentences } from './reply.js'
import { deliverSegments } from './deliver.js'

const MAX_MEDIA_BYTES = 25 * 1024 * 1024

function insideDir(root, target) {
  const rel = relative(root, target)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function resolveRoomFile(roomDir, source, searchDirs = []) {
  const value = String(source ?? '').trim()
  if (!value) throw new Error('空的媒体路径')
  if (/^https?:\/\//i.test(value) || /^base64:\/\//i.test(value)) return { remote: value }
  let candidate = value
  if (/^file:\/\//i.test(candidate)) candidate = fileURLToPath(candidate)
  const root = realpathSync.native(roomDir)
  let absolute = resolve(root, candidate)
  if (!/[\\/]/.test(candidate) && !existsSync(absolute)) {
    for (const directory of searchDirs) {
      const candidatePath = resolve(directory, candidate)
      if (existsSync(candidatePath)) {
        absolute = candidatePath
        break
      }
    }
  }
  const real = realpathSync.native(absolute)
  if (!insideDir(root, real)) throw new Error('媒体文件必须位于角色房间内')
  return { path: real }
}

function mediaSegment(type, roomDir, source, maxBytes = MAX_MEDIA_BYTES, searchDirs = []) {
  const resolved = resolveRoomFile(roomDir, source, searchDirs)
  if (resolved.remote) return { type: type === 'record' ? 'record' : type, data: { file: resolved.remote } }
  if (type === 'file') {
    const size = statSync(resolved.path).size
    if (size > maxBytes) throw new Error('文件超过大小限制')
    return { type: 'file_upload', data: { file: resolved.path, name: basename(resolved.path) } }
  }
  const bytes = readFileSync(resolved.path)
  if (bytes.length > maxBytes) throw new Error('媒体文件超过大小限制')
  return { type, data: { file: `base64://${bytes.toString('base64')}` } }
}

async function buildForwardContentSegments(content, roomDir, options) {
  const { sendStickers = true, maxMediaBytes = MAX_MEDIA_BYTES, searchDirs = [] } = options
  const parsed = parseReply(String(content ?? ''))
  const blocks = Array.isArray(parsed.blocks) ? parsed.blocks : []
  const segments = []
  let firstBlock = true
  for (const block of blocks) {
    if (!firstBlock) segments.push({ type: 'text', data: { text: '\n\n' } })
    firstBlock = false
    for (const part of block) {
      switch (part.type) {
        case 'text':
          if (part.text) segments.push({ type: 'text', data: { text: part.text } })
          break
        case 'face':
          segments.push({ type: 'face', data: { id: part.id } })
          break
        case 'at':
          segments.push({ type: 'at', data: { qq: part.qq } })
          break
        case 'reply':
          if (part.id) segments.push({ type: 'reply', data: { id: part.id } })
          break
        case 'image':
        case 'record':
        case 'video':
          try {
            segments.push(mediaSegment(part.type, roomDir, part.source, maxMediaBytes, searchDirs))
          } catch (error) {
            segments.push({ type: 'text', data: { text: `[媒体未能转发：${error instanceof Error ? error.message : String(error)}]` } })
          }
          break
        case 'file':
          segments.push({ type: 'text', data: { text: `[文件 ${part.source}]（文件请单独发送）` } })
          break
        case 'sticker': {
          let local
          try { local = resolveRoomFile(roomDir, part.source, searchDirs) } catch {}
          if (local) {
            try {
              segments.push(mediaSegment('image', roomDir, part.source, maxMediaBytes, searchDirs))
            } catch (error) {
              segments.push({ type: 'text', data: { text: `[表情未能转发：${error instanceof Error ? error.message : String(error)}]` } })
            }
          } else if (!sendStickers) {
            segments.push({ type: 'text', data: { text: '[收藏表情发送已关闭]' } })
          } else {
            segments.push({ type: 'text', data: { text: `[收藏表情 ${part.source}]` } })
          }
          break
        }
        case 'qzone':
          segments.push({ type: 'text', data: { text: `[QQ 空间：${part.content}]` } })
          break
        case 'tts':
          segments.push({ type: 'text', data: { text: String(part.text ?? '') } })
          break
        case 'forward':
          segments.push({ type: 'text', data: { text: '[转发消息]' } })
          break
        default:
          break
      }
    }
  }
  return segments.length ? segments : [{ type: 'text', data: { text: String(content ?? '') } }]
}

/** Convert a room image or URL to the form SnowLuma's qzone actions accept. */
export function roomImageUri(roomDir, source, maxBytes = MAX_MEDIA_BYTES) {
  const value = String(source ?? '').trim()
  if (!value) throw new Error('空的图片路径')
  if (/^(?:https?|base64):\/\//i.test(value)) return value
  const resolved = resolveRoomFile(roomDir, value)
  if (resolved.remote) return resolved.remote
  const bytes = readFileSync(resolved.path)
  if (bytes.length > maxBytes) throw new Error('图片超过大小限制')
  return `base64://${bytes.toString('base64')}`
}

async function blockToMessages(block, roomDir, options) {
  const {
    sendStickers = true, maxMediaBytes = MAX_MEDIA_BYTES, searchDirs = [], resolveSticker, allowGroups = [],
    synthesizeVoice, ttsEnabled = false, ttsMaxChars = 200, ttsFallbackText = true, stickerLibrary, songLibrary, account, logger,
  } = options
  const segments = []
  for (const part of block) {
    switch (part.type) {
      case 'text':
        segments.push({ type: 'text', data: { text: part.text } })
        break
      case 'face':
        segments.push({ type: 'face', data: { id: part.id } })
        break
      case 'at':
        segments.push({ type: 'at', data: { qq: part.qq } })
        break
      case 'reply':
        if (part.id) segments.push({ type: 'reply', data: { id: part.id } })
        else segments.push({ type: 'reply', data: { id: '' } })
        break
      case 'tts': {
        const text = String(part.text ?? '').trim()
        if (!text) break
        if (!ttsEnabled || typeof synthesizeVoice !== 'function') {
          segments.push({ type: 'text', data: { text } })
          break
        }
        if (Array.from(text).length > Math.max(1, Number(ttsMaxChars) || 200)) {
          logger?.warn?.(`dsh-world-qq: 语音内容超过 ${ttsMaxChars} 字，改发文字`)
          segments.push({ type: 'text', data: { text } })
          break
        }
        try {
          const audio = await synthesizeVoice(text)
          const data = audio?.data ?? audio
          const bytes = data == null ? null : Buffer.from(data)
          if (!bytes?.length) throw new Error('语音合成返回空音频')
          logger?.info?.(`dsh-world-qq: 已按 [[tts]] 请求生成语音（${Array.from(text).length} 字，${audio?.format || 'audio'}）`)
          segments.push({ type: 'record', data: { file: `base64://${bytes.toString('base64')}` } })
        } catch (error) {
          logger?.warn?.(`dsh-world-qq: 语音合成失败，改发文字：${error instanceof Error ? error.message : String(error)}`)
          if (ttsFallbackText === false) segments.push({ type: 'text', data: { text: '[语音没能生成]' } })
          else segments.push({ type: 'text', data: { text } })
        }
        break
      }
      case 'image':
      case 'record':
      case 'video':
      case 'file':
        try {
          segments.push(mediaSegment(part.type, roomDir, part.source, maxMediaBytes, searchDirs))
        } catch (error) {
          segments.push({ type: 'text', data: { text: `[媒体未能发送：${error instanceof Error ? error.message : String(error)}]` } })
        }
        break
      case 'sticker': {
        let local
        try { local = resolveRoomFile(roomDir, part.source, searchDirs) } catch {}
        if (local) {
          try {
            segments.push(mediaSegment('image', roomDir, part.source, maxMediaBytes, searchDirs))
          } catch (error) {
            segments.push({ type: 'text', data: { text: `[表情未能发送：${error instanceof Error ? error.message : String(error)}]` } })
          }
          break
        }
        // 本地表情库优先：按账号收进来的图直接当图片发，比收藏表情更可控。
        const fromLibrary = stickerLibrary?.resolve({ account: account?.(), wanted: part.source })
        if (fromLibrary) {
          try {
            segments.push(mediaSegment('image', roomDir, fromLibrary.file, maxMediaBytes, searchDirs))
          } catch (error) {
            segments.push({ type: 'text', data: { text: `[表情未能发送：${error instanceof Error ? error.message : String(error)}]` } })
          }
          break
        }
        if (!sendStickers) {
          segments.push({ type: 'text', data: { text: '[收藏表情发送已关闭]' } })
        } else {
          try {
            const emojiId = await resolveSticker(part.source)
            segments.push({ type: 'sticker', data: { emoji_id: emojiId } })
          } catch (error) {
            segments.push({ type: 'text', data: { text: `[收藏表情未能发送：${error instanceof Error ? error.message : String(error)}]` } })
          }
        }
        break
      }
      case 'song': {
        const song = songLibrary?.resolve(part.source)
        if (!song) {
          segments.push({ type: 'text', data: { text: `[曲库里没有「${part.source}」]` } })
          break
        }
        try {
          segments.push(mediaSegment('record', roomDir, song.file, maxMediaBytes, searchDirs))
        } catch (error) {
          segments.push({ type: 'text', data: { text: `[歌曲未能发送：${error instanceof Error ? error.message : String(error)}]` } })
        }
        break
      }
      case 'qzone':
        segments.push({ type: 'qzone', data: { content: part.content } })
        break
      case 'forward': {
        const group = String(part.group ?? '').trim()
        if (group && !allowGroups.includes(group)) {
          segments.push({ type: 'text', data: { text: `[未能合并转发：群 ${group} 不在白名单]` } })
        } else {
          try {
            const contentSegments = await buildForwardContentSegments(part.content, roomDir, {
              sendStickers, maxMediaBytes, searchDirs,
            })
            segments.push({ type: 'forward', data: { group, content: String(part.content ?? ''), segments: contentSegments } })
          } catch (error) {
            segments.push({ type: 'text', data: { text: `[未能合并转发：${error instanceof Error ? error.message : String(error)}]` } })
          }
        }
        break
      }
      default:
        break
    }
  }
  return segments
}

function normalizeBlocks(blocks, splitSentences = false) {
  const out = []
  for (const block of blocks) {
    let current = []
    const flush = () => {
      if (!current.length) return
      if (current.length === 1 && current[0].type === 'text') {
        for (const chunk of chunkText(current[0].text)) {
          const pieces = splitSentences ? splitIntoSentences(chunk) : [chunk]
          for (const piece of pieces) out.push([{ type: 'text', text: piece }])
        }
      } else {
        out.push(current)
      }
      current = []
    }
    for (const part of block) {
      if (part.type === 'sticker' || part.type === 'file' || part.type === 'qzone' || part.type === 'forward' || part.type === 'tts') {
        flush()
        out.push([part])
      } else {
        current.push(part)
      }
    }
    flush()
  }
  return out
}

export function createSender({ outbox, client, roomDir, logger, sendStickers = true, maxMediaBytes = MAX_MEDIA_BYTES, searchDirs = [], splitSentences = false, allowGroups = [], synthesizeVoice, ttsEnabled = false, ttsMaxChars = 200, ttsFallbackText = true, stickerLibrary, songLibrary, account }) {
  let faceCache = { at: 0, list: [] }
  async function faceList() {
    if (faceCache.at && Date.now() - faceCache.at < 5 * 60_000) return faceCache.list
    if (!client) throw new Error('QQ 当前未连接，无法读取收藏表情')
    const raw = await client.call('fetch_custom_face_detail', { count: 50 }, 12000)
    let rows = Array.isArray(raw) ? raw : (Array.isArray(raw?.data) ? raw.data : (Array.isArray(raw?.faces) ? raw.faces : []))
    if (!rows.length) {
      try {
        const simple = await client.call('fetch_custom_face', { count: 50 }, 12000)
        const simpleRows = Array.isArray(simple) ? simple : (Array.isArray(simple?.data) ? simple.data : [])
        rows = simpleRows.map(item => typeof item === 'string' ? { emoji_id: item, desc: '' } : item)
      } catch {}
    }
    const list = rows.map(face => ({
      id: String(face?.emoji_id ?? face?.emojiId ?? face?.id ?? ''),
      desc: String(face?.desc ?? face?.name ?? face?.description ?? ''),
    })).filter(face => face.id)
    faceCache = { at: Date.now(), list }
    return list
  }
  async function resolveSticker(wanted) {
    const raw = String(wanted ?? '').trim()
    if (!raw) throw new Error('空的收藏表情名称')
    const list = await faceList()
    if (/^\d{1,3}$/.test(raw)) {
      const hit = list[Number(raw) - 1]
      if (!hit) throw new Error(`没有第 ${raw} 个收藏表情（一共 ${list.length} 个）`)
      return hit.id
    }
    const key = raw.toLowerCase()
    const hit = list.find(face => face.desc.toLowerCase().includes(key))
      ?? list.find(face => [...key].filter(char => char.trim()).every(char => face.desc.toLowerCase().includes(char)))
    if (hit) return hit.id
    if (raw.length > 20 || raw.includes('_')) return raw
    throw new Error(`没有找到收藏表情「${raw}」；可用名称：${list.map(face => face.desc).filter(Boolean).slice(0, 12).join('、') || '（列表为空）'}`)
  }
  async function sendPending(kind, targetId, pendingMessages) {
    if (!pendingMessages.length) return { sent: 0, ids: [], queued: 0 }
    if (outbox) return outbox.sendBatch(kind, targetId, pendingMessages)
    const ids = []
    let sentCount = 0
    for (let index = 0; index < pendingMessages.length; index++) {
      if (index > 0) await new Promise(resolveDelay => setTimeout(resolveDelay, 350))
      try {
        const messageId = await deliverSegments(client, kind, targetId, pendingMessages[index])
        if (messageId) ids.push(messageId)
        sentCount += 1
      } catch (error) {
        logger?.warn?.(`dsh-world-qq: QQ 回复发送失败：${error instanceof Error ? error.message : String(error)}`)
      }
    }
    return { sent: sentCount, ids, queued: pendingMessages.length - sentCount }
  }
  async function send(kind, targetId, rawText, options = {}) {
    const { blocks, silent } = parseReply(rawText)
    if (silent) return { sent: 0, ids: [] }
    const ttsNow = typeof ttsEnabled === 'function' ? ttsEnabled() : ttsEnabled
    const ttsLimit = Math.max(1, Number(typeof ttsMaxChars === 'function' ? ttsMaxChars() : ttsMaxChars) || 200)
    const synthesize = typeof synthesizeVoice === 'function' ? synthesizeVoice : null
    const splitNow = typeof splitSentences === 'function' ? splitSentences() : splitSentences
    const stickersNow = typeof sendStickers === 'function' ? sendStickers() : sendStickers
    const groupsNow = typeof allowGroups === 'function' ? allowGroups() : allowGroups
    const messages = normalizeBlocks(blocks, splitNow)
    const pendingMessages = []
    for (let index = 0; index < messages.length; index++) {
      let segments = await blockToMessages(messages[index], roomDir, {
        sendStickers: stickersNow, maxMediaBytes, searchDirs, resolveSticker, allowGroups: groupsNow,
        synthesizeVoice: synthesize, ttsEnabled: ttsNow, ttsMaxChars: ttsLimit,
        ttsFallbackText: typeof ttsFallbackText === 'function' ? ttsFallbackText() : ttsFallbackText,
        stickerLibrary,
        songLibrary,
        account: typeof account === 'function' ? account : () => account, logger,
      })
      if (options.quoteId) {
        segments = segments.map(segment => segment.type === 'reply' && !segment.data.id
          ? { type: 'reply', data: { id: String(options.quoteId) } }
          : segment)
      }
      segments = segments.filter(segment => segment.type !== 'reply' || segment.data.id !== '')
      if (!segments.length) continue
      pendingMessages.push(segments)
    }
    return sendPending(kind, targetId, pendingMessages)
  }
  return { send }
}
