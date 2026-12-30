/** Atomic JSON / JSONL helpers shared by the World QQ state files. */
import {
  appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, statSync, writeFileSync,
} from 'node:fs'
import { dirname } from 'node:path'

export function readJsonFile(file, fallback) {
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    return parsed ?? fallback
  } catch {
    return fallback
  }
}

export function writeJsonFile(file, value) {
  mkdirSync(dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.tmp`
  writeFileSync(temporary, JSON.stringify(value, null, 2))
  renameSync(temporary, file)
}

/** Keep an append-only log bounded: rotate once the file passes its size cap. */
export function appendJsonl(file, row, { maxBytes = 8 * 1024 * 1024 } = {}) {
  mkdirSync(dirname(file), { recursive: true })
  try {
    if (existsSync(file) && statSync(file).size > maxBytes) renameSync(file, `${file}.1`)
  } catch {
    // A failed rotation must not stop the caller from appending.
  }
  appendFileSync(file, `${JSON.stringify(row)}\n`)
}

function readTailBytes(file, size, maxBytes) {
  const buffer = Buffer.alloc(maxBytes)
  const fd = openSync(file, 'r')
  let offset = 0
  try {
    const position = size - maxBytes
    while (offset < buffer.length) {
      const read = readSync(fd, buffer, offset, buffer.length - offset, position + offset)
      if (!read) break
      offset += read
    }
  } finally {
    closeSync(fd)
  }
  return buffer.subarray(0, offset).toString('utf8')
}

/**
 * Read the newest rows of a JSONL file. `maxRows` bounds how many parsed rows a
 * caller can see at once; `maxBytes` bounds how much of the file is read.
 */
export function readJsonlTail(file, { maxRows = 2000, maxBytes = 32 * 1024 * 1024 } = {}) {
  if (!existsSync(file)) return []
  let text
  try {
    const size = statSync(file).size
    if (size > maxBytes) {
      text = readTailBytes(file, size, maxBytes)
      const firstBreak = text.indexOf('\n')
      if (firstBreak >= 0) text = text.slice(firstBreak + 1)
    } else {
      text = readFileSync(file, 'utf8')
    }
  } catch {
    return []
  }
  const rows = []
  const lines = text.split('\n')
  const start = Math.max(0, lines.length - maxRows - 1)
  for (let index = start; index < lines.length; index++) {
    const line = lines[index].trim()
    if (!line) continue
    try {
      const parsed = JSON.parse(line)
      if (parsed && typeof parsed === 'object') rows.push(parsed)
    } catch {
      // Skip a truncated trailing line instead of failing the whole read.
    }
  }
  return rows
}

/** Bound an in-memory array so it never grows past `limit` (keeps the tail). */
export function keepTail(list, limit) {
  if (list.length <= limit) return list
  return list.slice(list.length - limit)
}
