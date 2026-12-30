/**
 * 点歌与翻唱。
 *
 * 曲库就是角色房间里的一个目录：把 mp3/wav/flac 放进去，模型或主人就能点歌，
 * 插件按文件名匹配后直接以 QQ 语音发送。可选接一个 RVC 推理服务做翻唱，
 * 服务契约写在 README 里，插件本身不做模型推理。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join, relative } from 'node:path'
import { safeRoomSubdir } from './incoming.js'
import { RVC_TOKEN_KEY, readSecret } from './secrets.js'

const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.flac', '.m4a', '.ogg', '.opus', '.amr', '.silk', '.aac'])
const MAX_SONG_BYTES = 30 * 1024 * 1024
const CACHE_MS = 30_000
/** 翻唱结果写在这个子目录里，扫描曲库时跳过，避免翻唱作品被当成本地曲目。 */
const COVER_DIR = '翻唱'

function displayName(file) {
  return basename(file, extname(file))
}

export function createSongLibrary({ qq, roomDir, ctx, logger }) {
  let cache
  let cachedAt = 0

  const dir = () => safeRoomSubdir(roomDir, qq.songDir, 'qq点歌')

  function walk(directory, depth = 0) {
    const out = []
    let entries = []
    try {
      entries = readdirSync(directory, { withFileTypes: true })
    } catch {
      return out
    }
    for (const entry of entries) {
      const full = join(directory, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === COVER_DIR) continue
        if (depth < 2) out.push(...walk(full, depth + 1))
        continue
      }
      if (!entry.isFile()) continue
      if (!AUDIO_EXTENSIONS.has(extname(entry.name).toLowerCase())) continue
      try {
        const info = statSync(full)
        if (!info.size || info.size > MAX_SONG_BYTES) continue
        out.push({ name: displayName(entry.name), file: full, bytes: info.size })
      } catch {}
    }
    return out
  }

  function all() {
    const now = Date.now()
    if (cache && now - cachedAt < CACHE_MS) return cache
    cache = walk(dir()).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
    cachedAt = now
    return cache
  }

  return {
    enabled: () => qq.songEnabled === true,
    dir,
    all,
    /** 按文件名、包含关系或序号找歌；找不到返回 undefined。 */
    resolve(wanted) {
      const raw = String(wanted ?? '').trim()
      if (!raw) return undefined
      const songs = all()
      const lower = raw.toLowerCase()
      const exact = songs.find(song => song.name.toLowerCase() === lower)
      if (exact) return exact
      const fuzzy = songs.find(song => song.name.toLowerCase().includes(lower))
      if (fuzzy) return fuzzy
      if (/^\d{1,4}$/.test(raw)) return songs[Number(raw) - 1]
      return undefined
    },
    list({ query, limit = 20, offset = 0 } = {}) {
      const wanted = String(query ?? '').trim().toLowerCase()
      const songs = all().filter(song => !wanted || song.name.toLowerCase().includes(wanted))
      const page = songs.slice(offset, offset + Math.max(1, Math.min(100, limit)))
      return {
        total: songs.length,
        songs: page.map((song, index) => ({
          index: offset + index + 1,
          name: song.name,
          relative: relative(roomDir, song.file).split('\\').join('/'),
          bytes: song.bytes,
        })),
      }
    },
    /** 可选：把一首歌交给外部 RVC 服务翻唱，返回房间里的新文件。 */
    async cover({ wanted, voiceModel } = {}) {
      const endpoint = String(qq.rvcEndpoint ?? '').trim()
      if (!endpoint) throw new Error('没有配置 RVC 翻唱服务（qq.rvcEndpoint）')
      const song = this.resolve(wanted)
      if (!song) throw new Error(`曲库里没有「${wanted}」`)
      const audio = readFileSync(song.file)
      const token = await readSecret(ctx, RVC_TOKEN_KEY)
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          audio: audio.toString('base64'),
          filename: basename(song.file),
          ...(voiceModel ? { model: String(voiceModel) } : {}),
        }),
        signal: AbortSignal.timeout(300000),
      })
      if (!response.ok) {
        const detail = await response.text().catch(() => '')
        throw new Error(`翻唱服务返回 HTTP ${response.status}：${detail.slice(0, 200)}`)
      }
      const contentType = response.headers.get('content-type') ?? ''
      let bytes
      let extension = '.wav'
      if (contentType.includes('application/json')) {
        const parsed = await response.json()
        const encoded = parsed?.audio_b64 ?? parsed?.audio ?? parsed?.data
        if (typeof encoded !== 'string' || !encoded) throw new Error('翻唱服务没有返回音频')
        bytes = Buffer.from(encoded, 'base64')
        if (typeof parsed?.extension === 'string' && /^\.[a-z0-9]{1,6}$/i.test(parsed.extension)) extension = parsed.extension
      } else {
        bytes = Buffer.from(await response.arrayBuffer())
        if (contentType.includes('mpeg')) extension = '.mp3'
        else if (contentType.includes('ogg')) extension = '.ogg'
      }
      if (!bytes.length) throw new Error('翻唱服务返回空音频')
      const targetDir = join(dir(), COVER_DIR)
      mkdirSync(targetDir, { recursive: true })
      const target = join(targetDir, `翻唱-${displayName(song.file)}-${Date.now()}${extension}`)
      writeFileSync(target, bytes)
      cache = undefined
      return { file: target, relative: relative(roomDir, target).split('\\').join('/'), bytes: bytes.length, source: song.name }
    },
    exists(file) {
      return existsSync(file)
    },
  }
}
