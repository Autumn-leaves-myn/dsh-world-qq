/**
 * 聊天内管理指令。
 *
 * 主人（5 级）与管理员（4 级）可以直接在 QQ 里改白名单、黑名单、接话模式和
 * 临时静默，并给其他人授权，不用回到控制台。改动写进
 * `qq-world-settings.json` 或权限文件，重启后仍然有效。
 *
 * 指令面向「当前会话」；要操作别的群或私聊时用带号码的 /wl、/bl 形式。
 */
import { levelText, parseLevel } from './permissions.js'
import { CHAT_MODES, MODE_LABELS, parseMode } from './chat-mode.js'

const ADMIN_LEVEL = 4

const LIST_ACTIONS = {
  add: true, 加: true, 添加: true, 加入: true,
  del: false, remove: false, 删: false, 删除: false, 移出: false, 移除: false,
}

function digitsOf(value) {
  return String(value ?? '').replace(/\D+/g, '')
}

function stripAddress(text, selfId) {
  let out = String(text ?? '').trim()
  out = out.replace(/^@\S+\s*/u, '')
  if (selfId) out = out.replace(new RegExp(`@${selfId}\\s*`, 'g'), ' ')
  return out.trim()
}

function commandOf(text) {
  const match = /^[/／]([a-zA-Z_]+)\s*([\s\S]*)$/.exec(String(text ?? '').trim())
  if (!match) return undefined
  return { name: match[1].toLowerCase(), rest: match[2].trim() }
}

function listText(list) {
  return list?.length ? list.join('、') : '（空）'
}

export function createCommands(deps) {
  const {
    qq, saveHot, permissions, chatModes, sender, presence, paths, readJson,
    selfId, stickerLibrary, state, worldId, pendingOutbox, getSpeechToText, logger,
    songLibrary, memeWiki,
  } = deps

  function levelOf(userId) {
    return permissions ? permissions.levelOf(userId) : 1
  }

  async function replyTo(identity, text) {
    if (!sender) return
    try {
      await sender.send(
        identity.conversationType === 'group' ? 'group' : 'private',
        identity.conversationId,
        text,
      )
      presence?.markRead?.(
        identity.conversationType === 'group' ? 'group' : 'private',
        identity.conversationId,
      )
    } catch (error) {
      logger?.warn?.(`dsh-world-qq: 管理指令回复失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  /** 返回 true 表示这次有改动。 */
  function applyList(listName, id, add) {
    const current = Array.isArray(qq[listName]) ? qq[listName].map(String) : []
    const has = current.includes(id)
    if (has === add) return false
    const next = add ? [...current, id] : current.filter(item => item !== id)
    qq[listName] = next
    saveHot?.({ [listName]: next })
    return true
  }

  function kindLabel(kind) {
    return kind === 'group' ? '群' : 'QQ'
  }

  async function whitelist(identity, add, targetId) {
    const kind = identity.conversationType
    const id = targetId || String(identity.conversationId)
    if (!/^\d{4,20}$/.test(id)) return replyTo(identity, `${kindLabel(kind)}号必须是 4 到 20 位数字。`)
    const listName = kind === 'group' ? 'allowGroups' : 'allowPrivate'
    const changed = applyList(listName, id, add)
    if (!changed) {
      return replyTo(identity, add ? `已经在白名单里了：${id}` : `不在白名单里：${id}`)
    }
    if (add) {
      // 一条会话不该同时出现在黑名单里。
      const blockName = kind === 'group' ? 'blockGroups' : 'blockPrivate'
      if ((qq[blockName] ?? []).includes(id)) applyList(blockName, id, false)
    }
    return replyTo(identity, add
      ? `已把${kindLabel(kind)} ${id} 加入白名单。`
      : `已把${kindLabel(kind)} ${id} 移出白名单。`)
  }

  async function blacklist(identity, add, targetId) {
    const kind = identity.conversationType
    const id = targetId || String(identity.conversationId)
    if (!/^\d{4,20}$/.test(id)) return replyTo(identity, `${kindLabel(kind)}号必须是 4 到 20 位数字。`)
    const listName = kind === 'group' ? 'blockGroups' : 'blockPrivate'
    const changed = applyList(listName, id, add)
    if (!changed) {
      return replyTo(identity, add ? `已经在黑名单里了：${id}` : `不在黑名单里：${id}`)
    }
    if (add) {
      const allowName = kind === 'group' ? 'allowGroups' : 'allowPrivate'
      if ((qq[allowName] ?? []).includes(id)) applyList(allowName, id, false)
    }
    return replyTo(identity, add
      ? `已把${kindLabel(kind)} ${id} 加入黑名单（黑名单优先于白名单）。`
      : `已把${kindLabel(kind)} ${id} 移出黑名单。`)
  }

  /** 解析 /wl add 123 这类显式形式；没有动作词时返回 undefined。 */
  function parseListCommand(rest) {
    const words = String(rest ?? '').split(/\s+/).filter(Boolean)
    if (!words.length) return undefined
    const action = LIST_ACTIONS[words[0].toLowerCase()]
    if (action === undefined) return undefined
    const id = digitsOf(words.slice(1).join(' '))
    return { add: action, id }
  }

  async function mode(identity, rest) {
    const words = String(rest ?? '').split(/\s+/).filter(Boolean)
    if (!words.length) {
      const detail = chatModes.detail(identity.conversationType, identity.conversationId)
      const source = detail.source === 'default' ? '跟随默认' : detail.source === 'temporary' ? '临时' : '单独设置'
      const until = detail.until ? `，到 ${new Date(detail.until).toLocaleString('zh-CN')} 恢复` : ''
      return replyTo(identity, `当前模式：${MODE_LABELS[detail.mode] ?? detail.mode}（${source}${until}）\n可选：${CHAT_MODES.map(item => `${item}（${MODE_LABELS[item]}）`).join('、')}`)
    }
    const parsed = parseMode(words[0])
    if (!parsed) return replyTo(identity, `不认识的模式：${words[0]}。可选 ${CHAT_MODES.join('、')}`)
    const minutes = Number(digitsOf(words[1] ?? '')) || 0
    if (minutes > 10080) return replyTo(identity, '临时模式最长 7 天（10080 分钟）。')
    const row = chatModes.set(identity.conversationType, identity.conversationId, parsed, { minutes, by: deps.actorId })
    return replyTo(identity, `已把这个会话设为「${MODE_LABELS[parsed]}」${row.until ? `，${minutes} 分钟后恢复` : ''}。`)
  }

  async function mute(identity, rest, release) {
    if (release) {
      chatModes.clear(identity.conversationType, identity.conversationId)
      return replyTo(identity, '已解除临时静默，恢复默认接话规则。')
    }
    const minutes = Math.max(1, Math.min(10080, Number(digitsOf(rest)) || 30))
    chatModes.set(identity.conversationType, identity.conversationId, 'silent', { minutes, by: deps.actorId })
    return replyTo(identity, `已静默 ${minutes} 分钟：这段时间只看不回，到点自动恢复。`)
  }

  function targetFrom(info, rest, selfId) {
    const fromAt = (info?.atTargets ?? [])
      .map(item => digitsOf(item.qq))
      .find(id => id && id !== String(selfId ?? ''))
    if (fromAt) return fromAt
    return digitsOf(rest)
  }

  async function authority(identity, actor, info, rest, selfId) {
    const words = String(rest ?? '').split(/\s+/).filter(Boolean)
    const action = (words[0] ?? '').toLowerCase()
    if (!action || action === 'list') {
      const rows = permissions.list()
      if (!rows.length) return replyTo(identity, '还没有单独设置过等级；主人 QQ 默认 5 级，白名单成员默认 1 级。')
      return replyTo(identity, ['权限列表：', ...rows.map(row => `${row.userId} ${levelText(row.level)}`), '（主人默认 5 级，不在此列出）'].join('\n'))
    }
    if (['del', 'remove', '删', '删除', '清除'].includes(action)) {
      const targetId = targetFrom(info, words.slice(1).join(' '), selfId)
      if (!targetId) return replyTo(identity, '要清除谁的等级？请给 QQ 号或 @ 对方。')
      const existed = permissions.remove(targetId)
      return replyTo(identity, existed ? `已清除 QQ ${targetId} 的单独等级。` : `QQ ${targetId} 没有单独设置过等级。`)
    }
    const level = parseLevel(words.find(word => parseLevel(word)) ?? words[words.length - 1])
    if (!level) return replyTo(identity, '等级要写成 1–5 或「二级」「管理员」「主人」。')
    const targetId = targetFrom(info, words.filter(word => !parseLevel(word)).join(' '), selfId)
    if (!targetId) return replyTo(identity, '要授权给谁？请给 QQ 号或 @ 对方。')
    if (level >= actor) return replyTo(identity, `只能授予比自己低的等级（你当前是 ${levelText(actor)}）。`)
    try {
      permissions.set(targetId, level, { by: deps.actorId })
    } catch (error) {
      return replyTo(identity, error instanceof Error ? error.message : String(error))
    }
    return replyTo(identity, `已把 QQ ${targetId} 设为 ${levelText(level)}。`)
  }

  async function stickers(identity, rest) {
    if (!stickerLibrary) return replyTo(identity, '表情库没有启用。')
    const words = String(rest ?? '').split(/\s+/).filter(Boolean)
    const action = (words[0] ?? 'list').toLowerCase()
    const account = String(state?.account || 'default')
    if (['del', 'delete', '删', '删除'].includes(action)) {
      const wanted = words.slice(1).join(' ')
      if (!wanted) return replyTo(identity, '要删哪个表情？给名称或序号。')
      try {
        const removed = stickerLibrary.remove({ account, wanted })
        return replyTo(identity, `已删除表情「${removed.label || removed.id}」。`)
      } catch (error) {
        return replyTo(identity, error instanceof Error ? error.message : String(error))
      }
    }
    const list = stickerLibrary.list({ account, search: words.slice(1).join(' '), limit: 20 })
    if (!list.total) return replyTo(identity, '这个账号的表情库还是空的：收到表情后会自动收进来。')
    return replyTo(identity, [
      `表情库（共 ${list.total} 个，显示 ${list.items.length} 个）：`,
      ...list.items.map((item, index) => `${index + 1}. ${item.label || item.id}`),
      '回复里写 [[sticker:名称]] 就会发出去。',
    ].join('\n'))
  }

  async function sing(identity, rest) {
    if (!songLibrary?.enabled()) return replyTo(identity, '点歌没有启用：打开 songEnabled 后再试。')
    const name = String(rest ?? '').trim()
    if (!name) {
      const page = songLibrary.list({ limit: 15 })
      if (!page.total) return replyTo(identity, '曲库还是空的：把 mp3/wav/flac 放进房间的点歌目录就能点。')
      return replyTo(identity, [
        `曲库（共 ${page.total} 首，显示 ${page.songs.length} 首）：`,
        ...page.songs.map(song => `${song.index}. ${song.name}`),
        '点歌：/sing 歌名 或 /sing 序号',
      ].join('\n'))
    }
    const song = songLibrary.resolve(name)
    if (!song) return replyTo(identity, `曲库里没有「${name}」。`)
    await sender.send(identity.conversationType === 'group' ? 'group' : 'private', identity.conversationId, `[[voice:${song.file}]]`)
    presence?.markRead?.(identity.conversationType === 'group' ? 'group' : 'private', identity.conversationId)
  }

  async function meme(identity, rest) {
    if (!memeWiki?.enabled()) return replyTo(identity, '梗库没有启用：打开 memeEnabled 后再试。')
    const query = String(rest ?? '').trim()
    if (!query) return replyTo(identity, '用法：/meme 关键词；也可以 /meme 数量 关键词。')
    const limitMatch = /^(\d{1,2})\s+([\s\S]+)$/.exec(query)
    const limit = limitMatch ? Math.max(1, Math.min(5, Number(limitMatch[1]))) : 3
    const wanted = limitMatch ? limitMatch[2] : query
    const found = memeWiki.search(wanted, { limit })
    if (!found.length) return replyTo(identity, `梗库里没有「${wanted}」。`)
    return replyTo(identity, [
      ...found.map(entry => `${entry.name}${entry.aliases?.length ? `（${entry.aliases.join('、')}）` : ''}：${entry.meaning}`),
      ...(found.some(entry => entry.example) ? [`例子：${found.find(entry => entry.example).example}`] : []),
    ].join('\n'))
  }

  async function statusText(identity) {
    const worldState = paths ? (readJson?.(paths.worldFile) ?? {}) : {}
    let providerText = '不可用'
    try {
      const speech = getSpeechToText?.()
      if (speech?.snapshot) {
        const snapshot = speech.snapshot()
        providerText = (snapshot?.providers ?? [])
          .map(item => `${item.id}${item.preparation?.phase ? `(${item.preparation.phase})` : ''}`)
          .join('、') || '已就绪'
      }
    } catch {}
    const mode = chatModes.modeOf(identity.conversationType, identity.conversationId)
    return [
      `世界 QQ 状态：${state?.phase ?? 'unknown'}`,
      `账号：${state?.account || '未知'}（${state?.connected ? '已连接' : '未连接'}）`,
      `待发队列：${pendingOutbox?.() ?? 0}`,
      `世界：${worldId || '未知'}`,
      `世界原生 QQ：${worldState.qqEnabled === true ? '开启' : '关闭'}`,
      `本地语音识别：${providerText}`,
      `白名单：群 ${listText(qq.allowGroups)}；私聊 ${listText(qq.allowPrivate)}`,
      `黑名单：群 ${listText(qq.blockGroups)}；私聊 ${listText(qq.blockPrivate)}`,
      `本会话模式：${MODE_LABELS[mode] ?? mode}`,
    ].join('\n')
  }

  const helpText = [
    '可用指令：',
    '/ping · /whoami · /help（1 级及以上）',
    '/sing [歌名或序号] 点歌（不填则列曲库） · /meme 关键词 查梗',
    '/status（4 级及以上）运行状态',
    '/mode [silent|quiet|normal|chatty|active] [分钟] 会话接话模式',
    '/mute [分钟] · /unmute 临时静默与恢复',
    '/wl add|del <群号或QQ号> · /bl add|del <群号或QQ号> 白名单/黑名单',
    '/auth <QQ号> <等级> · /auth list · /auth del <QQ号> 权限（5 级可授 4 级）',
    '/sticker [list|del 名称] 表情库',
    '也可以直接说「将此群添加至白名单」「把 @某人 设为二级」。',
  ].join('\n')

  return async function handleCommand(identity, text, info) {
    const raw = String(text ?? '').trim()
    if (!raw) return false
    const actorId = digitsOf(identity.speakerId)
    deps.actorId = actorId
    const actor = levelOf(actorId)
    const sid = typeof selfId === 'function' ? String(selfId() ?? '') : String(selfId ?? '')
    const clean = stripAddress(raw, sid)
    const command = commandOf(clean)
    const atMe = (info?.atTargets ?? []).some(item => String(item.qq) === sid)

    if (command) {
      const { name, rest } = command
      if (name === 'ping') {
        await replyTo(identity, 'pong')
        return true
      }
      if (name === 'whoami') {
        await replyTo(identity, `你是 QQ ${actorId}，${levelText(actor)}。`)
        return true
      }
      if (name === 'help') {
        await replyTo(identity, helpText)
        return true
      }
      if (name === 'sing') {
        await sing(identity, rest)
        return true
      }
      if (name === 'meme') {
        await meme(identity, rest)
        return true
      }
      if (actor < ADMIN_LEVEL) return false
      if (name === 'status') {
        await replyTo(identity, await statusText(identity))
        return true
      }
      if (['wl', 'whitelist', '白名单'].includes(name)) {
        const parsed = parseListCommand(rest)
        if (!parsed) {
          await replyTo(identity, '用法：/wl add|del <群号或QQ号>；群里不发号码就作用于当前群。')
          return true
        }
        await whitelist(identity, parsed.add, parsed.id || undefined)
        return true
      }
      if (['bl', 'blacklist', '黑名单'].includes(name)) {
        const parsed = parseListCommand(rest)
        if (!parsed) {
          await replyTo(identity, '用法：/bl add|del <群号或QQ号>；群里不发号码就作用于当前群。')
          return true
        }
        await blacklist(identity, parsed.add, parsed.id || undefined)
        return true
      }
      if (name === 'mode') {
        await mode(identity, rest)
        return true
      }
      if (name === 'mute') {
        await mute(identity, rest, false)
        return true
      }
      if (name === 'unmute') {
        await mute(identity, rest, true)
        return true
      }
      if (['auth', 'authority', '授权'].includes(name)) {
        await authority(identity, actor, info, rest, sid)
        return true
      }
      if (['sticker', 'stickers', '表情'].includes(name)) {
        await stickers(identity, rest)
        return true
      }
      return false
    }

    // 群里的口头指令必须 @ 到机器人才处理，避免误触发。
    if (identity.conversationType === 'group' && !atMe) return false
    if (actor < ADMIN_LEVEL) return false
    if (/白名单/.test(clean)) {
      await whitelist(identity, /添加|加入|加进|拉进|加/.test(clean) && !/移出|移除|删除|退出|不要/.test(clean))
      return true
    }
    if (/黑名单/.test(clean)) {
      await blacklist(identity, /添加|加入|加进|拉进|加/.test(clean) && !/移出|移除|删除|退出|解除/.test(clean))
      return true
    }
    if (/解除静默|恢复说话|可以说话了/.test(clean)) {
      await mute(identity, clean, true)
      return true
    }
    if (/静默|别说话|暂停说话/.test(clean)) {
      await mute(identity, clean, false)
      return true
    }
    if (/(设定|设为|设置|授权|给)/.test(clean) && /一级|二级|三级|四级|五级|管理员|主人|等级/.test(clean)) {
      await authority(identity, actor, info, clean, sid)
      return true
    }
    return false
  }
}
