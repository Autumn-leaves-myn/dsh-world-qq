# dsh-world-qq

AuraBot 风格的 QQ OneBot v11 通道，接到 dsh-world 的世界会话上：人格、记忆、日记、VA-CfC 和工具仍然由 dsh-world 负责，QQ 传输、群聊图片、语音转写和发送由本插件负责。

安装启用后，左侧栏会出现「世界 QQ」入口，配置页面可以查看连接状态、修改连接参数/白名单/群聊触发/语音识别/高级选项并保存到 profile。

- 只处理白名单里的 QQ 私聊/群聊
- 群聊图片即使没有 `@` 也会先保存到宿主附件库，之后被叫到时作为上下文图片送出
- 语音消息会先尝试 OneBot 的 `fetch_ptt_text` / `get_record_text`，再自动使用 DSH 的本地 `speechToText` 服务（如 SenseVoice），最后尝试已配置的 HTTP ASR；都失败才如实标记为未识别
- 复用 world 房间里的已有会话和 `channelSessions` 映射，不修改 dsh-world 源码
- 使用 `[[img:路径]]`、`[[voice:路径]]`、`[[tts:要念的文字]]`、`[[face:id]]`、`[[at:QQ]]`、`[[reply:id]]`、`[[quote]]` 标记回复
- 提供 `qq_chats`、`qq_history`、`qq_send`（消息/戳一戳/发说说）、`qq_recall`、`qq_react`、`qq_members` 工具
- 提供 QQ 空间工具：`qq_qzone_posts`、`qq_qzone_feeds`、`qq_qzone_comments`、`qq_qzone_like`、`qq_qzone_comment`、`qq_qzone_post`；这些依赖 OneBot 实现支持 SnowLuma 空间扩展
- 发送消息带持久化队列：发送失败会写入 `<world>/qq-world-outbox.json`，自动重试，重启后继续；QQ 未连接时也会排队
- 本地语音识别自动使用 DSH 的 `speechToText` 服务（例如官方 voice-input bundle 的 SenseVoice）；模型未缓存时首次调用会开始后台准备，准备好后下一条语音可用；也可配置 HTTP ASR 作为后备
- 配置页面「世界 QQ」（`main` + `sidebar.panellist`）提供概览、QQ 连接、群聊与白名单、语音与识别、高级配置；保存通过 DSH `configEditor` 写入 profile 的 `cordis.patch.yml`，不会直接改写世界文件
- 页面会从宿主同步下拉选项：世界列表（`<DSH_HOME>/worlds`）、已注册 Agent 预设（`agentPresets.list`）、`speechToText` provider、已见过的 QQ 私聊/群、OneBot 地址和账号；分群触发规则按群显示为选择表
- 工具权限：`qq_send`/`qq_history`/QQ 空间等工具只注册给主人私聊使用的家会话，群聊会话不获得这些工具
- Access Token 和 ASR API Key 通过 DSH `credentials` 记录保存，不写入 `cordis.patch.yml`；旧的世界 `qq-native.json` 或手动配置中的值仍作为后备读取
- 配置页新增「诊断与日志」：最近事件、发送队列详情、测试连接/立即重连/清空待发队列/准备本地语音模型/启动 SnowLuma 按钮
- 消息合并窗口：同一聊天 `batchQuietMs`（默认 3000ms）内连续消息合并成一轮，最多 `batchMaxMessages`（默认 5）条；最近上下文持久化到 `<world>/qq-world-contexts.json`
- 支持合并转发展开为文本；QQ 空间新增删除说说、修改说说权限、推荐动态与推荐动态点赞工具
- 主人私聊支持简单命令：`/ping`、`/status`、`/help`
- 完整媒体链路：配置页新增「文件与表情」页，可配置下载收到的文件/群文件、视频、收藏表情，最大媒体 MB，以及房间内的文件/视频/表情目录；入站内容落盘后会在上下文里给出本地路径，回复可用 `[[file:...]]`、`[[video:...]]`、`[[sticker:...]]` 复用
- 文件发送走 `upload_group_file` / `upload_private_file`，失败自动回退 `upload_file_stream`；收藏表情通过 `fetch_custom_face_detail` 解析并用 `send_custom_face` 发送，也支持 `[[sticker:房间内图片路径]]` 发送本地表情图片
- 群文件上传通知（`group_upload`）也会保存到房间文件目录
- 对齐 world 原生 QQ 的配置项：`forwardOwn`（DSH 排程结果推主人 QQ）、`ownerAlwaysReply`（群内主人不用 @）、`splitSentences`（按句拆多条短消息）、`qzoneWatch`（QQ 空间评论检查）；配置页对应开关已加入
- 会话行为补齐：`qq_chats` 显示未读数量、`qq_history` 读取后标记已读、`qq_send` 拒绝在当前 QQ 轮次重复发送同一会话、`qq_file` 可读取已下载的文件
- 入站通知补齐：群/好友撤回、群成员增减/管理员变动、戳一戳、群文件上传去重；`group_upload` 与普通 file 段共享下载结果
- 回复标记补齐：`[[qzone:正文]]`、`[[forward]]`、`[[forward:群号]]`（合并转发需要 OneBot 支持 `send_group_forward_msg`；群号必须在白名单）
- `qzoneWatch` 发现新评论/回复后，会通过家会话 `agent.steer` 注入一条 `dsh-world-life` 只读通知并立即开一轮（检查静音、QQ 连接和家会话是否正在运行；忙时保留待通知计数）；`forwardOwn` 只转发 `schedule` 来源的回合
- 家会话「别处的动静」：QQ 未读会通过 `agent/pre-step` 以 `dsh-world-elsewhere` 消息注入（和 world 自己的 Elsewhere 同格式），`qq_history` 读取后清除对应未读
- 配置热更新：白名单、自动回复、静音时间、群触发/关键词、备注、上下文条数、消息合并、`forwardOwn`、`ownerAlwaysReply`、`splitSentences`、`qzoneWatch` 等即时生效，写入 `<world>/qq-world-settings.json`，不需要重启；连接参数、启停开关、媒体目录/上限等仍走 `configEditor` 保存并重载
- 自检修复：代码块内的 `[[...]]` 标记不再被解析；QQ 空间评论通知失败时保留待重试计数；群文件缓存有上限清理；被白名单拦截的消息不再触发转发展开、群资料查询和媒体下载；`[[forward]]` 白名单校验与热配置白名单同步
- 第二轮自检修复：`qq_send` 防重复保护只在真正进入当前 QQ 回合后生效（等待空闲时不再误伤其他回合）；`allowBlocked` 在插件未启用时也保留热配置白名单；QQ 文件支持 `file://` 路径和 `get_file` 的原始 base64 返回；配置展示统一按实际生效值归一化（replyTimeoutMs/batch/agentPreset 等）；聊天别名优先于实时拉取的群名显示
- 第三轮自检修复：增加入站消息去重（按 selfId+message_id，无 ID 时用发送者/时间/内容指纹）和 2000 字入站文本截断（与 world 一致）；群文件通知按上下文 ID 去重；语音平台转写支持直接返回字符串
- `[[forward]]` 转发内容支持标签解析：节点内的文本/图片/语音/视频/表情/At/回复会转换成消息段；文件、收藏表情、空间和嵌套转发以文本占位提示（OneBot 合并转发节点不保证支持这些类型）
- 借鉴 world/AuraBot 的第四轮修复：超时、连接中断或 API 明确失败的发送不再自动重试（避免重复发消息），只有发送前“未连接”的安全失败仍留在队列；`message` 为空时回退读取 `raw_message`；按 summary/emoji_id/emoji-recv 等更多标记识别表情；OneBot 登录完成前先缓存事件，忽略其他账号事件，并在 `bot_offline`/心跳离线时自动重连；`get_forward_msg` 支持用外层 message_id 兜底；`poke`/`flash_file` 段有可读文本
- 主动心跳：配置页可设 `heartbeatSeconds`（默认 30，0 关闭）；定时查 `get_status`，不支持时回退 `get_login_info`，连续失败自动重连
- 合并转发增强：最多 4 层嵌套展开，转发节点内图片最多收集 6 张并写入附件上下文；支持节点内联 content 和 `get_forward_msg` 外层 ID 兜底
- 表情与卡片：内置 QQ 系统表情 ID→名称映射（包含骰子/猜拳结果），JSON 分享卡片提取标题/来源/链接，贴纸图片显示 summary 或 `[表情包]`
- `qzoneWatch` 唤醒前检查世界是否运行、今日 CFC 预算是否已用完、家会话是否空闲；忙碌或受限时保留待通知计数并显示原因（world 的 `cfcCanWake` 本身不单独检查 `cfc.enabled`）
- 0.10.1 修复：心跳探测绑定当前连接代号，旧连接的迟到结果不会影响重连后的状态；同一条消息里多个缺少自身 id、共用外层 `message_id` 的合并转发段不再被误去重
- 语音发送（TTS）：配置页「语音与识别」可开启「允许模型自行选择发语音」并设置单条最大字数；模型在回复里写 `[[tts:要念的文字]]` 时才通过 `dsh-xiaomi-tts` 的 `speechSynthesis` 服务合成（优先 SILK，失败回退 WAV），也可回退到 DSH `textToSpeech` 注册表（PCM 自动封装 WAV）；普通回复不会自动合成；合成失败或超长自动改发文字；`[[voice:房间内路径]]` 仍可直接发送本地语音；`ttsEnabled`/`ttsMaxChars` 支持热更新
- 0.12.0：TTS 改为显式选择模式，不再把每个纯文本回复自动转成语音，避免消耗语音额度；需要语音时使用 `[[tts:要念的文字]]`
- 0.11.2：适配 DSH 0.4.0-rc.1（`engines.dsh` 改为 `^0.4.0-rc.1`，客户端/后端继续使用 0.4 兼容的会话与槽位接口）

## 切换方式

1. 先在 dsh-world 控制台关闭原生 QQ（或把 `world.json` 的 `qqEnabled` 设为 `false`）。
2. 把本插件配置里的 `enabled` 改为 `true`；QQ 参数默认读取 `<DSH_HOME>/worlds/<worldId>/qq-native.json`，也可以在 `config.qq` 中覆盖。
3. 重启/重新加载 profile。world.json 仍显示 `qqEnabled: true` 时插件会拒绝启动，避免两个 QQ 通道同时连接。

## 配置

```yaml
- id: dsh-world-qq
  name: dsh-world-qq
  config:
    enabled: true
    forceStart: false
    worldId: my-world
    agentPreset: standard
    qq:
      wsUrl: ws://127.0.0.1:3001
      accessToken: ''
      allowPrivate: ['10001']
      allowGroups: ['20001']
      ownerQQ: '10001'
      groupTrigger: mention
      groupTriggers: {}
      groupKeywords: []
      autoReply: true
      contextMessages: 6
      bindHomeSession: owner
    asr:
      endpoint: ''       # 完整 URL，例如 https://api.siliconflow.cn/v1/audio/transcriptions
      apiKey: ''
      model: ''
      language: ''
```
