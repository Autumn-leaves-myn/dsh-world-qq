/** Host API routes for the World QQ configuration panel. */
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { normalizeTriggerConfig } from './parse.js'
import { readJson, resolveWorldPaths } from './world.js'
import { ASR_API_KEY_KEY, ONEBOT_TOKEN_KEY, readSecret, writeSecret } from './secrets.js'
import { HOT_QQ_FIELDS, pickHotQq } from './hot.js'

const MAX_BODY = 64 * 1024

function sendJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const bytes = Buffer.from(chunk)
    size += bytes.length
    if (size > MAX_BODY) throw new Error('请求内容过大')
    chunks.push(bytes)
  }
  if (!size) return {}
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('请求内容必须是 JSON 对象')
    return parsed
  } catch (error) {
    throw new Error(`请求 JSON 无法解析：${error instanceof Error ? error.message : String(error)}`)
  }
}

function stringArray(value, name, fallback = []) {
  if (value === undefined) return fallback
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) throw new Error(`${name} 必须是字符串数组`)
  return value.map(item => item.trim()).filter(Boolean)
}

function optionalString(value, name, max = 2000) {
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new Error(`${name} 必须是字符串`)
  if (value.length > max) throw new Error(`${name} 太长`)
  return value.trim()
}

function optionalBoolean(value, name) {
  if (value === undefined) return undefined
  if (typeof value !== 'boolean') throw new Error(`${name} 必须是布尔值`)
  return value
}

function optionalInteger(value, name, min, max) {
  if (value === undefined) return undefined
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} 必须是 ${min} 到 ${max} 的整数`)
  return value
}

function optionalNumber(value, name, min, max) {
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${name} 必须是 ${min} 到 ${max} 之间的数字`)
  }
  return value
}

function optionalPlainObject(value, name) {
  if (value === undefined) return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} 必须是 JSON 对象`)
  return value
}

function optionalRoomDir(value, name) {
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new Error(`${name} 必须是字符串`)
  const text = value.trim()
  if (!text) return undefined
  if (text.length > 120 || /^[a-zA-Z]:[\\/]/.test(text) || /^[\\/]/.test(text) || text.split(/[\\/]+/).includes('..')) {
    throw new Error(`${name} 必须是角色房间内的相对目录`)
  }
  return text
}

function sanitizeQq(effective, rowQq, worldQq) {
  const normalized = normalizeTriggerConfig(effective)
  return {
    wsUrl: typeof effective.wsUrl === 'string' ? effective.wsUrl : 'ws://127.0.0.1:3003',
    accessTokenSet: typeof effective.accessToken === 'string' && effective.accessToken.length > 0,
    accessTokenSource: typeof rowQq.accessToken === 'string' && rowQq.accessToken
      ? 'override'
      : (typeof worldQq.accessToken === 'string' && worldQq.accessToken ? 'world-file' : 'missing'),
    selfId: typeof effective.selfId === 'string' ? effective.selfId : '',
    ownerQQ: normalized.ownerQQ,
    allowPrivate: normalized.allowPrivate,
    allowGroups: normalized.allowGroups,
    blockPrivate: normalized.blockPrivate,
    blockGroups: normalized.blockGroups,
    aliases: normalized.aliases,
    groupTrigger: normalized.groupTrigger,
    groupTriggers: normalized.groupTriggers,
    groupKeywords: normalized.groupKeywords,
    groupKeywordGroups: normalized.groupKeywordGroups,
    autoReply: normalized.autoReply,
    contextMessages: normalized.contextMessages,
    bindHomeSession: normalized.bindHomeSession,
    mutedUntil: normalized.mutedUntil,
    replyTimeoutMs: Number.isFinite(effective.replyTimeoutMs)
      ? Math.max(60000, Math.min(3_600_000, effective.replyTimeoutMs))
      : 600000,
    clientPath: typeof effective.clientPath === 'string' ? effective.clientPath : '',
    webuiUrl: typeof effective.webuiUrl === 'string' ? effective.webuiUrl : '',
    batchQuietMs: normalized.batchQuietMs,
    batchMaxMessages: normalized.batchMaxMessages,
    downloadFiles: normalized.downloadFiles,
    downloadVideos: normalized.downloadVideos,
    downloadStickers: normalized.downloadStickers,
    sendStickers: normalized.sendStickers,
    mediaMaxMb: normalized.mediaMaxMb,
    filesDir: normalized.filesDir,
    videosDir: normalized.videosDir,
    stickersDir: normalized.stickersDir,
    forwardOwn: normalized.forwardOwn,
    ownerAlwaysReply: normalized.ownerAlwaysReply,
    splitSentences: normalized.splitSentences,
    ttsEnabled: normalized.ttsEnabled,
    ttsMaxChars: normalized.ttsMaxChars,
    ttsProvider: normalized.ttsProvider,
    ttsVoice: normalized.ttsVoice,
    ttsInstruction: normalized.ttsInstruction,
    ttsRate: normalized.ttsRate,
    ttsFormat: normalized.ttsFormat,
    ttsFallbackText: normalized.ttsFallbackText,
    authorityEnabled: normalized.authorityEnabled,
    chatModeEnabled: normalized.chatModeEnabled,
    chattyChance: normalized.chattyChance,
    chattyCooldownMinutes: normalized.chattyCooldownMinutes,
    chatlogEnabled: normalized.chatlogEnabled,
    chatlogMaxMb: normalized.chatlogMaxMb,
    collectStickers: normalized.collectStickers,
    stickerLibraryDir: normalized.stickerLibraryDir,
    stickerMaxPerAccount: normalized.stickerMaxPerAccount,
    preprocessGif: normalized.preprocessGif,
    preprocessLongImage: normalized.preprocessLongImage,
    preprocessVideo: normalized.preprocessVideo,
    preprocessDir: normalized.preprocessDir,
    ffmpegPath: normalized.ffmpegPath,
    dedupeTtlHours: normalized.dedupeTtlHours,
    imagegenEnabled: normalized.imagegenEnabled,
    imagegenBaseUrl: normalized.imagegenBaseUrl,
    imagegenModel: normalized.imagegenModel,
    imagegenSize: normalized.imagegenSize,
    imagegenDir: normalized.imagegenDir,
    imagegenMinLevel: normalized.imagegenMinLevel,
    songEnabled: normalized.songEnabled,
    songDir: normalized.songDir,
    rvcEndpoint: normalized.rvcEndpoint,
    memeEnabled: normalized.memeEnabled,
    memeSyncUrl: normalized.memeSyncUrl,
    bilibiliEnabled: normalized.bilibiliEnabled,
    bilibiliAutoPreview: normalized.bilibiliAutoPreview,
    bilibiliSaveCover: normalized.bilibiliSaveCover,
    bilibiliDir: normalized.bilibiliDir,
    qzoneWatch: normalized.qzoneWatch,
    qzoneWatchMinutes: normalized.qzoneWatchMinutes,
    heartbeatSeconds: normalized.heartbeatSeconds,
  }
}

function sanitizeConfig(config, worldDir) {
  const worldQq = readJson(join(worldDir, 'qq-native.json')) ?? {}
  const rowQq = config.qq && typeof config.qq === 'object' && !Array.isArray(config.qq) ? config.qq : {}
  const hotQq = pickHotQq(readJson(join(worldDir, 'qq-world-settings.json')) ?? {})
  const effectiveQq = { ...worldQq, ...rowQq, ...hotQq }
  const rowAsr = config.asr && typeof config.asr === 'object' && !Array.isArray(config.asr) ? config.asr : {}
  return {
    enabled: config.enabled === true,
    forceStart: config.forceStart === true,
    worldId: typeof config.worldId === 'string' ? config.worldId.trim() : '',
    agentPreset: typeof config.agentPreset === 'string' && config.agentPreset.trim() ? config.agentPreset.trim() : 'standard',
    downloadGroupContextImages: config.downloadGroupContextImages !== false,
    qq: sanitizeQq(effectiveQq, rowQq, worldQq),
    asr: {
      endpoint: typeof rowAsr.endpoint === 'string' ? rowAsr.endpoint : '',
      hasApiKey: typeof rowAsr.apiKey === 'string' && rowAsr.apiKey.length > 0,
      provider: typeof rowAsr.provider === 'string' ? rowAsr.provider : '',
      model: typeof rowAsr.model === 'string' ? rowAsr.model : '',
      language: typeof rowAsr.language === 'string' ? rowAsr.language : '',
    },
  }
}

function writeHotSettings(worldDir, qqPatch) {
  const file = join(worldDir, 'qq-world-settings.json')
  const current = readJson(file) ?? {}
  const temporary = `${file}.${process.pid}.tmp`
  writeFileSync(temporary, JSON.stringify({ ...current, ...qqPatch }, null, 2))
  renameSync(temporary, file)
}

function listWorlds(dshHome, currentWorldId) {
  const worldsDir = join(dshHome, 'worlds')
  let selected = ''
  try { selected = readFileSync(join(worldsDir, '.selected-world'), 'utf8').trim() } catch {}
  let entries = []
  try { entries = readdirSync(worldsDir, { withFileTypes: true }) } catch {}
  const worlds = entries
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
    .map(entry => {
      const dir = join(worldsDir, entry.name)
      const state = readJson(join(dir, 'world.json')) ?? {}
      return {
        id: entry.name,
        selected: entry.name === selected,
        running: state.running === true,
        qqEnabled: state.qqEnabled === true,
        hasRoom: existsSync(join(dir, 'room')),
        hasQqConfig: existsSync(join(dir, 'qq-native.json')),
      }
    })
    .sort((a, b) => Number(b.selected) - Number(a.selected) || a.id.localeCompare(b.id))
  if (currentWorldId && !worlds.some(world => world.id === currentWorldId)) {
    worlds.unshift({ id: currentWorldId, selected: false, running: false, qqEnabled: false, hasRoom: false, hasQqConfig: false })
  }
  return worlds
}

function collectKnownChats(worldDir, aliases, ownerQQ, allowPrivate, allowGroups, groupTriggers) {
  const privateMap = new Map()
  const groupMap = new Map()
  const addPrivate = (id, info = {}) => {
    if (!id) return
    const current = privateMap.get(id) ?? { id }
    privateMap.set(id, { ...current, ...Object.fromEntries(Object.entries(info).filter(([, value]) => value !== undefined && value !== '')) })
  }
  const addGroup = (id, info = {}) => {
    if (!id) return
    const current = groupMap.get(id) ?? { id }
    groupMap.set(id, { ...current, ...Object.fromEntries(Object.entries(info).filter(([, value]) => value !== undefined && value !== '')) })
  }
  for (const id of allowPrivate ?? []) addPrivate(String(id))
  for (const id of allowGroups ?? []) addGroup(String(id))
  for (const id of Object.keys(groupTriggers ?? {})) addGroup(String(id))
  for (const [id, alias] of Object.entries(aliases ?? {})) {
    if (allowGroups?.map(String).includes(String(id)) || groupTriggers?.[id]) addGroup(String(id), { name: String(alias), alias: String(alias) })
    else if (allowPrivate?.map(String).includes(String(id))) addPrivate(String(id), { name: String(alias), alias: String(alias) })
  }
  if (worldDir) {
    try {
      const raw = JSON.parse(readFileSync(join(worldDir, 'qq-native-contexts.json'), 'utf8'))
      if (Array.isArray(raw)) {
        for (const pair of raw) {
          if (!Array.isArray(pair) || typeof pair[0] !== 'string') continue
          let key
          try { key = JSON.parse(pair[0]) } catch { continue }
          if (!Array.isArray(key) || key[0] !== 'qq') continue
          const kind = key[2] === 'group' ? 'group' : 'private'
          const id = String(key[3] ?? '')
          if (!id) continue
          const items = Array.isArray(pair[1]) ? pair[1] : []
          const last = items[items.length - 1]?.identity ?? {}
          const name = last.conversationName || last.speakerName
          if (kind === 'group') addGroup(id, { name: name || undefined })
          else addPrivate(id, { name: name || undefined })
        }
      }
    } catch {}
  }
  for (const chat of privateMap.values()) {
    if (chat.id === ownerQQ) chat.isOwner = true
  }
  return {
    private: [...privateMap.values()].sort((a, b) => Number(!!b.isOwner) - Number(!!a.isOwner) || a.id.localeCompare(b.id)),
    groups: [...groupMap.values()].sort((a, b) => a.id.localeCompare(b.id)),
  }
}

function collectOneBotUrls(dshHome, worlds, effectiveQq) {
  const urls = new Set()
  if (typeof effectiveQq.wsUrl === 'string' && effectiveQq.wsUrl.trim()) urls.add(effectiveQq.wsUrl.trim())
  for (const world of worlds) {
    try {
      const data = JSON.parse(readFileSync(join(dshHome, 'worlds', world.id, 'qq-native.json'), 'utf8'))
      if (typeof data.wsUrl === 'string' && data.wsUrl.trim()) urls.add(data.wsUrl.trim())
    } catch {}
  }
  return [...urls]
}

function collectAccounts(worldDir) {
  const accounts = new Set()
  if (!worldDir) return []
  try {
    const raw = JSON.parse(readFileSync(join(worldDir, 'qq-native-contexts.json'), 'utf8'))
    if (Array.isArray(raw)) {
      for (const pair of raw) {
        if (!Array.isArray(pair) || typeof pair[0] !== 'string') continue
        try {
          const key = JSON.parse(pair[0])
          if (Array.isArray(key) && key[0] === 'qq' && key[1]) accounts.add(String(key[1]))
        } catch {}
      }
    }
  } catch {}
  return [...accounts]
}

function buildPatch(body) {
  const patch = {}
  const secrets = {}
  for (const [key, validate] of [
    ['enabled', value => optionalBoolean(value, 'enabled')],
    ['forceStart', value => optionalBoolean(value, 'forceStart')],
    ['downloadGroupContextImages', value => optionalBoolean(value, 'downloadGroupContextImages')],
    ['worldId', value => optionalString(value, 'worldId', 120)],
    ['agentPreset', value => optionalString(value, 'agentPreset', 120)],
  ]) {
    if (Object.hasOwn(body, key)) {
      const value = validate(body[key])
      if (value !== undefined) patch[key] = value
    }
  }
  if (Object.hasOwn(body, 'qq')) {
    const input = optionalPlainObject(body.qq, 'qq')
    const qq = {}
    for (const [key, validate] of [
      ['wsUrl', value => optionalString(value, 'qq.wsUrl', 500)],
      ['selfId', value => optionalString(value, 'qq.selfId', 100)],
      ['ownerQQ', value => optionalString(value, 'qq.ownerQQ', 100)],
      ['groupTrigger', value => {
        const text = optionalString(value, 'qq.groupTrigger', 20)
        if (text !== undefined && text !== 'mention' && text !== 'all') throw new Error('qq.groupTrigger 只能是 mention 或 all')
        return text
      }],
      ['bindHomeSession', value => {
        const text = optionalString(value, 'qq.bindHomeSession', 20)
        if (text !== undefined && !['owner', 'all', 'none'].includes(text)) throw new Error('qq.bindHomeSession 只能是 owner、all 或 none')
        return text
      }],
      ['mutedUntil', value => optionalString(value, 'qq.mutedUntil', 100)],
      ['clientPath', value => optionalString(value, 'qq.clientPath', 1000)],
      ['webuiUrl', value => optionalString(value, 'qq.webuiUrl', 500)],
      ['replyTimeoutMs', value => optionalInteger(value, 'qq.replyTimeoutMs', 60000, 3600000)],
      ['contextMessages', value => optionalInteger(value, 'qq.contextMessages', 0, 50)],
      ['batchQuietMs', value => optionalInteger(value, 'qq.batchQuietMs', 0, 60000)],
      ['batchMaxMessages', value => optionalInteger(value, 'qq.batchMaxMessages', 1, 20)],
      ['downloadFiles', value => optionalBoolean(value, 'qq.downloadFiles')],
      ['downloadVideos', value => optionalBoolean(value, 'qq.downloadVideos')],
      ['downloadStickers', value => optionalBoolean(value, 'qq.downloadStickers')],
      ['sendStickers', value => optionalBoolean(value, 'qq.sendStickers')],
      ['mediaMaxMb', value => optionalInteger(value, 'qq.mediaMaxMb', 1, 100)],
      ['filesDir', value => optionalRoomDir(value, 'qq.filesDir')],
      ['videosDir', value => optionalRoomDir(value, 'qq.videosDir')],
      ['stickersDir', value => optionalRoomDir(value, 'qq.stickersDir')],
      ['forwardOwn', value => optionalBoolean(value, 'qq.forwardOwn')],
      ['ownerAlwaysReply', value => optionalBoolean(value, 'qq.ownerAlwaysReply')],
      ['splitSentences', value => optionalBoolean(value, 'qq.splitSentences')],
      ['ttsEnabled', value => optionalBoolean(value, 'qq.ttsEnabled')],
      ['ttsMaxChars', value => optionalInteger(value, 'qq.ttsMaxChars', 1, 1000)],
      ['ttsProvider', value => optionalString(value, 'qq.ttsProvider', 100)],
      ['ttsVoice', value => optionalString(value, 'qq.ttsVoice', 200)],
      ['ttsInstruction', value => optionalString(value, 'qq.ttsInstruction', 200)],
      ['ttsRate', value => optionalNumber(value, 'qq.ttsRate', 0, 3)],
      ['ttsFormat', value => {
        const text = optionalString(value, 'qq.ttsFormat', 10)
        if (text !== undefined && !['auto', 'silk', 'wav', 'mp3'].includes(text)) throw new Error('qq.ttsFormat 只能是 auto、silk、wav 或 mp3')
        return text
      }],
      ['ttsFallbackText', value => optionalBoolean(value, 'qq.ttsFallbackText')],
      ['authorityEnabled', value => optionalBoolean(value, 'qq.authorityEnabled')],
      ['chatModeEnabled', value => optionalBoolean(value, 'qq.chatModeEnabled')],
      ['chattyChance', value => optionalNumber(value, 'qq.chattyChance', 0, 1)],
      ['chattyCooldownMinutes', value => optionalInteger(value, 'qq.chattyCooldownMinutes', 1, 1440)],
      ['chatlogEnabled', value => optionalBoolean(value, 'qq.chatlogEnabled')],
      ['chatlogMaxMb', value => optionalInteger(value, 'qq.chatlogMaxMb', 1, 64)],
      ['collectStickers', value => optionalBoolean(value, 'qq.collectStickers')],
      ['stickerLibraryDir', value => optionalRoomDir(value, 'qq.stickerLibraryDir')],
      ['stickerMaxPerAccount', value => optionalInteger(value, 'qq.stickerMaxPerAccount', 50, 2000)],
      ['preprocessGif', value => optionalBoolean(value, 'qq.preprocessGif')],
      ['preprocessLongImage', value => optionalBoolean(value, 'qq.preprocessLongImage')],
      ['preprocessVideo', value => optionalBoolean(value, 'qq.preprocessVideo')],
      ['preprocessDir', value => optionalRoomDir(value, 'qq.preprocessDir')],
      ['ffmpegPath', value => optionalString(value, 'qq.ffmpegPath', 1000)],
      ['dedupeTtlHours', value => optionalInteger(value, 'qq.dedupeTtlHours', 1, 168)],
      ['imagegenEnabled', value => optionalBoolean(value, 'qq.imagegenEnabled')],
      ['imagegenBaseUrl', value => optionalString(value, 'qq.imagegenBaseUrl', 500)],
      ['imagegenModel', value => optionalString(value, 'qq.imagegenModel', 120)],
      ['imagegenSize', value => optionalString(value, 'qq.imagegenSize', 20)],
      ['imagegenDir', value => optionalRoomDir(value, 'qq.imagegenDir')],
      ['imagegenMinLevel', value => optionalInteger(value, 'qq.imagegenMinLevel', 1, 5)],
      ['songEnabled', value => optionalBoolean(value, 'qq.songEnabled')],
      ['songDir', value => optionalRoomDir(value, 'qq.songDir')],
      ['rvcEndpoint', value => optionalString(value, 'qq.rvcEndpoint', 500)],
      ['memeEnabled', value => optionalBoolean(value, 'qq.memeEnabled')],
      ['memeSyncUrl', value => optionalString(value, 'qq.memeSyncUrl', 500)],
      ['bilibiliEnabled', value => optionalBoolean(value, 'qq.bilibiliEnabled')],
      ['bilibiliAutoPreview', value => optionalBoolean(value, 'qq.bilibiliAutoPreview')],
      ['bilibiliSaveCover', value => optionalBoolean(value, 'qq.bilibiliSaveCover')],
      ['bilibiliDir', value => optionalRoomDir(value, 'qq.bilibiliDir')],
      ['qzoneWatch', value => optionalBoolean(value, 'qq.qzoneWatch')],
      ['qzoneWatchMinutes', value => optionalInteger(value, 'qq.qzoneWatchMinutes', 5, 60)],
      ['heartbeatSeconds', value => optionalInteger(value, 'qq.heartbeatSeconds', 0, 300)],
      ['autoReply', value => optionalBoolean(value, 'qq.autoReply')],
    ]) {
      if (Object.hasOwn(input, key)) {
        const value = validate(input[key])
        if (value !== undefined) qq[key] = value
      }
    }
    if (Object.hasOwn(input, 'allowPrivate')) qq.allowPrivate = stringArray(input.allowPrivate, 'qq.allowPrivate')
    if (Object.hasOwn(input, 'allowGroups')) qq.allowGroups = stringArray(input.allowGroups, 'qq.allowGroups')
    if (Object.hasOwn(input, 'blockPrivate')) qq.blockPrivate = stringArray(input.blockPrivate, 'qq.blockPrivate')
    if (Object.hasOwn(input, 'blockGroups')) qq.blockGroups = stringArray(input.blockGroups, 'qq.blockGroups')
    if (Object.hasOwn(input, 'groupKeywords')) qq.groupKeywords = stringArray(input.groupKeywords, 'qq.groupKeywords')
    if (Object.hasOwn(input, 'groupKeywordGroups')) {
      const groups = optionalPlainObject(input.groupKeywordGroups, 'qq.groupKeywordGroups')
      if (groups && Object.values(groups).some(value => !Array.isArray(value) || value.some(item => typeof item !== 'string'))) {
        throw new Error('qq.groupKeywordGroups 的值必须是字符串数组')
      }
      qq.groupKeywordGroups = groups
    }
    if (Object.hasOwn(input, 'aliases')) qq.aliases = optionalPlainObject(input.aliases, 'qq.aliases')
    if (Object.hasOwn(input, 'groupTriggers')) {
      const triggers = optionalPlainObject(input.groupTriggers, 'qq.groupTriggers')
      if (triggers && Object.values(triggers).some(value => value !== 'mention' && value !== 'all')) {
        throw new Error('qq.groupTriggers 的值只能是 mention 或 all')
      }
      qq.groupTriggers = triggers
    }
    if (typeof input.accessToken === 'string' && input.accessToken.trim()) secrets.accessToken = input.accessToken.trim()
    if (Object.keys(qq).length) patch.qq = qq
  }
  if (Object.hasOwn(body, 'asr')) {
    const input = optionalPlainObject(body.asr, 'asr')
    const asr = {}
    for (const [key, max] of [['endpoint', 1000], ['apiKey', 2000], ['model', 200], ['language', 50]]) {
      if (Object.hasOwn(input, key)) {
        const value = optionalString(input[key], `asr.${key}`, max)
        if (key === 'apiKey') {
          if (value) secrets.apiKey = value
          continue
        }
        if (value !== undefined) asr[key] = value
      }
    }
    if (Object.hasOwn(input, 'provider')) {
      const value = optionalString(input.provider, 'asr.provider', 100)
      if (value !== undefined) asr.provider = value
    }
    if (Object.keys(asr).length) patch.asr = asr
  }
  return { patch, secrets }
}

export function registerWorldQqApi(ctx, options) {
  const { state, config, dshHome, worldId, services } = options
  const paths = worldId ? resolveWorldPaths(dshHome, worldId) : undefined
  const current = () => (services && typeof services === 'object' ? services : {})

  const handlers = {
    status(req, res) {
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: '只支持 GET' })
      const worldState = paths ? (readJson(paths.worldFile) ?? {}) : {}
      let speechInfo = { available: false, providers: [] }
      let ttsInfo = { available: false, provider: '', formats: [], providers: [] }
      try {
        const speech = ctx.get('speechToText')
        if (speech) {
          const snapshot = typeof speech.snapshot === 'function' ? speech.snapshot() : undefined
          speechInfo = {
            available: true,
            providers: (snapshot?.providers ?? []).map(provider => ({
              id: provider.id,
              phase: provider.preparation?.phase ?? null,
            })),
          }
        }
      } catch {}
      try {
        const speechSynthesis = ctx.get('speechSynthesis')
        if (speechSynthesis && typeof speechSynthesis.synthesize === 'function') {
          const capabilities = typeof speechSynthesis.capabilities === 'function' ? speechSynthesis.capabilities() : undefined
          ttsInfo = {
            available: true,
            provider: capabilities?.provider ?? '',
            formats: Array.isArray(capabilities?.formats) ? capabilities.formats : [],
            providers: (capabilities?.providers ?? []).map(provider => ({
              id: provider.id,
              ready: provider.ready === true,
              phase: provider.ready ? 'ready' : (provider.unavailableReason ?? 'unavailable'),
              name: provider.name,
              model: provider.selectedModel ?? '',
              voice: provider.selectedVoice ?? '',
              models: (provider.models ?? []).map(model => ({
                id: model.id,
                voices: (model.voices ?? []).map(voice => ({ id: voice.id, name: voice.name })),
                voiceDesign: model.voiceDesign === true,
                speechInstruction: model.speechInstruction === true,
                voiceRate: model.voiceRate === true,
              })),
            })),
          }
        } else {
          const registry = ctx.get('textToSpeech')
          if (registry && typeof registry.snapshot === 'function') {
            const snapshot = registry.snapshot()
            ttsInfo = {
              available: true,
              provider: snapshot?.selected ?? '',
              formats: ['pcm-s16le'],
              providers: (snapshot?.providers ?? []).map(provider => ({
                id: provider.id,
                ready: provider.availability?.phase === 'ready',
                phase: provider.availability?.phase ?? null,
                name: provider.name,
              })),
            }
          }
        }
      } catch {}
      sendJson(res, 200, {
        ok: true,
        enabled: config.enabled === true,
        phase: state.phase,
        message: state.message ?? '',
        connected: state.connected === true,
        account: state.account ?? '',
        pendingOutbox: state.getPendingOutbox?.() ?? 0,
        worldId: worldId || null,
        worldNativeQqEnabled: worldState.qqEnabled === true,
        speechToText: speechInfo,
        tts: ttsInfo,
        qzoneStatus: state.qzoneStatus ?? '未开启',
        ...(state.getStats?.() ?? {}),
      })
    },
    async configGet(req, res) {
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: '只支持 GET' })
      const worlds = listWorlds(dshHome, worldId)
      let presets = []
      try {
        const service = ctx.get('agentPresets')
        const rows = service && typeof service.list === 'function' ? await service.list() : []
        presets = rows.map(row => ({
          id: row.id,
          name: row.name || row.id,
          description: row.description || '',
          ...(row.broken ? { broken: row.broken } : {}),
        }))
      } catch {}
      if (!paths) {
        return sendJson(res, 200, {
          ok: true,
          config: sanitizeConfig(config, join(dshHome, 'worlds', 'unknown')),
          world: { nativeQqEnabled: false, qqConfigFileExists: false },
          worlds,
          presets,
          chats: { private: [], groups: [] },
          onebotUrls: [],
          accounts: [],
        })
      }
      const worldState = readJson(paths.worldFile) ?? {}
      const worldQq = readJson(join(paths.worldDir, 'qq-native.json')) ?? {}
      const rowQq = config.qq && typeof config.qq === 'object' && !Array.isArray(config.qq) ? config.qq : {}
      const hotQqFile = pickHotQq(readJson(join(paths.worldDir, 'qq-world-settings.json')) ?? {})
      const effectiveQq = { ...worldQq, ...rowQq, ...hotQqFile }
      const aliases = effectiveQq.aliases && typeof effectiveQq.aliases === 'object' ? effectiveQq.aliases : {}
      const chats = collectKnownChats(
        paths.worldDir,
        aliases,
        String(effectiveQq.ownerQQ ?? ''),
        (effectiveQq.allowPrivate ?? []).map(String),
        (effectiveQq.allowGroups ?? []).map(String),
        effectiveQq.groupTriggers && typeof effectiveQq.groupTriggers === 'object' ? effectiveQq.groupTriggers : {},
      )
      try {
        const live = await state.getDirectory?.()
        if (live) {
          const merge = (list, entries, kind) => {
            for (const entry of entries ?? []) {
              const id = String(entry.id ?? '')
              if (!id) continue
              const existing = list.find(item => String(item.id) === id)
              if (existing) { existing.name = entry.name || existing.name; existing.source = 'live' }
              else list.push({ id, name: entry.name || undefined, source: 'live' })
            }
          }
          merge(chats.groups, live.groups, 'group')
          merge(chats.private, live.private, 'private')
        }
      } catch {}
      const sanitized = sanitizeConfig(config, paths.worldDir)
      const credentialToken = await readSecret(ctx, ONEBOT_TOKEN_KEY)
      const credentialAsr = await readSecret(ctx, ASR_API_KEY_KEY)
      if (credentialToken) {
        sanitized.qq.accessTokenSet = true
        sanitized.qq.accessTokenSource = 'credential'
      }
      if (credentialAsr) sanitized.asr.hasApiKey = true
      sendJson(res, 200, {
        ok: true,
        config: sanitized,
        worlds,
        presets,
        chats,
        onebotUrls: collectOneBotUrls(dshHome, worlds, effectiveQq),
        accounts: collectAccounts(paths.worldDir),
        world: {
          nativeQqEnabled: worldState.qqEnabled === true,
          qqConfigFileExists: existsSync(join(paths.worldDir, 'qq-native.json')),
        },
      })
    },
    async configPost(req, res) {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: '只支持 POST' })
      try {
        const body = await readBody(req)
        const { patch, secrets } = buildPatch(body)
        const cold = { ...patch }
        const currentQq = typeof state.getEffectiveQq === 'function' ? state.getEffectiveQq() : undefined
        const hotQq = {}
        const coldQq = {}
        for (const [key, value] of Object.entries(patch.qq ?? {})) {
          if (HOT_QQ_FIELDS.has(key) && currentQq && typeof state.applyHot === 'function') {
            if (!isDeepStrictEqual(value, currentQq[key])) hotQq[key] = value
          } else if (!currentQq || !isDeepStrictEqual(value, currentQq[key])) {
            coldQq[key] = value
          }
        }
        if (patch.qq) {
          if (Object.keys(coldQq).length) cold.qq = coldQq
          else delete cold.qq
        }
        const currentTop = {
          enabled: config.enabled === true,
          forceStart: config.forceStart === true,
          downloadGroupContextImages: config.downloadGroupContextImages !== false,
          worldId: typeof config.worldId === 'string' ? config.worldId : '',
          agentPreset: typeof config.agentPreset === 'string' && config.agentPreset.trim() ? config.agentPreset.trim() : 'standard',
        }
        for (const key of Object.keys(currentTop)) {
          if (Object.hasOwn(cold, key) && isDeepStrictEqual(cold[key], currentTop[key])) delete cold[key]
        }
        const currentAsr = config.asr && typeof config.asr === 'object' && !Array.isArray(config.asr) ? config.asr : {}
        for (const key of ['endpoint', 'provider', 'model', 'language']) {
          if (cold.asr && Object.hasOwn(cold.asr, key) && isDeepStrictEqual(cold.asr[key], typeof currentAsr[key] === 'string' ? currentAsr[key] : '')) {
            delete cold.asr[key]
          }
        }
        if (cold.asr && !Object.keys(cold.asr).length) delete cold.asr

        if (Object.keys(hotQq).length) {
          if (!paths) throw new Error('尚未找到当前世界，无法保存即时配置')
          writeHotSettings(paths.worldDir, hotQq)
          state.applyHot?.({ qq: hotQq })
        }
        if (secrets.accessToken) await writeSecret(ctx, ONEBOT_TOKEN_KEY, secrets.accessToken)
        if (secrets.apiKey) await writeSecret(ctx, ASR_API_KEY_KEY, secrets.apiKey)
        if (secrets.accessToken || secrets.apiKey) cold.secretRevision = Date.now()
        const hasCold = Object.keys(cold).length > 0
        if (!hasCold) {
          sendJson(res, 200, { ok: true, hot: true })
          return
        }
        const editor = ctx.get('configEditor')
        const entry = ctx.fiber.entry
        if (!editor || !entry) throw new Error('当前 profile 不支持保存插件配置')
        await editor.edit(entry, (current, inherited) => {
          const base = { ...inherited, ...current }
          const next = { ...base, ...cold }
          if (cold.qq) {
            const baseQq = base.qq && typeof base.qq === 'object' && !Array.isArray(base.qq) ? base.qq : {}
            next.qq = { ...baseQq, ...cold.qq }
          }
          if (cold.asr) {
            const baseAsr = base.asr && typeof base.asr === 'object' && !Array.isArray(base.asr) ? base.asr : {}
            next.asr = { ...baseAsr, ...cold.asr }
          }
          return next
        })
        sendJson(res, 200, { ok: true, hot: false })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
      }
    },
    async manage(req, res) {
      const deps = current()
      const permissions = deps.permissions
      const chatModes = deps.chatModes
      const stickerLibrary = deps.stickerLibrary
      if (req.method === 'GET') {
        const account = String(deps.account?.() ?? '')
        sendJson(res, 200, {
          ok: true,
          owner: typeof permissions?.owner === 'function' ? permissions.owner() : '',
          authorities: typeof permissions?.list === 'function' ? permissions.list() : [],
          modes: typeof chatModes?.list === 'function' ? chatModes.list() : [],
          accounts: typeof stickerLibrary?.accounts === 'function' ? stickerLibrary.accounts() : [],
          stickers: typeof stickerLibrary?.list === 'function'
            ? stickerLibrary.list({ account, limit: 60 }).items
            : [],
          voiceHistory: typeof deps.voiceHistory?.list === 'function' ? deps.voiceHistory.list(30) : [],
        })
        return
      }
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: '只支持 GET 或 POST' })
      try {
        const body = await readBody(req)
        const action = String(body.action ?? '')
        if (action === 'setLevel') {
          if (!permissions) throw new Error('权限体系未启用')
          const entry = permissions.set(String(body.userId ?? ''), Number(body.level), { note: body.note })
          sendJson(res, 200, { ok: true, entry })
          return
        }
        if (action === 'removeLevel') {
          if (!permissions) throw new Error('权限体系未启用')
          sendJson(res, 200, { ok: true, removed: permissions.remove(String(body.userId ?? '')) })
          return
        }
        if (action === 'setMode') {
          if (!chatModes) throw new Error('接话模式未启用')
          const kind = body.kind === 'group' ? 'group' : 'private'
          const id = String(body.id ?? '').trim()
          if (!id) throw new Error('缺少会话 id')
          const row = chatModes.set(kind, id, String(body.mode ?? ''), { minutes: Number(body.minutes) || 0, by: 'console' })
          sendJson(res, 200, { ok: true, mode: row })
          return
        }
        if (action === 'clearMode') {
          if (!chatModes) throw new Error('接话模式未启用')
          const kind = body.kind === 'group' ? 'group' : 'private'
          sendJson(res, 200, { ok: true, cleared: chatModes.clear(kind, String(body.id ?? '')) })
          return
        }
        if (action === 'annotateSticker') {
          if (!stickerLibrary) throw new Error('表情库未启用')
          const item = stickerLibrary.annotate({
            account: String(body.account ?? deps.account?.() ?? ''),
            wanted: String(body.sticker ?? ''),
            label: body.label,
          })
          sendJson(res, 200, { ok: true, item: { id: item.id, label: item.label } })
          return
        }
        if (action === 'deleteSticker') {
          if (!stickerLibrary) throw new Error('表情库未启用')
          const removed = stickerLibrary.remove({
            account: String(body.account ?? deps.account?.() ?? ''),
            wanted: String(body.sticker ?? ''),
          })
          sendJson(res, 200, { ok: true, removed: { id: removed.id, label: removed.label } })
          return
        }
        throw new Error(`未知操作：${action}`)
      } catch (error) {
        sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
      }
    },
    logs(req, res) {
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: '只支持 GET' })
      sendJson(res, 200, {
        ok: true,
        logs: state.getLogs?.(150) ?? [],
        outbox: state.getOutboxItems?.() ?? [],
      })
    },
    async action(req, res) {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: '只支持 POST' })
      try {
        const body = await readBody(req)
        const action = String(body.action ?? '')
        if (action === 'testConnection') {
          const result = await state.testConnection?.()
          if (!result) throw new Error('QQ 当前未连接')
          sendJson(res, 200, { ok: true, result })
          return
        }
        if (action === 'reconnect') {
          if (!state.reconnect) throw new Error('QQ 连接尚未启动')
          state.reconnect()
          sendJson(res, 200, { ok: true })
          return
        }
        if (action === 'clearOutbox') {
          state.clearOutbox?.()
          sendJson(res, 200, { ok: true })
          return
        }
        if (action === 'prepareAsr') {
          const speech = ctx.get('speechToText')
          if (!speech || typeof speech.snapshot !== 'function') throw new Error('speechToText 服务不可用，请先启用官方语音输入 bundle')
          const snapshot = speech.snapshot()
          const providers = snapshot?.providers ?? []
          const configured = typeof config.asr?.provider === 'string' ? config.asr.provider.trim() : ''
          const provider = (configured ? providers.find(item => item.id === configured) : undefined)
            ?? providers.find(item => item.id === 'sensevoice-local')
            ?? providers[0]
          if (!provider) throw new Error('没有可用的语音识别 provider')
          speech.prepare?.(provider.id)
          sendJson(res, 200, { ok: true, providerId: provider.id })
          return
        }
        if (action === 'launchClient') {
          if (!state.launchClient) throw new Error('插件尚未启用或没有读取到 SnowLuma 启动路径')
          const launched = state.launchClient?.()
          sendJson(res, 200, { ok: true, path: launched ?? '' })
          return
        }
        if (action === 'allowBlocked') {
          const kind = body.kind === 'group' ? 'group' : 'private'
          const id = String(body.id ?? '').trim()
          if (!/^\d{1,20}$/.test(id)) throw new Error('无效的 QQ 号或群号')
          let worldQq = {}
          let hotQq = {}
          if (paths) {
            worldQq = readJson(join(paths.worldDir, 'qq-native.json')) ?? {}
            hotQq = pickHotQq(readJson(join(paths.worldDir, 'qq-world-settings.json')) ?? {})
          }
          const field = kind === 'group' ? 'allowGroups' : 'allowPrivate'
          const currentQq = typeof state.getEffectiveQq === 'function' ? state.getEffectiveQq() : {}
          const initialLists = currentQq[field] ?? hotQq[field] ?? worldQq[field] ?? []
          const baseList = (Array.isArray(initialLists) ? initialLists : []).map(String)
          if (!baseList.includes(id)) baseList.push(id)
          if (paths) writeHotSettings(paths.worldDir, { [field]: baseList })
          if (typeof state.applyHot === 'function') {
            state.applyHot({ qq: { [field]: baseList } })
            state.removeBlocked?.(kind, id)
            sendJson(res, 200, { ok: true, hot: true })
            return
          }
          const editor = ctx.get('configEditor')
          const entry = ctx.fiber.entry
          if (!editor || !entry) throw new Error('当前 profile 不支持保存插件配置')
          await editor.edit(entry, (current, inherited) => {
            const base = { ...inherited, ...current }
            const baseQq = base.qq && typeof base.qq === 'object' && !Array.isArray(base.qq) ? base.qq : {}
            const effective = { ...worldQq, ...baseQq, ...hotQq }
            const list = (Array.isArray(effective[field]) ? effective[field] : []).map(String)
            if (!list.includes(id)) list.push(id)
            return { ...base, qq: { ...baseQq, [field]: list } }
          })
          state.removeBlocked?.(kind, id)
          sendJson(res, 200, { ok: true })
          return
        }
        throw new Error(`未知操作：${action}`)
      } catch (error) {
        sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
      }
    },
  }

  ctx.inject(['webServer'], inner => {
    const routes = [
      ['/plugins/dsh-world-qq/api/status', (req, res) => handlers.status(req, res)],
      ['/plugins/dsh-world-qq/api/config', (req, res) => req.method === 'POST' ? handlers.configPost(req, res) : handlers.configGet(req, res)],
      ['/plugins/dsh-world-qq/api/logs', (req, res) => handlers.logs(req, res)],
      ['/plugins/dsh-world-qq/api/manage', (req, res) => handlers.manage(req, res)],
      ['/plugins/dsh-world-qq/api/action', (req, res) => handlers.action(req, res)],
    ]
    for (const [path, handler] of routes) {
      inner.effect(() => inner.webServer.register({
        kind: 'exact',
        path,
        handler: (req, res) => handler(req, res),
      }), `dsh-world-qq: ${path}`)
    }
  })
}
