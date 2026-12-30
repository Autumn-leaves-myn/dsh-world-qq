/** Secrets are stored as DSH credential records, never written into profile config. */
export const ONEBOT_TOKEN_KEY = 'dsh-world-qq/onebot-token'
export const ASR_API_KEY_KEY = 'dsh-world-qq/asr-api-key'
export const IMAGEGEN_API_KEY_KEY = 'dsh-world-qq/imagegen-api-key'
export const BILIBILI_COOKIE_KEY = 'dsh-world-qq/bilibili-cookie'
export const RVC_TOKEN_KEY = 'dsh-world-qq/rvc-token'

export async function readSecret(ctx, key) {
  try {
    const credentials = ctx.get('credentials')
    if (!credentials || typeof credentials.readRecord !== 'function') return ''
    const record = await credentials.readRecord(key)
    return record?.kind === 'api-key' && typeof record.key === 'string' ? record.key : ''
  } catch {
    return ''
  }
}

export async function writeSecret(ctx, key, value) {
  const credentials = ctx.get('credentials')
  if (!credentials || typeof credentials.modifyRecord !== 'function') {
    throw new Error('当前 profile 不支持凭据存储')
  }
  await credentials.modifyRecord(key, async () => ({ kind: 'api-key', key: value }))
}
