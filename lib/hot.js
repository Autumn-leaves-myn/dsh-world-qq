/** Fields that can be changed live without restarting the plugin. */
export const HOT_QQ_FIELDS = new Set([
  'autoReply',
  'mutedUntil',
  'allowPrivate',
  'allowGroups',
  'groupTrigger',
  'groupTriggers',
  'groupKeywords',
  'aliases',
  'contextMessages',
  'batchQuietMs',
  'batchMaxMessages',
  'forwardOwn',
  'ownerAlwaysReply',
  'splitSentences',
  'ttsEnabled',
  'ttsMaxChars',
  'qzoneWatch',
  'qzoneWatchMinutes',
])

/** Only these keys are read back from the hot-settings file. */
export function pickHotQq(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out = {}
  for (const key of HOT_QQ_FIELDS) {
    if (Object.hasOwn(value, key)) out[key] = value[key]
  }
  return out
}
