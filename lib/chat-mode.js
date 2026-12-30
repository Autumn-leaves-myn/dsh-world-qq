/**
 * 每个 QQ 会话的接话模式与临时静默。
 *
 * 模式只影响「要不要把这条消息送进世界会话」，不改世界自己的会话状态：
 *   silent  只看不回（消息仍进近期上下文与聊天日志）
 *   quiet   只在被叫到时回
 *   normal  按群聊触发规则（默认）
 *   chatty  被叫到时回，另外按冷却时间主动插话
 *   active  每句都接
 * 临时静默写成「模式 + 截止时间」，到点自动恢复。
 */
import { readJsonFile, writeJsonFile } from './jsonfile.js'

export const CHAT_MODES = ['silent', 'quiet', 'normal', 'chatty', 'active']

export const MODE_LABELS = {
  silent: '只看不回',
  quiet: '只回被叫到',
  normal: '跟随默认',
  chatty: '偶尔插话',
  active: '每句都接',
}

export function parseMode(raw) {
  const text = String(raw ?? '').trim().toLowerCase()
  if (!text) return undefined
  if (CHAT_MODES.includes(text)) return text
  if (/^(静默|暂停|闭嘴|silent)$/.test(text)) return 'silent'
  if (/^(安静|仅被叫|只回被叫)/.test(text)) return 'quiet'
  if (/^(默认|正常|normal)/.test(text)) return 'normal'
  if (/^(活跃|插话|chatty)/.test(text)) return 'chatty'
  if (/^(全部|每句|active)/.test(text)) return 'active'
  return undefined
}

function chatKey(kind, id) {
  return `${kind === 'group' ? 'group' : 'private'}:${String(id)}`
}

export function createChatModes({ file, defaultMode = 'normal', logger }) {
  const loaded = readJsonFile(file, {})
  const rows = new Map()
  const source = loaded && typeof loaded.chats === 'object' && loaded.chats ? loaded.chats : {}
  for (const [key, value] of Object.entries(source)) {
    if (!value || typeof value !== 'object') continue
    const mode = parseMode(value.mode)
    if (!mode) continue
    rows.set(key, {
      mode,
      until: Number.isFinite(Number(value.until)) ? Number(value.until) : 0,
      ...(typeof value.by === 'string' && value.by ? { by: value.by } : {}),
      ...(Number.isFinite(Number(value.at)) ? { at: Number(value.at) } : {}),
    })
  }

  function save() {
    try {
      writeJsonFile(file, {
        version: 1,
        updatedAt: new Date().toISOString(),
        chats: Object.fromEntries(rows),
      })
    } catch (error) {
      logger?.warn?.(`dsh-world-qq: 保存会话模式失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  function current(key, now) {
    const row = rows.get(key)
    if (!row) return undefined
    if (row.until && row.until <= now) {
      rows.delete(key)
      save()
      return undefined
    }
    return row
  }

  return {
    /** 当前生效模式；未设置时为 defaultMode。 */
    modeOf(kind, id, now = Date.now()) {
      const row = current(chatKey(kind, id), now)
      return row ? row.mode : defaultMode
    },
    detail(kind, id, now = Date.now()) {
      const row = current(chatKey(kind, id), now)
      if (!row) return { mode: defaultMode, source: 'default', until: 0 }
      return {
        mode: row.mode,
        source: row.until ? 'temporary' : 'explicit',
        until: row.until,
        ...(row.by ? { by: row.by } : {}),
      }
    },
    set(kind, id, mode, options = {}) {
      const parsed = parseMode(mode)
      if (!parsed) throw new Error(`未知的接话模式：${mode}`)
      const minutes = Math.max(0, Math.min(10080, Number(options.minutes) || 0))
      const key = chatKey(kind, id)
      if (parsed === defaultMode && !minutes) {
        rows.delete(key)
        save()
        return { mode: defaultMode, until: 0 }
      }
      const row = {
        mode: parsed,
        until: minutes > 0 ? Date.now() + minutes * 60_000 : 0,
        at: Date.now(),
        ...(options.by ? { by: String(options.by) } : {}),
      }
      rows.set(key, row)
      save()
      return row
    },
    clear(kind, id) {
      const existed = rows.delete(chatKey(kind, id))
      if (existed) save()
      return existed
    },
    list(now = Date.now()) {
      const out = []
      for (const [key, row] of [...rows.entries()]) {
        if (row.until && row.until <= now) {
          rows.delete(key)
          continue
        }
        const [kind, id] = key.split(':')
        out.push({
          kind,
          id,
          mode: row.mode,
          label: MODE_LABELS[row.mode] ?? row.mode,
          ...(row.until ? { until: new Date(row.until).toISOString(), minutesLeft: Math.ceil((row.until - now) / 60_000) } : {}),
          ...(row.by ? { by: row.by } : {}),
        })
      }
      return out
    },
  }
}

/**
 * `chatty` 模式下的插话闸门：被叫到的消息永远处理；没被叫到时按概率和冷却
 * 时间决定是否接话，避免在群里抢话。
 */
export function createChattyGate({ chance = 0.2, cooldownMs = 10 * 60_000, random = Math.random } = {}) {
  const last = new Map()
  const read = (source, fallback) => {
    const value = typeof source === 'function' ? source() : source
    const number = Number(value)
    return Number.isFinite(number) ? number : fallback
  }
  return {
    allow(key, now = Date.now()) {
      const previous = last.get(key) ?? 0
      if (now - previous < Math.max(1, read(cooldownMs, 10 * 60_000))) return false
      if (random() > Math.max(0, Math.min(1, read(chance, 0.2)))) return false
      last.set(key, now)
      return true
    },
    clear() {
      last.clear()
    },
  }
}
