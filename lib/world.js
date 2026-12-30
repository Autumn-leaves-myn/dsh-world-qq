/** dsh-world session adapter: binds QQ conversations to the world's room sessions. */
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { conversationKey } from './parse.js'

export function resolveWorldPaths(dshHome, worldId) {
  const worldDir = join(dshHome, 'worlds', worldId)
  return { worldDir, roomDir: join(worldDir, 'room'), archiveFile: join(worldDir, 'archive.sqlite'), lifeFile: join(worldDir, 'life.json'), worldFile: join(worldDir, 'world.json') }
}

export function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return undefined
  }
}

export function createWorldHost(ctx) {
  return {
    async createSession(cwd, agentPreset, workspaceId) {
      const result = await ctx.sessionController.create({
        ...(workspaceId ? { workspaceId } : { cwd }),
        agentPreset,
      })
      return result.sessionId
    },
    async workspace(path, title) {
      const registry = ctx.get('workspaceRegistry')
      return registry?.create ? registry.create(path, title) : undefined
    },
    async resolveAgent(sessionId) {
      const found = await ctx.sessionController.resolveAgent(sessionId)
      if ('agent' in found) return found.agent
      if (found.error?.code === 'session/not-found') return undefined
      throw new Error(`dsh-world-qq: cannot resolve session ${sessionId}: ${found.error?.message ?? 'unknown'}`)
    },
    isArchived(sessionId) {
      return Array.from(ctx.get('workspaceRegistry')?.archivedSessionIds ?? []).includes(sessionId)
    },
    async rename(sessionId, title) {
      await ctx.sessionController.rename({ sessionId, title })
    },
  }
}

export function createChannelSessionStore(archiveFile) {
  if (!existsSync(archiveFile)) throw new Error(`dsh-world-qq: archive not found: ${archiveFile}`)
  const db = new DatabaseSync(archiveFile)
  db.exec('PRAGMA busy_timeout = 5000')
  try {
    db.exec('CREATE TABLE IF NOT EXISTS channelSessions (conversationKey TEXT PRIMARY KEY, sessionId TEXT NOT NULL)')
  } catch (error) {
    db.close()
    throw error
  }
  return {
    channelSession(key) {
      return db.prepare('SELECT sessionId FROM channelSessions WHERE conversationKey=? LIMIT 1').get(key)?.sessionId
    },
    bindChannelSession(key, sessionId) {
      db.prepare('INSERT INTO channelSessions VALUES (?,?) ON CONFLICT(conversationKey) DO UPDATE SET sessionId=excluded.sessionId').run(key, sessionId)
    },
    close() {
      try { db.close() } catch {}
    },
  }
}

export function createChannelSessions({ ctx, host, store, roomDir, roomTitle, agentPreset }) {
  const opening = new Map()
  const firstTitles = new Map()
  let stopped = false
  const dispose = ctx.on('session/event', (session, event) => {
    if (event.type !== 'turn/end') return
    const title = firstTitles.get(session.id)
    if (!title) return
    firstTitles.delete(session.id)
    void host.rename(session.id, title).catch(error => ctx.logger?.warn?.(`dsh-world-qq: rename session failed: ${error instanceof Error ? error.message : String(error)}`))
  })
  async function resolveSession(identity) {
    if (stopped) throw new Error('dsh-world-qq channel sessions stopped')
    const key = conversationKey(identity)
    const title = `QQ · ${identity.conversationName || identity.conversationId}`
    const workspace = await host.workspace(roomDir, roomTitle)
    if (!workspace) throw new Error('dsh-world-qq: host workspace service unavailable')
    let id = store.channelSession(key)
    let agent = id && !host.isArchived(id) ? await host.resolveAgent(id) : undefined
    if (!agent) {
      if (stopped) throw new Error('dsh-world-qq channel sessions stopped')
      id = await host.createSession(roomDir, agentPreset, workspace.id)
      store.bindChannelSession(key, id)
      firstTitles.set(id, title)
      agent = await host.resolveAgent(id)
      if (!agent) throw new Error('dsh-world-qq: new channel session cannot be resolved')
    } else if (workspace.sessionIds && !workspace.sessionIds.includes(agent.id) && typeof workspace.attachSession === 'function') {
      await workspace.attachSession(agent.id)
    }
    if (stopped) throw new Error('dsh-world-qq channel sessions stopped')
    return agent
  }
  return {
    open(identity) {
      const key = conversationKey(identity)
      let pending = opening.get(key)
      if (!pending) {
        pending = resolveSession(identity).finally(() => opening.delete(key))
        opening.set(key, pending)
      }
      return pending
    },
    stop() {
      stopped = true
      dispose?.()
      firstTitles.clear()
    },
  }
}

export function canonicalRoom(path) {
  return existsSync(path) ? realpathSync.native(path) : resolve(path)
}
