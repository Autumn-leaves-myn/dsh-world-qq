/** Persistent outbound QQ queue with retry; one item is one OneBot message. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { deliverSegments } from './deliver.js'

const RETRY_DELAYS = [3000, 5000, 15000, 30000, 60000]

function validItem(item) {
  return item && typeof item === 'object'
    && (item.kind === 'group' || item.kind === 'private')
    && typeof item.targetId === 'string' && item.targetId
    && Array.isArray(item.segments) && item.segments.length > 0
}

export function createOutbox({ file, client, logger, onSent, onDelivered, onFailed, onDropped, retryable = () => true, retryMs = 3000, maxItems = 100 }) {
  let items = []
  let stopped = false
  let timer = null
  let chain = Promise.resolve()
  let nextSeq = 1

  if (file && existsSync(file)) {
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      if (Array.isArray(parsed)) {
        items = parsed.filter(validItem).map((item, index) => ({
          ...item,
          seq: Number.isSafeInteger(item.seq) ? item.seq : index + 1,
          attempts: Number.isSafeInteger(item.attempts) ? item.attempts : 0,
          nextAttemptAt: Number.isFinite(item.nextAttemptAt) ? item.nextAttemptAt : 0,
          createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
        }))
        nextSeq = Math.max(0, ...items.map(item => item.seq)) + 1
      }
    } catch (error) {
      logger?.warn?.(`dsh-world-qq: 读取发送队列失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  function save() {
    if (!file) return
    try {
      mkdirSync(dirname(file), { recursive: true })
      const temporary = `${file}.${process.pid}.tmp`
      writeFileSync(temporary, JSON.stringify(items, null, 2))
      renameSync(temporary, file)
    } catch (error) {
      logger?.warn?.(`dsh-world-qq: 保存发送队列失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  async function deliver(item) {
    const messageId = await deliverSegments(client, item.kind, item.targetId, item.segments)
    if (messageId) onSent?.(messageId)
    return messageId || 'sent'
  }

  async function flushOnce() {
    if (stopped || !items.length) return
    if (!client || client.connected === false) return
    const now = Date.now()
    const blocked = new Set()
    const ordered = [...items].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
    for (const item of ordered) {
      if (!items.includes(item)) continue
      const target = `${item.kind}:${item.targetId}`
      if (blocked.has(target)) continue
      if ((item.nextAttemptAt ?? 0) > now) {
        blocked.add(target)
        continue
      }
      try {
        item.messageId = await deliver(item)
        const index = items.indexOf(item)
        if (index >= 0) items.splice(index, 1)
        save()
        onDelivered?.(item.messageId)
      } catch (error) {
        item.attempts = (item.attempts ?? 0) + 1
        item.lastError = error instanceof Error ? error.message : String(error)
        if (!retryable(error)) {
          const index = items.indexOf(item)
          if (index >= 0) items.splice(index, 1)
          item.dropped = true
          save()
          onFailed?.(error)
          onDropped?.(item, error)
          logger?.warn?.(`dsh-world-qq: QQ 发送未自动重试（可能已送达或接口明确失败）：${item.lastError}`)
          continue
        }
        item.nextAttemptAt = Date.now() + RETRY_DELAYS[Math.min(item.attempts - 1, RETRY_DELAYS.length - 1)]
        blocked.add(target)
        save()
        onFailed?.(error)
        logger?.warn?.(`dsh-world-qq: QQ 发送失败，已进入重试队列（第 ${item.attempts} 次）：${item.lastError}`)
      }
    }
  }

  function runFlush() {
    const next = chain.then(flushOnce, flushOnce)
    chain = next.catch(() => {})
    return next
  }

  function schedule() {
    if (stopped || timer) return
    timer = setInterval(() => { void runFlush().catch(() => {}) }, retryMs)
    timer.unref?.()
  }

  async function sendBatch(kind, targetId, segmentsList) {
    const now = Date.now()
    const batch = segmentsList
      .filter(segments => Array.isArray(segments) && segments.length > 0)
      .map(segments => ({
        id: randomUUID(),
        seq: nextSeq++,
        kind,
        targetId: String(targetId),
        segments,
        createdAt: now,
        attempts: 0,
        nextAttemptAt: 0,
      }))
    if (!batch.length) return { sent: 0, ids: [], queued: 0 }
    items.push(...batch)
    if (items.length > maxItems) {
      const ordered = [...items].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
      const overflow = items.length - maxItems
      const dropped = ordered.slice(0, overflow)
      for (const item of dropped) {
        item.dropped = true
        item.lastError = '发送队列超过上限，被丢弃'
        onDropped?.(item, new Error('发送队列超过上限，被丢弃'))
      }
      items = ordered.slice(overflow)
      logger?.warn?.(`dsh-world-qq: 发送队列超过上限，丢弃最旧的 ${dropped.length} 条待发消息`)
    }
    save()
    schedule()
    await runFlush()
    const sentItems = batch.filter(item => !items.includes(item) && !item.dropped)
    const ids = sentItems.filter(item => item.messageId && item.messageId !== 'sent').map(item => item.messageId)
    const queued = batch.filter(item => items.includes(item)).length
    const dropped = batch.filter(item => item.dropped).length
    return { sent: sentItems.length, ids, queued, ...(dropped ? { dropped } : {}) }
  }

  schedule()
  if (items.length) void runFlush().catch(() => {})

  return {
    sendBatch,
    flush: () => runFlush(),
    pending: () => items.length,
    list: () => [...items].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)).map(item => {
      const text = item.segments
        .flatMap(segment => segment.type === 'text'
          ? [String(segment.data?.text ?? '')]
          : segment.type === 'file_upload'
            ? [`[文件 ${String(segment.data?.name ?? '')}]`]
            : segment.type === 'sticker'
              ? ['[收藏表情]']
              : [`[${segment.type}]`])
        .join('')
      return {
        id: item.id,
        kind: item.kind,
        targetId: item.targetId,
        preview: text.slice(0, 160),
        attempts: item.attempts ?? 0,
        createdAt: item.createdAt,
        nextAttemptAt: item.nextAttemptAt,
        ...(item.lastError ? { lastError: item.lastError } : {}),
      }
    }),
    clear() {
      items = []
      save()
      return items.length
    },
    stop() {
      stopped = true
      if (timer) {
        clearInterval(timer)
        timer = null
      }
    },
  }
}
