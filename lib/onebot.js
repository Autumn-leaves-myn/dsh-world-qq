/** Small OneBot v11 WebSocket client with reconnect and request correlation. */
import WebSocket from 'ws'

const RECONNECT_DELAYS = [3000, 5000, 10000, 20000, 40000, 60000]

export class OneBotClient {
  constructor(options) {
    this.wsUrl = options.wsUrl
    this.accessToken = options.accessToken ?? ''
    this.logger = options.logger
    this.onEvent = options.onEvent
    this.onReady = options.onReady
    this.onClose = options.onClose
    this.selfId = options.selfId ? String(options.selfId) : ''
    this.configuredSelfId = this.selfId
    this.heartbeatSeconds = Number.isFinite(options.heartbeatSeconds) ? Math.max(0, options.heartbeatSeconds) : 30
    this.ws = null
    this.stopped = false
    this.connected = false
    this.ready = false
    this.echoSeq = 0
    this.pending = new Map()
    this.eventQueue = []
    this.reconnectAttempt = 0
    this.reconnectTimer = null
    this.heartbeatTimer = null
    this.heartbeatBusy = false
    this.heartbeatFailures = 0
    this.heartbeatLoginOnly = false
    this.connectionSerial = 0
  }

  connect() {
    if (this.stopped) return
    this.clearReconnect()
    if (!this.wsUrl) {
      this.logger?.warn?.('dsh-world-qq: no wsUrl configured; QQ channel idle')
      return
    }
    const headers = this.accessToken ? { Authorization: `Bearer ${this.accessToken}` } : {}
    let ws
    try {
      ws = new WebSocket(this.wsUrl, { headers })
    } catch (error) {
      this.logger?.warn?.(`dsh-world-qq: cannot open OneBot WebSocket: ${error instanceof Error ? error.message : String(error)}`)
      this.scheduleReconnect()
      return
    }
    this.connectionSerial += 1
    this.ws = ws
    ws.on('open', () => {
      if (this.stopped) {
        try { ws.close() } catch {}
        return
      }
      this.connected = true
      this.reconnectAttempt = 0
      this.logger?.info?.('dsh-world-qq: OneBot WebSocket connected')
      void this.afterOpen(ws)
    })
    ws.on('message', (data) => {
      let parsed
      try {
        parsed = JSON.parse(String(data))
      } catch (error) {
        this.logger?.warn?.(`dsh-world-qq: invalid OneBot JSON: ${error instanceof Error ? error.message : String(error)}`)
        return
      }
      this.handleMessage(parsed, ws)
    })
    ws.on('close', () => this.handleClose(ws))
    ws.on('error', (error) => {
      this.logger?.warn?.(`dsh-world-qq: OneBot WebSocket error: ${error instanceof Error ? error.message : String(error)}`)
    })
  }

  async afterOpen(ws) {
    try {
      const info = await this.call('get_login_info', {}, 10000)
      if (this.stopped || this.ws !== ws || !this.connected) return
      if (info?.user_id != null) {
        this.selfId = String(info.user_id)
        if (this.configuredSelfId && this.configuredSelfId !== this.selfId) {
          this.logger?.warn?.(`dsh-world-qq: 配置的 selfId ${this.configuredSelfId} 与 OneBot 登录账号 ${this.selfId} 不一致；以实际登录账号为准`)
        }
      }
    } catch (error) {
      this.logger?.warn?.(`dsh-world-qq: get_login_info failed: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (this.stopped || this.ws !== ws || !this.connected) return
    this.ready = true
    this.heartbeatLoginOnly = false
    this.heartbeatFailures = 0
    this.onReady?.(this.selfId)
    const queued = this.eventQueue.splice(0)
    for (const event of queued) this.onEvent?.(event)
    this.startHeartbeat()
  }

  stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
    this.heartbeatBusy = false
  }

  startHeartbeat() {
    this.stopHeartbeat()
    if (this.heartbeatSeconds <= 0 || !this.ready || this.stopped) return
    this.heartbeatTimer = setInterval(() => { void this.heartbeatTick() }, this.heartbeatSeconds * 1000)
    this.heartbeatTimer.unref?.()
  }

  closeForReconnect(reason) {
    this.logger?.warn?.(`dsh-world-qq: ${reason}；重新连接 OneBot`)
    const ws = this.ws
    if (!ws) return
    try { ws.close() } catch {}
    this.handleClose(ws)
  }

  async heartbeatTick() {
    if (this.stopped || !this.connected || !this.ready || this.heartbeatBusy) return
    const serial = this.connectionSerial
    this.heartbeatBusy = true
    try {
      const timeoutMs = Math.max(3000, Math.min(10000, this.heartbeatSeconds * 1000))
      let healthy = false
      if (!this.heartbeatLoginOnly) {
        try {
          const status = await this.call('get_status', {}, timeoutMs)
          if (this.connectionSerial !== serial || !this.connected || !this.ready) return
          if (status?.online === false || status?.good === false) throw new Error('OneBot 报告 QQ 离线')
          if (status?.online === true || status?.good === true) healthy = true
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          if (/不支持|未实现|unsupported|not (?:found|implemented|supported)|unknown action/i.test(message)) {
            this.heartbeatLoginOnly = true
          } else {
            throw error
          }
        }
      }
      if (!healthy) {
        const info = await this.call('get_login_info', {}, timeoutMs)
        if (this.connectionSerial !== serial || !this.connected || !this.ready) return
        const actual = String(info?.user_id ?? '')
        if (!actual || actual === '0') throw new Error('无法核对当前登录账号')
        if (this.selfId && actual !== String(this.selfId)) {
          this.closeForReconnect(`登录账号已变更（${this.selfId} -> ${actual}）`)
          return
        }
        healthy = true
      }
      if (healthy) this.heartbeatFailures = 0
    } catch (error) {
      if (this.connectionSerial !== serial || !this.connected || !this.ready) return
      this.heartbeatFailures += 1
      this.logger?.warn?.(`dsh-world-qq: OneBot 心跳检查失败（${this.heartbeatFailures}/2）：${error instanceof Error ? error.message : String(error)}`)
      if (this.heartbeatFailures >= 2) {
        this.heartbeatFailures = 0
        this.closeForReconnect('OneBot 心跳连续失败')
      }
    } finally {
      if (this.connectionSerial === serial) this.heartbeatBusy = false
    }
  }

  handleClose(ws) {
    if (this.ws !== ws) return
    this.connectionSerial += 1
    this.stopHeartbeat()
    this.ws = null
    this.connected = false
    this.ready = false
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(new Error('OneBot connection closed'))
    }
    this.pending.clear()
    this.eventQueue = []
    this.onClose?.()
    if (!this.stopped) this.scheduleReconnect()
  }

  scheduleReconnect() {
    if (this.stopped || this.reconnectTimer) return
    const delay = RECONNECT_DELAYS[Math.min(this.reconnectAttempt, RECONNECT_DELAYS.length - 1)]
    this.reconnectAttempt += 1
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect()
    }, delay)
    this.reconnectTimer.unref?.()
  }

  clearReconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  call(action, params = {}, timeoutMs = 15000) {
    if (!this.ws || !this.connected || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('OneBot WebSocket not connected'))
    }
    const echo = `dsh-world-qq-${++this.echoSeq}`
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(echo)
        reject(new Error(`OneBot ${action} timed out`))
      }, timeoutMs)
      this.pending.set(echo, { resolve, reject, timer, action })
      try {
        this.ws.send(JSON.stringify({ action, params, echo }))
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(echo)
        reject(error)
      }
    })
  }

  handleMessage(payload, ws) {
    if (ws !== undefined && this.ws !== ws) return
    if (payload && typeof payload === 'object' && payload.echo != null && this.pending.has(String(payload.echo))) {
      const key = String(payload.echo)
      const pending = this.pending.get(key)
      this.pending.delete(key)
      clearTimeout(pending.timer)
      if (payload.status === 'failed' || (payload.retcode !== undefined && payload.retcode !== 0)) {
        pending.reject(new Error(`OneBot ${pending.action} failed: ${payload.message ?? payload.wording ?? payload.retcode}`))
      } else {
        pending.resolve(payload.data ?? {})
      }
      return
    }
    const eventSelf = payload?.self_id != null ? String(payload.self_id) : ''
    const currentSelf = this.selfId ? String(this.selfId) : ''
    if (!eventSelf || !currentSelf || eventSelf === currentSelf) {
      const offline = (payload?.post_type === 'notice' && payload.notice_type === 'bot_offline')
        || (payload?.post_type === 'meta_event' && payload.meta_event_type === 'heartbeat' && payload.status?.online === false)
      if (offline) {
        this.logger?.warn?.('dsh-world-qq: OneBot reports the QQ account offline; reconnecting')
        const current = this.ws
        if (current) {
          try { current.close() } catch {}
          this.handleClose(current)
        }
        return
      }
    }
    if (payload?.post_type) {
      if (!this.ready) {
        if (this.eventQueue.length >= 200) this.eventQueue.shift()
        this.eventQueue.push(payload)
        return
      }
      this.onEvent?.(payload)
    }
  }

  reconnectNow() {
    if (this.stopped) return
    this.clearReconnect()
    this.connectionSerial += 1
    this.stopHeartbeat()
    const ws = this.ws
    this.ws = null
    this.connected = false
    this.ready = false
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(new Error('OneBot reconnecting'))
    }
    this.pending.clear()
    this.eventQueue = []
    try { ws?.close() } catch {}
    this.connect()
  }

  stop() {
    this.stopped = true
    this.clearReconnect()
    this.connectionSerial += 1
    this.stopHeartbeat()
    this.connected = false
    this.ready = false
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(new Error('OneBot client stopped'))
    }
    this.pending.clear()
    this.eventQueue = []
    const ws = this.ws
    this.ws = null
    try { ws?.close() } catch {}
  }
}
