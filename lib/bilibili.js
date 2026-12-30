/**
 * B 站分享链接解析。
 *
 * 作为世界增强的一部分放在这里：收到 BV 号、av 号或 b23.tv 短链时，用公开接口
 * 取标题、UP 主、简介和封面，拼成一段说明送给模型；封面会存进角色房间。
 * 不下载正片、不做登录态操作，因此不会拖慢普通聊天。
 */
import { BILIBILI_COOKIE_KEY, readSecret } from './secrets.js'
import { saveRoomFile } from './incoming.js'
import { relative } from 'node:path'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'
const SHORT_LINK_RE = /https?:\/\/b23\.tv\/[A-Za-z0-9]+/i
const VIDEO_LINK_RE = /https?:\/\/(?:www\.|m\.)?bilibili\.com\/video\/(BV[0-9A-Za-z]{10}|av\d+)/i
const BARE_BV_RE = /\bBV[0-9A-Za-z]{10}\b/

export function extractBilibiliTarget(text) {
  const source = String(text ?? '')
  const short = SHORT_LINK_RE.exec(source)
  if (short) return { kind: 'url', value: short[0] }
  const video = VIDEO_LINK_RE.exec(source)
  if (video) return { kind: 'id', value: video[1] }
  const bare = BARE_BV_RE.exec(source)
  if (bare) return { kind: 'id', value: bare[0] }
  return undefined
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  const pad = value => String(value).padStart(2, '0')
  return hours ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`
}

export function createBilibiliClient({ qq, roomDir, ctx, logger }) {
  async function resolveUrl(value) {
    if (!/^https?:\/\//i.test(value)) return value
    if (!/b23\.tv/i.test(value)) return value
    const response = await fetch(value, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'user-agent': UA },
      signal: AbortSignal.timeout(12000),
    })
    return response.url || value
  }

  async function view({ bvid, aid }) {
    const query = bvid ? `bvid=${encodeURIComponent(bvid)}` : `aid=${encodeURIComponent(String(aid))}`
    const cookie = await readSecret(ctx, BILIBILI_COOKIE_KEY)
    const response = await fetch(`https://api.bilibili.com/x/web-interface/view?${query}`, {
      headers: {
        'user-agent': UA,
        referer: 'https://www.bilibili.com',
        ...(cookie ? { cookie } : {}),
      },
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new Error(`B 站接口返回 HTTP ${response.status}`)
    const payload = await response.json()
    if (payload?.code !== 0) throw new Error(`B 站接口错误：${payload?.message ?? payload?.code}`)
    return payload.data
  }

  async function info(input) {
    const target = extractBilibiliTarget(input) ?? { kind: 'id', value: String(input ?? '').trim() }
    const resolved = target.kind === 'url' ? await resolveUrl(target.value) : target.value
    const bvidMatch = /(BV[0-9A-Za-z]{10})/.exec(resolved)
    const aidMatch = /av(\d+)/i.exec(resolved)
    const data = await view({
      bvid: bvidMatch?.[1],
      aid: aidMatch?.[1],
    })
    if (!data) throw new Error('没有取到视频信息')
    let cover
    const coverUrl = String(data.pic ?? '').replace(/^http:/i, 'https:')
    if (coverUrl && qq.bilibiliSaveCover !== false) {
      try {
        const image = await fetch(coverUrl, {
          headers: { 'user-agent': UA, referer: 'https://www.bilibili.com' },
          signal: AbortSignal.timeout(15000),
        })
        if (image.ok) {
          const bytes = Buffer.from(await image.arrayBuffer())
          const saved = saveRoomFile(roomDir, String(qq.bilibiliDir ?? 'qqB站').trim() || 'qqB站', `${data.bvid}-封面.jpg`, bytes)
          cover = { file: saved, relative: relative(roomDir, saved).split('\\').join('/') }
        }
      } catch (error) {
        logger?.warn?.(`dsh-world-qq: B 站封面下载失败：${error instanceof Error ? error.message : String(error)}`)
      }
    }
    return {
      bvid: data.bvid,
      aid: data.aid,
      title: String(data.title ?? ''),
      url: `https://www.bilibili.com/video/${data.bvid}`,
      owner: String(data.owner?.name ?? ''),
      duration: formatDuration(data.duration),
      durationSeconds: Number(data.duration) || 0,
      publishedAt: data.pubdate ? new Date(Number(data.pubdate) * 1000).toISOString() : '',
      description: String(data.desc ?? '').slice(0, 800),
      view: Number(data.stat?.view) || 0,
      like: Number(data.stat?.like) || 0,
      danmaku: Number(data.stat?.danmaku) || 0,
      pages: Array.isArray(data.pages)
        ? data.pages.slice(0, 20).map(page => ({ page: page.page, title: String(page.part ?? ''), duration: formatDuration(page.duration) }))
        : [],
      ...(cover ? { cover } : {}),
    }
  }

  return {
    enabled: () => qq.bilibiliEnabled === true,
    info,
    /**
     * 给入站文本补充 B 站视频说明；没有链接、未启用或抓取失败时返回空字符串。
     * 只处理一条链接，避免刷屏和超时。
     */
    async enrich(text) {
      if (qq.bilibiliEnabled !== true || qq.bilibiliAutoPreview === false) return ''
      const target = extractBilibiliTarget(text)
      if (!target) return ''
      try {
        const video = await info(target.value)
        const lines = [
          `[B 站视频] ${video.title}`,
          `UP 主：${video.owner} · 时长 ${video.duration} · 播放 ${video.view}`,
          ...(video.description ? [`简介：${video.description}`] : []),
          ...(video.cover ? [`封面已保存到 ${video.cover.relative}`] : []),
        ]
        return lines.join('\n')
      } catch (error) {
        logger?.warn?.(`dsh-world-qq: B 站视频信息获取失败：${error instanceof Error ? error.message : String(error)}`)
        return ''
      }
    },
  }
}
