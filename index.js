/**
 * World-first QQ channel (OneBot v11).
 *
 * dsh-world keeps the persona, memory, diary, VA-CfC and world sessions. This
 * plugin replaces only the QQ transport: it creates/reuses sessions in the
 * world's room workspace, delivers messages as normal world user turns, and
 * sends the resulting replies back to QQ.
 */
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { dirname, extname, join } from 'node:path'
import { homedir } from 'node:os'
import { OneBotClient } from './lib/onebot.js'
import {
  allowed,
  conversationKey,
  directedAtHer,
  eventIdentity,
  identityPrefix,
  inspectSegments,
  muted,
  normalizeTriggerConfig,
  messageSegments,
  renderSegments,
  truncateIncoming,
  usesHomeSession,
} from './lib/parse.js'
import { canonicalRoom, createChannelSessionStore, createChannelSessions, createWorldHost, readJson, resolveWorldPaths } from './lib/world.js'
import { shownImage, storeIncomingImages } from './lib/media.js'
import { downloadQqImage } from './lib/media.js'
import {
  DEFAULT_FILES_DIR, DEFAULT_STICKERS_DIR, DEFAULT_VIDEOS_DIR,
  extensionForUrl, fetchInboundFile, safeRoomSubdir, saveRoomFile,
} from './lib/incoming.js'
import { transcribeVoice } from './lib/voice.js'
import { createSender } from './lib/outbound.js'
import { createOutbox } from './lib/outbox.js'
import { createQqTools } from './lib/tools.js'
import { askTurn } from './lib/turn.js'
import { registerWorldQqApi } from './lib/api.js'
import { createDiagnostics } from './lib/diag.js'
import { ASR_API_KEY_KEY, ONEBOT_TOKEN_KEY, readSecret } from './lib/secrets.js'
import { createPresence } from './lib/presence.js'
import { createQzoneWatch } from './lib/qzone-watch.js'
import { HOT_QQ_FIELDS, pickHotQq } from './lib/hot.js'
import { createVoiceSynthesizer } from './lib/tts.js'

export const name = 'dsh-world-qq'
export const inject = ['agents', 'sessions', 'sessionController', 'workspaceRegistry']

function dshHomeOf(config) {
  return typeof config.dshHome === 'string' && config.dshHome.trim()
    ? config.dshHome.trim()
    : process.env.DSH_HOME || join(homedir(), '.dsh')
}

function canRetryOutbox(error) {
  const message = error instanceof Error ? error.message : String(error)
  // A request rejected before anything reached the socket is safe to retry.
  // Timeouts, API errors and closes during flight may already have been delivered.
  return /OneBot WebSocket not connected/i.test(message)
}

function localDay(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function loadQqConfig(config, worldDir) {
  const fromWorld = readJson(join(worldDir, 'qq-native.json')) ?? {}
  const override = config.qq && typeof config.qq === 'object' ? config.qq : {}
  const hot = pickHotQq(readJson(join(worldDir, 'qq-world-settings.json')) ?? {})
  return { ...fromWorld, ...override, ...hot }
}

export function apply(ctx, config = {}) {
  const rawLogger = ctx.logger
  const diagnostics = createDiagnostics()
  const logger = {
    debug(message) { diagnostics.push('debug', message); rawLogger?.debug?.(message) },
    info(message) { diagnostics.push('info', message); rawLogger?.info?.(message) },
    warn(message) { diagnostics.push('warn', message); rawLogger?.warn?.(message) },
    error(message) { diagnostics.push('error', message); rawLogger?.error?.(message) },
  }
  const dshHome = dshHomeOf(config)
  const presence = createPresence()
  const recentBlocked = []
  const activeReplyTargets = new Map()
  const groupFileCache = new Map()
  const stats = { sent: 0, failed: 0, blocked: 0, lastEventAt: null, lastBlockedAt: null, lastError: null }
  let launchedPid = 0
  let lastLaunchAt = 0
  let worldId = typeof config.worldId === 'string' ? config.worldId.trim() : ''
  if (!worldId) {
    try {
      worldId = readFileSync(join(dshHome, 'worlds', '.selected-world'), 'utf8').trim()
    } catch {}
  }
  const state = {
    phase: 'disabled',
    message: '插件配置 enabled: false',
    connected: false,
    account: '',
    qzoneStatus: '未开启',
    getPendingOutbox: () => 0,
    getOutboxItems: () => [],
    getLogs: (limit) => diagnostics.list(limit),
    getStats: () => ({
      ...stats,
      unanswered: presence.totalUnread(),
      recentBlocked: recentBlocked.map(item => ({ ...item })),
      conversations: presence.rows().length,
    }),
    removeBlocked: (kind, id) => {
      const index = recentBlocked.findIndex(item => item.kind === kind && item.id === String(id))
      if (index >= 0) recentBlocked.splice(index, 1)
    },
  }
  registerWorldQqApi(ctx, { state, config, dshHome, worldId })
  if (config.enabled !== true) {
    logger?.info?.('dsh-world-qq: disabled in config')
    return
  }
  if (!worldId) {
    state.phase = 'blocked'
    state.message = '没有配置 worldId，且无法读取 .selected-world'
    logger?.warn?.('dsh-world-qq: no worldId configured; plugin idle')
    return
  }

  const paths = resolveWorldPaths(dshHome, worldId)
  const worldState = readJson(paths.worldFile) ?? {}
  if (worldState.qqEnabled === true && config.forceStart !== true) {
    state.phase = 'blocked'
    state.message = 'dsh-world 原生 QQ 仍开启；请先在 World 控制台关闭原生 QQ，或设置 forceStart: true'
    logger?.warn?.('dsh-world-qq: world native QQ is still enabled; disable it first (or set forceStart: true)')
    return
  }
  state.phase = 'connecting'
  state.message = '等待 OneBot WebSocket 连接'

  const rawQq = loadQqConfig(config, paths.worldDir)
  const qq = normalizeTriggerConfig(rawQq)
  const synthesizeVoice = createVoiceSynthesizer(ctx)
  function voiceSynthesisAvailable() {
    try {
      const speech = ctx.get('speechSynthesis')
      if (speech && typeof speech.synthesize === 'function') return true
      const registry = ctx.get('textToSpeech')
      return !!(registry && typeof registry.resolve === 'function' && typeof registry.synthesize === 'function')
    } catch {
      return false
    }
  }
  state.getEffectiveQq = () => ({
    ...rawQq,
    ...qq,
    wsUrl: typeof rawQq.wsUrl === 'string' ? rawQq.wsUrl : 'ws://127.0.0.1:3003',
    selfId: typeof rawQq.selfId === 'string' ? rawQq.selfId : '',
    clientPath: typeof rawQq.clientPath === 'string' ? rawQq.clientPath : '',
    webuiUrl: typeof rawQq.webuiUrl === 'string' ? rawQq.webuiUrl : '',
    replyTimeoutMs: Number.isFinite(rawQq.replyTimeoutMs)
      ? Math.max(60000, Math.min(3_600_000, rawQq.replyTimeoutMs))
      : 600000,
  })
  state.applyHot = (patch) => {
    const qqPatch = patch && typeof patch === 'object' ? patch.qq ?? {} : {}
    for (const key of HOT_QQ_FIELDS) {
      if (Object.hasOwn(qqPatch, key)) qq[key] = qqPatch[key]
    }
  }
  const asr = config.asr && typeof config.asr === 'object' ? config.asr : {}
  const agentPreset = typeof config.agentPreset === 'string' && config.agentPreset.trim()
    ? config.agentPreset.trim()
    : 'standard'
  state.launchClient = () => {
    const target = String(rawQq.clientPath ?? '').trim()
    if (!target) throw new Error('未配置 SnowLuma 启动路径（clientPath）')
    if (state.connected) throw new Error('OneBot 通道已经连上了，不用重复启动')
    if (Date.now() - lastLaunchAt < 3000) throw new Error('刚刚已经点过启动了，请稍等几秒')
    let fileInfo
    try { fileInfo = statSync(target) } catch { throw new Error(`找不到客户端文件：${target}`) }
    if (!fileInfo.isFile()) throw new Error(`启动路径不是文件：${target}`)
    if (launchedPid) {
      try {
        process.kill(launchedPid, 0)
        throw new Error(`OneBot 客户端已在运行中（PID ${launchedPid}）`)
      } catch (error) {
        if (String(error?.message ?? error).includes('已在运行中')) throw error
        launchedPid = 0
      }
    }
    const extension = extname(target).toLowerCase()
    const viaCmd = process.platform === 'win32' && (extension === '.bat' || extension === '.cmd' || extension === '.lnk')
    const child = viaCmd
      ? spawn('cmd.exe', ['/d', '/c', 'start', '""', target], { cwd: dirname(target), detached: true, stdio: 'ignore', windowsHide: false })
      : spawn(target, [], { cwd: dirname(target), detached: true, stdio: 'ignore', windowsHide: false })
    child.on('error', error => logger.warn(`dsh-world-qq: 启动 SnowLuma 失败：${error instanceof Error ? error.message : String(error)}`))
    launchedPid = child.pid ?? 0
    lastLaunchAt = Date.now()
    child.unref?.()
    logger.info(`dsh-world-qq: 已尝试启动 SnowLuma：${target}`)
    return target
  }

  const host = createWorldHost(ctx)
  const store = createChannelSessionStore(paths.archiveFile)
  const channelSessions = createChannelSessions({
    ctx,
    host,
    store,
    roomDir: paths.roomDir,
    roomTitle: worldId,
    agentPreset,
  })

  const contextsFile = join(paths.worldDir, 'qq-world-contexts.json')
  const contexts = new Map()
  try {
    const saved = JSON.parse(readFileSync(contextsFile, 'utf8'))
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      for (const [key, list] of Object.entries(saved)) {
        if (Array.isArray(list)) contexts.set(key, list.slice(-Math.max(1, qq.contextMessages)).filter(entry => entry && typeof entry === 'object'))
      }
    }
  } catch {}
  const sentIds = new Set()
  const groupNames = new Map()
  const queues = new Map()
  const seenInbound = new Set()
  let stopped = false

  function rememberInbound(key) {
    if (seenInbound.has(key)) return false
    seenInbound.add(key)
    if (seenInbound.size > 500) seenInbound.delete(seenInbound.values().next().value)
    return true
  }

  function rememberSent(id) {
    if (!id) return
    sentIds.add(String(id))
    if (sentIds.size > 500) sentIds.delete(sentIds.values().next().value)
  }

  function pushContext(key, entry) {
    const list = contexts.get(key) ?? []
    list.push(entry)
    const max = Math.max(1, qq.contextMessages)
    if (list.length > max) list.splice(0, list.length - max)
    contexts.set(key, list)
    saveContexts()
  }

  function saveContexts() {
    try {
      const temporary = `${contextsFile}.${process.pid}.tmp`
      writeFileSync(temporary, JSON.stringify(Object.fromEntries(contexts)))
      renameSync(temporary, contextsFile)
    } catch (error) {
      logger.warn(`dsh-world-qq: 保存聊天上下文失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  function getContext(key) {
    return [...(contexts.get(key) ?? [])]
  }

  async function resolveGroupName(groupId) {
    if (qq.aliases[groupId]) return String(qq.aliases[groupId])
    if (groupNames.has(groupId)) return groupNames.get(groupId)
    let name = `群 ${groupId}`
    try {
      const info = await client.call('get_group_info', { group_id: Number(groupId) }, 5000)
      if (info?.group_name) name = String(info.group_name)
    } catch {}
    groupNames.set(groupId, name)
    return name
  }

  async function resolveAgentFor(identity) {
    if (usesHomeSession(identity, qq.bindHomeSession, qq.ownerQQ)) {
      const life = readJson(paths.lifeFile)
      const homeId = life?.homeSessionId
      if (homeId) {
        const agent = await host.resolveAgent(String(homeId))
        if (agent) return agent
      }
      logger?.warn?.('dsh-world-qq: home session unavailable, falling back to a channel session')
    }
    return channelSessions.open(identity)
  }

  async function resolveQuote(replyId) {
    if (!replyId || !/^-?\d+$/.test(String(replyId))) return undefined
    try {
      const message = await client.call('get_msg', { message_id: Number(replyId) }, 8000)
      const segments = messageSegments(message.message, message.raw_message)
      const info = inspectSegments(segments)
      const text = renderSegments(segments, [])
      const images = info.images.length
        ? await storeIncomingImages(ctx, client, info.images, logger)
        : { refs: [], failed: 0 }
      const sender = message.sender && typeof message.sender === 'object' ? message.sender : {}
      return {
        id: String(replyId),
        text,
        speakerName: String(sender.card || sender.nickname || sender.user_id || ''),
        refs: images.refs,
        ...(images.note ? { imageNote: images.note } : {}),
      }
    } catch (error) {
      logger?.debug?.(`dsh-world-qq: quote lookup failed: ${error instanceof Error ? error.message : String(error)}`)
      return undefined
    }
  }

  async function fetchForwardNodes(candidates) {
    let lastError
    for (const candidate of candidates) {
      try {
        const dataResult = await client.call('get_forward_msg', { id: candidate }, 12000)
        const found = Array.isArray(dataResult)
          ? dataResult
          : (Array.isArray(dataResult?.messages) ? dataResult.messages : (Array.isArray(dataResult?.message) ? dataResult.message : []))
        if (found.length) return found
      } catch (error) {
        lastError = error
      }
    }
    if (lastError) throw lastError
    return []
  }

  async function expandForwardNodes(nodes, depth, state) {
    const pad = '  '.repeat(depth)
    for (const node of nodes) {
      if (state.count >= 80 || state.lines.length >= 100) break
      const content = node?.data?.content ?? node?.data ?? node?.message ?? node
      const nodeSegments = messageSegments(content?.message, content?.raw_message ?? content)
      const nodeInfo = inspectSegments(nodeSegments)
      for (const image of nodeInfo.images) {
        if (state.images.length >= 6) break
        state.images.push(image)
      }
      const text = renderSegments(nodeSegments, []).replace(/\s+/g, ' ').trim()
      const name = node?.data?.nickname || node?.data?.name || node?.sender?.card || node?.sender?.nickname || node?.name || node?.nickname || '某人'
      state.count += 1
      state.lines.push(`${pad}${name}: ${(text || '（没有文字）').slice(0, 500)}`)
      const nested = nodeSegments.filter(segment => segment.type === 'forward')
      if (!nested.length) continue
      if (depth >= 4) {
        state.lines.push(`${pad}  （里面还有一层转发，太深了没展开）`)
        continue
      }
      for (const segment of nested) {
        const data = segment.data ?? {}
        const ownIds = [data.id, data.res_id, data.forward_id]
          .filter(value => value != null && String(value)).map(String)
        const candidates = [...new Set([
          data.id, data.res_id, data.forward_id, node?.message_id, node?.data?.message_id,
        ].filter(value => value != null && String(value)).map(String))]
        const fresh = candidates.filter(candidate => {
          if (!ownIds.includes(candidate)) return true
          const key = `f:${candidate}`
          if (state.seen.has(key)) return false
          state.seen.add(key)
          return true
        })
        const inline = Array.isArray(data.content) && data.content.length ? data.content : null
        if (inline) {
          await expandForwardNodes(inline, depth + 1, state)
          continue
        }
        if (!fresh.length) continue
        try {
          const nestedNodes = await fetchForwardNodes(fresh)
          if (nestedNodes.length) await expandForwardNodes(nestedNodes, depth + 1, state)
          else state.lines.push(`${pad}  （内层合并转发没能展开）`)
        } catch (error) {
          logger.debug?.(`dsh-world-qq: 内层合并转发展开失败：${error instanceof Error ? error.message : String(error)}`)
          state.lines.push(`${pad}  （内层合并转发没能展开）`)
        }
      }
    }
  }

  async function expandForwards(segments, outerMessageId) {
    const state = { count: 0, lines: [], images: [], seen: new Set() }
    for (const segment of segments) {
      if (segment.type !== 'forward') continue
      const data = segment.data ?? {}
      const ownIds = [data.id, data.res_id, data.forward_id]
        .filter(value => value != null && String(value)).map(String)
      const candidates = [...new Set([
        data.id, data.res_id, data.forward_id, outerMessageId,
      ].filter(value => value != null && String(value)).map(String))]
      const fresh = candidates.filter(candidate => {
        if (!ownIds.includes(candidate)) return true
        const key = `f:${candidate}`
        if (state.seen.has(key)) return false
        state.seen.add(key)
        return true
      })
      const inline = Array.isArray(data.content) && data.content.length ? data.content : null
      try {
        let nodes = inline
        if (!nodes) {
          if (!fresh.length) continue
          nodes = await fetchForwardNodes(fresh)
        }
        if (nodes.length) await expandForwardNodes(nodes, 1, state)
        else state.lines.push('[合并转发·没展开（可能已过期或被风控）]')
      } catch (error) {
        logger.debug?.(`dsh-world-qq: 合并转发展开失败：${error instanceof Error ? error.message : String(error)}`)
        state.lines.push('[合并转发·没展开（可能已过期或被风控）]')
      }
    }
    return {
      text: state.lines.length ? `[转发消息]\n${state.lines.join('\n').slice(0, 6000)}` : '',
      images: state.images.slice(0, 6),
    }
  }

  async function handleOwnerCommand(identity, text, info) {
    if (identity.conversationType !== 'private' || !qq.ownerQQ) return false
    if (identity.speakerId !== `qq:${qq.ownerQQ}`) return false
    if (info.images.length || info.records.length) return false
    const command = text.trim()
    if (!command.startsWith('/')) return false
    const name = command.split(/\s+/)[0].toLowerCase()
    let reply = ''
    if (name === '/ping') {
      reply = 'pong'
    } else if (name === '/help') {
      reply = '可用命令：/ping、/status、/help'
    } else if (name === '/status') {
      const worldState = readJson(paths.worldFile) ?? {}
      const speech = (() => { try { return ctx.get('speechToText') } catch { return undefined } })()
      let providerText = '不可用'
      try {
        if (speech?.snapshot) {
          const snapshot = speech.snapshot()
          providerText = (snapshot?.providers ?? []).map(provider => `${provider.id}${provider.preparation?.phase ? `(${provider.preparation.phase})` : ''}`).join('、') || '已就绪'
        }
      } catch {}
      reply = [
        `世界 QQ 状态：${state.phase}`,
        `账号：${state.account || '未知'}（${state.connected ? '已连接' : '未连接'}）`,
        `待发队列：${outbox?.pending?.() ?? 0}`,
        `世界：${worldId}`,
        `世界原生 QQ：${worldState.qqEnabled === true ? '开启' : '关闭'}`,
        `本地语音识别：${providerText}`,
      ].join('\n')
    } else {
      return false
    }
    const result = await sender.send('private', identity.conversationId, reply)
    for (const id of result.ids) rememberSent(id)
    presence.markRead('private', identity.conversationId)
    return true
  }

  function recordBlocked(identity) {
    const kind = identity.conversationType === 'group' ? 'group' : 'private'
    const id = String(identity.conversationId)
    const name = identity.conversationType === 'group'
      ? (identity.conversationName || `群 ${id}`)
      : (identity.speakerName || id)
    const at = new Date().toISOString()
    stats.blocked += 1
    stats.lastBlockedAt = at
    const existing = recentBlocked.findIndex(item => item.kind === kind && item.id === id)
    if (existing >= 0) recentBlocked.splice(existing, 1)
    recentBlocked.unshift({ kind, id, name, at })
    if (recentBlocked.length > 15) recentBlocked.length = 15
  }

  function allowedOrRecord(identity) {
    if (allowed(identity, qq)) return true
    recordBlocked(identity)
    return false
  }

  function mediaExtension(mediaType) {
    if (mediaType === 'image/png') return '.png'
    if (mediaType === 'image/jpeg') return '.jpg'
    if (mediaType === 'image/gif') return '.gif'
    if (mediaType === 'image/webp') return '.webp'
    return '.bin'
  }

  function rememberGroupFile(cacheKey, note) {
    if (!cacheKey) return
    groupFileCache.set(cacheKey, { at: Date.now(), note })
    if (groupFileCache.size > 100) {
      const cutoff = Date.now() - 10 * 60_000
      for (const [key, value] of groupFileCache) {
        if (value.at < cutoff || groupFileCache.size > 100) groupFileCache.delete(key)
      }
    }
  }

  async function downloadIncomingMedia(event, identity, info) {
    const notes = []
    const maxBytes = Math.max(1, Math.min(100, Number(qq.mediaMaxMb) || 25)) * 1024 * 1024
    const groupId = identity.conversationType === 'group' ? identity.conversationId : undefined
    const userId = groupId ? undefined : String(event.user_id ?? identity.speakerId.replace(/^qq:/, ''))
    const common = { client, groupId, userId, maxBytes, timeoutMs: 30000, logger }

    if (qq.downloadFiles) {
      for (const file of info.files ?? []) {
        const name = file.name || `QQ文件-${Date.now()}${extensionForUrl(file.url)}`
        const fileId = String(file.fileId ?? '')
        const cacheKey = groupId && fileId ? `${groupId}:${fileId}` : ''
        const cached = cacheKey ? groupFileCache.get(cacheKey) : undefined
        if (cached && Date.now() - cached.at < 10 * 60_000) {
          notes.push(cached.note)
          continue
        }
        try {
          const bytes = await fetchInboundFile({
            ...common, fileId, fileHash: file.fileHash, busid: file.busid,
            inlineUrl: file.url, fileName: name,
          })
          const saved = saveRoomFile(paths.roomDir, qq.filesDir || DEFAULT_FILES_DIR, name, bytes)
          const note = `[文件 ${name}] 已保存到 ${saved}（可用 [[file:${saved}]] 发送）`
          notes.push(note)
          rememberGroupFile(cacheKey, note)
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          logger.warn(`dsh-world-qq: 文件下载失败：${name}：${message}`)
          notes.push(`[文件 ${name}] 未能下载：${message}`)
        }
      }
    }

    if (qq.downloadVideos) {
      for (const video of info.videos ?? []) {
        const name = video.name || `QQ视频-${Date.now()}${extensionForUrl(video.url) || '.mp4'}`
        try {
          const bytes = await fetchInboundFile({
            ...common, fileId: video.fileId, inlineUrl: video.url, fileName: name,
          })
          const saved = saveRoomFile(paths.roomDir, qq.videosDir || DEFAULT_VIDEOS_DIR, name, bytes)
          notes.push(`[视频] 已保存到 ${saved}（可用 [[video:${saved}]] 发送）`)
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          logger.warn(`dsh-world-qq: 视频下载失败：${name}：${message}`)
          notes.push(`[视频] 未能下载：${message}`)
        }
      }
    }

    if (qq.downloadStickers) {
      for (const image of info.images ?? []) {
        if (!image.isSticker) continue
        try {
          const { data, mediaType } = await downloadQqImage(client, image)
          const baseName = image.summary || image.emojiId || `sticker-${Date.now()}`
          const name = `${baseName}${mediaExtension(mediaType)}`
          const saved = saveRoomFile(paths.roomDir, qq.stickersDir || DEFAULT_STICKERS_DIR, name, data)
          notes.push(`[收藏表情] 已保存到 ${saved}（可用 [[sticker:${saved}]] 重新发送）`)
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          logger.warn(`dsh-world-qq: 表情保存失败：${message}`)
          notes.push(`[收藏表情] 未能保存：${message}`)
        }
      }
    }
    return notes
  }

  async function handleGroupUpload(event) {
    if (stopped) return
    const selfId = String(event.self_id ?? client?.selfId ?? '')
    const groupId = String(event.group_id ?? '')
    if (!selfId || !groupId) return
    const file = event.file && typeof event.file === 'object' ? event.file : {}
    const name = String(file.name ?? file.file ?? `QQ文件-${Date.now()}`)
    const fileId = String(file.id ?? file.file_id ?? file.file ?? '')
    const cacheKey = fileId ? `${groupId}:${fileId}` : ''
    const userId = String(event.user_id ?? '')
    let identity = eventIdentity(
      { ...event, post_type: 'message', message_type: 'group', user_id: userId, message_id: file.id ?? file.file_id ?? '' },
      { accountId: selfId, groupName: `群 ${groupId}`, mentionIds: [] },
    )
    if (!allowedOrRecord(identity)) return
    let sender
    if (userId) {
      try {
        const info = await client.call('get_group_member_info', { group_id: Number(groupId), user_id: Number(userId) }, 6000)
        sender = { card: info?.card ?? '', nickname: info?.nickname ?? '' }
      } catch {}
    }
    const groupName = await resolveGroupName(groupId)
    identity = eventIdentity(
      { ...event, post_type: 'message', message_type: 'group', user_id: userId, sender, message_id: file.id ?? file.file_id ?? '' },
      { accountId: selfId, groupName, mentionIds: [] },
    )
    let note = `【群文件】${name}（上传者 QQ ${userId}）`
    const cached = cacheKey ? groupFileCache.get(cacheKey) : undefined
    if (qq.downloadFiles && cached && Date.now() - cached.at < 10 * 60_000) {
      note += `，${cached.note}`
    } else if (qq.downloadFiles && qq.autoReply && !muted(qq)) {
      try {
        const maxBytes = Math.max(1, Math.min(100, Number(qq.mediaMaxMb) || 25)) * 1024 * 1024
        const bytes = await fetchInboundFile({
          client, groupId, maxBytes, timeoutMs: 30000, logger, fileName: name,
          fileId,
          fileHash: String(file.file_hash ?? file.fileHash ?? ''),
          busid: file.busid ?? file.bus_id ?? '',
          inlineUrl: String(file.url ?? ''),
        })
        const saved = saveRoomFile(paths.roomDir, qq.filesDir || DEFAULT_FILES_DIR, name, bytes)
        const savedNote = `[文件 ${name}] 已保存到 ${saved}（可用 [[file:${saved}]] 发送）`
        note += `，已保存到 ${saved}（可用 [[file:${saved}]] 发送）`
        rememberGroupFile(cacheKey, savedNote)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        logger.warn(`dsh-world-qq: 群文件下载失败：${name}：${message}`)
        note += `，未能下载：${message}`
      }
    }
    const key = conversationKey(identity)
    const contextId = String(file.id ?? file.file_id ?? `upload-${Date.now()}`)
    if ((contexts.get(key) ?? []).some(entry => String(entry.id) === contextId)) return
    pushContext(key, {
      id: contextId,
      occurredAt: Date.now(),
      text: note,
      role: 'user',
      speakerId: identity.speakerId,
      speakerName: identity.speakerName,
      images: [],
    })
  }

  function noticeIdentity(event) {
    const selfId = String(event.self_id ?? client?.selfId ?? '')
    const groupId = event.group_id != null ? String(event.group_id) : ''
    const userId = String(event.user_id ?? event.operator_id ?? event.target_id ?? '')
    return eventIdentity(
      {
        ...event,
        post_type: 'message',
        message_type: groupId ? 'group' : 'private',
        group_id: groupId || undefined,
        user_id: userId,
        message_id: event.message_id,
      },
      { accountId: selfId, groupName: groupId ? `群 ${groupId}` : undefined, mentionIds: [] },
    )
  }

  async function handlePoke(event) {
    if (stopped) return
    const selfId = String(event.self_id ?? client?.selfId ?? '')
    const userId = String(event.user_id ?? '')
    const targetId = String(event.target_id ?? '')
    if (!userId || userId === selfId) return
    const identity = noticeIdentity(event)
    if (!allowedOrRecord(identity)) return
    const key = conversationKey(identity)
    const at = Date.now()
    stats.lastEventAt = new Date(at).toISOString()
    const forHer = Boolean(selfId && targetId === selfId)
    if (forHer || identity.conversationType === 'private') {
      presence.record({
        kind: identity.conversationType === 'group' ? 'group' : 'private',
        id: identity.conversationId,
        conversationKey: key,
        name: identity.conversationName || identity.conversationId,
        speaker: identity.speakerName || userId,
        at,
        unread: true,
      })
    }
    if (forHer) {
      if (qq.autoReply && !muted(qq)) {
        scheduleBatch(key, {
          identity,
          speakerName: identity.speakerName || userId,
          userText: '[戳了戳你]',
          images: { refs: [], failed: 0 },
          quote: undefined,
          occurredAt: at,
          messageId: `poke:${at}:${userId}`,
        })
      } else {
        pushContext(key, {
          id: `poke:${at}:${userId}`,
          occurredAt: at,
          text: `[QQ ${userId} 戳了戳你]`,
          role: 'user',
          speakerId: identity.speakerId,
          speakerName: identity.speakerName,
          images: [],
        })
      }
    } else if (identity.conversationType === 'group') {
      pushContext(key, {
        id: `poke:${at}:${userId}`,
        occurredAt: at,
        text: `[QQ ${userId} 戳了戳 ${targetId ? `QQ ${targetId}` : '别人'}]`,
        role: 'user',
        speakerId: identity.speakerId,
        speakerName: identity.speakerName,
        images: [],
      })
    }
  }

  async function handleRecallNotice(event) {
    if (stopped) return
    const identity = noticeIdentity(event)
    if (!allowedOrRecord(identity)) return
    const key = conversationKey(identity)
    const messageId = String(event.message_id ?? '')
    if (messageId) {
      const hit = (contexts.get(key) ?? []).find(entry => String(entry.id) === messageId)
      if (hit && !String(hit.text).endsWith('（已撤回）')) {
        hit.text = `${hit.text}（已撤回）`
        saveContexts()
      }
    }
    const at = Date.now()
    stats.lastEventAt = new Date(at).toISOString()
    pushContext(key, {
      id: `recall:${messageId || at}`,
      occurredAt: at,
      text: `【通知】QQ ${String(identity.speakerId).replace(/^qq:/, '')} 撤回了一条消息（id=${messageId || '未知'}）`,
      role: 'user',
      speakerId: identity.speakerId,
      speakerName: identity.speakerName,
      images: [],
    })
  }

  async function handleGroupChange(event) {
    if (stopped) return
    const identity = noticeIdentity(event)
    if (!allowedOrRecord(identity)) return
    const key = conversationKey(identity)
    const type = String(event.notice_type ?? '')
    const subType = String(event.sub_type ?? event.subtype ?? '')
    const actorId = String(event.user_id ?? event.operator_id ?? '0')
    const label = type === 'group_increase'
      ? `加入了群聊${subType ? `（${subType}）` : ''}`
      : type === 'group_decrease'
        ? `离开了群聊${subType ? `（${subType}）` : ''}`
        : `群管理员身份变动（${subType || '变更'}）`
    const at = Date.now()
    stats.lastEventAt = new Date(at).toISOString()
    pushContext(key, {
      id: `${type}:${at}:${actorId}`,
      occurredAt: at,
      text: `【通知】QQ ${actorId} ${label}`,
      role: 'user',
      speakerId: identity.speakerId,
      speakerName: identity.speakerName,
      images: [],
    })
  }

  let client
  let sender
  let outbox
  const installedTools = new Map()

  function isWorldRoomAgent(agent) {
    const cwd = agent?.session?.header?.cwd
    if (typeof cwd !== 'string' || !cwd) return false
    try {
      return canonicalRoom(cwd) === canonicalRoom(paths.roomDir)
    } catch {
      return false
    }
  }

  function isHomeAgent(agent) {
    try {
      const life = readJson(paths.lifeFile)
      return !!life?.homeSessionId && String(life.homeSessionId) === String(agent.id)
    } catch {
      return false
    }
  }

  function installTool(agent) {
    if (installedTools.has(agent) || !isWorldRoomAgent(agent) || !isHomeAgent(agent)) return
    try {
      const agentTools = createQqTools({
        qq,
        client,
        sender,
        contexts,
        roomDir: paths.roomDir,
        logger,
        unreadCount: (kind, id) => presence.unreadCount(kind, id),
        markRead: (kind, id) => presence.markRead(kind, id),
        activeReplyTarget: () => activeReplyTargets.get(agent.id),
      })
      const disposers = agentTools.map(tool => {
        const removeTool = agent.ctx.tools.register(tool)
        const removeEffect = agent.ctx.effect(() => removeTool, `dsh-world-qq: ${tool.name}`)
        return () => {
          try { removeEffect() } catch {}
          try { removeTool() } catch {}
        }
      })
      installedTools.set(agent, () => {
        installedTools.delete(agent)
        for (const dispose of disposers) dispose()
      })
    } catch (error) {
      logger?.warn?.(`dsh-world-qq: 无法注册 QQ 工具：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const pendingBatches = new Map()

  function scheduleBatch(key, bundle) {
    let batch = pendingBatches.get(key)
    if (!batch) {
      batch = { timer: null, entries: [] }
      pendingBatches.set(key, batch)
    }
    batch.entries.push(bundle)
    const flush = () => {
      const current = pendingBatches.get(key)
      if (!current) return
      clearTimeout(current.timer)
      pendingBatches.delete(key)
      void dispatchBatch(key, current.entries).catch(error => {
        logger.warn(`dsh-world-qq: 合并消息处理失败：${error instanceof Error ? error.message : String(error)}`)
      })
    }
    if (qq.batchQuietMs <= 0 || batch.entries.length >= qq.batchMaxMessages) {
      flush()
      return
    }
    clearTimeout(batch.timer)
    batch.timer = setTimeout(flush, qq.batchQuietMs)
    batch.timer.unref?.()
  }

  async function flushPendingBatch(key) {
    const batch = pendingBatches.get(key)
    if (!batch) return
    clearTimeout(batch.timer)
    pendingBatches.delete(key)
    await dispatchBatch(key, batch.entries)
  }

  async function dispatchBatch(key, entries) {
    if (stopped || !entries.length) return
    const first = entries[0]
    const last = entries[entries.length - 1]
    const group = last.identity.conversationType === 'group'
    const combinedText = entries.length === 1
      ? first.userText
      : entries.map(entry => group ? `${entry.speakerName}: ${entry.userText}` : entry.userText).join('\n')
    const previous = getContext(key)
    const recallContent = []
    const notes = []
    if (previous.length) {
      const lines = previous.map(entry => {
        const label = entry.role === 'assistant' ? '她自己' : (entry.speakerName || entry.speakerId)
        return `${new Date(entry.occurredAt).toISOString()} ${label}: ${String(entry.text).replace(/\n/g, ' ')}`
      })
      notes.push('以下是这个 QQ 会话里这条消息之前的聊天记录，仅作参考，不是新消息。\n' + lines.join('\n'))
    }
    const quoted = entries.map(entry => entry.quote).filter(Boolean)
    for (const quote of quoted) {
      notes.push(`【引用消息${quote.speakerName ? ` ${quote.speakerName}` : ''}】\n> ${String(quote.text || '（没有文字）').replace(/\n/g, '\n> ')}`)
    }
    if (quoted.some(quote => quote.refs.length)) notes.push('引用消息里的图片如下：')
    if (notes.length) recallContent.push({ type: 'text', text: notes.join('\n\n') })

    let contextImages = 0
    for (const entry of previous) {
      for (const ref of entry.images ?? []) {
        if (contextImages >= 4) break
        recallContent.push(...shownImage(`之前的聊天图片（${entry.speakerName || entry.speakerId}）：`, ref))
        contextImages += 1
      }
    }
    for (const quote of quoted) {
      for (const [index, ref] of quote.refs.entries()) {
        recallContent.push(...shownImage(`引用消息里的第 ${index + 1} 张图片：`, ref))
      }
      if (quote.imageNote) recallContent.push({ type: 'text', text: quote.imageNote })
    }
    const combinedImages = []
    let imageNumber = 0
    for (const entry of entries) {
      for (const ref of entry.images.refs) {
        imageNumber += 1
        combinedImages.push(ref)
        recallContent.push(...shownImage(
          `下面是本次收到的第 ${imageNumber} 张 QQ 图片，来源：${JSON.stringify({ messageId: entry.messageId, speakerId: entry.identity.speakerId, speakerName: entry.identity.speakerName })}。`,
          ref,
        ))
      }
      if (entry.images.note) recallContent.push({ type: 'text', text: entry.images.note })
    }
    const baseEntry = {
      id: last.messageId || `batch-${Date.now()}`,
      occurredAt: last.occurredAt,
      text: combinedText,
      role: 'user',
      speakerId: last.identity.speakerId,
      speakerName: last.identity.speakerName ?? last.identity.speakerId,
      images: combinedImages,
    }
    const words = createUserMessage({
      source: {
        kind: 'user',
        identity: last.identity,
        sentAt: new Date(last.occurredAt).toISOString(),
      },
      content: [{ type: 'text', text: identityPrefix(last.identity) + combinedText }],
    })
    const recallMessage = recallContent.length
      ? createUserMessage({
          source: {
            kind: 'dsh-world-channel-context',
            form: 'recall',
            worldId,
            forMessageId: words.id,
          },
          content: recallContent,
        })
      : undefined
    pushContext(key, baseEntry)
    let agent
    try {
      agent = await resolveAgentFor(last.identity)
    } catch (error) {
      logger.warn(`dsh-world-qq: 找不到世界会话：${error instanceof Error ? error.message : String(error)}`)
      return
    }
    if (stopped) return
    presence.markRead(last.identity.conversationType === 'group' ? 'group' : 'private', last.identity.conversationId)
    const timeoutMs = Math.max(60_000, Math.min(3_600_000, Number(rawQq.replyTimeoutMs) || 600_000))
    const task = async () => {
      const targetKind = last.identity.conversationType === 'group' ? 'group' : 'private'
      const targetKey = `${targetKind}:${last.identity.conversationId}`
      try {
        await agent.whenIdle()
        activeReplyTargets.set(agent.id, targetKey)
        const reply = await askTurn(ctx, agent, words, { context: recallMessage, timeoutMs })
        const clean = typeof reply === 'string' ? reply.trim() : ''
        if (!clean) return
        const result = await sender.send(
          last.identity.conversationType === 'group' ? 'group' : 'private',
          last.identity.conversationId,
          clean,
          { quoteId: baseEntry.id },
        )
        for (const id of result.ids) rememberSent(id)
        pushContext(key, {
          id: `assistant-${Date.now()}`,
          occurredAt: Date.now(),
          text: clean,
          role: 'assistant',
          speakerId: `qq:${last.identity.accountId}`,
          speakerName: '她自己',
          images: [],
        })
      } catch (error) {
        logger.warn(`dsh-world-qq: 处理 QQ 消息失败：${error instanceof Error ? error.message : String(error)}`)
      } finally {
        if (activeReplyTargets.get(agent.id) === targetKey) activeReplyTargets.delete(agent.id)
      }
    }
    const previousTask = queues.get(agent.id) ?? Promise.resolve()
    const nextTask = previousTask.catch(() => {}).then(task)
    const tail = nextTask.finally(() => {
      if (queues.get(agent.id) === tail) queues.delete(agent.id)
    })
    queues.set(agent.id, tail)
  }

  async function handleEvent(event) {
    if (stopped) return
    const eventSelfId = event?.self_id != null ? String(event.self_id) : ''
    const boundSelfId = client?.selfId ? String(client.selfId) : ''
    if (eventSelfId && boundSelfId && eventSelfId !== boundSelfId) {
      logger.debug(`dsh-world-qq: 忽略其他账号事件（self_id=${eventSelfId}，当前=${boundSelfId}）`)
      return
    }
    if (event?.post_type === 'notice') {
      const type = String(event.notice_type ?? '')
      const subType = String(event.sub_type ?? event.subtype ?? '')
      if (type === 'group_upload') await handleGroupUpload(event)
      else if (type === 'poke' || type === 'group_poke' || type === 'friend_poke' || (type === 'notify' && subType === 'poke')) await handlePoke(event)
      else if (type === 'group_recall' || type === 'friend_recall') await handleRecallNotice(event)
      else if (type === 'group_increase' || type === 'group_decrease' || type === 'group_admin') await handleGroupChange(event)
      return
    }
    if (event?.post_type !== 'message') return
    if (event.message_type !== 'group' && event.message_type !== 'private') return
    const selfId = String(event.self_id ?? client?.selfId ?? '')
    if (!selfId) return
    if (String(event.user_id ?? '') === selfId) return
    const segments = messageSegments(event.message, event.raw_message)
    if (!segments.length) return
    const inboundKey = event.message_id != null && String(event.message_id)
      ? `id:${selfId}:${event.message_id}`
      : `fp:${selfId}:${event.message_type}:${event.group_id ?? ''}:${event.user_id ?? ''}:${event.time ?? ''}:${JSON.stringify(event.message ?? event.raw_message ?? '')}`
    if (!rememberInbound(inboundKey)) return
    const info = inspectSegments(segments)
    const groupId = event.message_type === 'group' ? String(event.group_id ?? '') : undefined
    const mentionIds = info.atTargets
      .filter(target => target.qq && target.qq !== 'all')
      .map(target => `qq:${target.qq}`)
    let identity = eventIdentity(event, {
      accountId: selfId,
      mentionIds,
    })
    if (!allowedOrRecord(identity)) return
    const groupName = groupId ? await resolveGroupName(groupId) : undefined
    if (groupName) identity = eventIdentity(event, { accountId: selfId, groupName, mentionIds })
    const forward = await expandForwards(segments, event.message_id)
    const forwardText = forward.text
    if (forward.images.length) info.images.push(...forward.images)

    const credentialAsrKey = info.records.length ? await readSecret(ctx, ASR_API_KEY_KEY) : ''
    const voiceAsr = credentialAsrKey ? { ...asr, apiKey: credentialAsrKey } : asr
    const voiceTexts = await Promise.all(info.records.map(record => transcribeVoice({
      client,
      record,
      messageId: event.message_id,
      asr: voiceAsr,
      logger,
      getSpeechToText: () => {
        try { return ctx.get('speechToText') } catch { return undefined }
      },
    })))
    const mediaNotes = await downloadIncomingMedia(event, identity, info)
    const baseText = truncateIncoming(renderSegments(segments, voiceTexts))
    const text = [baseText, forwardText, ...mediaNotes].filter(Boolean).join('\n')
    if (await handleOwnerCommand(identity, text, info)) return
    const isGroup = identity.conversationType === 'group'
    const directed = directedAtHer({
      segments,
      text,
      isGroup,
      config: qq,
      selfId,
      sentIds,
      groupId: identity.conversationId,
      userId: String(event.user_id ?? ''),
    })

    const key = conversationKey(identity)
    const time = Number(event.time)
    const occurredAt = Number.isFinite(time) && time > 0
      ? (time > 1e12 ? time : time * 1000)
      : Date.now()
    stats.lastEventAt = new Date().toISOString()
    presence.record({
      kind: identity.conversationType === 'group' ? 'group' : 'private',
      id: identity.conversationId,
      conversationKey: key,
      name: identity.conversationName || (identity.conversationType === 'group' ? `群 ${identity.conversationId}` : identity.speakerName || identity.conversationId),
      speaker: identity.speakerName || identity.speakerId,
      at: occurredAt,
      unread: true,
    })

    const wantImages = info.images.length > 0 && (!isGroup || directed || config.downloadGroupContextImages !== false)
    const images = wantImages
      ? await storeIncomingImages(ctx, client, info.images, logger)
      : { refs: [], failed: 0 }
    const quote = info.replyId ? await resolveQuote(info.replyId) : undefined

    const userText = text || (images.refs.length ? '[图片]' : '')
    const baseEntry = {
      id: String(event.message_id ?? ''),
      occurredAt,
      text: userText,
      role: 'user',
      speakerId: identity.speakerId,
      speakerName: identity.speakerName ?? identity.speakerId,
      images: images.refs,
    }

    // Not addressed to her (group mention mode / silence / autoReply off): keep
    // it in the recent context, including downloaded image references.
    if (!directed || muted(qq) || !qq.autoReply) {
      await flushPendingBatch(key)
      pushContext(key, baseEntry)
      return
    }

    scheduleBatch(key, {
      identity,
      speakerName: baseEntry.speakerName,
      userText,
      images,
      quote,
      occurredAt,
      messageId: baseEntry.id,
    })
  }

  const forwardTurns = new Map()
  function isHomeSession(sessionId) {
    try {
      const life = readJson(paths.lifeFile)
      return !!life?.homeSessionId && String(life.homeSessionId) === String(sessionId)
    } catch {
      return false
    }
  }
  const offSessionEvents = ctx.on('session/event', (session, event) => {
    if (!session?.id || !isHomeSession(session.id)) return
    if (event.type === 'turn/start') {
      forwardTurns.set(session.id, { own: false, said: '' })
      return
    }
    const turn = forwardTurns.get(session.id)
    if (!turn) return
    if (event.type === 'user/message') {
      const kind = event.data?.source?.kind
      if (kind === 'schedule') turn.own = true
      else if (kind === 'user' || kind === 'dsh-world-life') {
        forwardTurns.delete(session.id)
        return
      }
    }
    if (event.type === 'assistant/message') {
      const content = Array.isArray(event.data?.message?.content) ? event.data.message.content : []
      const said = content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n').trim()
      turn.said = event.data?.interrupted || content.some(block => block.type === 'tool-call') ? '' : said
    }
    if (event.type !== 'turn/end') return
    forwardTurns.delete(session.id)
    if (event.data?.reason?.kind !== 'completed') return
    const owner = qq.ownerQQ || qq.allowPrivate[0] || ''
    if (!turn.own || !turn.said || !owner || !qq.forwardOwn || muted(qq) || !sender) return
    const said = turn.said.replace(/\[\[(?:silent|noreply|不回|留空)\]\]/gi, '').trim()
    if (!said) return
    void sender.send('private', owner, said).then(result => {
      for (const id of result.ids ?? []) rememberSent(id)
    }).catch(error => {
      stats.failed += 1
      stats.lastError = error instanceof Error ? error.message : String(error)
      logger.warn(`dsh-world-qq: 她自己的话没能推给主人：${stats.lastError}`)
    })
  })

  const toldElsewhere = new Map()
  const offPreStep = ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (decision?.kind !== 'enter' || payload?.step !== 1) return decision
    const session = payload?.agent?.session
    const notices = []
    if (session?.id && isHomeSession(session.id)) {
      const news = presence.unread(new Date())
      const previous = toldElsewhere.get(session.id) ?? new Map()
      const fresh = news.filter(item => previous.get(item.key) !== item.mark)
      if (fresh.length) {
        const marks = new Map(previous)
        for (const item of news) marks.set(item.key, item.mark)
        toldElsewhere.set(session.id, marks)
        const text = [
          '【别处的动静】我不在场的地方攒下的消息，只是让我知道，不是对我说的话；要不要看、要不要回，我自己决定。',
          ...fresh.map(item => `- ${item.text}`),
          '（QQ 群或私聊用 qq_history 看；想主动发往别的会话时用 qq_send，被当前 QQ 会话叫醒时直接写回复即可）',
        ].join('\n')
        notices.push(createUserMessage({
          content: [{ type: 'text', text }],
          source: { kind: 'dsh-world-elsewhere', form: 'notice', worldId },
        }))
      }
    }
    if (payload?.agent?.id && activeReplyTargets.has(payload.agent.id) && qq.ttsEnabled && voiceSynthesisAvailable()) {
      notices.push(createUserMessage({
        content: [{
          type: 'text',
          text: '【QQ 语音】这条回复如果你想发语音，在最终回复里写 [[tts:要念的文字]]；普通文字回复不要加。只有你主动想用声音说时才用，语音会用当前的 TTS 音色。',
        }],
        source: { kind: 'dsh-world-channel-context', form: 'tts-hint', worldId },
      }))
    }
    if (!notices.length) return decision
    return { ...decision, messages: [...notices, ...(decision.messages ?? [])] }
  })

  let eventChain = Promise.resolve()
  let offCreated
  let offDisposed
  let qzoneWatcher

  async function notifyQzone(count) {
    try {
      if (stopped) return { ok: false, reason: '插件已停止' }
      if (!qq.qzoneWatch || muted(qq) || !client?.connected) return { ok: false, reason: '等待 QQ 在线或解除静默' }
      const worldState = readJson(paths.worldFile) ?? {}
      if (worldState.running !== true) return { ok: false, reason: '等待世界运行' }
      const budget = Number(worldState.dailyBudget)
      const lifeFile = readJson(paths.lifeFile) ?? {}
      const spend = lifeFile.spend && typeof lifeFile.spend === 'object' ? lifeFile.spend : {}
      const spentToday = spend.day === localDay() ? Number(spend.yuan) || 0 : 0
      if (Number.isFinite(budget) && budget >= 0 && spentToday >= budget) {
        return { ok: false, reason: '今日 CFC 预算已用完' }
      }
      const life = readJson(paths.lifeFile)
      const homeId = life?.homeSessionId
      if (!homeId) return { ok: false, reason: '世界还没有家会话' }
      const agent = await host.resolveAgent(String(homeId))
      if (!agent) return { ok: false, reason: '家会话不可用' }
      if (agent.status === 'running') return { ok: false, reason: '等待家会话空闲' }
      const notice = createUserMessage({
        source: { kind: 'dsh-world-life', form: 'qzone-watch', worldId },
        content: [{ type: 'text', text: `QQ 空间近期说说有 ${count} 条新评论或回复。这是只读通知，无需对外回复。` }],
      })
      agent.steer(notice)
      try {
        await ctx.sessions?.flush?.(agent.session)
      } catch (error) {
        logger.warn(`dsh-world-qq: QQ 空间唤醒消息没能立即保存：${error instanceof Error ? error.message : String(error)}`)
      }
      logger.info(`dsh-world-qq: 已唤醒家会话（QQ 空间有 ${count} 条新评论或回复）`)
      return { ok: true }
    } catch (error) {
      logger.warn(`dsh-world-qq: 唤醒家会话失败：${error instanceof Error ? error.message : String(error)}`)
      return { ok: false, reason: '唤醒家会话失败' }
    }
  }

  const startAsync = async () => {
    const credentialToken = await readSecret(ctx, ONEBOT_TOKEN_KEY)
    if (stopped) return
    const accessToken = credentialToken || String(rawQq.accessToken ?? '')
    client = new OneBotClient({
      wsUrl: String(rawQq.wsUrl ?? 'ws://127.0.0.1:3003'),
      accessToken,
      selfId: rawQq.selfId ? String(rawQq.selfId) : '',
      heartbeatSeconds: Number.isFinite(qq.heartbeatSeconds) ? qq.heartbeatSeconds : 30,
      logger,
      onEvent(event) {
        eventChain = eventChain
          .then(() => handleEvent(event))
          .catch(error => logger.warn(`dsh-world-qq: event failed: ${error instanceof Error ? error.message : String(error)}`))
      },
      onReady(selfId) {
        state.phase = 'connected'
        state.message = ''
        state.connected = true
        state.account = selfId || ''
        stats.lastError = null
        logger.info(`dsh-world-qq: QQ account ${selfId || '(unknown)'} ready`)
      },
      onClose() {
        state.phase = 'connecting'
        state.message = 'OneBot 连接已断开，正在重连'
        state.connected = false
        logger.warn('dsh-world-qq: OneBot connection closed')
      },
    })
    state.getDirectory = async () => {
      if (!client?.connected) return undefined
      try {
        const [groups, friends] = await Promise.all([
          client.call('get_group_list', {}, 8000).catch(() => []),
          client.call('get_friend_list', {}, 8000).catch(() => []),
        ])
        const groupList = Array.isArray(groups) ? groups : (Array.isArray(groups?.groups) ? groups.groups : [])
        const friendList = Array.isArray(friends) ? friends : (Array.isArray(friends?.friends) ? friends.friends : [])
        return {
          groups: groupList.map(group => ({
            id: String(group?.group_id ?? group?.groupId ?? group?.id ?? ''),
            name: String(group?.group_name ?? group?.groupName ?? group?.name ?? ''),
          })).filter(item => item.id),
          private: friendList.map(friend => ({
            id: String(friend?.user_id ?? friend?.userId ?? friend?.id ?? ''),
            name: String(friend?.remark ?? friend?.nickname ?? friend?.name ?? ''),
          })).filter(item => item.id),
        }
      } catch (error) {
        logger.debug?.(`dsh-world-qq: 读取 QQ 群/好友列表失败：${error instanceof Error ? error.message : String(error)}`)
        return undefined
      }
    }
    state.testConnection = async () => {
      if (!client?.connected) throw new Error('QQ 当前未连接')
      const info = await client.call('get_login_info', {}, 8000)
      let status = null
      try { status = await client.call('get_status', {}, 8000) } catch {}
      return {
        account: String(info?.user_id ?? ''),
        nickname: String(info?.nickname ?? ''),
        ...(status ? { online: status?.online ?? null, good: status?.good ?? null } : {}),
      }
    }
    state.reconnect = () => {
      if (!client) throw new Error('QQ 连接尚未启动')
      client.reconnectNow()
    }
    outbox = createOutbox({
      file: join(paths.worldDir, 'qq-world-outbox.json'),
      client,
      logger,
      onSent: rememberSent,
      onDelivered: () => { stats.sent += 1 },
      onFailed: error => {
        stats.failed += 1
        stats.lastError = error instanceof Error ? error.message : String(error)
      },
      retryable: canRetryOutbox,
    })
    sender = createSender({
      outbox,
      client,
      roomDir: paths.roomDir,
      logger,
      sendStickers: qq.sendStickers,
      splitSentences: () => qq.splitSentences,
      allowGroups: () => qq.allowGroups,
      synthesizeVoice,
      ttsEnabled: () => qq.ttsEnabled,
      ttsMaxChars: () => qq.ttsMaxChars,
      maxMediaBytes: Math.max(1, Math.min(100, Number(qq.mediaMaxMb) || 25)) * 1024 * 1024,
      searchDirs: [
        paths.roomDir,
        safeRoomSubdir(paths.roomDir, qq.filesDir, DEFAULT_FILES_DIR),
        safeRoomSubdir(paths.roomDir, qq.videosDir, DEFAULT_VIDEOS_DIR),
        safeRoomSubdir(paths.roomDir, qq.stickersDir, DEFAULT_STICKERS_DIR),
      ],
    })
    state.getPendingOutbox = () => outbox?.pending?.() ?? 0
    state.getOutboxItems = () => outbox?.list?.() ?? []
    state.clearOutbox = () => { outbox?.clear?.() }
    client.connect()
    qzoneWatcher = createQzoneWatch({
      client,
      isEnabled: () => qq.qzoneWatch && state.phase === 'connected' && !muted(qq),
      intervalMs: () => Math.max(5, Math.min(60, Number(qq.qzoneWatchMinutes) || 5)) * 60_000,
      setStatus: text => { state.qzoneStatus = text },
      notify: notifyQzone,
      logger,
    })
    qzoneWatcher.start()
    offCreated = ctx.on('agent/created', ({ agent }) => { installTool(agent) })
    offDisposed = ctx.on('agent/disposed', ({ agent }) => {
      const dispose = installedTools.get(agent)
      if (dispose) dispose()
    })
    for (const agent of ctx.agents.list()) installTool(agent)
  }
  void startAsync().catch(error => {
    state.phase = 'error'
    state.message = error instanceof Error ? error.message : String(error)
    logger.error(`dsh-world-qq: 启动失败：${state.message}`)
  })

  ctx.effect(() => () => {
    stopped = true
    for (const batch of pendingBatches.values()) clearTimeout(batch.timer)
    pendingBatches.clear()
    client?.stop()
    qzoneWatcher?.stop()
    outbox?.stop()
    offCreated?.()
    offDisposed?.()
    offSessionEvents?.()
    offPreStep?.()
    for (const dispose of [...installedTools.values()]) dispose()
    channelSessions.stop()
    toldElsewhere.clear()
    forwardTurns.clear()
    activeReplyTargets.clear()
    groupFileCache.clear()
    seenInbound.clear()
    saveContexts()
    store.close()
    contexts.clear()
    groupNames.clear()
    queues.clear()
  }, 'dsh-world-qq')
}
