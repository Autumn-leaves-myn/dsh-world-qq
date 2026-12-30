/**
 * Speech synthesis through dsh-xiaomi-tts (speechSynthesis) or the generic DSH
 * textToSpeech registry.
 *
 * The host service accepts an optional provider / model / voice / speech
 * instruction / rate. Older hosts ignore the extra fields, so any failure with
 * the extras is retried once with the plain request.
 */
function wavFromPcm(pcm, sampleRate) {
  const rate = Math.max(1, Math.round(Number(sampleRate) || 24000))
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}

function valueOf(source, fallback) {
  if (typeof source === 'function') {
    try { return source() } catch { return fallback }
  }
  return source ?? fallback
}

export function createVoiceSynthesizer(ctx, options = {}) {
  const {
    provider = () => '',
    voice = () => '',
    instruction = () => '',
    rate = () => 0,
    format = () => 'auto',
    onHistory,
  } = options

  function record(entry) {
    try { onHistory?.(entry) } catch {}
  }

  function attemptsFor(capabilities) {
    const wanted = String(valueOf(format, 'auto') || 'auto').toLowerCase()
    const formats = Array.isArray(capabilities?.formats) ? capabilities.formats : []
    if (wanted !== 'auto' && formats.includes(wanted)) {
      return [wanted, ...formats.filter(item => item !== wanted)]
    }
    if (formats.length) {
      return formats.includes('silk') ? ['silk', ...formats.filter(item => item !== 'silk')] : formats
    }
    return ['silk', 'wav']
  }

  return async function synthesizeVoice(text) {
    const source = String(text ?? '').trim()
    if (!source) throw new Error('要合成的文字为空')
    const signal = () => AbortSignal.timeout(120000)
    let lastError
    const speech = (() => { try { return ctx.get('speechSynthesis') } catch { return undefined } })()
    if (speech && typeof speech.synthesize === 'function') {
      let capabilities
      try {
        capabilities = typeof speech.capabilities === 'function' ? speech.capabilities() : undefined
      } catch {}
      const providerId = String(valueOf(provider, '') || '').trim()
      const voiceId = String(valueOf(voice, '') || '').trim()
      const speechInstruction = String(valueOf(instruction, '') || '').trim()
      const voiceRate = Number(valueOf(rate, 0)) || 0
      const extras = {
        ...(providerId ? { provider: providerId } : {}),
        ...(voiceId ? { voice: voiceId } : {}),
        ...(speechInstruction ? { speechInstruction } : {}),
        ...(voiceRate > 0 ? { voiceRate } : {}),
      }
      const plans = Object.keys(extras).length ? [extras, {}] : [{}]
      for (const audioFormat of attemptsFor(capabilities)) {
        for (const plan of plans) {
          try {
            const audio = await speech.synthesize({ text: source, format: audioFormat, signal: signal(), ...plan })
            const bytes = audio?.data == null ? null : Buffer.from(audio.data)
            if (bytes?.length) {
              const result = {
                data: bytes,
                format: audio.format || audioFormat,
                provider: String(audio.provider ?? providerId),
                ...(audio.durationMs ? { durationMs: Number(audio.durationMs) } : {}),
              }
              record({ ok: true, provider: result.provider, format: result.format, chars: Array.from(source).length, bytes: bytes.length, durationMs: result.durationMs, text: source })
              return result
            }
            lastError = new Error('语音合成返回空音频')
          } catch (error) {
            lastError = error
          }
        }
      }
    }
    const registry = (() => { try { return ctx.get('textToSpeech') } catch { return undefined } })()
    if (registry && typeof registry.resolve === 'function' && typeof registry.synthesize === 'function') {
      try {
        const spec = registry.resolve({ text: source })
        const chunks = []
        for await (const chunk of registry.synthesize(spec, signal())) chunks.push(Buffer.from(chunk))
        const pcm = Buffer.concat(chunks)
        if (!pcm.length) throw new Error('语音合成返回空音频')
        const result = { data: wavFromPcm(pcm, spec?.provider?.info?.audio?.sampleRate), format: 'wav', provider: String(spec?.provider?.id ?? 'textToSpeech') }
        record({ ok: true, provider: result.provider, format: result.format, chars: Array.from(source).length, bytes: result.data.length, text: source })
        return result
      } catch (error) {
        lastError = error
      }
    }
    const reason = lastError instanceof Error ? lastError.message : String(lastError ?? '')
    record({ ok: false, error: reason || '没有可用的语音合成服务', chars: Array.from(source).length, text: source })
    throw lastError ?? new Error('没有可用的语音合成服务；请安装并启用 dsh-xiaomi-tts')
  }
}
