/** Parse dsh-world style reply tags into outbound message blocks. */

const TAG_RE = /\[\[(img|image|voice|record|audio|video|file|sticker|song|qzone|tts|face|at|reply):([^\[\]]*)\]\]|\[\[(quote|silent|noreply|不回|留空)\]\]/gi

const MEDIA_KIND = {
  img: 'image',
  image: 'image',
  voice: 'record',
  record: 'record',
  audio: 'record',
  video: 'video',
  file: 'file',
}

function shieldFencedSource(input) {
  const text = input.replace(/\r\n/g, '\n')
  const blocks = []
  let prefix = '\uE000'
  while (text.includes(prefix)) prefix += '\uE000'
  let masked = ''
  let cursor = 0
  let fence
  const save = (start, end) => {
    masked += text.slice(cursor, start) + `${prefix}${blocks.length}\uE001`
    blocks.push(text.slice(start, end))
    cursor = end
  }
  for (const match of text.matchAll(/^ {0,3}(```+|~~~+)([^\n]*)/gm)) {
    const marker = match[1]
    const rest = match[2]
    if (!fence) {
      if (marker[0] === '`' && rest.includes('`')) continue
      fence = { marker, start: match.index }
    } else if (marker[0] === fence.marker[0] && marker.length >= fence.marker.length && !rest.trim()) {
      save(fence.start, match.index + match[0].length)
      fence = undefined
    }
  }
  if (fence) save(fence.start, text.length)
  const token = new RegExp(`${prefix}(\\d+)\uE001`, 'g')
  return {
    text: masked + text.slice(cursor),
    restore: (value) => value.replace(token, (_token, index) => blocks[Number(index)]),
  }
}

export function parseReply(raw) {
  const source = typeof raw === 'string' ? raw : ''
  if (!source.trim()) return { blocks: [], silent: true }
  const blocks = []
  const shielded = shieldFencedSource(source)
  const paragraphs = shielded.text.split(/\n\s*\n/)
  for (const rawParagraph of paragraphs) {
    let forwardGroup = null
    const paragraph = rawParagraph.replace(/\[\[forward(?::([^\[\]]*))?\]\]/gi, (_, group) => {
      forwardGroup = group ?? ''
      return ''
    }).trim()
    if (forwardGroup !== null) {
      if (!paragraph) continue
      blocks.push([{ type: 'forward', group: forwardGroup, content: shielded.restore(paragraph) }])
      continue
    }
    const parts = []
    let text = ''
    let quote = false
    let cursor = 0
    TAG_RE.lastIndex = 0
    const flushText = () => {
      if (!text) return
      parts.push({ type: 'text', text: shielded.restore(text) })
      text = ''
    }
    for (const match of paragraph.matchAll(TAG_RE)) {
      text += paragraph.slice(cursor, match.index)
      cursor = match.index + match[0].length
      if (match[3]) {
        const token = match[3].toLowerCase()
        if (token === 'quote') quote = true
        // silent markers are removed; if nothing else remains the block is dropped
        continue
      }
      const kind = MEDIA_KIND[match[1].toLowerCase()]
      const value = (match[2] ?? '').trim()
      if (kind) {
        if (!value) continue
        flushText()
        parts.push({ type: kind, source: value })
      } else if (match[1].toLowerCase() === 'sticker') {
        if (!value) continue
        flushText()
        parts.push({ type: 'sticker', source: value })
      } else if (match[1].toLowerCase() === 'song') {
        if (!value) continue
        flushText()
        parts.push({ type: 'song', source: value })
      } else if (match[1].toLowerCase() === 'qzone') {
        if (!value) continue
        flushText()
        parts.push({ type: 'qzone', content: value })
      } else if (match[1].toLowerCase() === 'tts') {
        if (!value) continue
        flushText()
        parts.push({ type: 'tts', text: shielded.restore(value) })
      } else if (match[1].toLowerCase() === 'face') {
        if (!value) continue
        flushText()
        parts.push({ type: 'face', id: value })
      } else if (match[1].toLowerCase() === 'at') {
        if (!value) continue
        flushText()
        parts.push({ type: 'at', qq: value.replace(/^qq:/i, '') })
      } else if (match[1].toLowerCase() === 'reply') {
        flushText()
        parts.push({ type: 'reply', id: value })
      }
    }
    text += paragraph.slice(cursor)
    flushText()
    if (quote) parts.unshift({ type: 'reply', id: '' })
    if (!parts.length) continue
    blocks.push(parts)
  }
  return { blocks, silent: blocks.length === 0 }
}

export function chunkText(text, limit = 1200) {
  const chars = Array.from(text)
  if (chars.length <= limit) return [text]
  const chunks = []
  let rest = text
  while (Array.from(rest).length > limit) {
    const arr = Array.from(rest)
    let cut = limit
    for (let i = limit; i >= Math.floor(limit * 0.5); i--) {
      if ('\n。！？!?；;，,、 '.includes(arr[i - 1])) {
        cut = i
        break
      }
    }
    chunks.push(arr.slice(0, cut).join(''))
    rest = arr.slice(cut).join('')
  }
  if (rest) chunks.push(rest)
  return chunks
}

const FENCE_RE = /```[\s\S]*?```|~~~[\s\S]*?~~~/g
const SENTENCE_RE = /[^。！？!?…\n]+(?:[。！？!?…]+[”’」』》】）)"']*|(?=\n|$))/g

/** Split a reply by sentence-ending punctuation; fenced code stays intact. */
export function splitIntoSentences(text, maxChunks = 12) {
  const raw = String(text ?? '')
  if (!raw.trim()) return []
  const fenced = []
  const masked = raw.replace(FENCE_RE, match => `\uE000${fenced.push(match) - 1}\uE001`)
  const restore = (value) => value.replace(/\uE000(\d+)\uE001/g, (_, index) => fenced[Number(index)] ?? '')
  const pieces = []
  for (const match of masked.matchAll(SENTENCE_RE)) {
    const piece = restore(match[0]).trim()
    if (piece) pieces.push(piece)
  }
  if (!pieces.length) return [raw.trim()]
  if (pieces.length > maxChunks) {
    return [...pieces.slice(0, maxChunks - 1), pieces.slice(maxChunks - 1).join(' ')]
  }
  return pieces
}
