/** OneBot v11 message parsing and dsh-world channel identity helpers. */
import { faceNameOf } from './faces.js'

const CQ_RE = /\[CQ:([A-Za-z0-9_]+)((?:,[^\]]*)?)\]/g

function unescapeCQ(value) {
  return value
    .replace(/&#91;/g, '[')
    .replace(/&#93;/g, ']')
    .replace(/&#44;/g, ',')
    .replace(/&amp;/g, '&')
}

function parseCQParams(raw) {
  const data = {}
  if (!raw) return data
  for (const pair of raw.split(',')) {
    if (!pair) continue
    const eq = pair.indexOf('=')
    if (eq < 0) data[pair] = ''
    else data[pair.slice(0, eq)] = unescapeCQ(pair.slice(eq + 1))
  }
  return data
}

/** Normalize a OneBot message field (array or CQ string) into segment objects. */
export function normalizeMessage(raw) {
  if (Array.isArray(raw)) {
    return raw
      .filter(segment => segment && typeof segment === 'object' && typeof segment.type === 'string')
      .map(segment => ({
        type: segment.type,
        data: segment.data && typeof segment.data === 'object' ? segment.data : {},
      }))
  }
  if (typeof raw !== 'string') return []
  const segments = []
  let last = 0
  CQ_RE.lastIndex = 0
  for (const match of raw.matchAll(CQ_RE)) {
    if (match.index > last) {
      const text = unescapeCQ(raw.slice(last, match.index))
      if (text) segments.push({ type: 'text', data: { text } })
    }
    segments.push({ type: match[1], data: parseCQParams(match[2]) })
    last = match.index + match[0].length
  }
  if (last < raw.length) {
    const text = unescapeCQ(raw.slice(last))
    if (text) segments.push({ type: 'text', data: { text } })
  }
  return segments
}

/** Prefer the structured message, but use raw_message when the structured field is empty. */
export function messageSegments(message, rawMessage) {
  const empty = message == null || message === '' || (Array.isArray(message) && message.length === 0)
  return normalizeMessage(empty ? (rawMessage ?? []) : message)
}

/** Structured channel identity, matching dsh-world's channel identity contract. */
export function makeIdentity(input) {
  const identity = {
    channel: 'qq',
    accountId: String(input.accountId),
    conversationType: input.conversationType === 'group' ? 'group' : 'private',
    conversationId: String(input.conversationId),
    speakerId: `qq:${input.speakerId}`,
  }
  if (input.speakerName) identity.speakerName = String(input.speakerName)
  if (input.conversationName) identity.conversationName = String(input.conversationName)
  if (input.platformMessageId) identity.platformMessageId = String(input.platformMessageId)
  if (input.mentionIds?.length) identity.mentionIds = [...new Set(input.mentionIds)]
  return identity
}

export function conversationKey(identity) {
  return JSON.stringify([
    identity.channel,
    identity.accountId,
    identity.conversationType ?? 'private',
    identity.conversationId,
  ])
}

export function chatLabel(identity) {
  const name = identity.conversationName
    ?? (identity.conversationType === 'group' ? undefined : identity.speakerName)
    ?? identity.conversationId
  return `QQ${identity.conversationType === 'group' ? '群' : ''}「${name}」`
}

export function identityPrefix(identity) {
  const speaker = identity.conversationType === 'group'
    ? ` ${identity.speakerName ?? identity.speakerId} 说`
    : ''
  return `【${chatLabel(identity)}${speaker}，chatId ${identity.conversationId}】\n`
}

export function usesHomeSession(identity, mode, ownerQQ) {
  if (identity.channel !== 'qq' || mode === 'none') return false
  if (mode === 'all') return true
  return identity.conversationType === 'private'
    && ownerQQ !== ''
    && identity.speakerId === `qq:${ownerQQ}`
}

export function eventIdentity(event, options) {
  const isGroup = event.message_type === 'group'
  const userId = String(event.user_id ?? event.sender?.user_id ?? '')
  const groupId = isGroup ? String(event.group_id ?? '') : undefined
  const sender = event.sender && typeof event.sender === 'object' ? event.sender : {}
  const speakerName = String(sender.card || sender.nickname || userId)
  return makeIdentity({
    accountId: options.accountId ?? String(event.self_id ?? ''),
    conversationType: isGroup ? 'group' : 'private',
    conversationId: isGroup ? groupId : userId,
    speakerId: userId,
    speakerName,
    conversationName: isGroup ? options.groupName : undefined,
    platformMessageId: event.message_id != null ? String(event.message_id) : undefined,
    mentionIds: options.mentionIds,
  })
}

/** Detect common OneBot sticker encodings, including variants that use image + summary. */
export function isStickerImageData(data, kind = 'image') {
  if (kind === 'mface') return true
  const subType = String(data?.sub_type ?? data?.subType ?? '')
  if (subType === '1') return true
  const summary = String(data?.summary ?? data?.desc ?? '').trim()
  if (subType === '7' && summary && summary !== '[图片]') return true
  if (summary === '[动画表情]' || summary === '[表情]') return true
  if (data?.emoji_id || data?.emojiId) return true
  const rawPath = String(data?.file ?? data?.url ?? data?.path ?? '')
  return /[\\/]emoji-recv[\\/]/i.test(rawPath)
}

/** Read the interesting parts of a normalized segment list. */
export function inspectSegments(segments) {
  const images = []
  const records = []
  const files = []
  const videos = []
  const atTargets = []
  let replyId = ''
  for (const segment of segments) {
    const data = segment.data ?? {}
    if (segment.type === 'image') {
      images.push({
        file: String(data.file ?? ''), url: String(data.url ?? ''), kind: 'image',
        subType: data.sub_type ?? data.subType, summary: String(data.summary ?? data.desc ?? ''),
        isSticker: isStickerImageData(data, 'image'),
      })
    } else if (segment.type === 'mface') {
      images.push({
        file: String(data.file ?? ''), url: String(data.url ?? ''), kind: 'mface',
        emojiId: String(data.emoji_id ?? data.emojiId ?? ''), summary: String(data.summary ?? data.desc ?? ''),
        isSticker: true,
      })
    } else if (segment.type === 'record') {
      records.push({ file: String(data.file ?? ''), url: String(data.url ?? '') })
    } else if (segment.type === 'file') {
      files.push({
        file: String(data.file ?? ''), fileId: String(data.file_id ?? data.file_id ?? data.file ?? ''),
        name: String(data.name ?? data.file_name ?? data.file ?? ''), url: String(data.url ?? ''),
        fileHash: String(data.file_hash ?? data.fileHash ?? ''),
        busid: data.busid ?? data.bus_id ?? '', size: Number(data.file_size ?? data.size ?? 0) || 0,
      })
    } else if (segment.type === 'video') {
      videos.push({
        file: String(data.file ?? ''), fileId: String(data.file_id ?? data.file_id ?? data.file ?? ''),
        name: String(data.name ?? data.file_name ?? ''), url: String(data.url ?? ''), size: Number(data.file_size ?? data.size ?? 0) || 0,
      })
    } else if (segment.type === 'at') {
      atTargets.push({ qq: String(data.qq ?? ''), name: String(data.name || data.qq || '') })
    } else if (segment.type === 'reply') {
      replyId = String(data.id ?? '')
    }
  }
  return { images, records, files, videos, atTargets, replyId }
}

/** Render the human-readable message text, replacing voice/placeholder tokens. */
export function renderSegments(segments, voiceTexts = []) {
  let out = ''
  let imageIndex = 0
  let recordIndex = 0
  for (const segment of segments) {
    const data = segment.data ?? {}
    switch (segment.type) {
      case 'text':
        out += String(data.text ?? '')
        break
      case 'at': {
        const qq = String(data.qq ?? '')
        const name = String(data.name || data.qq || '')
        if (qq === 'all') out += '@全体成员'
        else out += `@${name}`
        break
      }
      case 'image':
      case 'mface': {
        imageIndex += 1
        if (segment.type === 'mface' || isStickerImageData(data, segment.type)) {
          out += String(data.summary ?? '').trim() || '[表情包]'
        } else {
          out += '[图片]'
        }
        break
      }
      case 'record': {
        const text = voiceTexts[recordIndex++]
        out += text ? `[语音：${text}]` : '[语音（未识别）]'
        break
      }
      case 'face': {
        const id = String(data.id ?? '')
        const raw = data.raw && typeof data.raw === 'object' && 'faceText' in data.raw ? String(data.raw.faceText || '') : ''
        const label = id === '358'
          ? '骰子'
          : id === '359'
            ? '猜拳'
            : faceNameOf(id) || raw.replace(/^\[|\]$/g, '') || '表情'
        const resultId = data.resultId ?? data.result_id
        if (resultId !== undefined && resultId !== null && String(resultId) !== '') out += `[${label}：${String(resultId)}]`
        else if (faceNameOf(id)) out += `[${faceNameOf(id)}]`
        else if (raw) out += raw
        else out += `[表情${id}]`
        break
      }
      case 'video':
        out += '[视频]'
        break
      case 'file':
        out += `[文件 ${String(data.name || data.file || '')}]`
        break
      case 'forward':
        out += '[转发消息]'
        break
      case 'poke':
        out += '[戳一戳]'
        break
      case 'flash_file':
        out += data.title ? `[闪传文件：${String(data.title)}]` : '[闪传文件]'
        break
      case 'json':
        out += cardText(data.data)
        break
      case 'xml':
        out += '[卡片消息]'
        break
      case 'markdown':
        out += String(data.content ?? '')
        break
      case 'reply':
        break
      default:
        if (typeof data.text === 'string') out += data.text
        break
    }
  }
  return out.trim()
}

/** Turn common JSON share cards into a short readable label. */
export function cardText(raw) {
  try {
    const json = typeof raw === 'string' ? JSON.parse(raw) : raw
    const meta = json?.meta || {}
    if (json?.app === 'com.tencent.map' && meta.Location) {
      const parts = [meta.Location.title, meta.Location.address]
        .filter(value => typeof value === 'string' && value.trim())
        .map(value => value.trim())
      return `[位置${parts.length ? `：${parts.join(' ')}` : ''}]`
    }
    if (json?.app === 'com.tencent.contact.lua' && meta.contact) {
      const id = meta.contact.id
      return `[联系人${id !== undefined && id !== null && String(id).trim() ? `：${String(id).trim()}` : ''}]`
    }
    const item = meta.detail_1 || meta.news || meta.music || Object.values(meta)[0] || {}
    const title = String(item?.desc || item?.title || json?.prompt || '').trim()
    const url = String(item?.qqdocurl || item?.jumpUrl || item?.url || '').split('?')[0]
    const from = String(item?.title && item?.desc ? item.title : item?.tag || '').trim()
    if (!title && !url) return '[卡片消息]'
    return `[分享卡片${from ? `（${from}）` : ''}：${title}${url ? ` ${url}` : ''}]`
  } catch {
    return '[卡片消息]'
  }
}

export function directedAtHer({ segments, text, isGroup, config, selfId, sentIds, groupId, userId }) {
  if (!isGroup) return true
  const mode = config.groupTriggers?.[groupId] ?? config.groupTrigger ?? 'mention'
  if (mode === 'all') return true
  if (config.ownerAlwaysReply && config.ownerQQ && String(userId ?? '') === String(config.ownerQQ)) return true
  const info = inspectSegments(segments)
  if (info.atTargets.some(target => target.qq === String(selfId))) return true
  if (info.replyId && sentIds?.has(info.replyId)) return true
  const globalKeywords = Array.isArray(config.groupKeywords) ? config.groupKeywords : []
  const keywordGroups = config.groupKeywordGroups && typeof config.groupKeywordGroups === 'object' ? config.groupKeywordGroups : {}
  const perGroupKeywords = Array.isArray(keywordGroups[groupId]) ? keywordGroups[groupId] : []
  const keywords = [...globalKeywords, ...perGroupKeywords]
  return keywords.some(keyword => typeof keyword === 'string' && keyword.trim() && text.includes(keyword))
}

export function normalizeTriggerConfig(config) {
  return {
    allowPrivate: (config.allowPrivate ?? []).map(String),
    allowGroups: (config.allowGroups ?? []).map(String),
    blockPrivate: (config.blockPrivate ?? []).map(String),
    blockGroups: (config.blockGroups ?? []).map(String),
    ownerQQ: config.ownerQQ != null ? String(config.ownerQQ) : '',
    aliases: config.aliases && typeof config.aliases === 'object' ? config.aliases : {},
    groupTrigger: config.groupTrigger === 'all' ? 'all' : 'mention',
    groupTriggers: config.groupTriggers && typeof config.groupTriggers === 'object' ? config.groupTriggers : {},
    groupKeywords: Array.isArray(config.groupKeywords) ? config.groupKeywords.filter(item => typeof item === 'string') : [],
    groupKeywordGroups: config.groupKeywordGroups && typeof config.groupKeywordGroups === 'object' && !Array.isArray(config.groupKeywordGroups)
      ? Object.fromEntries(Object.entries(config.groupKeywordGroups).map(([groupId, list]) => [groupId, Array.isArray(list) ? list.map(String).filter(Boolean) : []]))
      : {},
    autoReply: config.autoReply !== false,
    contextMessages: Number.isInteger(config.contextMessages) ? Math.max(0, Math.min(50, config.contextMessages)) : 6,
    bindHomeSession: ['owner', 'all', 'none'].includes(config.bindHomeSession) ? config.bindHomeSession : 'owner',
    mutedUntil: typeof config.mutedUntil === 'string' ? config.mutedUntil : '',
    batchQuietMs: Number.isInteger(config.batchQuietMs) ? Math.max(0, Math.min(60000, config.batchQuietMs)) : 3000,
    batchMaxMessages: Number.isInteger(config.batchMaxMessages) ? Math.max(1, Math.min(20, config.batchMaxMessages)) : 5,
    downloadFiles: config.downloadFiles !== false,
    downloadVideos: config.downloadVideos !== false,
    downloadStickers: config.downloadStickers !== false,
    sendStickers: config.sendStickers !== false,
    mediaMaxMb: Number.isInteger(config.mediaMaxMb) ? Math.max(1, Math.min(100, config.mediaMaxMb)) : 25,
    filesDir: typeof config.filesDir === 'string' && config.filesDir.trim() ? config.filesDir.trim() : 'qq收到的文件',
    videosDir: typeof config.videosDir === 'string' && config.videosDir.trim() ? config.videosDir.trim() : 'qq收到的视频',
    stickersDir: typeof config.stickersDir === 'string' && config.stickersDir.trim() ? config.stickersDir.trim() : 'qq收到的表情',
    forwardOwn: config.forwardOwn !== false,
    ownerAlwaysReply: config.ownerAlwaysReply === true,
    splitSentences: config.splitSentences === true,
    ttsEnabled: config.ttsEnabled === true,
    ttsMaxChars: Number.isInteger(config.ttsMaxChars) ? Math.max(1, Math.min(1000, config.ttsMaxChars)) : 200,
    ttsProvider: typeof config.ttsProvider === 'string' ? config.ttsProvider.trim() : '',
    ttsVoice: typeof config.ttsVoice === 'string' ? config.ttsVoice.trim() : '',
    ttsInstruction: typeof config.ttsInstruction === 'string' ? config.ttsInstruction.trim().slice(0, 200) : '',
    ttsRate: Number.isFinite(Number(config.ttsRate)) ? Math.max(0, Math.min(3, Number(config.ttsRate))) : 0,
    ttsFormat: ['auto', 'silk', 'wav', 'mp3'].includes(config.ttsFormat) ? config.ttsFormat : 'auto',
    ttsFallbackText: config.ttsFallbackText !== false,
    authorityEnabled: config.authorityEnabled !== false,
    chatModeEnabled: config.chatModeEnabled !== false,
    chattyChance: Number.isFinite(Number(config.chattyChance)) ? Math.max(0, Math.min(1, Number(config.chattyChance))) : 0.2,
    chattyCooldownMinutes: Number.isInteger(config.chattyCooldownMinutes) ? Math.max(1, Math.min(1440, config.chattyCooldownMinutes)) : 10,
    chatlogEnabled: config.chatlogEnabled !== false,
    chatlogMaxMb: Number.isInteger(config.chatlogMaxMb) ? Math.max(1, Math.min(64, config.chatlogMaxMb)) : 8,
    collectStickers: config.collectStickers !== false,
    stickerLibraryDir: typeof config.stickerLibraryDir === 'string' && config.stickerLibraryDir.trim() ? config.stickerLibraryDir.trim() : 'qq表情库',
    stickerMaxPerAccount: Number.isInteger(config.stickerMaxPerAccount) ? Math.max(50, Math.min(2000, config.stickerMaxPerAccount)) : 500,
    preprocessGif: config.preprocessGif !== false,
    preprocessLongImage: config.preprocessLongImage !== false,
    preprocessVideo: config.preprocessVideo === true,
    preprocessDir: typeof config.preprocessDir === 'string' && config.preprocessDir.trim() ? config.preprocessDir.trim() : 'qq图片预览',
    ffmpegPath: typeof config.ffmpegPath === 'string' ? config.ffmpegPath.trim() : '',
    dedupeTtlHours: Number.isInteger(config.dedupeTtlHours) ? Math.max(1, Math.min(168, config.dedupeTtlHours)) : 6,
    imagegenEnabled: config.imagegenEnabled === true,
    imagegenBaseUrl: typeof config.imagegenBaseUrl === 'string' ? config.imagegenBaseUrl.trim() : '',
    imagegenModel: typeof config.imagegenModel === 'string' ? config.imagegenModel.trim() : '',
    imagegenSize: /^\d{2,5}x\d{2,5}$/.test(String(config.imagegenSize ?? '').trim().toLowerCase())
      ? String(config.imagegenSize).trim().toLowerCase()
      : '1024x1024',
    imagegenDir: typeof config.imagegenDir === 'string' && config.imagegenDir.trim() ? config.imagegenDir.trim() : 'qq生图',
    imagegenMinLevel: Number.isInteger(config.imagegenMinLevel) ? Math.max(1, Math.min(5, config.imagegenMinLevel)) : 2,
    songEnabled: config.songEnabled === true,
    songDir: typeof config.songDir === 'string' && config.songDir.trim() ? config.songDir.trim() : 'qq点歌',
    rvcEndpoint: typeof config.rvcEndpoint === 'string' ? config.rvcEndpoint.trim() : '',
    memeEnabled: config.memeEnabled === true,
    memeSyncUrl: typeof config.memeSyncUrl === 'string' ? config.memeSyncUrl.trim() : '',
    bilibiliEnabled: config.bilibiliEnabled === true,
    bilibiliAutoPreview: config.bilibiliAutoPreview !== false,
    bilibiliSaveCover: config.bilibiliSaveCover !== false,
    bilibiliDir: typeof config.bilibiliDir === 'string' && config.bilibiliDir.trim() ? config.bilibiliDir.trim() : 'qqB站',
    qzoneWatch: config.qzoneWatch === true,
    qzoneWatchMinutes: Number.isInteger(config.qzoneWatchMinutes) ? Math.max(5, Math.min(60, config.qzoneWatchMinutes)) : 5,
    heartbeatSeconds: Number.isInteger(config.heartbeatSeconds) ? Math.max(0, Math.min(300, config.heartbeatSeconds)) : 30,
  }
}

export function allowed(identity, config) {
  const blocked = identity.conversationType === 'group' ? (config.blockGroups ?? []) : (config.blockPrivate ?? [])
  if (blocked.includes(identity.conversationId)) return false
  return identity.conversationType === 'group'
    ? config.allowGroups.includes(identity.conversationId)
    : config.allowPrivate.includes(identity.conversationId)
}

export function muted(config, now = Date.now()) {
  if (!config.mutedUntil) return false
  const at = Date.parse(config.mutedUntil)
  return Number.isFinite(at) && at > now
}

/** Keep an overlong incoming message bounded, leaving the original length visible. */
export function truncateIncoming(raw, limit = 2000) {
  const trimmed = String(raw ?? '').trim()
  if (!trimmed) return ''
  const chars = Array.from(trimmed)
  if (chars.length <= limit) return trimmed
  const makeNotice = (omitted) => `…（后面还有 ${omitted} 字没显示）`
  const notice = makeNotice(chars.length)
  const kept = limit - Array.from(notice).length
  if (kept <= 0) return chars.slice(0, limit).join('')
  return chars.slice(0, kept).join('') + makeNotice(chars.length - kept)
}
