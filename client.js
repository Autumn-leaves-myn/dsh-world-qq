window.__ModuleLoader__.load({
  id: 'dsh-world-qq',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useState } = React

    const PANEL_ID = 'dsh-world-qq'
    const API = '/plugins/dsh-world-qq/api'

    const CSS = `
      .wqq-page { height: 100%; overflow: auto; box-sizing: border-box; padding: 24px; background: var(--dsw-alias-bg-base, #f6f7f9); color: var(--dsw-alias-label-primary, #1f2328); font-family: inherit; }
      .wqq-wrap { max-width: 1180px; margin: 0 auto; width: 100%; }
      .wqq-hero { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding: 20px; border: 1px solid var(--dsw-alias-border-l1, #e1e4e8); border-radius: 16px; background: var(--dsw-alias-bg-layer-1, #fff); box-shadow: 0 1px 2px rgba(0,0,0,.04); margin-bottom: 16px; }
      .wqq-hero-left { display: flex; align-items: center; gap: 14px; min-width: 0; }
      .wqq-logo { width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; color: var(--dsw-alias-brand-primary, #4d6bfe); background: var(--dsw-alias-bg-layer-2, #f0f2f5); border: 1px solid var(--dsw-alias-border-l1, #e1e4e8); flex: 0 0 auto; }
      .wqq-title { margin: 0; font-size: 21px; font-weight: 680; letter-spacing: -0.01em; }
      .wqq-subtitle { margin: 5px 0 0; color: var(--dsw-alias-label-secondary, #6b7280); font-size: 12.5px; line-height: 1.45; }
      .wqq-layout { display: flex; align-items: flex-start; gap: 18px; }
      .wqq-nav { width: 208px; flex: 0 0 208px; display: flex; flex-direction: column; gap: 2px; position: sticky; top: 12px; padding: 12px 8px; background: var(--dsw-alias-bg-layer-1, #fff); border: 1px solid var(--dsw-alias-border-l1, #e1e4e8); border-radius: 14px; box-shadow: 0 1px 2px rgba(0,0,0,.03); }
      .wqq-nav-group { display: flex; flex-direction: column; gap: 1px; padding-bottom: 10px; }
      .wqq-nav-group:last-child { padding-bottom: 0; }
      .wqq-nav-group-label { padding: 0 10px 5px; font-size: 10.5px; font-weight: 650; letter-spacing: .12em; color: var(--dsw-alias-label-secondary, #6b7280); opacity: .75; }
      .wqq-nav button { position: relative; appearance: none; border: none; background: transparent; color: var(--dsw-alias-label-primary, #1f2328); text-align: left; padding: 8px 10px; border-radius: 9px; cursor: pointer; font: inherit; font-size: 13px; line-height: 1.35; display: flex; align-items: center; gap: 9px; transition: background-color .16s ease, color .16s ease; }
      .wqq-nav button:hover { background: var(--dsw-alias-bg-layer-2, #f0f2f5); }
      .wqq-nav button:focus-visible { outline: 2px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 55%, transparent); outline-offset: 1px; }
      .wqq-nav button.active { background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 9%, transparent); color: var(--dsw-alias-brand-primary, #4d6bfe); font-weight: 620; }
      .wqq-nav button.active::after { content: ''; position: absolute; left: 0; top: 50%; transform: translateY(-50%); width: 2px; height: 15px; border-radius: 2px; background: currentColor; }
      .wqq-nav-icon { width: 16px; height: 16px; flex: 0 0 auto; opacity: .6; transition: opacity .16s ease; }
      .wqq-nav button:hover .wqq-nav-icon { opacity: .8; }
      .wqq-nav button.active .wqq-nav-icon { opacity: 1; }
      .wqq-nav-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      @media (prefers-reduced-motion: reduce) { .wqq-nav button, .wqq-nav-icon { transition: none; } }
      .wqq-content { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 14px; }
      .wqq-card { background: var(--dsw-alias-bg-layer-1, #fff); border: 1px solid var(--dsw-alias-border-l1, #e1e4e8); border-radius: 14px; padding: 18px; box-shadow: 0 1px 2px rgba(0,0,0,.03); }
      .wqq-card-head { margin-bottom: 14px; }
      .wqq-card-title { margin: 0; font-size: 14px; font-weight: 660; }
      .wqq-card-desc { margin: 5px 0 0; color: var(--dsw-alias-label-secondary, #6b7280); font-size: 12.5px; line-height: 1.55; }
      .wqq-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
      .wqq-grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
      .wqq-stat { background: var(--dsw-alias-bg-layer-2, #f0f2f5); border: 1px solid var(--dsw-alias-border-l1, #e1e4e8); border-radius: 11px; padding: 13px; min-width: 0; }
      .wqq-stat-label { color: var(--dsw-alias-label-secondary, #6b7280); font-size: 12px; margin-bottom: 7px; display: flex; align-items: center; gap: 6px; }
      .wqq-stat-value { font-size: 16px; font-weight: 650; word-break: break-word; }
      .wqq-stat-hint { color: var(--dsw-alias-label-secondary, #6b7280); font-size: 11.5px; margin-top: 7px; line-height: 1.45; }
      .wqq-field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; min-width: 0; }
      .wqq-label { font-size: 13px; font-weight: 560; }
      .wqq-hint { color: var(--dsw-alias-label-secondary, #6b7280); font-size: 12px; line-height: 1.5; }
      .wqq-input, .wqq-select, .wqq-textarea { width: 100%; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2, #c9ced6); border-radius: 8px; background: var(--dsw-alias-bg-base, #f6f7f9); color: var(--dsw-alias-label-primary, #1f2328); padding: 8px 10px; font-size: 13px; font-family: inherit; outline: none; transition: border-color .15s, box-shadow .15s; }
      .wqq-input:focus, .wqq-select:focus, .wqq-textarea:focus { border-color: var(--dsw-alias-brand-primary, #4d6bfe); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 16%, transparent); }
      .wqq-textarea { min-height: 84px; resize: vertical; line-height: 1.5; }
      .wqq-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
      .wqq-row-text { min-width: 0; }
      .wqq-switch { width: 40px; height: 22px; border-radius: 11px; border: none; padding: 2px; cursor: pointer; display: flex; align-items: center; flex: 0 0 auto; box-sizing: border-box; transition: background .15s; }
      .wqq-switch span { width: 18px; height: 18px; border-radius: 50%; background: #fff; display: block; box-shadow: 0 1px 2px rgba(0,0,0,.2); }
      .wqq-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 620; white-space: nowrap; }
      .wqq-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
      .wqq-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
      .wqq-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2, #c9ced6); background: var(--dsw-alias-bg-layer-2, #f0f2f5); font-size: 12px; }
      .wqq-chip button { appearance: none; border: none; background: transparent; color: var(--dsw-alias-label-secondary, #6b7280); cursor: pointer; padding: 0 2px; font-size: 14px; line-height: 1; }
      .wqq-chip button:hover { color: var(--dsw-alias-state-error-primary, #cf222e); }
      .wqq-add-row { display: flex; gap: 8px; align-items: center; }
      .wqq-add-row > :first-child { flex: 1 1 0; min-width: 0; }
      .wqq-trigger-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--dsw-alias-border-l1, #e1e4e8); }
      .wqq-trigger-row:last-child { border-bottom: none; padding-bottom: 0; }
      .wqq-trigger-name { font-size: 13px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .wqq-trigger-id { color: var(--dsw-alias-label-secondary, #6b7280); font-size: 11.5px; margin-left: 6px; }
      .wqq-trigger-row select { width: 180px; flex: 0 0 auto; }
      .wqq-btn { appearance: none; cursor: pointer; border-radius: 8px; padding: 8px 14px; font-size: 13px; font-weight: 600; font-family: inherit; white-space: nowrap; transition: opacity .15s, border-color .15s; }
      .wqq-btn:hover:not(:disabled) { opacity: .88; }
      .wqq-btn:disabled { cursor: not-allowed; opacity: .5; }
      .wqq-btn-primary { background: var(--dsw-alias-brand-primary, #4d6bfe); color: #fff; border: 1px solid var(--dsw-alias-brand-primary, #4d6bfe); }
      .wqq-btn-secondary { background: var(--dsw-alias-bg-layer-1, #fff); color: var(--dsw-alias-label-primary, #1f2328); border: 1px solid var(--dsw-alias-border-l2, #c9ced6); }
      .wqq-btn-small { padding: 7px 10px; font-size: 12px; }
      .wqq-footer { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; position: sticky; bottom: 0; padding: 12px 0 4px; background: linear-gradient(to top, var(--dsw-alias-bg-base, #f6f7f9) 72%, transparent); }
      .wqq-note { border-radius: 11px; padding: 10px 12px; font-size: 12.5px; line-height: 1.55; border: 1px solid; }
      .wqq-note-warn { border-color: var(--dsw-alias-state-warn-primary, #b7791f); background: var(--dsw-alias-bg-layer-1, #fff); color: var(--dsw-alias-state-warn-primary, #b7791f); }
      .wqq-note-error { border-color: var(--dsw-alias-state-error-primary, #cf222e); background: var(--dsw-alias-bg-layer-1, #fff); color: var(--dsw-alias-state-error-primary, #cf222e); }
      .wqq-note-ok { border-color: var(--dsw-alias-state-success-primary, #1a7f37); background: var(--dsw-alias-bg-layer-1, #fff); color: var(--dsw-alias-state-success-primary, #1a7f37); }
      @media (max-width: 860px) { .wqq-page { padding: 14px; } .wqq-layout { flex-direction: column; align-items: stretch; width: 100%; min-width: 0; } .wqq-nav { width: 100%; min-width: 0; max-width: 100%; flex: 0 0 auto; flex-direction: row; flex-wrap: wrap; gap: 6px; padding: 0 0 6px; position: static; background: none; border: none; box-shadow: none; border-radius: 0; } .wqq-nav-group { flex-direction: row; gap: 4px; padding-bottom: 0; } .wqq-nav-group-label { display: none; } .wqq-nav button { padding: 7px 11px; background: var(--dsw-alias-bg-layer-1, #fff); border: 1px solid var(--dsw-alias-border-l1, #e1e4e8); } .wqq-nav button.active { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 38%, transparent); } .wqq-nav button.active::after { display: none; } .wqq-grid2 { grid-template-columns: 1fr; } }
    `

    const COLORS = {
      brand: 'var(--dsw-alias-brand-primary, #4d6bfe)',
      success: 'var(--dsw-alias-state-success-primary, #1a7f37)',
      warn: 'var(--dsw-alias-state-warn-primary, #b7791f)',
      error: 'var(--dsw-alias-state-error-primary, #cf222e)',
      idle: 'var(--dsw-alias-state-idle-primary, #8c959f)',
      sub: 'var(--dsw-alias-label-secondary, #6b7280)',
    }
    const pillStyle = (color) => ({
      color, border: `1px solid color-mix(in srgb, ${color} 35%, transparent)`,
      background: `color-mix(in srgb, ${color} 12%, transparent)`,
    })

    const NAV_GROUPS = [
      ['运行', [['overview', '概览', 'overview']]],
      ['接入', [['connection', 'QQ 连接', 'plug'], ['chats', '群聊与白名单', 'chats']]],
      ['内容', [
        ['media', '文件与表情', 'folder'],
        ['voice', '语音与识别', 'mic'],
        ['enhance', '世界增强', 'spark'],
      ]],
      ['系统', [['advanced', '高级', 'sliders'], ['diagnostics', '诊断与日志', 'pulse']]],
    ]

    const NAV_ICONS = {
      overview: ['M2.6 3.4h4.1v4.1H2.6z', 'M9.3 3.4h4.1v4.1H9.3z', 'M2.6 9.8h4.1v2.8H2.6z', 'M9.3 9.8h4.1v2.8H9.3z'],
      plug: ['M5.6 2.4v3', 'M10.4 2.4v3', 'M4 5.4h8v2.2a4 4 0 0 1-8 0z', 'M8 11.6v1.9'],
      chats: ['M5.9 7.7a2.35 2.35 0 1 0 0-4.7 2.35 2.35 0 0 0 0 4.7z', 'M1.9 13.4c0-2.1 1.8-3.6 4-3.6s4 1.5 4 3.6', 'M10.7 3.2a2.2 2.2 0 0 1 0 4.3', 'M11.5 9.9c1.6.3 2.7 1.7 2.7 3.5'],
      folder: ['M2.1 4.9a1.5 1.5 0 0 1 1.5-1.5h2.3l1.3 1.7h5.2a1.5 1.5 0 0 1 1.5 1.5v4.8a1.5 1.5 0 0 1-1.5 1.5H3.6a1.5 1.5 0 0 1-1.5-1.5z'],
      mic: ['M8 2.4a1.9 1.9 0 0 1 1.9 1.9v3.3a1.9 1.9 0 1 1-3.8 0V4.3A1.9 1.9 0 0 1 8 2.4z', 'M4.5 7.4a3.5 3.5 0 0 0 7 0', 'M8 10.9v2.1'],
      spark: ['M8 2.2l1.25 3.05L12.3 6.5l-3.05 1.25L8 10.8 6.75 7.75 3.7 6.5l3.05-1.25z', 'M12.5 10.2l.55 1.3 1.3.55-1.3.55-.55 1.3-.55-1.3-1.3-.55 1.3-.55z'],
      sliders: ['M2.4 4.6h11.2', 'M2.4 8h11.2', 'M2.4 11.4h11.2', 'M5.6 3.1v3', 'M10.2 6.5v3', 'M6.6 9.9v3'],
      pulse: ['M2 8h2.2l1.5-3.6L8.1 12l1.4-4h4.5'],
    }

    function NavIcon(name) {
      return h('svg', {
        className: 'wqq-nav-icon', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, (NAV_ICONS[name] || []).map((path, index) => h('path', { key: index, d: path })))
    }

    const LEVEL_OPTIONS = [
      [1, '一级 · 白名单用户'],
      [2, '二级 · 受限能力'],
      [3, '三级 · 可信用户'],
      [4, '四级 · 管理员'],
      [5, '五级 · 主人'],
    ]

    const MODE_OPTIONS = [
      ['silent', 'silent 只看不回'],
      ['quiet', 'quiet 只回被叫到'],
      ['normal', 'normal 跟随默认'],
      ['chatty', 'chatty 偶尔插话'],
      ['active', 'active 每句都接'],
    ]

    async function getJson(path) {
      const response = await fetch(path)
      const data = await response.json().catch(() => ({}))
      if (!response.ok || data.ok === false) throw new Error(data.error || `请求失败（HTTP ${response.status}）`)
      return data
    }

    function parseObjectText(text, name) {
      const raw = String(text ?? '').trim()
      if (!raw) return {}
      let value
      try { value = JSON.parse(raw) } catch (error) { throw new Error(`${name} 不是合法 JSON：${error.message}`) }
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} 必须是 JSON 对象`)
      return value
    }

    function fromConfig(cfg) {
      const qq = cfg.qq || {}
      const asr = cfg.asr || {}
      return {
        enabled: !!cfg.enabled,
        forceStart: !!cfg.forceStart,
        worldId: cfg.worldId || '',
        agentPreset: cfg.agentPreset || 'standard',
        downloadGroupContextImages: cfg.downloadGroupContextImages !== false,
        qq: {
          wsUrl: qq.wsUrl || '',
          accessToken: '',
          selfId: qq.selfId || '',
          ownerQQ: qq.ownerQQ || '',
          allowPrivate: [...(qq.allowPrivate || [])],
          allowGroups: [...(qq.allowGroups || [])],
          blockPrivate: [...(qq.blockPrivate || [])],
          blockGroups: [...(qq.blockGroups || [])],
          groupTrigger: qq.groupTrigger || 'mention',
          groupKeywordsText: (qq.groupKeywords || []).join(', '),
          groupTriggers: { ...(qq.groupTriggers || {}) },
          aliases: { ...(qq.aliases || {}) },
          autoReply: qq.autoReply !== false,
          contextMessages: qq.contextMessages ?? 6,
          bindHomeSession: qq.bindHomeSession || 'owner',
          mutedUntil: qq.mutedUntil || '',
          replyTimeoutMs: qq.replyTimeoutMs ?? 600000,
          clientPath: qq.clientPath || '',
          webuiUrl: qq.webuiUrl || '',
          batchQuietMs: qq.batchQuietMs ?? 3000,
          batchMaxMessages: qq.batchMaxMessages ?? 5,
          downloadFiles: qq.downloadFiles !== false,
          downloadVideos: qq.downloadVideos !== false,
          downloadStickers: qq.downloadStickers !== false,
          sendStickers: qq.sendStickers !== false,
          mediaMaxMb: qq.mediaMaxMb ?? 25,
          filesDir: qq.filesDir || 'qq收到的文件',
          videosDir: qq.videosDir || 'qq收到的视频',
          stickersDir: qq.stickersDir || 'qq收到的表情',
          forwardOwn: qq.forwardOwn !== false,
          ownerAlwaysReply: qq.ownerAlwaysReply === true,
          splitSentences: qq.splitSentences === true,
          ttsEnabled: qq.ttsEnabled === true,
          ttsMaxChars: qq.ttsMaxChars ?? 200,
          ttsProvider: qq.ttsProvider || '',
          ttsVoice: qq.ttsVoice || '',
          ttsInstruction: qq.ttsInstruction || '',
          ttsRate: qq.ttsRate ?? 0,
          ttsFormat: qq.ttsFormat || 'auto',
          ttsFallbackText: qq.ttsFallbackText !== false,
          authorityEnabled: qq.authorityEnabled !== false,
          chatModeEnabled: qq.chatModeEnabled !== false,
          chattyChance: qq.chattyChance ?? 0.2,
          chattyCooldownMinutes: qq.chattyCooldownMinutes ?? 10,
          chatlogEnabled: qq.chatlogEnabled !== false,
          chatlogMaxMb: qq.chatlogMaxMb ?? 8,
          collectStickers: qq.collectStickers !== false,
          stickerLibraryDir: qq.stickerLibraryDir || 'qq表情库',
          stickerMaxPerAccount: qq.stickerMaxPerAccount ?? 500,
          preprocessGif: qq.preprocessGif !== false,
          preprocessLongImage: qq.preprocessLongImage !== false,
          preprocessVideo: qq.preprocessVideo === true,
          preprocessDir: qq.preprocessDir || 'qq图片预览',
          ffmpegPath: qq.ffmpegPath || '',
          dedupeTtlHours: qq.dedupeTtlHours ?? 6,
          imagegenEnabled: qq.imagegenEnabled === true,
          imagegenBaseUrl: qq.imagegenBaseUrl || '',
          imagegenModel: qq.imagegenModel || '',
          imagegenSize: qq.imagegenSize || '1024x1024',
          imagegenDir: qq.imagegenDir || 'qq生图',
          imagegenMinLevel: qq.imagegenMinLevel ?? 2,
          songEnabled: qq.songEnabled === true,
          songDir: qq.songDir || 'qq点歌',
          rvcEndpoint: qq.rvcEndpoint || '',
          memeEnabled: qq.memeEnabled === true,
          memeSyncUrl: qq.memeSyncUrl || '',
          bilibiliEnabled: qq.bilibiliEnabled === true,
          bilibiliAutoPreview: qq.bilibiliAutoPreview !== false,
          bilibiliSaveCover: qq.bilibiliSaveCover !== false,
          bilibiliDir: qq.bilibiliDir || 'qqB站',
          qzoneWatch: qq.qzoneWatch === true,
          qzoneWatchMinutes: qq.qzoneWatchMinutes ?? 5,
          heartbeatSeconds: qq.heartbeatSeconds ?? 30,
        },
        asr: {
          endpoint: asr.endpoint || '',
          apiKey: '',
          provider: asr.provider || '',
          model: asr.model || '',
          language: asr.language || '',
        },
      }
    }

    function Field(props) {
      return h('label', { className: 'wqq-field' },
        props.label ? h('span', { className: 'wqq-label' }, props.label) : null,
        props.children,
        props.hint ? h('span', { className: 'wqq-hint' }, props.hint) : null,
      )
    }

    function ToggleRow(props) {
      return h('div', { className: 'wqq-row' },
        h('div', { className: 'wqq-row-text' },
          h('div', { className: 'wqq-label' }, props.label),
          props.hint ? h('div', { className: 'wqq-hint', style: { marginTop: 3 } }, props.hint) : null,
        ),
        h('button', {
          type: 'button', role: 'switch', 'aria-checked': props.value, 'aria-label': props.label,
          className: 'wqq-switch',
          style: { background: props.value ? COLORS.brand : 'var(--dsw-alias-border-l2, #c9ced6)', justifyContent: props.value ? 'flex-end' : 'flex-start' },
          onClick: () => props.onChange(!props.value),
        }, h('span')),
      )
    }

    function Card(props) {
      return h('section', { className: 'wqq-card' },
        (props.title || props.desc) ? h('div', { className: 'wqq-card-head' },
          props.title ? h('h3', { className: 'wqq-card-title' }, props.title) : null,
          props.desc ? h('p', { className: 'wqq-card-desc' }, props.desc) : null,
        ) : null,
        props.children,
      )
    }

    function WorldQqIcon() {
      return h('svg', { viewBox: '0 0 36 36', width: 24, height: 24, fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M8 9.5C8 7.57 9.57 6 11.5 6h13C26.43 6 28 7.57 28 9.5v11c0 1.93-1.57 3.5-3.5 3.5H17l-5.4 4.8c-.62.55-1.6.11-1.6-.72V24h-.5C9.57 24 8 22.43 8 20.5v-11Z', fill: 'currentColor' }),
        h('circle', { cx: 13.5, cy: 15, r: 1.5, fill: 'var(--dsw-alias-bg-layer-1, #fff)' }),
        h('circle', { cx: 18, cy: 15, r: 1.5, fill: 'var(--dsw-alias-bg-layer-1, #fff)' }),
        h('circle', { cx: 22.5, cy: 15, r: 1.5, fill: 'var(--dsw-alias-bg-layer-1, #fff)' }),
      )
    }

    function chatLabel(option, id) {
      const name = option?.alias || option?.name || (option?.isOwner ? '主人' : '')
      if (!name || name === id) return id
      return `${name}（${id}）`
    }

    function ChatPicker(props) {
      const { label, hint, selected, options, onChange } = props
      const selectedSet = new Set(selected.map(String))
      const [pick, setPick] = useState('')
      const available = options.filter(option => !selectedSet.has(String(option.id)))
      const currentPick = available.some(option => String(option.id) === pick) ? pick : (available[0] ? String(available[0].id) : '')
      const add = (raw) => {
        const value = String(raw ?? '').trim()
        if (!value || selectedSet.has(value)) return
        onChange([...selected, value])
      }
      const remove = (id) => onChange(selected.filter(item => String(item) !== String(id)))
      return h('div', { className: 'wqq-field' },
        h('span', { className: 'wqq-label' }, label),
        selected.length ? h('div', { className: 'wqq-chips' },
          selected.map(id => {
            const option = options.find(item => String(item.id) === String(id))
            return h('span', { key: id, className: 'wqq-chip' },
              h('span', null, chatLabel(option, id)),
              h('button', { type: 'button', title: '移除', 'aria-label': `移除 ${id}`, onClick: () => remove(id) }, '×'),
            )
          }),
        ) : null,
        available.length
          ? h('div', { className: 'wqq-add-row', style: { marginBottom: 6 } },
              h('select', { className: 'wqq-select', value: currentPick, onChange: event => setPick(event.target.value) },
                available.map(option => h('option', { key: option.id, value: option.id }, chatLabel(option, option.id)))),
              h('button', { type: 'button', className: 'wqq-btn wqq-btn-secondary wqq-btn-small', onClick: () => add(currentPick) }, '添加'),
            )
          : h('div', { className: 'wqq-hint', style: { marginBottom: 6 } }, '没有可选的已知会话：让对方先发一条消息，再到「诊断与日志」把被拦截的会话加入白名单。'),
        hint ? h('span', { className: 'wqq-hint' }, hint) : null,
      )
    }

    function WorldQqPanel() {
      const [meta, setMeta] = useState({ worlds: [], presets: [], chats: { private: [], groups: [] }, onebotUrls: [], accounts: [] })
      const [status, setStatus] = useState(null)
      const [draft, setDraft] = useState(null)
      const [tab, setTab] = useState('overview')
      const [loading, setLoading] = useState(true)
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [baseline, setBaseline] = useState('')
      const [logs, setLogs] = useState([])
      const [outboxItems, setOutboxItems] = useState([])
      const [actionBusy, setActionBusy] = useState('')
      const [actionMessage, setActionMessage] = useState('')

      const load = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
          const [cfg, st] = await Promise.all([getJson(API + '/config'), getJson(API + '/status')])
          setMeta({
            worlds: cfg.worlds || [],
            presets: cfg.presets || [],
            chats: cfg.chats || { private: [], groups: [] },
            onebotUrls: cfg.onebotUrls || [],
            accounts: cfg.accounts || [],
            accessTokenSet: !!cfg.config?.qq?.accessTokenSet,
            accessTokenSource: cfg.config?.qq?.accessTokenSource || 'missing',
            asrKeySet: !!cfg.config?.asr?.hasApiKey,
          })
          setStatus(st)
          const fresh = fromConfig(cfg.config)
          setDraft(fresh)
          setBaseline(JSON.stringify(fresh))
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err))
        } finally {
          setLoading(false)
        }
      }, [])

      useEffect(() => { void load() }, [load])

      useEffect(() => {
        let alive = true
        const timer = setInterval(async () => {
          try {
            const st = await getJson(API + '/status')
            if (alive) setStatus(st)
          } catch {}
        }, 5000)
        return () => { alive = false; clearInterval(timer) }
      }, [])

      const loadLogs = useCallback(async () => {
        try {
          const data = await getJson(API + '/logs')
          setLogs(data.logs || [])
          setOutboxItems(data.outbox || [])
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err))
        }
      }, [])

      useEffect(() => {
        if (tab !== 'diagnostics') return undefined
        void loadLogs()
        const timer = setInterval(() => { void loadLogs() }, 3000)
        return () => clearInterval(timer)
      }, [tab, loadLogs])

      const runAction = async (action, okText, extra = {}) => {
        setActionBusy(action)
        setActionMessage('')
        setError('')
        try {
          const response = await fetch(API + '/action', {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...extra }),
          })
          const data = await response.json().catch(() => ({}))
          if (!response.ok || data.ok === false) throw new Error(data.error || `操作失败（HTTP ${response.status}）`)
          let text = okText
          if (action === 'testConnection' && data.result) {
            text = `连接正常：${data.result.nickname || '(未知昵称)'}（${data.result.account || '?'}）${data.result.online === false ? ' · 离线' : ''}`
          }
          if (action === 'prepareAsr') text = `已开始准备本地语音识别模型：${data.providerId}`
          setActionMessage(text)
          void load()
          if (tab === 'diagnostics') void loadLogs()
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err))
        } finally {
          setActionBusy('')
        }
      }

      const [manage, setManage] = useState(null)
      const [authorityDraft, setAuthorityDraft] = useState({ userId: '', level: 2 })
      const [modeDraft, setModeDraft] = useState({ kind: 'group', id: '', mode: 'normal', minutes: '' })
      const [stickerLabels, setStickerLabels] = useState({})

      const loadManage = useCallback(async () => {
        try {
          setManage(await getJson(API + '/manage'))
        } catch (err) {
          setManage(null)
        }
      }, [])

      useEffect(() => {
        if (!['chats', 'voice', 'media'].includes(tab)) return undefined
        void loadManage()
        return undefined
      }, [tab, loadManage])

      const manageAction = async (action, body, okText) => {
        setActionBusy(action)
        setActionMessage('')
        setError('')
        try {
          const response = await fetch(API + '/manage', {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...body }),
          })
          const data = await response.json().catch(() => ({}))
          if (!response.ok || data.ok === false) throw new Error(data.error || `操作失败（HTTP ${response.status}）`)
          setActionMessage(okText)
          await loadManage()
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err))
        } finally {
          setActionBusy('')
        }
      }

      const patchQq = (patch) => setDraft(d => d ? { ...d, qq: { ...d.qq, ...patch } } : d)
      const patchAsr = (patch) => setDraft(d => d ? { ...d, asr: { ...d.asr, ...patch } } : d)

      const save = async () => {
        if (!draft) return
        setSaving(true)
        setError('')
        setNotice('')
        try {
          const payload = {
            enabled: draft.enabled,
            forceStart: draft.forceStart,
            worldId: draft.worldId.trim(),
            agentPreset: draft.agentPreset.trim() || 'standard',
            downloadGroupContextImages: draft.downloadGroupContextImages,
            qq: {
              wsUrl: draft.qq.wsUrl.trim(),
              selfId: draft.qq.selfId.trim(),
              ownerQQ: draft.qq.ownerQQ.trim(),
              allowPrivate: draft.qq.allowPrivate.map(String),
              allowGroups: draft.qq.allowGroups.map(String),
              blockPrivate: draft.qq.blockPrivate.map(String),
              blockGroups: draft.qq.blockGroups.map(String),
              groupTrigger: draft.qq.groupTrigger,
              groupKeywords: draft.qq.groupKeywordsText.split(/[\n,，;；]+/).map(item => item.trim()).filter(Boolean),
              groupTriggers: draft.qq.groupTriggers,
              aliases: draft.qq.aliases,
              autoReply: draft.qq.autoReply,
              contextMessages: Number(draft.qq.contextMessages) || 0,
              bindHomeSession: draft.qq.bindHomeSession,
              mutedUntil: draft.qq.mutedUntil.trim(),
              replyTimeoutMs: Number(draft.qq.replyTimeoutMs) || 600000,
              clientPath: draft.qq.clientPath.trim(),
              webuiUrl: draft.qq.webuiUrl.trim(),
              batchQuietMs: Number(draft.qq.batchQuietMs) || 0,
              batchMaxMessages: Number(draft.qq.batchMaxMessages) || 5,
              downloadFiles: draft.qq.downloadFiles,
              downloadVideos: draft.qq.downloadVideos,
              downloadStickers: draft.qq.downloadStickers,
              sendStickers: draft.qq.sendStickers,
              mediaMaxMb: Number(draft.qq.mediaMaxMb) || 25,
              filesDir: draft.qq.filesDir.trim() || 'qq收到的文件',
              videosDir: draft.qq.videosDir.trim() || 'qq收到的视频',
              stickersDir: draft.qq.stickersDir.trim() || 'qq收到的表情',
              forwardOwn: draft.qq.forwardOwn,
              ownerAlwaysReply: draft.qq.ownerAlwaysReply,
              splitSentences: draft.qq.splitSentences,
              ttsEnabled: draft.qq.ttsEnabled,
              ttsMaxChars: Number(draft.qq.ttsMaxChars) || 200,
              ttsProvider: draft.qq.ttsProvider.trim(),
              ttsVoice: draft.qq.ttsVoice.trim(),
              ttsInstruction: draft.qq.ttsInstruction.trim(),
              ttsRate: Number(draft.qq.ttsRate) || 0,
              ttsFormat: draft.qq.ttsFormat,
              ttsFallbackText: draft.qq.ttsFallbackText,
              authorityEnabled: draft.qq.authorityEnabled,
              chatModeEnabled: draft.qq.chatModeEnabled,
              chattyChance: Number(draft.qq.chattyChance),
              chattyCooldownMinutes: Number(draft.qq.chattyCooldownMinutes) || 10,
              chatlogEnabled: draft.qq.chatlogEnabled,
              chatlogMaxMb: Number(draft.qq.chatlogMaxMb) || 8,
              collectStickers: draft.qq.collectStickers,
              stickerLibraryDir: draft.qq.stickerLibraryDir.trim() || 'qq表情库',
              stickerMaxPerAccount: Number(draft.qq.stickerMaxPerAccount) || 500,
              preprocessGif: draft.qq.preprocessGif,
              preprocessLongImage: draft.qq.preprocessLongImage,
              preprocessVideo: draft.qq.preprocessVideo,
              preprocessDir: draft.qq.preprocessDir.trim() || 'qq图片预览',
              ffmpegPath: draft.qq.ffmpegPath.trim(),
              dedupeTtlHours: Number(draft.qq.dedupeTtlHours) || 6,
              imagegenEnabled: draft.qq.imagegenEnabled,
              imagegenBaseUrl: draft.qq.imagegenBaseUrl.trim(),
              imagegenModel: draft.qq.imagegenModel.trim(),
              imagegenSize: draft.qq.imagegenSize.trim() || '1024x1024',
              imagegenDir: draft.qq.imagegenDir.trim() || 'qq生图',
              imagegenMinLevel: Number(draft.qq.imagegenMinLevel) || 2,
              songEnabled: draft.qq.songEnabled,
              songDir: draft.qq.songDir.trim() || 'qq点歌',
              rvcEndpoint: draft.qq.rvcEndpoint.trim(),
              memeEnabled: draft.qq.memeEnabled,
              memeSyncUrl: draft.qq.memeSyncUrl.trim(),
              bilibiliEnabled: draft.qq.bilibiliEnabled,
              bilibiliAutoPreview: draft.qq.bilibiliAutoPreview,
              bilibiliSaveCover: draft.qq.bilibiliSaveCover,
              bilibiliDir: draft.qq.bilibiliDir.trim() || 'qqB站',
              qzoneWatch: draft.qq.qzoneWatch,
              qzoneWatchMinutes: Number(draft.qq.qzoneWatchMinutes) || 5,
              heartbeatSeconds: Number(draft.qq.heartbeatSeconds ?? 30),
              ...(draft.qq.accessToken.trim() ? { accessToken: draft.qq.accessToken.trim() } : {}),
            },
            asr: {
              endpoint: draft.asr.endpoint.trim(),
              provider: draft.asr.provider,
              model: draft.asr.model.trim(),
              language: draft.asr.language.trim(),
              ...(draft.asr.apiKey.trim() ? { apiKey: draft.asr.apiKey.trim() } : {}),
            },
          }
          const response = await fetch(API + '/config', {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
          })
          const data = await response.json().catch(() => ({}))
          if (!response.ok || data.ok === false) throw new Error(data.error || `保存失败（HTTP ${response.status}）`)
          setNotice(data.hot ? '已保存并立即生效（无需重启）。' : '已保存。插件正在按新配置重新加载；状态稍后刷新。')
          setDraft(d => d ? { ...d, qq: { ...d.qq, accessToken: '' }, asr: { ...d.asr, apiKey: '' } } : d)
          setBaseline(JSON.stringify({ ...draft, qq: { ...draft.qq, accessToken: '' }, asr: { ...draft.asr, apiKey: '' } }))
          setTimeout(() => { void load() }, 900)
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err))
        } finally {
          setSaving(false)
        }
      }

      const speech = status?.speechToText || { available: false, providers: [] }
      const tts = status?.tts || { available: false, provider: '', formats: [], providers: [] }
      const dirty = useMemo(() => Boolean(draft && baseline && JSON.stringify(draft) !== baseline), [draft, baseline])
      const phaseInfo = useMemo(() => {
        const phase = status?.phase || 'disabled'
        if (phase === 'connected') return { text: '已连接', color: COLORS.success }
        if (phase === 'blocked') return { text: '被阻止', color: COLORS.error }
        if (phase === 'connecting') return { text: '等待连接', color: COLORS.warn }
        if (phase === 'disabled') return { text: '未启用', color: COLORS.idle }
        return { text: phase, color: COLORS.idle }
      }, [status?.phase])

      if (loading && !draft) {
        return h('div', { className: 'wqq-page' }, h('style', null, CSS),
          h('div', { className: 'wqq-wrap' }, h('p', { className: 'wqq-subtitle' }, '正在读取世界 QQ 配置…')))
      }
      if (!draft) {
        return h('div', { className: 'wqq-page' }, h('style', null, CSS),
          h('div', { className: 'wqq-wrap' },
            h('h2', { className: 'wqq-title' }, '世界 QQ'),
            h('div', { className: 'wqq-note wqq-note-error', role: 'alert' }, error || '配置加载失败'),
            h('div', { style: { marginTop: 12 } }, h('button', { type: 'button', className: 'wqq-btn wqq-btn-secondary', onClick: () => void load() }, '重新加载')),
          ))
      }

      const worldOptions = meta.worlds.length ? meta.worlds : [{ id: draft.worldId, selected: true, running: false, qqEnabled: false }]
      if (!worldOptions.some(world => world.id === draft.worldId)) {
        worldOptions.unshift({ id: draft.worldId, selected: false, running: false, qqEnabled: false })
      }
      const presetOptions = meta.presets.length ? meta.presets : [{ id: 'standard', name: 'standard', description: '' }]
      if (!presetOptions.some(preset => preset.id === draft.agentPreset)) {
        presetOptions.unshift({ id: draft.agentPreset, name: draft.agentPreset, description: '' })
      }
      const privateOptions = [...meta.chats.private]
      for (const id of draft.qq.allowPrivate) {
        if (!privateOptions.some(option => String(option.id) === String(id))) privateOptions.push({ id })
      }
      const groupOptions = [...meta.chats.groups]
      for (const id of draft.qq.allowGroups) {
        if (!groupOptions.some(option => String(option.id) === String(id))) groupOptions.push({ id })
      }
      const triggerGroups = [...new Set([...draft.qq.allowGroups.map(String), ...Object.keys(draft.qq.groupTriggers || {})])]
      const accountOptions = [...new Set([status?.account, ...meta.accounts].filter(Boolean).map(String))]
      const providerOptions = speech.providers || []
      const languageOptions = ['', 'auto', 'zh', 'en', 'yue', 'ja', 'ko']
      if (draft.asr.language && !languageOptions.includes(draft.asr.language)) languageOptions.push(draft.asr.language)
      const providerKnown = providerOptions.some(provider => provider.id === draft.asr.provider)

      function renderField(label, value, onChange, opts = {}) {
        return h(Field, { label, hint: opts.hint },
          h('input', {
            className: 'wqq-input', type: opts.type || 'text', value: value ?? '', placeholder: opts.placeholder || '',
            list: opts.list, autoComplete: 'off',
            onChange: event => onChange(event.target.value),
          }))
      }

      function renderTextArea(label, value, onChange, opts = {}) {
        return h(Field, { label, hint: opts.hint },
          h('textarea', {
            className: 'wqq-textarea', value: value ?? '', placeholder: opts.placeholder || '',
            rows: opts.rows || 4, spellCheck: false,
            onChange: event => onChange(event.target.value),
          }))
      }

      function renderSelect(label, value, options, onChange, hint) {
        const normalized = options.some(([key]) => key === value) ? options : [[value, value], ...options]
        return h(Field, { label, hint },
          h('select', { className: 'wqq-select', value, onChange: event => onChange(event.target.value) },
            normalized.map(([key, text]) => h('option', { key, value: key }, text))))
      }

      function renderOverview() {
        return h(React.Fragment, null,
          h('div', { className: 'wqq-grid' },
            h('div', { className: 'wqq-stat' },
              h('div', { className: 'wqq-stat-label' }, '插件状态'),
              h('div', { className: 'wqq-stat-value' }, h('span', { className: 'wqq-pill', style: pillStyle(phaseInfo.color) }, h('span', { className: 'wqq-dot' }), phaseInfo.text)),
              status?.message ? h('div', { className: 'wqq-stat-hint' }, status.message) : null,
            ),
            h('div', { className: 'wqq-stat' },
              h('div', { className: 'wqq-stat-label' }, 'QQ 账号'),
              h('div', { className: 'wqq-stat-value' }, status?.account || '—'),
              h('div', { className: 'wqq-stat-hint' }, status?.connected ? 'OneBot 已连接' : '未连接'),
            ),
            h('div', { className: 'wqq-stat' },
              h('div', { className: 'wqq-stat-label' }, '待发队列'),
              h('div', { className: 'wqq-stat-value' }, String(status?.pendingOutbox ?? 0)),
              h('div', { className: 'wqq-stat-hint' }, '发送失败会持久化重试'),
            ),
            h('div', { className: 'wqq-stat' },
              h('div', { className: 'wqq-stat-label' }, '世界原生 QQ'),
              h('div', { className: 'wqq-stat-value', style: { color: status?.worldNativeQqEnabled ? COLORS.warn : COLORS.success } }, status?.worldNativeQqEnabled ? '仍开启' : '已关闭'),
              h('div', { className: 'wqq-stat-hint' }, status?.worldNativeQqEnabled ? '切换前请先在 World 控制台关闭' : '可以由本通道接管'),
            ),
          ),
          draft.enabled && status?.worldNativeQqEnabled
            ? h('div', { className: 'wqq-note wqq-note-warn', role: 'status' }, '注意：dsh-world 原生 QQ 还开着。本插件会拒绝连接，直到你在 World 控制台关闭原生 QQ，或在「高级」里打开强制启动。')
            : null,
          h(Card, { title: '总开关与归属', desc: '这个页面控制 dsh-world 的独立 QQ 通道；保存后插件会按新配置重新加载。' },
            h('div', { className: 'wqq-grid2' },
              h(ToggleRow, {
                label: '启用世界 QQ 通道', value: draft.enabled,
                hint: '关闭时只保留配置页面，不连接 QQ',
                onChange: value => setDraft(d => d ? { ...d, enabled: value } : d),
              }),
              h(ToggleRow, {
                label: '强制启动', value: draft.forceStart,
                hint: '忽略原生 QQ 开启检查，仅在确认原生 QQ 不会连接时使用',
                onChange: value => setDraft(d => d ? { ...d, forceStart: value } : d),
              }),
            ),
            h(Field, { label: '世界 ID', hint: '会话、人格和记忆都取自这个世界的房间' },
              h('select', { className: 'wqq-select', value: draft.worldId, onChange: event => setDraft(d => d ? { ...d, worldId: event.target.value } : d) },
                worldOptions.map(world => h('option', { key: world.id, value: world.id },
                  `${world.id}${world.selected ? ' · 当前选中' : ''}${world.running ? ' · 运行中' : ''}${world.qqEnabled ? ' · 原生 QQ 开' : ''}`)))),
            h(Field, { label: 'Agent 预设', hint: '新建群聊会话使用的预设；来自当前 DSH 已注册的预设' },
              h('select', { className: 'wqq-select', value: draft.agentPreset, onChange: event => setDraft(d => d ? { ...d, agentPreset: event.target.value } : d) },
                presetOptions.map(preset => h('option', { key: preset.id, value: preset.id },
                  `${preset.name || preset.id}${preset.name && preset.name !== preset.id ? ` (${preset.id})` : ''}${preset.broken ? ' · 不可用' : ''}`)))),
            h(ToggleRow, {
              label: 'DSH 排程结果也推到主人 QQ', value: draft.qq.forwardOwn,
              hint: '定时任务/生活线以 schedule 触发的回合，最终回复会自动私聊发给主人；QQ 来信轮次不会重复转发',
              onChange: value => patchQq({ forwardOwn: value }),
            }),
          ),
        )
      }

      function renderConnection() {
        return h(React.Fragment, null,
          h(Card, { title: 'OneBot 连接', desc: '默认读取世界的 qq-native.json；这里保存的值会覆盖它。' },
            h('datalist', { id: 'wqq-ws-urls' }, meta.onebotUrls.map(url => h('option', { key: url, value: url }))),
            h('div', { className: 'wqq-grid2' },
              renderField('WebSocket 地址', draft.qq.wsUrl, value => patchQq({ wsUrl: value }), { list: 'wqq-ws-urls', placeholder: 'ws://127.0.0.1:3001' }),
              renderField('访问令牌（Access Token）', draft.qq.accessToken, value => patchQq({ accessToken: value }), {
                type: 'password',
                placeholder: meta.accessTokenSet ? '已保存，留空保持不变' : '未配置',
                hint: '当前来自 profile 覆盖或世界的 qq-native.json；留空保持原值',
              }),
            ),
            h('div', { className: 'wqq-grid2' },
              renderField('主动心跳间隔（秒）', draft.qq.heartbeatSeconds, value => patchQq({ heartbeatSeconds: value }), { type: 'number', hint: '0 关闭；默认 30。每隔该时间检查 get_status / 登录账号，连续失败会重连（修改后保存会重载插件）' }),
              h('div', null),
            ),
            h('div', { className: 'wqq-grid2' },
              renderSelect('机器人 QQ 号（selfId）', draft.qq.selfId, [
                ['', '留空 · 连接后自动获取'],
                ...accountOptions.map(id => [id, id]),
              ], value => patchQq({ selfId: value }), '来自已连接账号和历史会话；留空则由 OneBot 自动获取'),
              renderSelect('主人 QQ 号', draft.qq.ownerQQ, [
                ['', '未设置'],
                ...privateOptions.map(option => [String(option.id), chatLabel(option, option.id)]),
              ], value => patchQq({ ownerQQ: value }), '来自已见过的私聊；主人先私聊机器人一次就会出现在这里'),
            ),
            h('div', { className: 'wqq-grid2' },
              renderField('SnowLuma 启动路径', draft.qq.clientPath, value => patchQq({ clientPath: value }), { hint: '可选，用于页面上的启动按钮' }),
              renderField('SnowLuma WebUI 地址', draft.qq.webuiUrl, value => patchQq({ webuiUrl: value }), { placeholder: 'http://127.0.0.1:5099' }),
            ),
            h(ToggleRow, {
              label: '自动回复', value: draft.qq.autoReply,
              hint: '关闭后收到消息只记入上下文，不触发世界回复',
              onChange: value => patchQq({ autoReply: value }),
            }),
          ),
          h(Card, { title: '连接操作', desc: '用于排查连接问题；测试和重连需要已启用并已启动插件。' },
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('button', { type: 'button', className: 'wqq-btn wqq-btn-secondary', disabled: !!actionBusy, onClick: () => void runAction('testConnection', '连接正常') }, actionBusy === 'testConnection' ? '测试中…' : '测试连接'),
              h('button', { type: 'button', className: 'wqq-btn wqq-btn-secondary', disabled: !!actionBusy, onClick: () => void runAction('reconnect', '已请求重连') }, actionBusy === 'reconnect' ? '重连中…' : '立即重连'),
              draft.qq.clientPath.trim() ? h('button', { type: 'button', className: 'wqq-btn wqq-btn-secondary', disabled: !!actionBusy, onClick: () => void runAction('launchClient', '已尝试启动 SnowLuma') }, actionBusy === 'launchClient' ? '启动中…' : '启动 SnowLuma') : null,
              draft.qq.webuiUrl.trim() ? h('button', { type: 'button', className: 'wqq-btn wqq-btn-secondary', onClick: () => window.open(draft.qq.webuiUrl, '_blank', 'noopener,noreferrer') }, '打开 SnowLuma WebUI') : null,
            ),
            actionMessage ? h('div', { className: 'wqq-note wqq-note-ok', style: { marginTop: 10 }, role: 'status' }, actionMessage) : null,
          ),
        )
      }

      function renderChats() {
        const leveled = new Set((manage?.authorities || []).map(row => String(row.userId)))
        const authorityCandidates = privateOptions
          .filter(option => !leveled.has(String(option.id)))
          .map(option => [String(option.id), chatLabel(option, option.id)])
        const authorityPick = authorityCandidates.some(([id]) => id === authorityDraft.userId)
          ? authorityDraft.userId
          : (authorityCandidates[0] ? authorityCandidates[0][0] : '')
        const modeCandidates = (modeDraft.kind === 'group' ? groupOptions : privateOptions)
          .map(option => [String(option.id), chatLabel(option, option.id)])
        const modePick = modeCandidates.some(([id]) => id === modeDraft.id)
          ? modeDraft.id
          : (modeCandidates[0] ? modeCandidates[0][0] : '')
        return h(React.Fragment, null,
          h(Card, { title: '白名单', desc: '只有列表里的私聊和群会进入世界会话；从已知聊天里选择。' },
            h(ChatPicker, {
              label: '私聊白名单', hint: '从当前世界已见过的 QQ 私聊里选择',
              selected: draft.qq.allowPrivate, options: privateOptions,
              onChange: values => patchQq({ allowPrivate: values }),
            }),
            h(ChatPicker, {
              label: '群白名单', hint: '从当前世界已见过的 QQ 群/已有配置里选择',
              selected: draft.qq.allowGroups, options: groupOptions,
              onChange: values => patchQq({ allowGroups: values }),
            }),
          ),
          h(Card, { title: '黑名单', desc: '黑名单优先于白名单：命中的私聊或群不会进入世界会话，也不会出现在 qq_chats 里。' },
            h(ChatPicker, {
              label: '私聊黑名单', hint: '可以在 QQ 里直接说「把这个人加入黑名单」',
              selected: draft.qq.blockPrivate, options: privateOptions,
              onChange: values => patchQq({ blockPrivate: values }),
            }),
            h(ChatPicker, {
              label: '群黑名单', hint: '加入黑名单时会同时从白名单移除',
              selected: draft.qq.blockGroups, options: groupOptions,
              onChange: values => patchQq({ blockGroups: values }),
            }),
          ),
          h(Card, { title: '权限等级', desc: '1 级白名单用户、2 级可用受限能力、3 级可信用户、4 级管理员、5 级主人。主人 QQ 默认 5 级；也可以直接在 QQ 里说「把 @某人 设为二级」。' },
            h(ToggleRow, {
              label: '启用分级权限', value: draft.qq.authorityEnabled,
              hint: '关闭后所有白名单成员按普通用户处理，只有主人保留管理能力',
              onChange: value => patchQq({ authorityEnabled: value }),
            }),
            (manage?.authorities || []).length
              ? (manage.authorities).map(row => h('div', { key: row.userId, className: 'wqq-trigger-row' },
                  h('div', { className: 'wqq-trigger-name' }, row.label, h('span', { className: 'wqq-trigger-id' }, row.userId)),
                  h('button', {
                    type: 'button', className: 'wqq-btn wqq-btn-secondary wqq-btn-small',
                    disabled: actionBusy === 'removeLevel',
                    onClick: () => void manageAction('removeLevel', { userId: row.userId }, `已清除 QQ ${row.userId} 的单独等级`),
                  }, '清除'),
                ))
              : h('div', { className: 'wqq-hint', style: { marginBottom: 10 } }, manage ? '还没有单独设置过等级。' : '正在读取权限…'),
            h('div', { className: 'wqq-add-row', style: { marginTop: 10 } },
              authorityCandidates.length
                ? h('select', {
                    className: 'wqq-select', value: authorityPick,
                    onChange: event => setAuthorityDraft({ ...authorityDraft, userId: event.target.value }),
                  }, authorityCandidates.map(([id, text]) => h('option', { key: id, value: id }, text)))
                : h('span', { className: 'wqq-hint' }, '没有可设置等级的私聊：让对方先私聊机器人一次，再到「诊断与日志」把被拦截的会话加入白名单。'),
              h('select', {
                className: 'wqq-select', style: { width: 190, flex: '0 0 auto' },
                value: String(authorityDraft.level),
                onChange: event => setAuthorityDraft({ ...authorityDraft, level: Number(event.target.value) }),
              }, LEVEL_OPTIONS.map(([value, text]) => h('option', { key: value, value: String(value) }, text))),
              h('button', {
                type: 'button', className: 'wqq-btn wqq-btn-primary wqq-btn-small',
                disabled: actionBusy === 'setLevel' || !authorityPick,
                onClick: () => void manageAction('setLevel', { userId: authorityPick, level: authorityDraft.level }, '已更新权限等级'),
              }, '设置'),
            ),
            actionMessage ? h('div', { className: 'wqq-note wqq-note-ok', style: { marginTop: 10 }, role: 'status' }, actionMessage) : null,
          ),
          h(Card, { title: '会话接话模式', desc: 'silent 只看不回、quiet 只回被叫到、normal 跟随默认、chatty 偶尔插话、active 每句都接。可以带分钟数做临时设置，到点自动恢复。' },
            h(ToggleRow, {
              label: '启用按会话接话模式', value: draft.qq.chatModeEnabled,
              hint: '关闭后所有会话按群聊触发规则处理',
              onChange: value => patchQq({ chatModeEnabled: value }),
            }),
            h('div', { className: 'wqq-grid2' },
              renderField('chatty 插话概率', draft.qq.chattyChance, value => patchQq({ chattyChance: value }), { type: 'number', hint: '0 到 1，默认 0.2；没被叫到时按这个概率插话' }),
              renderField('chatty 冷却（分钟）', draft.qq.chattyCooldownMinutes, value => patchQq({ chattyCooldownMinutes: value }), { type: 'number', hint: '同一个会话两次插话的最短间隔，默认 10' }),
            ),
            (manage?.modes || []).length
              ? (manage.modes).map(row => h('div', { key: `${row.kind}:${row.id}`, className: 'wqq-trigger-row' },
                  h('div', { className: 'wqq-trigger-name' },
                    `${row.kind === 'group' ? '群' : '私聊'} ${row.id} · ${row.label}`,
                    row.minutesLeft ? h('span', { className: 'wqq-trigger-id' }, `还剩 ${row.minutesLeft} 分钟`) : null),
                  h('button', {
                    type: 'button', className: 'wqq-btn wqq-btn-secondary wqq-btn-small',
                    disabled: actionBusy === 'clearMode',
                    onClick: () => void manageAction('clearMode', { kind: row.kind, id: row.id }, '已恢复默认接话规则'),
                  }, '恢复默认'),
                ))
              : h('div', { className: 'wqq-hint', style: { margin: '6px 0 10px' } }, '所有会话都在跟随默认规则。'),
            h('div', { className: 'wqq-add-row', style: { marginTop: 10, flexWrap: 'wrap' } },
              h('select', {
                className: 'wqq-select', style: { width: 110, flex: '0 0 auto' },
                value: modeDraft.kind,
                onChange: event => setModeDraft({ ...modeDraft, kind: event.target.value, id: '' }),
              }, h('option', { value: 'group' }, '群聊'), h('option', { value: 'private' }, '私聊')),
              modeCandidates.length
                ? h('select', {
                    className: 'wqq-select', value: modePick,
                    onChange: event => setModeDraft({ ...modeDraft, id: event.target.value }),
                  }, modeCandidates.map(([id, text]) => h('option', { key: id, value: id }, text)))
                : h('span', { className: 'wqq-hint' }, `还没有已知${modeDraft.kind === 'group' ? '群聊' : '私聊'}。`),
              h('select', {
                className: 'wqq-select', style: { width: 140, flex: '0 0 auto' },
                value: modeDraft.mode, onChange: event => setModeDraft({ ...modeDraft, mode: event.target.value }),
              }, MODE_OPTIONS.map(([value, text]) => h('option', { key: value, value }, text))),
              h('input', {
                className: 'wqq-input', style: { width: 110, flex: '0 0 auto' }, type: 'number', min: 0, max: 10080,
                value: modeDraft.minutes, placeholder: '分钟（可空）',
                onChange: event => setModeDraft({ ...modeDraft, minutes: event.target.value }),
              }),
              h('button', {
                type: 'button', className: 'wqq-btn wqq-btn-primary wqq-btn-small',
                disabled: actionBusy === 'setMode' || !modePick,
                onClick: () => void manageAction('setMode', {
                  kind: modeDraft.kind, id: modePick, mode: modeDraft.mode, minutes: Number(modeDraft.minutes) || 0,
                }, '已更新会话接话模式'),
              }, '应用'),
            ),
          ),
          h(Card, { title: '默认群聊触发', desc: '没有单独设置的群使用这个规则。' },
            renderSelect('默认群聊模式', draft.qq.groupTrigger, [
              ['mention', '只接被叫到的（@ / 引用 / 关键词）'],
              ['all', '每句都接'],
            ], value => patchQq({ groupTrigger: value })),
            renderTextArea('群关键词', draft.qq.groupKeywordsText, value => patchQq({ groupKeywordsText: value }), { rows: 2, hint: '消息里包含任意关键词也算叫她；逗号或换行分隔' }),
            h(ToggleRow, {
              label: '群里主人说话不用 @ 必接', value: draft.qq.ownerAlwaysReply,
              hint: '只对配置的「主人 QQ 号」生效；其他人仍按触发规则',
              onChange: value => patchQq({ ownerAlwaysReply: value }),
            }),
          ),
          h(Card, { title: '分群触发规则', desc: '给白名单群单独设置触发方式；沿用默认表示不覆盖。' },
            triggerGroups.length ? triggerGroups.map(groupId => {
              const option = groupOptions.find(item => String(item.id) === String(groupId))
              const current = draft.qq.groupTriggers[groupId] || 'default'
              return h('div', { key: groupId, className: 'wqq-trigger-row' },
                h('div', { className: 'wqq-trigger-name' },
                  chatLabel(option, groupId),
                  h('span', { className: 'wqq-trigger-id' }, groupId),
                ),
                h('select', {
                  className: 'wqq-select', value: current,
                  onChange: event => {
                    const next = { ...draft.qq.groupTriggers }
                    if (event.target.value === 'default') delete next[groupId]
                    else next[groupId] = event.target.value
                    patchQq({ groupTriggers: next })
                  },
                },
                  h('option', { value: 'default' }, '跟着默认'),
                  h('option', { value: 'mention' }, '只接被叫到的'),
                  h('option', { value: 'all' }, '每句都接'),
                ),
              )
            }) : h('span', { className: 'wqq-hint' }, '先添加群白名单后，这里会出现分群规则。'),
          ),
          h(Card, { title: '会话行为', desc: null },
            h('div', { className: 'wqq-grid2' },
              renderField('上下文条数', draft.qq.contextMessages, value => patchQq({ contextMessages: value }), { type: 'number', hint: '0 到 50，默认 6' }),
              renderSelect('私聊会话归属', draft.qq.bindHomeSession, [
                ['owner', '只有主人私聊用家会话'],
                ['all', '私聊和群聊都用同一个家会话'],
                ['none', '每个聊天各自用独立会话'],
              ], value => patchQq({ bindHomeSession: value })),
            ),
            renderField('静默截止时间', draft.qq.mutedUntil, value => patchQq({ mutedUntil: value }), { placeholder: '留空表示不静默', hint: 'ISO 时间字符串，例如 2026-12-31T00:00:00Z' }),
          ),
        )
      }

      function renderVoice() {
        const providerText = speech.available
          ? (providerOptions.length ? providerOptions.map(p => `${p.id}${p.phase ? `（${p.phase}）` : ''}`).join('、') : '已就绪，无可用 provider')
          : '未启用 speechToText 服务'
        const ttsProviderText = tts.available
          ? (tts.provider || (tts.providers || []).filter(provider => provider.ready).map(provider => provider.id || provider.name).join('、') || '已启用')
          : '未检测到 speechSynthesis 服务'
        const ttsVoiceOptions = [...new Set((tts.providers || []).flatMap(provider =>
          (provider.models || []).flatMap(model => (model.voices || []).map(voice => voice.id))))]
        return h(React.Fragment, null,
          h(Card, { title: '语音发送（TTS）', desc: '接入 dsh-xiaomi-tts 后，模型可以选择用 [[tts:要念的文字]] 把一段话合成语音发到 QQ；普通回复保持文字，不会自动合成。' },
            h('div', { className: 'wqq-grid' },
              h('div', { className: 'wqq-stat' },
                h('div', { className: 'wqq-stat-label' }, 'speechSynthesis 服务'),
                h('div', { className: 'wqq-stat-value', style: { color: tts.available ? COLORS.success : COLORS.warn } }, tts.available ? '可用' : '不可用'),
              ),
              h('div', { className: 'wqq-stat' },
                h('div', { className: 'wqq-stat-label' }, '当前语音 provider'),
                h('div', { className: 'wqq-stat-value', style: { fontSize: 13 } }, ttsProviderText),
              ),
            ),
            h(ToggleRow, {
              label: '允许模型自行选择发语音（TTS）', value: draft.qq.ttsEnabled,
              hint: '开启后模型需要主动写 [[tts:...]] 才会合成语音；不写标记就正常发文字',
              onChange: value => patchQq({ ttsEnabled: value }),
            }),
            h(Field, { label: '单条语音最大字数', hint: '超过这个字数的 [[tts:...]] 会改发文字，默认 200；上限 1000' },
              h('input', {
                className: 'wqq-input', type: 'number', min: 1, max: 1000,
                value: draft.qq.ttsMaxChars,
                onChange: event => patchQq({ ttsMaxChars: event.target.value }),
              }),
            ),
            h('div', { className: 'wqq-grid2' },
              h(Field, { label: '语音 provider', hint: '留空使用宿主当前选中的 provider' },
                h('select', { className: 'wqq-select', value: draft.qq.ttsProvider, onChange: event => patchQq({ ttsProvider: event.target.value }) },
                  h('option', { value: '' }, '默认'),
                  (tts.providers || []).map(provider => h('option', { key: provider.id, value: provider.id },
                    `${provider.name || provider.id}${provider.ready ? '' : `（${provider.phase || '未就绪'}）`}`)),
                  ...(draft.qq.ttsProvider && !(tts.providers || []).some(provider => provider.id === draft.qq.ttsProvider)
                    ? [h('option', { key: draft.qq.ttsProvider, value: draft.qq.ttsProvider }, `${draft.qq.ttsProvider}（当前配置）`)]
                    : []),
                )),
              h(Field, { label: '音色', hint: '留空使用 provider 当前音色；可参考下面的候选项' },
                h(React.Fragment, null,
                  h('input', {
                    className: 'wqq-input', list: 'wqq-tts-voices', value: draft.qq.ttsVoice,
                    placeholder: '音色 id，留空用默认',
                    onChange: event => patchQq({ ttsVoice: event.target.value }),
                  }),
                  h('datalist', { id: 'wqq-tts-voices' }, ttsVoiceOptions.map(id => h('option', { key: id, value: id }))),
                )),
            ),
            h('div', { className: 'wqq-grid2' },
              renderField('语速倍率', draft.qq.ttsRate, value => patchQq({ ttsRate: value }), { type: 'number', hint: '0 表示用服务默认语速；例如 1.15 会稍快' }),
              renderSelect('音频格式', draft.qq.ttsFormat, [
                ['auto', '自动（优先 silk）'],
                ['silk', 'silk'],
                ['wav', 'wav'],
                ['mp3', 'mp3'],
              ], value => patchQq({ ttsFormat: value })),
            ),
            renderTextArea('声音风格描述', draft.qq.ttsInstruction, value => patchQq({ ttsInstruction: value }), {
              rows: 2,
              hint: '可选；支持风格控制的模型会把它当作朗读要求，例如「轻声、稍慢、带笑意」',
            }),
            h(ToggleRow, {
              label: '合成失败时改发文字', value: draft.qq.ttsFallbackText,
              hint: '关闭后失败只留一条「语音没能生成」提示，不再发原文',
              onChange: value => patchQq({ ttsFallbackText: value }),
            }),
            h('div', { className: 'wqq-hint' }, '只有带 [[tts:...]] 的回复才会消耗 TTS 额度；普通文字不会自动变语音。[[voice:房间内路径]] 仍可直接发送本地语音文件。'),
          ),
          h(Card, { title: '本地语音识别', desc: '收到 QQ 语音时自动使用 DSH 的 speechToText 服务；可以指定优先使用哪个本地/云端 provider。' },
            h('div', { className: 'wqq-grid' },
              h('div', { className: 'wqq-stat' },
                h('div', { className: 'wqq-stat-label' }, 'speechToText 服务'),
                h('div', { className: 'wqq-stat-value', style: { color: speech.available ? COLORS.success : COLORS.warn } }, speech.available ? '可用' : '不可用'),
              ),
              h('div', { className: 'wqq-stat' },
                h('div', { className: 'wqq-stat-label' }, '识别提供方'),
                h('div', { className: 'wqq-stat-value', style: { fontSize: 13 } }, providerText),
              ),
            ),
            h(Field, { label: '本地识别 provider', hint: speech.available ? '自动会优先使用本地 SenseVoice；也可以在下拉框里指定' : '请先在插件管理中启用官方语音输入 bundle' },
              h('select', { className: 'wqq-select', value: draft.asr.provider, onChange: event => patchAsr({ provider: event.target.value }) },
                h('option', { value: '' }, '自动（优先本地 SenseVoice）'),
                providerOptions.map(provider => h('option', { key: provider.id, value: provider.id }, `${provider.id}${provider.phase ? `（${provider.phase}）` : ''}`)),
                ...(draft.asr.provider && !providerOptions.some(provider => provider.id === draft.asr.provider)
                  ? [h('option', { key: draft.asr.provider, value: draft.asr.provider }, `${draft.asr.provider}（当前配置）`)]
                  : []),
              )),
            h('div', { className: 'wqq-hint' }, '如果本地模型还没准备，第一次语音会开始后台下载，准备好后下一条语音可以使用。'),
            h('div', { style: { marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('button', {
                type: 'button', className: 'wqq-btn wqq-btn-secondary', disabled: !!actionBusy || !speech.available,
                onClick: () => void runAction('prepareAsr', '已开始准备本地语音识别模型'),
              }, actionBusy === 'prepareAsr' ? '准备中…' : '准备 / 预下载本地模型'),
            ),
            actionMessage ? h('div', { className: 'wqq-note wqq-note-ok', style: { marginTop: 10 }, role: 'status' }, actionMessage) : null,
          ),
          h(Card, { title: 'HTTP 语音识别后备', desc: '平台转写和本地 speechToText 都不可用时，再尝试这个 OpenAI 兼容接口。' },
            h('div', { className: 'wqq-grid2' },
              renderField('接口地址', draft.asr.endpoint, value => patchAsr({ endpoint: value }), { placeholder: 'https://…/v1/audio/transcriptions' }),
              renderField('API Key', draft.asr.apiKey, value => patchAsr({ apiKey: value }), { type: 'password', placeholder: meta.asrKeySet ? '已保存，留空保持不变' : '可选' }),
            ),
            h('div', { className: 'wqq-grid2' },
              renderField('模型', draft.asr.model, value => patchAsr({ model: value }), { placeholder: '可选' }),
              renderSelect('语言', draft.asr.language, languageOptions.map(value => [value, value === '' ? '默认（auto）' : value]), value => patchAsr({ language: value })),
            ),
          ),
          h(Card, { title: '语音发送历史', desc: '最近 30 条 [[tts:...]] 的结果，只记录文字摘要，不保存音频。' },
            (manage?.voiceHistory || []).length
              ? (manage.voiceHistory).map((row, index) => h('div', { key: `${row.at}-${index}`, className: 'wqq-trigger-row' },
                  h('div', { className: 'wqq-trigger-name' },
                    `${row.ok ? '✓' : '✗'} ${row.text || '（空）'}`,
                    h('span', { className: 'wqq-trigger-id' },
                      `${new Date(row.at).toLocaleString('zh-CN')}${row.provider ? ` · ${row.provider}` : ''}${row.format ? ` · ${row.format}` : ''}${row.chars ? ` · ${row.chars} 字` : ''}`),
                    row.error ? h('div', { className: 'wqq-hint' }, row.error) : null),
                ))
              : h('div', { className: 'wqq-hint' }, manage ? '还没有发过语音。' : '正在读取语音历史…'),
          ),
        )
      }

      function renderMedia() {
        return h(React.Fragment, null,
          h(Card, {
            title: '收到的文件、视频与收藏表情',
            desc: '开启后会把对应内容下载到角色房间，并在消息上下文里附上本地路径，方便她用 [[file:...]]、[[video:...]]、[[sticker:...]] 转手发送。',
          },
            h('div', { className: 'wqq-grid2' },
              h(ToggleRow, {
                label: '下载收到的 QQ 文件（含群文件）', value: draft.qq.downloadFiles,
                hint: '私聊文件、群聊文件段和群文件上传通知都会保存',
                onChange: value => patchQq({ downloadFiles: value }),
              }),
              h(ToggleRow, {
                label: '下载收到的 QQ 视频', value: draft.qq.downloadVideos,
                hint: '保存为房间内文件，可从后续回复里再发送',
                onChange: value => patchQq({ downloadVideos: value }),
              }),
              h(ToggleRow, {
                label: '保存收到的收藏表情', value: draft.qq.downloadStickers,
                hint: 'mface / 表情图片会保存到表情目录',
                onChange: value => patchQq({ downloadStickers: value }),
              }),
              h(ToggleRow, {
                label: '允许发送收藏表情', value: draft.qq.sendStickers,
                hint: '允许回复里使用 [[sticker:名字/序号/emoji_id/房间内路径]]',
                onChange: value => patchQq({ sendStickers: value }),
              }),
            ),
            h('div', { className: 'wqq-grid2' },
              renderField('单个媒体大小上限（MB）', draft.qq.mediaMaxMb, value => patchQq({ mediaMaxMb: value }), { type: 'number', hint: '1 到 100，默认 25；入站下载和出站媒体都会检查' }),
              h('div', null),
            ),
            h('div', { className: 'wqq-grid2' },
              renderField('文件保存目录', draft.qq.filesDir, value => patchQq({ filesDir: value }), { hint: '相对角色房间目录，例如 qq收到的文件' }),
              renderField('视频保存目录', draft.qq.videosDir, value => patchQq({ videosDir: value }), { hint: '相对角色房间目录，例如 qq收到的视频' }),
            ),
            renderField('收藏表情保存目录', draft.qq.stickersDir, value => patchQq({ stickersDir: value }), { hint: '相对角色房间目录，例如 qq收到的表情' }),
            h('div', { className: 'wqq-hint' }, '文件上传：回复里的 [[file:路径]] 会优先走 OneBot 的 upload_group_file / upload_private_file，必要时自动回退到 upload_file_stream。收藏表情通过 fetch_custom_face_detail 解析名称，再用 send_custom_face 发送。'),
          ),
          h(Card, { title: '表情库（按机器人账号隔离）', desc: '收到表情时自动收进当前机器人账号自己的表情库；回复里写 [[sticker:名称]] 会先查这里，再退回 QQ 收藏表情。' },
            h(ToggleRow, {
              label: '自动收集收到的表情', value: draft.qq.collectStickers,
              hint: '按内容去重，同一个账号内的表情才会互相匹配',
              onChange: value => patchQq({ collectStickers: value }),
            }),
            h('div', { className: 'wqq-grid2' },
              renderField('表情库目录', draft.qq.stickerLibraryDir, value => patchQq({ stickerLibraryDir: value }), { hint: '相对角色房间目录，例如 qq表情库；修改后需要重启插件' }),
              renderField('每个账号最多保存', draft.qq.stickerMaxPerAccount, value => patchQq({ stickerMaxPerAccount: value }), { type: 'number', hint: '50 到 2000，默认 500；超出后丢弃最旧的' }),
            ),
            (manage?.accounts || []).length
              ? h('div', { className: 'wqq-chips' }, (manage.accounts).map(row => h('span', { key: row.account, className: 'wqq-chip' }, `${row.account} · ${row.count} 个`)))
              : null,
            (manage?.stickers || []).length
              ? (manage.stickers).map(item => h('div', { key: item.id, className: 'wqq-trigger-row' },
                  h('div', { className: 'wqq-trigger-name' },
                    h('input', {
                      className: 'wqq-input', style: { width: 220 },
                      value: stickerLabels[item.id] ?? item.label,
                      onChange: event => setStickerLabels({ ...stickerLabels, [item.id]: event.target.value }),
                    }),
                    h('span', { className: 'wqq-trigger-id' }, item.id)),
                  h('div', { style: { display: 'flex', gap: 6, flex: '0 0 auto' } },
                    h('button', {
                      type: 'button', className: 'wqq-btn wqq-btn-secondary wqq-btn-small',
                      disabled: actionBusy === 'annotateSticker',
                      onClick: () => void manageAction('annotateSticker', {
                        sticker: item.id, label: (stickerLabels[item.id] ?? item.label).trim(),
                      }, '已更新表情名称'),
                    }, '改名'),
                    h('button', {
                      type: 'button', className: 'wqq-btn wqq-btn-secondary wqq-btn-small',
                      disabled: actionBusy === 'deleteSticker',
                      onClick: () => void manageAction('deleteSticker', { sticker: item.id }, '已删除表情'),
                    }, '删除'),
                  ),
                ))
              : h('div', { className: 'wqq-hint' }, manage ? '这个账号的表情库还是空的：收到表情后会自动收进来。' : '正在读取表情库…'),
          ),
          h(Card, { title: '入站图片预处理', desc: '模型看不到 GIF 动画、超长截图和视频画面；这里用本机 FFmpeg 转成静态图一起发给模型。找不到 FFmpeg 时会自动跳过，不影响消息本身。' },
            h('div', { className: 'wqq-grid2' },
              h(ToggleRow, {
                label: 'GIF 转 3×3 关键帧', value: draft.qq.preprocessGif,
                hint: '取前 3 秒均匀抽 9 帧拼成一张网格',
                onChange: value => patchQq({ preprocessGif: value }),
              }),
              h(ToggleRow, {
                label: '长截图自动分段', value: draft.qq.preprocessLongImage,
                hint: '宽高比达到 3 倍时纵向切段，相邻段保留少量重叠',
                onChange: value => patchQq({ preprocessLongImage: value }),
              }),
              h(ToggleRow, {
                label: '视频生成 3×3 分镜', value: draft.qq.preprocessVideo,
                hint: '取前 20 秒的画面；下载视频时才会触发，比较耗 CPU',
                onChange: value => patchQq({ preprocessVideo: value }),
              }),
            ),
            h('div', { className: 'wqq-grid2' },
              renderField('预览图目录', draft.qq.preprocessDir, value => patchQq({ preprocessDir: value }), { hint: '相对角色房间目录，例如 qq图片预览' }),
              renderField('FFmpeg 路径', draft.qq.ffmpegPath, value => patchQq({ ffmpegPath: value }), { hint: '留空则用 PATH 里的 ffmpeg；也可以设环境变量 DSH_FFMPEG_PATH' }),
            ),
          ),
          h(Card, { title: '可用回复标记', desc: null },
            h('div', { className: 'wqq-hint', style: { lineHeight: 1.8 } },
              '图片：[[img:房间内路径]]',
              h('br'),
              '视频：[[video:房间内路径]]',
              h('br'),
              '文件：[[file:房间内路径]]',
              h('br'),
              '收藏表情：[[sticker:名称 / 序号 / emoji_id / 房间内图片路径]]',
              h('br'),
              '语音：[[voice:房间内路径]]',
              h('br'),
              '点歌：[[song:歌名 / 曲库序号]]',
              h('br'),
              '文本转语音：[[tts:要念的文字]]',
            ),
          ),
        )
      }

      function renderEnhance() {
        return h(React.Fragment, null,
          h(Card, { title: '生图', desc: '走 OpenAI 兼容的 /images/generations，密钥存凭据 dsh-world-qq/imagegen-api-key。' },
            h(ToggleRow, {
              label: '启用生图', value: draft.qq.imagegenEnabled,
              hint: '打开后模型可以调用 imagegen 工具画图',
              onChange: value => patchQq({ imagegenEnabled: value }),
            }),
            h('div', { className: 'wqq-grid2' },
              renderField('接口地址', draft.qq.imagegenBaseUrl, value => patchQq({ imagegenBaseUrl: value }), { hint: '例如 https://api.openai.com/v1；会补上 /images/generations' }),
              renderField('模型', draft.qq.imagegenModel, value => patchQq({ imagegenModel: value }), { hint: '例如 gpt-image-1；留空用服务默认' }),
              renderField('尺寸', draft.qq.imagegenSize, value => patchQq({ imagegenSize: value }), { hint: '默认 1024x1024' }),
              renderField('最低权限', draft.qq.imagegenMinLevel, value => patchQq({ imagegenMinLevel: value }), { type: 'number', hint: '1 到 5，默认 2' }),
              renderField('保存目录', draft.qq.imagegenDir, value => patchQq({ imagegenDir: value }), { hint: '相对角色房间，例如 qq生图' }),
            ),
          ),
          h(Card, { title: '点歌', desc: '曲库就是房间里的点歌目录，主人可以用 /sing 点歌。' },
            h(ToggleRow, {
              label: '启用点歌', value: draft.qq.songEnabled,
              hint: '曲库放 mp3/wav/flac，点歌时从目录里选',
              onChange: value => patchQq({ songEnabled: value }),
            }),
            h('div', { className: 'wqq-grid2' },
              renderField('曲库目录', draft.qq.songDir, value => patchQq({ songDir: value }), { hint: '相对角色房间，例如 qq点歌' }),
              renderField('RVC 翻唱接口', draft.qq.rvcEndpoint, value => patchQq({ rvcEndpoint: value }), { hint: '可选；POST {audio, model} 返回音频，详见 README' }),
            ),
          ),
          h(Card, { title: '梗知识库', desc: '本地 JSONL，可手工编辑；打开后模型可以用 lookup_meme / record_meme。' },
            h(ToggleRow, {
              label: '启用梗库', value: draft.qq.memeEnabled,
              hint: '自动从聊天里收集和复用梗',
              onChange: value => patchQq({ memeEnabled: value }),
            }),
            renderField('同步地址', draft.qq.memeSyncUrl, value => patchQq({ memeSyncUrl: value }), { hint: '可选；远程 JSON 数组，按名称合并' }),
          ),
          h(Card, { title: 'B 站视频解析', desc: '收到 BV 号或分享链接时补充标题、UP 主和封面。' },
            h('div', { className: 'wqq-grid2' },
              h(ToggleRow, {
                label: '启用 B 站解析', value: draft.qq.bilibiliEnabled,
                hint: '识别 BV 号和短链，拉取视频信息',
                onChange: value => patchQq({ bilibiliEnabled: value }),
              }),
              h(ToggleRow, {
                label: '链接自动补充信息', value: draft.qq.bilibiliAutoPreview,
                hint: '关闭后只能用 bilibili_video 工具手动解析',
                onChange: value => patchQq({ bilibiliAutoPreview: value }),
              }),
              h(ToggleRow, {
                label: '保存封面', value: draft.qq.bilibiliSaveCover,
                hint: '封面存进房间，方便之后引用',
                onChange: value => patchQq({ bilibiliSaveCover: value }),
              }),
            ),
            renderField('文件目录', draft.qq.bilibiliDir, value => patchQq({ bilibiliDir: value }), { hint: '相对角色房间，例如 qqB站' }),
          ),
        )
      }

      function renderAdvanced() {
        const aliasIds = []
        for (const option of [...privateOptions, ...groupOptions]) {
          if (!aliasIds.includes(String(option.id))) aliasIds.push(String(option.id))
        }
        for (const id of Object.keys(draft.qq.aliases || {})) {
          if (!aliasIds.includes(String(id))) aliasIds.push(String(id))
        }
        const aliasName = (id) => {
          const option = [...privateOptions, ...groupOptions].find(item => String(item.id) === String(id))
          return option ? chatLabel(option, id) : id
        }
        return h(React.Fragment, null,
          h(Card, { title: '会话与超时', desc: null },
            h('div', { className: 'wqq-grid2' },
              renderField('回复超时（毫秒）', draft.qq.replyTimeoutMs, value => patchQq({ replyTimeoutMs: value }), { type: 'number', hint: '60000 到 3600000，默认 600000' }),
              renderField('消息合并等待（毫秒）', draft.qq.batchQuietMs, value => patchQq({ batchQuietMs: value }), { type: 'number', hint: '0 到 60000；同一聊天短时间内的多条消息合并成一轮，默认 3000' }),
              renderField('单批最多消息数', draft.qq.batchMaxMessages, value => patchQq({ batchMaxMessages: value }), { type: 'number', hint: '1 到 20，默认 5；达到后立即处理' }),
            ),
            h(ToggleRow, {
              label: '下载群里没叫到她的图片作为上下文', value: draft.downloadGroupContextImages,
              hint: '开启后，群聊图片即使没有 @ 也会保存，之后被叫到时一起送给世界会话',
              onChange: value => setDraft(d => d ? { ...d, downloadGroupContextImages: value } : d),
            }),
            h(ToggleRow, {
              label: '按句末标点拆成多条短消息发送', value: draft.qq.splitSentences,
              hint: '开启后会把一段回复按句号/问号/感叹号等拆成最多 12 条，代码块不拆',
              onChange: value => patchQq({ splitSentences: value }),
            }),
          ),
          h(Card, { title: '聊天日志与消息去重', desc: '聊天日志供 chat_history / search_chatlog 跨天回看；去重记录让重启后短时间内的重复投递仍然被挡住。' },
            h(ToggleRow, {
              label: '记录 QQ 聊天日志', value: draft.qq.chatlogEnabled,
              hint: '保存到世界的 qq-world-chatlog.jsonl，超过上限自动轮转一份',
              onChange: value => patchQq({ chatlogEnabled: value }),
            }),
            h('div', { className: 'wqq-grid2' },
              renderField('日志大小上限（MB）', draft.qq.chatlogMaxMb, value => patchQq({ chatlogMaxMb: value }), { type: 'number', hint: '1 到 64，默认 8' }),
              renderField('消息去重保留（小时）', draft.qq.dedupeTtlHours, value => patchQq({ dedupeTtlHours: value }), { type: 'number', hint: '1 到 168，默认 6' }),
            ),
          ),
          h(Card, { title: '聊天别名', desc: '给已知 QQ 号或群号设置显示名，保存后会出现在下拉选项和日志里。' },
            aliasIds.length ? aliasIds.map(id => h('div', { key: id, className: 'wqq-trigger-row' },
              h('div', { className: 'wqq-trigger-name' }, aliasName(id), h('span', { className: 'wqq-trigger-id' }, id)),
              h('input', {
                className: 'wqq-input', style: { width: 220, flex: '0 0 auto' },
                placeholder: '显示名称（留空删除别名）',
                value: draft.qq.aliases[id] || '',
                onChange: event => {
                  const next = { ...draft.qq.aliases }
                  if (event.target.value.trim()) next[id] = event.target.value.trim()
                  else delete next[id]
                  patchQq({ aliases: next })
                },
              }),
            )) : h('span', { className: 'wqq-hint' }, '还没有已知聊天，添加白名单后会出现在这里。'),
          ),
          h(Card, { title: 'QQ 空间评论唤醒', desc: '定时检查机器人自己最近 3 条说说的新评论/回复；首次检查只建立基线，不补发历史。' },
            h(ToggleRow, {
              label: '开启空间评论检查', value: draft.qq.qzoneWatch,
              hint: '有新互动时把只读通知写入家会话上下文；当前状态：' + (status?.qzoneStatus || '未开启'),
              onChange: value => patchQq({ qzoneWatch: value }),
            }),
            renderField('检查间隔（分钟）', draft.qq.qzoneWatchMinutes, value => patchQq({ qzoneWatchMinutes: value }), { type: 'number', hint: '5 到 60，默认 5；QQ 离线或静默时自动暂停' }),
          ),
        )
      }

      function renderDiagnostics() {
        const levelColor = { error: COLORS.error, warn: COLORS.warn, info: COLORS.brand, debug: COLORS.sub }
        return h(React.Fragment, null,
          h(Card, { title: '队列与连接操作', desc: '诊断页每 3 秒刷新一次日志和待发队列。' },
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('button', { type: 'button', className: 'wqq-btn wqq-btn-secondary', disabled: !!actionBusy, onClick: () => void runAction('testConnection', '连接正常') }, '测试连接'),
              h('button', { type: 'button', className: 'wqq-btn wqq-btn-secondary', disabled: !!actionBusy, onClick: () => void runAction('reconnect', '已请求重连') }, '立即重连'),
              h('button', { type: 'button', className: 'wqq-btn wqq-btn-secondary', disabled: !!actionBusy, onClick: () => void runAction('clearOutbox', '已清空待发队列') }, '清空待发队列'),
              h('button', { type: 'button', className: 'wqq-btn wqq-btn-secondary', onClick: () => void loadLogs() }, '刷新日志'),
            ),
            actionMessage ? h('div', { className: 'wqq-note wqq-note-ok', style: { marginTop: 10 }, role: 'status' }, actionMessage) : null,
          ),
          h(Card, { title: '通道统计', desc: '未读、拦截和发送状态；被拦截的账号或群可以直接加入白名单。' },
            h('div', { className: 'wqq-grid' },
              ...[
                ['未读', status?.unanswered ?? 0],
                ['已拦截', status?.blocked ?? 0],
                ['发送成功', status?.sent ?? 0],
                ['发送失败', status?.failed ?? 0],
                ['放弃投递', status?.dropped ?? 0],
                ['会话数', status?.conversations ?? 0],
                ['最近事件', status?.lastEventAt ? new Date(status.lastEventAt).toLocaleString() : '—'],
              ].map(([label, value]) => h('div', { key: label, className: 'wqq-stat' },
                h('div', { className: 'wqq-stat-label' }, label),
                h('div', { className: 'wqq-stat-value', style: { fontSize: 14 } }, String(value)),
              )),
            ),
            status?.recentBlocked?.length ? h('div', { style: { marginTop: 12 } },
              h('div', { className: 'wqq-label', style: { marginBottom: 6 } }, '最近被白名单拦截'),
              status.recentBlocked.map(item => h('div', { key: `${item.kind}:${item.id}`, className: 'wqq-trigger-row' },
                h('div', { style: { minWidth: 0 } },
                  h('div', { className: 'wqq-label' }, `${item.kind === 'group' ? '群' : '私聊'} ${item.name || item.id}`),
                  h('div', { className: 'wqq-hint' }, `${item.kind}:${item.id} · ${new Date(item.at).toLocaleString()}`),
                ),
                h('button', {
                  type: 'button', className: 'wqq-btn wqq-btn-secondary wqq-btn-small', disabled: !!actionBusy,
                  onClick: () => void runAction('allowBlocked', '已加入白名单，请重新加载确认', { kind: item.kind, id: item.id }),
                }, '加入白名单'),
              )),
            ) : h('div', { className: 'wqq-hint', style: { marginTop: 10 } }, '最近没有被拦截的 QQ 会话。'),
          ),
          h(Card, { title: `待发队列（${outboxItems.length}）`, desc: '发送失败的消息会落盘并按退避时间重试。' },
            outboxItems.length ? outboxItems.map(item => h('div', { key: item.id, className: 'wqq-trigger-row', style: { alignItems: 'flex-start' } },
              h('div', { style: { minWidth: 0 } },
                h('div', { className: 'wqq-label' }, `${item.kind === 'group' ? '群' : '私聊'} ${item.targetId}`),
                h('div', { className: 'wqq-hint', style: { marginTop: 3 } }, item.preview || '(无文字内容)'),
                item.lastError ? h('div', { className: 'wqq-hint', style: { color: COLORS.error, marginTop: 3 } }, `第 ${item.attempts} 次失败：${item.lastError}`) : null,
              ),
              h('div', { className: 'wqq-hint', style: { flex: '0 0 auto', textAlign: 'right' } },
                `通道 ${item.kind}:${item.targetId}`,
                h('br'),
                item.nextAttemptAt ? `下次重试 ${new Date(item.nextAttemptAt).toLocaleTimeString()}` : '等待重试',
              ),
            )) : h('span', { className: 'wqq-hint' }, '队列是空的。'),
          ),
          h(Card, { title: `最近日志（${logs.length}）`, desc: '只保留本插件内存中的最近 200 条，重启后清空。' },
            logs.length ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 420, overflow: 'auto', paddingRight: 4 } },
              [...logs].reverse().map((entry, index) => h('div', { key: `${entry.at}-${index}`, style: { display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, lineHeight: 1.5 } },
                h('span', { style: { color: COLORS.sub, whiteSpace: 'nowrap', flex: '0 0 auto' } }, new Date(entry.at).toLocaleTimeString()),
                h('span', { style: { color: levelColor[entry.level] || COLORS.sub, fontWeight: 650, whiteSpace: 'nowrap', flex: '0 0 auto' } }, entry.level),
                h('span', { style: { wordBreak: 'break-word' } }, entry.message),
              )),
            ) : h('span', { className: 'wqq-hint' }, '还没有日志。'),
          ),
        )
      }

      let content
      if (tab === 'connection') content = renderConnection()
      else if (tab === 'chats') content = renderChats()
      else if (tab === 'media') content = renderMedia()
      else if (tab === 'voice') content = renderVoice()
      else if (tab === 'enhance') content = renderEnhance()
      else if (tab === 'advanced') content = renderAdvanced()
      else if (tab === 'diagnostics') content = renderDiagnostics()
      else content = renderOverview()

      return h('div', { className: 'wqq-page' },
        h('style', null, CSS),
        h('div', { className: 'wqq-wrap' },
          h('header', { className: 'wqq-hero' },
            h('div', { className: 'wqq-hero-left' },
              h('div', { className: 'wqq-logo' }, h(WorldQqIcon)),
              h('div', null,
                h('h1', { className: 'wqq-title' }, '世界 QQ'),
                h('p', { className: 'wqq-subtitle' }, 'dsh-world 的 OneBot QQ 通道 · 人格、记忆和生活仍由 dsh-world 负责'),
              ),
            ),
            h('span', { className: 'wqq-pill', style: pillStyle(phaseInfo.color) }, h('span', { className: 'wqq-dot' }), phaseInfo.text),
          ),
          error ? h('div', { className: 'wqq-note wqq-note-error', style: { marginBottom: 12 }, role: 'alert' }, error) : null,
          notice ? h('div', { className: 'wqq-note wqq-note-ok', style: { marginBottom: 12 }, role: 'status' }, notice) : null,
          h('div', { className: 'wqq-layout' },
            h('nav', { className: 'wqq-nav', 'aria-label': '世界 QQ 配置导航' },
              NAV_GROUPS.map(([group, items]) => h('div', { key: group, className: 'wqq-nav-group' },
                h('div', { className: 'wqq-nav-group-label' }, group),
                items.map(([key, label, icon]) => h('button', {
                  key, type: 'button', className: tab === key ? 'active' : '',
                  'aria-current': tab === key ? 'page' : undefined,
                  onClick: () => setTab(key),
                }, NavIcon(icon), h('span', { className: 'wqq-nav-text' }, label))),
              )),
            ),
            h('main', { className: 'wqq-content' },
              content,
              h('div', { className: 'wqq-footer' },
                h('button', { type: 'button', className: 'wqq-btn wqq-btn-primary', disabled: saving || !dirty, onClick: () => void save() }, saving ? '保存中…' : (dirty ? '保存配置' : '没有未保存修改')),
                h('button', { type: 'button', className: 'wqq-btn wqq-btn-secondary', disabled: saving, onClick: () => void load() }, '重新加载'),
                h('button', { type: 'button', className: 'wqq-btn wqq-btn-secondary', disabled: saving || !dirty, onClick: () => { setDraft(JSON.parse(baseline)); setError(''); setNotice('') } }, '还原修改'),
                h('span', { className: 'wqq-hint' }, '保存后会写入当前 profile 的 cordis.patch.yml'),
              ),
            ),
          ),
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const slots = ctx.get('slots')
        if (!slots) return
        slots.inject('main', () => slots.register({ name: 'main', key: PANEL_ID }, WorldQqPanel))
        slots.inject('sidebar.panellist', () => slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 21, label: () => '世界 QQ',
        }, WorldQqIcon))
      },
    }
  },
})
