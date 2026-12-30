/**
 * TTS 语音发送历史。
 *
 * 每条 `[[tts:...]]` 无论成功、改发文字还是失败都会留一条记录，便于在配置页
 * 排查「为什么这条没发出语音」。只保存文本摘要，不保存音频本体。
 */
import { appendJsonl, readJsonlTail } from './jsonfile.js'

export function createVoiceHistory({ file, maxBytes = 2 * 1024 * 1024, logger }) {
  function record(entry) {
    const row = {
      at: Number.isFinite(Number(entry?.at)) ? Number(entry.at) : Date.now(),
      ok: entry?.ok === true,
      ...(entry?.kind ? { kind: String(entry.kind) } : {}),
      ...(entry?.id ? { id: String(entry.id) } : {}),
      ...(entry?.provider ? { provider: String(entry.provider) } : {}),
      ...(entry?.format ? { format: String(entry.format) } : {}),
      ...(Number.isFinite(Number(entry?.chars)) ? { chars: Number(entry.chars) } : {}),
      ...(Number.isFinite(Number(entry?.durationMs)) ? { durationMs: Number(entry.durationMs) } : {}),
      ...(Number.isFinite(Number(entry?.bytes)) ? { bytes: Number(entry.bytes) } : {}),
      ...(entry?.error ? { error: String(entry.error).slice(0, 300) } : {}),
      text: String(entry?.text ?? '').slice(0, 200),
    }
    try {
      appendJsonl(file, row, { maxBytes })
    } catch (error) {
      logger?.warn?.(`dsh-world-qq: 写入语音历史失败：${error instanceof Error ? error.message : String(error)}`)
    }
    return row
  }

  function list(limit = 20) {
    return readJsonlTail(file, { maxRows: 500 })
      .slice(-Math.max(1, Math.min(200, limit)))
      .reverse()
  }

  return { record, list, file }
}
