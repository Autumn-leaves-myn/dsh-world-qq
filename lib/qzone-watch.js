/** Poll recent Qzone comments for the logged-in QQ account and notify the home session. */
function idOf(value) {
  if (typeof value === 'string' && value.length && value.length <= 128) return value
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value)
  throw new Error('QQ 空间缺少标识')
}

function rowsOf(value, limit) {
  if (!Array.isArray(value)) throw new Error('QQ 空间缺少列表')
  return value.slice(0, limit).filter(item => item && typeof item === 'object' && !Array.isArray(item))
}

async function snapshot(client) {
  const account = idOf((await client.call('get_login_info', {}, 10000))?.user_id)
  const list = await client.call('get_qzone_msg_list', { pos: 0, num: 3 }, 20000)
  const keys = new Set()
  for (const post of rowsOf(list?.msglist, 3)) {
    const tid = idOf(post.tid)
    const commentCount = Number.isSafeInteger(post.comment_num) ? post.comment_num : 0
    const tail = commentCount > 20 ? commentCount - 20 : 0
    for (const pos of tail > 0 ? [0, tail] : [0]) {
      const detail = await client.call('get_qzone_msg_detail', { tid, pos, num: 20 }, 20000)
      for (const comment of rowsOf(detail?.comments, 20)) {
        const parent = idOf(comment.comment_id)
        const commenter = idOf(comment.uin)
        if (commenter !== account) keys.add(JSON.stringify([tid, parent, commenter, idOf(comment.time)]))
        for (const reply of rowsOf(comment.replies ?? [], 10)) {
          const replier = idOf(reply.uin)
          if (replier !== account) keys.add(JSON.stringify([tid, parent, idOf(reply.comment_id), replier, idOf(reply.time)]))
        }
      }
    }
  }
  return { account, keys }
}

export function createQzoneWatch({ client, isEnabled, intervalMs, getStatus, setStatus, notify, logger, initialDelayMs = 5000 }) {
  let timer = null
  let stopped = false
  let running = false
  let account = ''
  let seen = new Set()
  let pending = 0
  let status = '未开启'

  function set(text) {
    status = text
    setStatus?.(text)
  }

  function schedule(delay) {
    if (stopped) return
    clearTimeout(timer)
    timer = setTimeout(() => { void check() }, delay)
    timer.unref?.()
  }

  async function check() {
    if (stopped || running) return
    running = true
    try {
      if (!isEnabled() || !client?.connected) {
        set(!isEnabled() ? '未开启' : '等待 QQ 上线或解除静默')
        schedule(30000)
        return
      }
      const data = await snapshot(client)
      if (stopped) return
      if (account !== data.account) {
        account = data.account
        seen = new Set(data.keys)
        pending = 0
        set('已建立基线，等待新评论')
      } else {
        for (const key of data.keys) {
          if (!seen.has(key)) pending += 1
          seen.delete(key)
          seen.add(key)
        }
        if (seen.size > 2048) seen = new Set([...seen].slice(-2048))
        set('正在监听')
      }
      if (pending > 0) {
        const count = pending
        pending = 0
        try {
          const result = await notify(count)
          const accepted = result === true || (result && typeof result === 'object' && result.ok === true)
          const reason = result && typeof result === 'object' && result.reason
          set(accepted ? `已通知家会话（${count} 条新评论或回复）` : (reason || '有新评论，等待家会话空闲'))
          if (!accepted) pending = count
        } catch (error) {
          pending = count
          set('通知家会话失败，等待下次重试')
          logger?.warn?.(`dsh-world-qq: QQ 空间通知失败：${error instanceof Error ? error.message : String(error)}`)
        }
      }
      schedule(intervalMs())
    } catch (error) {
      set(`检查失败：${error instanceof Error ? error.message : String(error)}`)
      logger?.warn?.(`dsh-world-qq: QQ 空间评论检查失败：${error instanceof Error ? error.message : String(error)}`)
      schedule(Math.min(60 * 60_000, Math.max(30_000, intervalMs())))
    } finally {
      running = false
    }
  }

  return {
    start() {
      stopped = false
      set(isEnabled() ? '等待首次检查' : '未开启')
      schedule(initialDelayMs)
    },
    restart() {
      account = ''
      seen = new Set()
      pending = 0
      schedule(initialDelayMs)
    },
    status: () => status,
    stop() {
      stopped = true
      clearTimeout(timer)
      timer = null
    },
  }
}
