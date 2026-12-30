/** Small in-memory diagnostics ring for the configuration page. */
export function createDiagnostics(limit = 200) {
  const entries = []
  return {
    push(level, message) {
      const text = String(message ?? '')
      if (!text) return
      entries.push({ at: new Date().toISOString(), level, message: text.slice(0, 1000) })
      if (entries.length > limit) entries.splice(0, entries.length - limit)
    },
    list(max = 100) {
      return entries.slice(-Math.max(1, Math.min(200, max)))
    },
    clear() {
      entries.length = 0
    },
  }
}
