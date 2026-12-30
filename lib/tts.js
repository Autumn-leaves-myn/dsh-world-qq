/** Speech synthesis through dsh-xiaomi-tts (speechSynthesis) or the generic DSH textToSpeech registry. */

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

export function createVoiceSynthesizer(ctx) {
  return async function synthesizeVoice(text) {
    const signal = () => AbortSignal.timeout(120000)
    let lastError
    const speech = (() => { try { return ctx.get('speechSynthesis') } catch { return undefined } })()
    if (speech && typeof speech.synthesize === 'function') {
      let formats = []
      try {
        const capabilities = typeof speech.capabilities === 'function' ? speech.capabilities() : undefined
        formats = Array.isArray(capabilities?.formats) ? capabilities.formats : []
      } catch {}
      const attempts = formats.includes('silk') ? ['silk', 'wav'] : (formats.includes('wav') ? ['wav', 'silk'] : ['silk', 'wav'])
      for (const format of attempts) {
        try {
          const audio = await speech.synthesize({ text, format, signal: signal() })
          const bytes = audio?.data == null ? null : Buffer.from(audio.data)
          if (bytes?.length) return { data: bytes, format: audio.format || format }
          lastError = new Error('语音合成返回空音频')
        } catch (error) {
          lastError = error
        }
      }
    }
    const registry = (() => { try { return ctx.get('textToSpeech') } catch { return undefined } })()
    if (registry && typeof registry.resolve === 'function' && typeof registry.synthesize === 'function') {
      try {
        const spec = registry.resolve({ text })
        const chunks = []
        for await (const chunk of registry.synthesize(spec, signal())) chunks.push(Buffer.from(chunk))
        const pcm = Buffer.concat(chunks)
        if (!pcm.length) throw new Error('语音合成返回空音频')
        return { data: wavFromPcm(pcm, spec?.provider?.info?.audio?.sampleRate), format: 'wav' }
      } catch (error) {
        lastError = error
      }
    }
    throw lastError ?? new Error('没有可用的语音合成服务；请安装并启用 dsh-xiaomi-tts')
  }
}
