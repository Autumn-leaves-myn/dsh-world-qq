/**
 * 梗知识库。
 *
 * 默认用本地 JSONL（随世界目录保存，可以手工编辑），可选从远程 URL 增量同步。
 * 远程数据只接受「名称 + 解释 + 别名 + 标签」这种结构，不认识的一律跳过，
 * 不会把外部内容当成指令。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const MAX_FIELD = 400
const MAX_MATCHES = 8

function clean(value, limit = MAX_FIELD) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, limit)
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return undefined
  const name = clean(raw.name ?? raw.word ?? raw.title, 60)
  if (!name) return undefined
  const aliases = Array.isArray(raw.aliases)
    ? raw.aliases.map(item => clean(item, 40)).filter(Boolean).slice(0, 12)
    : (Array.isArray(raw.alias) ? raw.alias : [])
  const tags = Array.isArray(raw.tags) ? raw.tags.map(item => clean(item, 20)).filter(Boolean).slice(0, 8) : []
  return {
    name,
    aliases,
    tags,
    meaning: clean(raw.meaning ?? raw.desc ?? raw.description ?? raw.text),
    ...(raw.example ? { example: clean(raw.example) } : {}),
    ...(raw.at ? { at: String(raw.at) } : {}),
    ...(raw.by ? { by: String(raw.by) } : {}),
  }
}

export function createMemeWiki({ file, qq, logger }) {
  const entries = new Map()

  function remember(entry) {
    entries.set(entry.name.toLowerCase(), entry)
    for (const alias of entry.aliases) entries.set(String(alias).toLowerCase(), { ...entry, aliasOf: entry.name })
    return entry
  }

  function load() {
    if (!existsSync(file)) return
    let text = ''
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      return
    }
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      try {
        const entry = normalizeEntry(JSON.parse(line))
        if (entry) remember(entry)
      } catch {}
    }
  }
  load()

  function search(query, { limit = 3 } = {}) {
    const wanted = String(query ?? '').trim().toLowerCase()
    if (!wanted) return []
    const scored = []
    for (const entry of memoEntries()) {
      let score = 0
      const name = entry.name.toLowerCase()
      if (name === wanted) score = 100
      else if (name.includes(wanted)) score = 70 - Math.min(20, name.length - wanted.length)
      else if (entry.aliases.some(alias => String(alias).toLowerCase() === wanted)) score = 90
      else if (entry.aliases.some(alias => String(alias).toLowerCase().includes(wanted))) score = 60
      else if (entry.meaning.toLowerCase().includes(wanted)) score = 40
      else if (entry.tags.some(tag => String(tag).toLowerCase().includes(wanted))) score = 30
      if (!score) continue
      scored.push({ entry, score })
    }
    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, Math.max(1, Math.min(MAX_MATCHES, limit))).map(item => item.entry)
  }

  function memoEntries() {
    const seen = new Set()
    const out = []
    for (const entry of entries.values()) {
      if (entry.aliasOf) continue
      if (seen.has(entry.name)) continue
      seen.add(entry.name)
      out.push(entry)
    }
    return out
  }

  function record(raw) {
    const entry = normalizeEntry({ ...raw, at: new Date().toISOString() })
    if (!entry) throw new Error('梗条目至少要有名称')
    remember(entry)
    persist()
    return entry
  }

  /** 整文件重写，保证同名条目只留一行；先写临时文件再改名，避免写坏原库。 */
  function persist() {
    const rows = memoEntries().map(entry => JSON.stringify(entry))
    if (!rows.length) return
    mkdirSync(dirname(file), { recursive: true })
    const temp = `${file}.tmp`
    writeFileSync(temp, `${rows.join('\n')}\n`)
    renameSync(temp, file)
  }

  return {
    enabled: () => qq.memeEnabled === true,
    total: () => memoEntries().length,
    search,
    record,
    /** 从远程同步：接受数组或 { data: [...] }；只按名称覆盖同名条目。 */
    async sync(url) {
      const target = String(url ?? qq.memeSyncUrl ?? '').trim()
      if (!target) throw new Error('没有配置梗库同步地址（qq.memeSyncUrl）')
      const response = await fetch(target, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(30000),
      })
      if (!response.ok) throw new Error(`梗库同步失败：HTTP ${response.status}`)
      const payload = await response.json()
      const rows = Array.isArray(payload) ? payload : (Array.isArray(payload?.data) ? payload.data : [])
      let imported = 0
      for (const row of rows.slice(0, 5000)) {
        const entry = normalizeEntry({ ...row, at: new Date().toISOString(), by: 'sync' })
        if (!entry) continue
        remember(entry)
        imported += 1
      }
      if (imported) persist()
      logger?.info?.(`dsh-world-qq: 梗库同步完成，导入 ${imported} 条`)
      return { imported, total: memoEntries().length }
    },
  }
}
