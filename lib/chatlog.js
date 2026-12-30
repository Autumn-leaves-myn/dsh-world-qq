/**
 * 持久化的 QQ 聊天日志。
 *
 * 插件原本的近期上下文只存在内存与 `qq-world-contexts.json`，重启后无法按时间
 * 或关键词回溯。这里把每条收发消息追加到 JSONL，供 `chat_history` 与
 * `search_chatlog` 使用；文件超过上限时轮转一份 `.1`。
 */
import { appendJsonl, readJsonlTail } from './jsonfile.js'

const MAX_TEXT = 4000

function normalizeRow(row) {
  if (!row || typeof row !== 'object') return undefined
  const kind = row.kind === 'group' ? 'group' : 'private'
  const id = String(row.id ?? '').trim()
  const text = String(row.text ?? '').slice(0, MAX_TEXT)
  if (!id || !text) return undefined
  return {
    at: Number.isFinite(Number(row.at)) ? Number(row.at) : Date.now(),
    kind,
    id,
    role: row.role === 'assistant' ? 'assistant' : 'user',
    ...(row.speakerId ? { speakerId: String(row.speakerId) } : {}),
    ...(row.speakerName ? { speakerName: String(row.speakerName).slice(0, 60) } : {}),
    ...(row.messageId ? { messageId: String(row.messageId) } : {}),
    ...(row.account ? { account: String(row.account) } : {}),
    text,
  }
}

export function createChatLog({ file, maxBytes = 8 * 1024 * 1024, logger }) {
  const byteLimit = () => {
    const value = typeof maxBytes === 'function' ? maxBytes() : maxBytes
    return Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 8 * 1024 * 1024
  }

  function append(row) {
    const normalized = normalizeRow(row)
    if (!normalized) return false
    try {
      appendJsonl(file, normalized, { maxBytes: byteLimit() })
      return true
    } catch (error) {
      logger?.warn?.(`dsh-world-qq: 写入聊天日志失败：${error instanceof Error ? error.message : String(error)}`)
      return false
    }
  }

  /** 某个会话最近的记录，最新的在最后；`before` 是上一页返回的游标（毫秒时间戳）。 */
  function recent({ kind, id, limit = 20, before } = {}) {
    const rows = readJsonlTail(file, { maxRows: 4000 })
      .map(normalizeRow)
      .filter(row => row && row.kind === kind && row.id === String(id))
    const filtered = Number.isFinite(before) ? rows.filter(row => row.at < before) : rows
    const page = filtered.slice(-Math.max(1, Math.min(200, limit)))
    const nextBefore = filtered.length > page.length && page.length ? page[0].at : undefined
    return { messages: page, ...(nextBefore ? { nextBefore } : {}) }
  }

  /**
   * 关键词搜索。`query` 按空白拆词并要求全部命中（不区分大小写）；
   * from/to 是毫秒时间戳，左闭右开。
   */
  function search({ query = '', kind, id, from, to, limit = 20, order = 'desc' } = {}) {
    const words = String(query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean)
    const rows = readJsonlTail(file, { maxRows: 6000 }).map(normalizeRow).filter(Boolean)
    const hit = rows.filter(row => {
      if (kind && row.kind !== kind) return false
      if (id && row.id !== String(id)) return false
      if (Number.isFinite(from) && row.at < from) return false
      if (Number.isFinite(to) && row.at >= to) return false
      if (!words.length) return true
      const haystack = `${row.speakerName ?? ''} ${row.speakerId ?? ''} ${row.text}`.toLowerCase()
      return words.every(word => haystack.includes(word))
    })
    const sorted = order === 'asc' ? hit : [...hit].reverse()
    const page = sorted.slice(0, Math.max(1, Math.min(100, limit)))
    return { total: hit.length, messages: page }
  }

  return { append, recent, search, file }
}
