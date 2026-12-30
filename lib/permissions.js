/**
 * QQ 1–5 级权限。
 *
 * 等级越高能力越大：5 主人、4 管理员、3 可信用户、2 受限能力（生图等）、
 * 1 白名单用户。等级按 QQ 号保存，和机器人账号无关；没有显式等级时，
 * 主人 QQ 视为 5 级，其余白名单成员视为 1 级。
 */
import { readJsonFile, writeJsonFile } from './jsonfile.js'

export const LEVEL_MAX = 5
export const LEVEL_MIN = 1
export const LEVEL_NAMES = {
  1: '白名单用户',
  2: '受限能力',
  3: '可信用户',
  4: '管理员',
  5: '主人',
}
const LEVEL_LABELS = ['一级', '二级', '三级', '四级', '五级']

const NUMBER_WORDS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 }
const NAME_TO_LEVEL = {
  白名单: 1, 普通: 1, 用户: 1,
  受限: 2, 二级能力: 2,
  可信: 3, 信任: 3,
  管理员: 4, 管理: 4,
  主人: 5, 所有者: 5, 最高: 5,
}

export function clampLevel(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return undefined
  return Math.max(LEVEL_MIN, Math.min(LEVEL_MAX, Math.trunc(number)))
}

export function levelText(level) {
  const value = clampLevel(level)
  if (!value) return '无等级'
  return `${LEVEL_LABELS[value - 1]}${LEVEL_NAMES[value]}`
}

/** Parse "4"、"四级"、"管理员"、"主人" 之类的输入；无法识别时返回 undefined。 */
export function parseLevel(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return undefined
  // 单个数字或「四级」才算等级；QQ 号里的数字不能误判成等级。
  if (/^\d$/.test(text)) return NUMBER_WORDS[text]
  const graded = /([一二三四五1-5])\s*[级档等]/.exec(text)
  if (graded) return NUMBER_WORDS[graded[1]]
  const bare = /^[一二三四五]$/.exec(text)
  if (bare) return NUMBER_WORDS[text]
  for (const [keyword, level] of Object.entries(NAME_TO_LEVEL)) {
    if (text.includes(keyword)) return level
  }
  return undefined
}

function normalizeEntry(value) {
  if (Number.isFinite(Number(value))) {
    const level = clampLevel(value)
    return level ? { level } : undefined
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const level = clampLevel(value.level)
  if (!level) return undefined
  return {
    level,
    ...(typeof value.note === 'string' && value.note.trim() ? { note: value.note.trim().slice(0, 60) } : {}),
    ...(typeof value.by === 'string' && value.by.trim() ? { by: value.by.trim() } : {}),
    ...(typeof value.at === 'string' && value.at ? { at: value.at } : {}),
  }
}

export function createPermissions({ file, ownerQQ = '', logger }) {
  const loaded = readJsonFile(file, {})
  const levels = new Map()
  const rawLevels = loaded && typeof loaded.levels === 'object' && loaded.levels ? loaded.levels : {}
  for (const [userId, value] of Object.entries(rawLevels)) {
    const entry = normalizeEntry(value)
    if (entry && userId) levels.set(String(userId), entry)
  }
  const owner = String(ownerQQ ?? '').trim()

  function save() {
    try {
      writeJsonFile(file, {
        version: 1,
        updatedAt: new Date().toISOString(),
        levels: Object.fromEntries(levels),
      })
    } catch (error) {
      logger?.warn?.(`dsh-world-qq: 保存权限失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  function levelOf(userId) {
    const id = String(userId ?? '').trim().replace(/^qq:/, '')
    if (!id) return 1
    const entry = levels.get(id)
    if (entry) return entry.level
    return owner && id === owner ? LEVEL_MAX : LEVEL_MIN
  }

  return {
    levelOf,
    levelText(userId) {
      return levelText(levelOf(userId))
    },
    can(userId, need) {
      const required = clampLevel(need) ?? LEVEL_MIN
      return levelOf(userId) >= required
    },
    owner() {
      return owner
    },
    /** 显式写下的等级；主人 QQ 没有显式记录时不出现在列表里。 */
    list() {
      return [...levels.entries()]
        .map(([userId, entry]) => ({
          userId,
          level: entry.level,
          label: levelText(entry.level),
          isOwner: entry.level === LEVEL_MAX,
          ...(entry.note ? { note: entry.note } : {}),
          ...(entry.by ? { by: entry.by } : {}),
          ...(entry.at ? { at: entry.at } : {}),
        }))
        .sort((a, b) => b.level - a.level || a.userId.localeCompare(b.userId))
    },
    get(userId) {
      const id = String(userId ?? '').trim().replace(/^qq:/, '')
      const entry = levels.get(id)
      return {
        userId: id,
        level: levelOf(id),
        label: levelText(levelOf(id)),
        explicit: Boolean(entry),
      }
    },
    set(userId, level, options = {}) {
      const id = String(userId ?? '').trim().replace(/^qq:/, '')
      if (!/^\d{4,20}$/.test(id)) throw new Error('QQ 号必须是 4 到 20 位数字')
      const value = Number(level)
      if (!Number.isInteger(value) || value < LEVEL_MIN || value > LEVEL_MAX) throw new Error('等级只能是 1 到 5')
      levels.set(id, {
        level: value,
        ...(options.note ? { note: String(options.note).slice(0, 60) } : {}),
        ...(options.by ? { by: String(options.by) } : {}),
        at: new Date().toISOString(),
      })
      save()
      return levels.get(id)
    },
    remove(userId) {
      const id = String(userId ?? '').trim().replace(/^qq:/, '')
      const existed = levels.delete(id)
      if (existed) save()
      return existed
    },
  }
}
