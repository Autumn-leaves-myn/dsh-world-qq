/**
 * QQ 入站媒体的模型可读预处理（只处理收到的内容，不改原始消息）。
 *
 * 模型看不到 GIF 动画、超长截图和视频画面，这里用本机 FFmpeg 把它们转成
 * 静态图：
 *   - GIF：按固定帧率抽 9 帧拼成 3×3 网格
 *   - 长截图：宽高比达到 3 倍时按重叠区间纵向切段
 *   - 视频：取前 20 秒均匀抽 9 帧拼成分镜
 * 找不到 FFmpeg 时全部跳过，只留一条说明，不影响消息本身。
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { safeRoomSubdir } from './incoming.js'

const DEFAULT_OUT_DIR = 'qq图片预览'
const GIF_SECONDS = 3
const VIDEO_SECONDS = 20
const FRAMES = 9

function run(command, args, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    let settled = false
    let stderr = ''
    const child = spawn(command, args, { windowsHide: true })
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try { child.kill() } catch {}
      reject(new Error(`FFmpeg 处理超时（${Math.round(timeoutMs / 1000)} 秒）`))
    }, timeoutMs)
    timer.unref?.()
    child.stderr?.on('data', chunk => {
      stderr += String(chunk)
      if (stderr.length > 20000) stderr = stderr.slice(-20000)
    })
    child.on('error', error => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', code => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (code === 0) {
        resolve({ stderr })
        return
      }
      const failure = new Error(lastLine(stderr) || `FFmpeg 退出码 ${code}`)
      failure.stderr = stderr
      reject(failure)
    })
  })
}

function lastLine(text) {
  const lines = String(text ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  return lines[lines.length - 1] ?? ''
}

function parseSize(stderr) {
  const match = /,\s(\d{2,6})x(\d{2,6})[\s,]/.exec(String(stderr ?? ''))
  if (!match) return undefined
  return { width: Number(match[1]), height: Number(match[2]) }
}

/**
 * 直接从图片头读宽高，用来判断「是不是超长图」。读不出来时返回 undefined，
 * 调用方就不做长图分段，避免为每张普通图片都启动一次 FFmpeg。
 */
export function imageSize(data) {
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data ?? [])
  if (bytes.length < 26) return undefined
  if (bytes.readUInt32BE(0) === 0x89504e47) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
  }
  if (bytes.toString('ascii', 0, 3) === 'GIF') {
    return { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) }
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1
        continue
      }
      const marker = bytes[offset + 1]
      const length = bytes.readUInt16BE(offset + 2)
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { width: bytes.readUInt16BE(offset + 7), height: bytes.readUInt16BE(offset + 5) }
      }
      offset += 2 + length
    }
    return undefined
  }
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    const format = bytes.toString('ascii', 12, 16)
    if (format === 'VP8X') {
      return {
        width: 1 + bytes.readUIntLE(24, 3),
        height: 1 + bytes.readUIntLE(27, 3),
      }
    }
    if (format === 'VP8 ') {
      return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff }
    }
  }
  return undefined
}

export function createPreprocessor({ roomDir, outDirName = DEFAULT_OUT_DIR, ffmpegPath = '', logger }) {
  let probe
  const valueOf = (source, fallback) => {
    const value = typeof source === 'function' ? source() : source
    const text = String(value ?? '').trim()
    return text || fallback
  }
  const outDir = () => {
    const directory = safeRoomSubdir(roomDir, valueOf(outDirName, DEFAULT_OUT_DIR), DEFAULT_OUT_DIR)
    mkdirSync(directory, { recursive: true })
    return directory
  }

  function candidate() {
    const configured = valueOf(ffmpegPath, '')
    if (configured) return configured
    if (process.env.DSH_FFMPEG_PATH) return process.env.DSH_FFMPEG_PATH
    return 'ffmpeg'
  }

  async function ensure() {
    if (!probe) {
      probe = (async () => {
        const command = candidate()
        if (command !== 'ffmpeg' && !existsSync(command)) return undefined
        try {
          await run(command, ['-hide_banner', '-version'], 8000)
          return command
        } catch (error) {
          logger?.debug?.(`dsh-world-qq: 没有可用的 FFmpeg：${error instanceof Error ? error.message : String(error)}`)
          return undefined
        }
      })()
    }
    return probe
  }

  async function probeSize(command, file) {
    try {
      await run(command, ['-hide_banner', '-i', file], 12000)
    } catch (error) {
      const size = parseSize(error?.stderr ?? error?.message)
      if (size) return size
    }
    return undefined
  }

  function outputPath(sourcePath, suffix) {
    const directory = outDir()
    const stem = basename(sourcePath, extname(sourcePath)).replace(/[^\w\u4e00-\u9fa5-]+/g, '_').slice(0, 60) || 'preview'
    return join(directory, `${stem}-${suffix}.png`)
  }

  return {
    outDir,
    async available() {
      return Boolean(await ensure())
    },
    /** GIF → 3×3 关键帧网格。 */
    async gifGrid(sourcePath, { frames = FRAMES } = {}) {
      const command = await ensure()
      if (!command) return undefined
      const columns = frames >= 9 ? 3 : 2
      const target = outputPath(sourcePath, 'gif')
      await run(command, [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-t', String(GIF_SECONDS), '-i', sourcePath,
        '-vf', `fps=${Math.max(1, Math.round(frames / GIF_SECONDS))},scale=360:-1:flags=lanczos,tile=${columns}x${columns}:padding=4:margin=4`,
        '-frames:v', '1', target,
      ])
      return existsSync(target) ? target : undefined
    },
    /** 长截图 → 纵向重叠分段。 */
    async splitLongImage(sourcePath, { ratio = 3, maxSegments = 6, size } = {}) {
      const command = await ensure()
      if (!command) return undefined
      const measured = size ?? await probeSize(command, sourcePath)
      if (!measured || !measured.width || !measured.height) return undefined
      if (measured.height / measured.width < ratio) return undefined
      const segments = Math.max(2, Math.min(maxSegments, Math.ceil(measured.height / (measured.width * ratio)) + 1))
      const step = Math.floor(measured.height / segments)
      const overlap = Math.floor(step * 0.1)
      const files = []
      for (let index = 0; index < segments; index++) {
        const start = Math.max(0, index * step - (index ? overlap : 0))
        const height = Math.min(measured.height - start, step + overlap)
        if (height <= 0) break
        const target = outputPath(sourcePath, `长图${String(index + 1).padStart(2, '0')}`)
        try {
          await run(command, [
            '-y', '-hide_banner', '-loglevel', 'error',
            '-i', sourcePath,
            '-vf', `crop=${measured.width}:${height}:0:${start}`,
            '-frames:v', '1', target,
          ])
          if (existsSync(target)) files.push(target)
        } catch (error) {
          logger?.debug?.(`dsh-world-qq: 长图分段失败：${error instanceof Error ? error.message : String(error)}`)
          break
        }
      }
      return files.length ? files : undefined
    },
    /** 视频 → 前 20 秒 3×3 分镜。 */
    async videoStoryboard(sourcePath, { frames = FRAMES } = {}) {
      const command = await ensure()
      if (!command) return undefined
      const target = outputPath(sourcePath, '分镜')
      const columns = frames >= 9 ? 3 : 2
      await run(command, [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-t', String(VIDEO_SECONDS), '-i', sourcePath,
        '-vf', `fps=${(frames / VIDEO_SECONDS).toFixed(3)},scale=360:-1:flags=lanczos,tile=${columns}x${columns}:padding=4:margin=4`,
        '-frames:v', '1', target,
      ], 60000)
      return existsSync(target) ? target : undefined
    },
    /** 清理本插件自己产出的预览图，避免长期占空间。 */
    prune({ keep = 200 } = {}) {
      const directory = outDir()
      if (!existsSync(directory)) return 0
      try {
        const files = readdirSync(directory)
          .filter(name => name.endsWith('.png'))
          .map(name => join(directory, name))
        const extra = files.length - keep
        if (extra <= 0) return 0
        for (const file of files.slice(0, extra)) {
          try { rmSync(file) } catch {}
        }
        return extra
      } catch {
        return 0
      }
    },
  }
}
