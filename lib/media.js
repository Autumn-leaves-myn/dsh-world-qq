/** Incoming QQ image download and host attachment storage. */
import { readFileSync } from 'node:fs'

const MAX_IMAGE_BYTES = 20 * 1024 * 1024

function mediaTypeOf(bytes) {
  const starts = (...head) => head.every((byte, index) => bytes[index] === byte)
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png'
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif'
  if (bytes.length >= 12 && starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp'
  return undefined
}

async function fetchBytes(url, timeoutMs = 15000) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('QQ 图片链接格式无效')
  }
  if (parsed.protocol === 'http:') parsed.protocol = 'https:'
  if (parsed.protocol !== 'https:') throw new Error('QQ 图片链接不受支持')
  const response = await fetch(parsed, {
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok || !response.body) throw new Error(`QQ 图片响应无效（HTTP ${response.status}）`)
  const length = Number(response.headers.get('content-length'))
  if (Number.isFinite(length) && length > MAX_IMAGE_BYTES) throw new Error('QQ 图片超过大小限制')
  const chunks = []
  let total = 0
  for await (const chunk of response.body) {
    const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk)
    total += bytes.length
    if (total > MAX_IMAGE_BYTES) throw new Error('QQ 图片超过大小限制')
    chunks.push(bytes)
  }
  return Buffer.concat(chunks, total)
}

export async function downloadQqImage(client, image) {
  let url = ''
  if (image.file && typeof image.file === 'string' && client) {
    try {
      const info = await client.call('get_image', { file: image.file }, 10000)
      url = String(info?.url || info?.file_url || '')
    } catch {
      // Fall back to the segment's own url below.
    }
  }
  if (!url && image.url) url = String(image.url)
  if (!url) throw new Error('QQ 图片没有可用链接')
  const data = await fetchBytes(url)
  const mediaType = mediaTypeOf(data)
  if (!mediaType) throw new Error('QQ 图片内容不是支持的图片格式')
  return { data, mediaType }
}

/** Download and store images into the host attachment store; failures stay visible. */
export async function storeIncomingImages(ctx, client, images, logger, options = {}) {
  const store = ctx.get('attachments')
  if (!store) return { refs: [], failed: images.length, note: '宿主附件服务不可用，图片未能读取', derived: [] }
  const refs = []
  const notes = []
  const derived = []
  for (const image of images.slice(0, 12)) {
    try {
      const { data, mediaType } = await downloadQqImage(client, image)
      const [ref] = await store.saveImages([{ data, mediaType }])
      if (ref) refs.push(ref)
      else notes.push('QQ 图片没有保存成功')
      if (typeof options.onBytes === 'function') {
        try {
          const extra = await options.onBytes({ data, mediaType, image, store })
          if (Array.isArray(extra)) derived.push(...extra.filter(item => item?.ref))
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          logger?.warn?.(`dsh-world-qq: 图片预处理失败：${message}`)
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      logger?.warn?.(`dsh-world-qq: 图片读取失败：${message}`)
      notes.push(message)
    }
  }
  const failed = Math.max(0, images.length - refs.length)
  return {
    refs,
    failed,
    derived,
    ...(notes.length ? { note: `本次有 QQ 图片未能读取：${notes.join('；')}` } : {}),
  }
}

export function shownImage(caption, ref) {
  return [{ type: 'text', text: caption }, { type: 'image', attachment: ref }]
}

/** Store images already written to disk (GIF 网格、长图分段、视频分镜) as attachments. */
export async function storeLocalImages(ctx, paths, logger) {
  const store = ctx.get('attachments')
  if (!store) return { refs: [], failed: paths.length, note: '宿主附件服务不可用，本地预览图未能读取' }
  const refs = []
  const notes = []
  for (const file of paths.slice(0, 12)) {
    try {
      const data = readFileSync(file)
      const [ref] = await store.saveImages([{ data, mediaType: mediaTypeOf(data) ?? 'image/png' }])
      if (ref) refs.push(ref)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      logger?.warn?.(`dsh-world-qq: 本地预览图读取失败：${message}`)
      notes.push(message)
    }
  }
  const failed = Math.max(0, paths.length - refs.length)
  return { refs, failed, ...(notes.length ? { note: `本地预览图未能读取：${notes.join('；')}` } : {}) }
}
