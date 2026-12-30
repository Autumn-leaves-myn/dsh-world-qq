/**
 * QQ 内生图：调用 OpenAI 兼容的 `/images/generations` 接口，把结果写进角色房间。
 *
 * 不绑定具体厂商：baseUrl 指到兼容网关即可（OpenAI、豆包、硅基流动等）。
 * 接口只返回 URL 时再下载一次；两种响应都能落地成房间里的 PNG。
 */
import { createHash } from 'node:crypto'
import { extname, relative } from 'node:path'
import { saveRoomFile } from './incoming.js'
import { IMAGEGEN_API_KEY_KEY, readSecret } from './secrets.js'

const DEFAULT_SIZE = '1024x1024'

function normalizeBaseUrl(value) {
  const text = String(value ?? '').trim().replace(/\/+$/, '')
  if (!text) return ''
  return /\/v\d+$/.test(text) ? text : `${text}/v1`
}

export function createImageGenerator({ qq, roomDir, ctx, logger }) {
  const enabled = () => qq.imagegenEnabled === true && Boolean(normalizeBaseUrl(qq.imagegenBaseUrl))

  async function download(url, signal) {
    const response = await fetch(url, { signal, redirect: 'follow' })
    if (!response.ok) throw new Error(`生图结果下载失败：HTTP ${response.status}`)
    return Buffer.from(await response.arrayBuffer())
  }

  return {
    enabled,
    /**
     * 生成一张图并保存到房间。返回绝对路径和相对房间的路径，方便回复里直接用。
     */
    async generate({ prompt, size, signal } = {}) {
      const text = String(prompt ?? '').trim()
      if (!text) throw new Error('生图描述不能为空')
      if (!enabled()) throw new Error('生图没有启用：请在配置里打开 imagegenEnabled 并填写 imagegenBaseUrl')
      const apiKey = await readSecret(ctx, IMAGEGEN_API_KEY_KEY)
      if (!apiKey) throw new Error('缺少生图 API Key：请在控制台的凭据里设置 dsh-world-qq/imagegen-api-key')
      const baseUrl = normalizeBaseUrl(qq.imagegenBaseUrl)
      const model = String(qq.imagegenModel ?? '').trim()
      const body = {
        prompt: text,
        n: 1,
        size: String(size ?? '').trim() || String(qq.imagegenSize ?? '').trim() || DEFAULT_SIZE,
        response_format: 'b64_json',
        ...(model ? { model } : {}),
      }
      const endpoint = `${baseUrl}/images/generations`
      const request = async (payload) => {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(payload),
          signal: signal ?? AbortSignal.timeout(180000),
        })
        return { response, raw: await response.text() }
      }
      let attempt = await request(body)
      if (!attempt.response.ok && attempt.response.status >= 400 && attempt.response.status < 500) {
        // 部分兼容网关不认 response_format，去掉它按默认（URL）返回重试一次。
        const fallback = { ...body }
        delete fallback.response_format
        const retry = await request(fallback)
        if (retry.response.ok) {
          logger?.warn?.('dsh-world-qq: 生图网关不接受 response_format=b64_json，已去掉该参数重试')
          attempt = retry
        }
      }
      const { response, raw } = attempt
      if (!response.ok) throw new Error(`生图服务返回 HTTP ${response.status}：${raw.slice(0, 300)}`)
      let parsed
      try {
        parsed = JSON.parse(raw)
      } catch {
        throw new Error(`生图服务返回了非 JSON 内容：${raw.slice(0, 200)}`)
      }
      const item = parsed?.data?.[0] ?? parsed?.images?.[0] ?? parsed?.result ?? parsed
      let bytes
      if (item?.b64_json || item?.b64) {
        bytes = Buffer.from(String(item.b64_json ?? item.b64), 'base64')
      } else if (item?.url) {
        bytes = await download(String(item.url), signal)
      } else if (typeof item === 'string' && /^https?:/i.test(item)) {
        bytes = await download(item, signal)
      }
      if (!bytes?.length) throw new Error('生图服务没有返回图片内容')
      const hash = createHash('sha1').update(bytes).digest('hex').slice(0, 10)
      const directory = String(qq.imagegenDir ?? '').trim() || 'qq生图'
      const saved = saveRoomFile(roomDir, directory, `draw-${Date.now()}-${hash}.png`, bytes)
      return {
        file: saved,
        relative: relative(roomDir, saved).split('\\').join('/'),
        bytes: bytes.length,
        model,
        size: body.size,
        prompt: text,
        extension: extname(saved) || '.png',
      }
    },
  }
}
