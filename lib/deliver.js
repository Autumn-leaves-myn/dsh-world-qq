/** OneBot delivery for message batches, uploaded files and favorite stickers. */
import { openAsBlob } from 'node:fs'
import { basename, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'

const UPLOAD_CHUNK_BYTES = 64 * 1024

async function uploadViaStream(client, filePath) {
  const absolute = resolve(filePath)
  const info = await stat(absolute)
  if (!info.isFile()) throw new Error('发送的文件不是普通文件')
  const blob = await openAsBlob(absolute)
  const filename = basename(absolute)
  const streamId = randomUUID()
  const totalChunks = Math.max(1, Math.ceil(blob.size / UPLOAD_CHUNK_BYTES))
  if (blob.size === 0) {
    await client.call('upload_file_stream', {
      stream_id: streamId, total_chunks: 1, file_size: 0, filename, chunk_index: 0, chunk_data: '',
    }, 60000)
  } else {
    let chunkIndex = 0
    for (let offset = 0; offset < blob.size; offset += UPLOAD_CHUNK_BYTES) {
      const slice = Buffer.from(await blob.slice(offset, offset + UPLOAD_CHUNK_BYTES).arrayBuffer())
      await client.call('upload_file_stream', {
        stream_id: streamId,
        total_chunks: totalChunks,
        file_size: blob.size,
        filename,
        chunk_index: chunkIndex++,
        chunk_data: slice.toString('base64'),
      }, 60000)
    }
  }
  const done = await client.call('upload_file_stream', { stream_id: streamId, is_complete: true }, 60000)
  return {
    file_path: String(done?.file_path ?? absolute),
    file_name: String(done?.file_name ?? filename),
  }
}

async function uploadLocalFile(client, kind, targetId, filePath) {
  const absolute = resolve(filePath)
  const name = basename(absolute)
  const action = kind === 'group' ? 'upload_group_file' : 'upload_private_file'
  const target = kind === 'group' ? { group_id: Number(targetId) } : { user_id: Number(targetId) }
  try {
    await client.call(action, { ...target, file: absolute, name }, 60000)
  } catch (directError) {
    try {
      const uploaded = await uploadViaStream(client, absolute)
      await client.call(action, { ...target, file: uploaded.file_path, name: uploaded.file_name, upload_file: true }, 60000)
    } catch (fallbackError) {
      throw new Error(`文件上传失败：${directError instanceof Error ? directError.message : String(directError)}；流式兜底也失败：${fallbackError instanceof Error ? fallbackError.message : String(fallbackError)}`)
    }
  }
}

export async function deliverSegments(client, kind, targetId, segments) {
  const target = kind === 'group' ? { group_id: Number(targetId) } : { user_id: Number(targetId) }
  const first = segments[0]
  if (segments.length === 1 && first?.type === 'sticker') {
    const emojiId = String(first.data?.emoji_id ?? '').trim()
    if (!emojiId) throw new Error('收藏表情缺少 emoji_id')
    const result = await client.call('send_custom_face', { emoji_id: emojiId, ...target }, 30000)
    return result?.message_id != null ? String(result.message_id) : ''
  }
  if (segments.length === 1 && first?.type === 'file_upload') {
    await uploadLocalFile(client, kind, targetId, String(first.data?.file ?? ''))
    return ''
  }
  if (segments.length === 1 && first?.type === 'qzone') {
    const content = String(first.data?.content ?? '').trim()
    if (!content) throw new Error('QQ 空间内容为空')
    await client.call('send_qzone_msg', { content, ugc_right: 1 }, 30000)
    return ''
  }
  if (segments.length === 1 && first?.type === 'forward') {
    const content = String(first.data?.content ?? '').trim()
    const contentSegments = Array.isArray(first.data?.segments) && first.data.segments.length
      ? first.data.segments
      : (content ? [{ type: 'text', data: { text: content } }] : [])
    if (!contentSegments.length) throw new Error('合并转发内容为空')
    const explicitGroup = String(first.data?.group ?? '').trim()
    const groupId = explicitGroup || (kind === 'group' ? String(targetId) : '')
    if (!groupId) {
      const result = await client.call('send_private_msg', { ...target, message: contentSegments }, 30000)
      return result?.message_id != null ? String(result.message_id) : ''
    }
    const me = await client.call('get_login_info', {}, 10000)
    const userId = Number(me?.user_id)
    const nickname = String(me?.nickname ?? '')
    const messages = [{
      type: 'node',
      data: {
        user_id: Number.isFinite(userId) ? userId : 0,
        nickname: nickname || String(me?.user_id ?? ''),
        content: contentSegments,
      },
    }]
    const result = await client.call('send_group_forward_msg', { group_id: Number(groupId), messages }, 30000)
    return result?.message_id != null ? String(result.message_id) : ''
  }
  const action = kind === 'group' ? 'send_group_msg' : 'send_private_msg'
  const result = await client.call(action, { ...target, message: segments }, 30000)
  return result?.message_id != null ? String(result.message_id) : ''
}
