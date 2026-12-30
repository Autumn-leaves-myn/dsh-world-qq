/** Wait for one world agent turn fed by {agent.followup} and return its final text. */
export async function askTurn(ctx, agent, words, options = {}) {
  const timeoutMs = options.timeoutMs ?? 10 * 60_000
  let admitted = false
  let failed = false
  let cut = false
  let reply = ''
  let finish
  const finished = new Promise(resolveFinish => { finish = resolveFinish })
  let timer
  const dispose = ctx.on('session/event', (session, event) => {
    if (session.id !== agent.id || cut) return
    if (event.type === 'user/message') {
      if (event.data.id === words.id) {
        admitted = true
      } else if (admitted && event.data.source?.kind === 'user') {
        cut = true
        finish()
      }
      return
    }
    if (!admitted) return
    if (event.type === 'assistant/message') {
      const message = event.data.message
      const content = Array.isArray(message?.content) ? message.content : []
      reply = content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
      if (event.data.interrupted || message?.interrupted) failed = true
    } else if (event.type === 'turn/end') {
      if (event.data.reason?.kind !== 'completed') failed = true
      finish()
    }
  })
  try {
    if (options.context && options.context.content?.length) agent.inject(options.context)
    if (options.steer) agent.steer(words)
    else agent.followup(words)
    await Promise.race([
      finished,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('世界会话回复超时')), timeoutMs)
        timer.unref?.()
      }),
    ])
    if (!admitted || failed || (cut && !reply.trim())) {
      throw new Error(`世界会话这一轮没有正常完成（admitted=${admitted}, failed=${failed}, cut=${cut}）`)
    }
  } finally {
    clearTimeout(timer)
    dispose?.()
  }
  try {
    await ctx.sessions?.flush?.(agent.session)
  } catch {}
  return reply
}
