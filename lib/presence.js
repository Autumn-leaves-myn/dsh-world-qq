/** Ephemeral unread counters per QQ conversation, for qq_chats/history and status. */
const clean = (value) => [...String(value ?? '').replace(/[\r\n\u0000-\u001f「」]/g, ' ')].slice(0, 40).join('')

function ago(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds} 秒前`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  return `${Math.round(hours / 24)} 天前`
}

export function createPresence() {
  const rows = new Map()
  const keyOf = (kind, id) => `${kind}:${id}`
  const unreadCount = (row) => row.received - row.read
  let mark = 0

  function record(entry) {
    const key = keyOf(entry.kind, entry.id)
    const previous = rows.get(key)
    const sameChat = !entry.conversationKey || !previous?.conversationKey || entry.conversationKey === previous.conversationKey
    const last = {
      name: clean(entry.name || entry.id),
      speaker: clean(entry.speaker || '某人'),
      at: entry.at ?? Date.now(),
      self: entry.self === true,
    }
    const row = sameChat && previous ? previous : { kind: entry.kind, id: String(entry.id), last, received: 0, read: 0 }
    row.last = last
    row.conversationKey = entry.conversationKey ?? row.conversationKey
    if (entry.unread) {
      row.received += 1
      row.lastMissed = { speaker: last.speaker, at: last.at, mark: ++mark }
    }
    rows.set(key, row)
  }

  return {
    clear() { rows.clear() },
    record,
    markRead(kind, id, info) {
      if (info) record({ kind, id, ...info })
      const row = rows.get(keyOf(kind, id))
      if (row) row.read = row.received
    },
    acknowledge(kind, id) {
      const key = keyOf(kind, id)
      const row = rows.get(key)
      const through = row?.received ?? 0
      return () => { if (row && rows.get(key) === row) row.read = Math.max(row.read, through) }
    },
    unreadCount(kind, id) {
      const row = rows.get(keyOf(kind, id))
      return row ? unreadCount(row) : 0
    },
    totalUnread() {
      return [...rows.values()].reduce((total, row) => total + unreadCount(row), 0)
    },
    rows() {
      return [...rows.values()].map(row => ({
        kind: row.kind,
        id: row.id,
        unread: unreadCount(row),
        last: { ...row.last },
        ...(row.lastMissed ? { lastMissed: { ...row.lastMissed } } : {}),
      }))
    },
    unread(now, currentKey) {
      return [...rows.values()]
        .flatMap(row => {
          const last = row.lastMissed
          const count = unreadCount(row)
          if (!last || !count || (currentKey && currentKey === row.conversationKey)) return []
          return [{
            at: last.at,
            key: `qq:${row.kind}:${row.id}`,
            mark: `${count}:${last.mark}`,
            text: `${row.kind === 'group' ? 'QQ 群' : 'QQ 私聊'}「${row.last.name}」${count > 99 ? '99+' : count} 条我还没看到，最后是${last.speaker}（${ago(now - last.at)}）`,
          }]
        })
        .sort((a, b) => b.at - a.at)
    },
  }
}
