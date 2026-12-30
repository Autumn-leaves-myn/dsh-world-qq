/** QQ voice transcription: platform transcript first, then optional HTTP ASR. */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

async function platformText(client, messageId, logger) {
  if (!messageId || !/^-?\d+$/.test(String(messageId))) return ''
  for (const action of ['fetch_ptt_text', 'get_record_text']) {
    try {
      const result = await client.call(action, { message_id: Number(messageId) }, 2500)
      const text = String(typeof result === 'string' ? result : result?.text ?? '').trim()
      if (text) return text
    } catch (error) {
      logger?.debug?.(`dsh-world-qq: ${action} unavailable: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return ''
}

async function recordBytes(client, record) {
  const result = await client.call('get_record', { file: record.file || record.url || '', out_format: 'wav' }, 15000)
  if (!result) throw new Error('OneBot get_record returned nothing')
  if (typeof result.base64 === 'string' && result.base64) return Buffer.from(result.base64, 'base64')
  let source = String(result.file || result.url || record.url || record.file || '').trim()
  if (!source) throw new Error('OneBot get_record returned no file')
  if (/^base64:\/\//i.test(source)) return Buffer.from(source.slice('base64://'.length), 'base64')
  if (/^file:\/\//i.test(source)) source = fileURLToPath(source)
  if (/^https?:\/\//i.test(source)) {
    const response = await fetch(source, { signal: AbortSignal.timeout(15000) })
    if (!response.ok) throw new Error(`语音下载失败（HTTP ${response.status}）`)
    return Buffer.from(await response.arrayBuffer())
  }
  if (existsSync(source)) return readFile(source)
  throw new Error('找不到语音文件')
}

async function cloudTranscribe(config, wav, logger) {
  const endpoint = String(config?.endpoint ?? '').trim()
  if (!endpoint) return ''
  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'voice.wav')
  if (config.model) form.append('model', String(config.model))
  if (config.language) form.append('language', String(config.language))
  const headers = {}
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: form,
    signal: AbortSignal.timeout(60000),
  })
  const raw = await response.text().catch(() => '')
  if (!response.ok) throw new Error(`语音识别 HTTP ${response.status}${raw ? `：${raw.slice(0, 120)}` : ''}`)
  let json
  try { json = JSON.parse(raw) } catch { throw new Error('语音识别返回的不是 JSON') }
  const text = String(json.text ?? json.transcript ?? '').trim()
  if (!text) logger?.debug?.('dsh-world-qq: 语音识别没有返回文字')
  return text
}

export async function transcribeVoice({ client, record, messageId, asr, logger, getSpeechToText }) {
  const platform = await platformText(client, messageId, logger)
  if (platform) return platform
  let speech = undefined
  try {
    speech = getSpeechToText?.()
  } catch {
    speech = undefined
  }
  const hasLocal = speech && typeof speech.resolve === 'function' && typeof speech.transcribe === 'function'
  if (!asr?.endpoint && !hasLocal) return ''
  let wav
  try {
    wav = await recordBytes(client, record)
  } catch (error) {
    logger?.warn?.(`dsh-world-qq: 语音文件获取失败：${error instanceof Error ? error.message : String(error)}`)
    return ''
  }
  if (hasLocal) {
    try {
      const snapshot = typeof speech.snapshot === 'function' ? speech.snapshot() : undefined
      const providers = Array.isArray(snapshot?.providers) ? snapshot.providers : []
      const configured = typeof asr?.provider === 'string' ? asr.provider.trim() : ''
      const provider = (configured ? providers.find(item => item.id === configured) : undefined)
        ?? providers.find(item => item.id === 'sensevoice-local')
        ?? providers.find(item => !item.preparation || ['ready', 'standby', 'waking'].includes(item.preparation.phase))
        ?? providers[0]
      if (provider) {
        const phase = provider.preparation?.phase
        if (provider.preparation && !['ready', 'standby', 'waking'].includes(phase)) {
          // First use downloads the local SenseVoice model in the background; this
          // voice is reported as unrecognized and the next one can use it.
          try {
            speech.prepare?.(provider.id)
            logger?.info?.(`dsh-world-qq: 正在准备本地语音识别模型 ${provider.id}`)
          } catch (error) {
            logger?.warn?.(`dsh-world-qq: 准备语音识别模型失败：${error instanceof Error ? error.message : String(error)}`)
          }
        } else {
          const spec = speech.resolve({ providerId: provider.id, audio: new Uint8Array(wav) })
          const result = await speech.transcribe(spec, AbortSignal.timeout(120000))
          const text = typeof result === 'string'
            ? result.trim()
            : String(result?.text ?? result?.transcript ?? '').trim()
          if (text) return text
        }
      }
    } catch (error) {
      logger?.debug?.(`dsh-world-qq: 本地语音识别未成功：${error instanceof Error ? error.message : String(error)}`)
    }
  }
  if (asr?.endpoint) {
    try {
      const text = await cloudTranscribe(asr, wav, logger)
      if (text) return text
    } catch (error) {
      logger?.warn?.(`dsh-world-qq: 语音识别失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return ''
}
