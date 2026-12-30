/**
 * 按机器人账号隔离的 QQ 表情库。
 *
 * 收到表情时自动收进库（同一个账号内按内容去重），可以改名、删除；发消息时
 * `[[sticker:名称]]` 会先查这里，再退回 OneBot 收藏表情。库以普通图片文件
 * 保存在世界目录下，随时可以备份或手工整理。
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { readJsonFile, writeJsonFile } from './jsonfile.js'
import { insideRoom } from './incoming.js'

const EXTENSIONS = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
}

function normalizeItem(value) {
  if (!value || typeof value !== 'object') return undefined
  const file = String(value.file ?? '').trim()
  if (!file) return undefined
  return {
    id: String(value.id ?? ''),
    label: String(value.label ?? '').slice(0, 60),
    file,
    ...(value.emojiId ? { emojiId: String(value.emojiId) } : {}),
    ...(value.summary ? { summary: String(value.summary).slice(0, 60) } : {}),
    ...(value.hash ? { hash: String(value.hash) } : {}),
    at: Number.isFinite(Number(value.at)) ? Number(value.at) : Date.now(),
    ...(value.from ? { from: String(value.from) } : {}),
    ...(Number.isFinite(Number(value.size)) ? { size: Number(value.size) } : {}),
  }
}

export function createStickerLibrary({ dir, file, maxItems = 500, maxBytes = 5 * 1024 * 1024, logger }) {
  const itemLimit = () => {
    const value = typeof maxItems === 'function' ? maxItems() : maxItems
    return Number.isFinite(Number(value)) && Number(value) >= 1 ? Number(value) : 500
  }
  const loaded = readJsonFile(file, {})
  const accounts = new Map()
  const source = loaded && typeof loaded.accounts === 'object' && loaded.accounts ? loaded.accounts : {}
  for (const [account, list] of Object.entries(source)) {
    if (!Array.isArray(list)) continue
    const items = list.map(normalizeItem).filter(Boolean)
    if (items.length) accounts.set(String(account), items)
  }

  function accountId(value) {
    const id = String(value ?? '').trim()
    return id || 'default'
  }

  function save() {
    try {
      writeJsonFile(file, {
        version: 1,
        updatedAt: new Date().toISOString(),
        accounts: Object.fromEntries(accounts),
      })
    } catch (error) {
      logger?.warn?.(`dsh-world-qq: 保存表情库失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  function itemsOf(account) {
    return accounts.get(accountId(account)) ?? []
  }

  function labelOf(item) {
    return item.label || item.summary || item.emojiId || item.id
  }

  function findIn(account, wanted) {
    const raw = String(wanted ?? '').trim()
    if (!raw) return undefined
    const items = itemsOf(account)
    const byId = items.find(item => item.id === raw || item.hash === raw || item.emojiId === raw)
    if (byId) return byId
    const lower = raw.toLowerCase()
    const exact = items.find(item => labelOf(item).toLowerCase() === lower)
    if (exact) return exact
    const fuzzy = items.find(item => labelOf(item).toLowerCase().includes(lower))
    if (fuzzy) return fuzzy
    if (/^\d{1,3}$/.test(raw)) return items[Number(raw) - 1]
    return undefined
  }

  return {
    dir,
    file,
    collect({ account, data, mediaType, name, emojiId, summary, from }) {
      const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data ?? [])
      if (!bytes.length) throw new Error('表情内容为空')
      if (bytes.length > maxBytes) throw new Error('表情超过大小限制')
      const extension = EXTENSIONS[mediaType] ?? '.png'
      const hash = createHash('sha1').update(bytes).digest('hex')
      const owner = accountId(account)
      const items = [...itemsOf(owner)]
      const existing = items.find(item => item.hash === hash)
      if (existing) {
        if (name && (!existing.label || existing.label === existing.summary || existing.label === existing.id)) {
          existing.label = String(name).slice(0, 60)
          accounts.set(owner, items)
          save()
        }
        return { item: existing, duplicate: true }
      }
      const targetDir = resolve(dir, owner)
      mkdirSync(targetDir, { recursive: true })
      const target = join(targetDir, `${hash}${extension}`)
      if (!existsSync(target)) writeFileSync(target, bytes)
      const item = {
        id: hash.slice(0, 12),
        label: String(name || summary || emojiId || '').slice(0, 60),
        file: target,
        ...(emojiId ? { emojiId: String(emojiId) } : {}),
        ...(summary ? { summary: String(summary).slice(0, 60) } : {}),
        hash,
        at: Date.now(),
        ...(from ? { from: String(from) } : {}),
        size: bytes.length,
      }
      items.push(item)
      const limit = itemLimit()
      const trimmed = items.length > limit ? items.slice(items.length - limit) : items
      accounts.set(owner, trimmed)
      save()
      return { item, duplicate: false }
    },
    list({ account, search, limit = 50, offset = 0 } = {}) {
      const wanted = String(search ?? '').trim().toLowerCase()
      const items = itemsOf(account).filter(item => {
        if (!wanted) return true
        return `${labelOf(item)} ${item.summary ?? ''} ${item.emojiId ?? ''}`.toLowerCase().includes(wanted)
      })
      const page = items.slice(offset, offset + Math.max(1, Math.min(200, limit)))
      return {
        total: items.length,
        items: page.map(item => ({
          id: item.id,
          label: labelOf(item),
          file: item.file,
          ...(item.emojiId ? { emojiId: item.emojiId } : {}),
          ...(item.summary ? { summary: item.summary } : {}),
          at: new Date(item.at).toISOString(),
          ...(item.from ? { from: item.from } : {}),
        })),
      }
    },
    get({ account, wanted }) {
      return findIn(account, wanted)
    },
    annotate({ account, wanted, label }) {
      const owner = accountId(account)
      const items = [...itemsOf(owner)]
      const item = findIn(owner, wanted)
      if (!item) throw new Error(`表情库里没有「${wanted}」`)
      const text = String(label ?? '').trim()
      if (!text) throw new Error('新名称不能为空')
      const index = items.findIndex(row => row.id === item.id)
      if (index < 0) throw new Error(`表情库里没有「${wanted}」`)
      items[index] = { ...items[index], label: text.slice(0, 60) }
      accounts.set(owner, items)
      save()
      return items[index]
    },
    remove({ account, wanted }) {
      const owner = accountId(account)
      const items = [...itemsOf(owner)]
      const item = findIn(owner, wanted)
      if (!item) throw new Error(`表情库里没有「${wanted}」`)
      const next = items.filter(row => row.id !== item.id)
      accounts.set(owner, next)
      save()
      if (item.file && insideRoom(dir, item.file) && existsSync(item.file)) {
        try { rmSync(item.file) } catch (error) {
          logger?.warn?.(`dsh-world-qq: 删除表情文件失败：${error instanceof Error ? error.message : String(error)}`)
        }
      }
      return item
    },
    accounts() {
      return [...accounts.entries()].map(([account, items]) => ({ account, count: items.length }))
    },
    /** 发送 `[[sticker:名称]]` 时查询本地库；命中返回文件路径。 */
    resolve({ account, wanted }) {
      const item = findIn(account, wanted)
      if (!item) return undefined
      if (!existsSync(item.file)) return undefined
      return { file: item.file, label: labelOf(item) }
    },
    read(account, wanted) {
      const item = findIn(account, wanted)
      if (!item) return undefined
      try {
        return { item, data: readFileSync(item.file), extension: extname(item.file) || '.png' }
      } catch {
        return undefined
      }
    },
  }
}
