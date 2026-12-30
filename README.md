# dsh-world-qq

给 `dsh-world` 换一条更好用的 QQ 通道。

`dsh-world` 继续负责人格、记忆、日记、VA-CfC 和世界会话；`dsh-world-qq` 只做一件事：**通过 OneBot v11 把 QQ 私聊和群聊接进世界，让世界像在 QQ 里一样自然地聊天、看图片、听语音、收发文件和玩 QQ 空间。**

安装后，DSH 左侧栏会出现「世界 QQ」入口。连接状态、白名单、群聊触发、语音识别、媒体下载、发送队列和诊断日志都可以在页面里查看和修改，不需要手改世界文件。

---

## 它解决什么问题

DSH 原生 QQ 通道能用，但扩展能力有限。本插件把 QQ 传输层独立出来，同时完整保留 `dsh-world` 的世界能力：

- 不修改 `dsh-world` 源码，不替换世界的人格、记忆、日记和 CFC
- 复用世界房间里的已有会话和 `channelSessions` 映射
- 主人私聊直接绑定世界家会话，群聊和其他私聊各自使用独立会话
- 工具只注册给主人私聊使用的家会话，群聊不会拿到发消息、空间等工具
- 世界未读、空间评论等动静可以注入家会话，让世界主动知道「别处发生了什么」

一句话：**世界还是那个世界，只是 QQ 这一层变得更能干了。**

---

## 核心能力

### 消息接入

- 只处理白名单内的 QQ 私聊和群聊，支持按群单独设置触发方式
- 群聊支持 `@` 触发、关键词触发、所有消息触发；主人可在群内免 `@`
- 同一聊天的连续消息会按合并窗口合并成一轮，避免一句一句打断
- 最近上下文持久化保存，重启后仍然能接上话题
- 支持引用回复、合并转发展开（最多 4 层）、JSON 分享卡片、QQ 系统表情和贴纸
- 入站消息去重、超长文本截断、被白名单拦截的消息不触发媒体下载

### 语音与媒体

- 语音消息按顺序尝试：OneBot 平台转写 → DSH 本地 `speechToText`（如 SenseVoice）→ 已配置的 HTTP ASR；全部失败才标记为未识别
- 本地语音模型未缓存时，首次调用会在后台准备，下一条语音即可使用
- 群聊图片即使没有 `@` 也会先保存到宿主附件库，被叫到时作为上下文图片送出
- 支持下载收到的文件、群文件、视频和收藏表情，入站内容落盘后在上下文里给出本地路径
- 回复可用标记发送图片、语音、视频、文件、表情、TTS 语音和合并转发
- 文件发送走 `upload_group_file` / `upload_private_file`，失败自动回退 `upload_file_stream`
- TTS 为显式模式：模型写 `[[tts:要念的文字]]` 时才合成语音，普通回复不会自动消耗语音额度
- QQ 发语音（TTS）目前适配 `dsh-xiaomi-tts`，需要同步安装并启用后才能使用

### 可靠发送

- 发送消息带持久化队列，写入 `<world>/qq-world-outbox.json`
- QQ 未连接时也会排队，连接恢复后自动重试，重启后继续
- 只有发送前「未连接」这类安全失败才自动重试；超时、连接中断或接口明确失败不会重试，避免重复发消息
- 主动心跳定时检查连接，支持 `get_status`，不支持时回退 `get_login_info`，连续失败自动重连

### QQ 空间

- 查看说说、动态流、评论，点赞/取消赞，发表评论
- 发说说、删除说说、修改说说权限
- 查看推荐动态并点赞
- 支持 `qzoneWatch` 定时检查新评论/回复，发现后通过家会话注入通知并唤醒世界
- QQ 空间功能依赖 OneBot 实现支持 SnowLuma 空间扩展

### 配置页面

左侧栏「世界 QQ」提供完整配置界面：

- 概览：连接状态、当前账号、世界状态、待发队列、统计信息
- QQ 连接：OneBot 地址、Token、账号、主人 QQ、连接测试和重连
- 群聊与白名单：私聊/群白名单、群触发规则、关键词、备注、消息合并
- 语音与识别：本地 `speechToText` provider、HTTP ASR、TTS 开关和字数上限
- 文件与表情：下载开关、媒体大小上限、房间内目录、表情发送
- 高级配置：`forwardOwn`、`ownerAlwaysReply`、`splitSentences`、`qzoneWatch`、心跳等
- 诊断与日志：最近事件、发送队列、测试连接、立即重连、清空待发队列、准备本地语音模型、启动 SnowLuma

页面会从宿主同步世界列表、Agent 预设、语音 provider、已见过的 QQ 私聊/群、OneBot 地址和账号。白名单、触发规则、上下文、消息合并、TTS、空间检查等字段支持热更新，写入 `<world>/qq-world-settings.json`，不需要重启；连接参数、启停开关和媒体目录等仍通过 DSH `configEditor` 保存到当前 profile 的 `cordis.patch.yml`。

---

## 安装前准备

请先确认以下条件：

1. **DSH**：`0.4.0-rc.1` 或兼容版本（见 `package.json` 的 `engines.dsh`）
2. **dsh-world**：已安装并创建过至少一个世界，且 `<DSH_HOME>/worlds/<worldId>/archive.sqlite` 已存在
3. **pnpm**：`dsh plugin` 会把包管理命令转发给 pnpm
4. **OneBot v11 实现**：如 SnowLuma、NapCat 等，已登录机器人 QQ 并提供 WebSocket 地址
5. **QQ 空间扩展（可选）**：需要 QQ 空间工具时，OneBot 实现需支持 SnowLuma 空间扩展

> 建议先把 `dsh-world` 原生 QQ 关掉。插件检测到 `world.json` 里 `qqEnabled: true` 时会拒绝连接，避免两个 QQ 通道同时抢消息。除非明确调试，否则不要用 `forceStart: true` 绕过。

---

## 安装

### 方式一：从 GitHub 安装（推荐）

```bash
dsh plugin --profile web add github:Autumn-leaves-myn/dsh-world-qq
```

把 `web` 换成你的 profile 名。安装完成后重启 DSH，打开侧栏「世界 QQ」进行配置。

### 方式二：从本地目录安装

适合直接使用当前仓库目录，或二次开发：

```bash
cd /path/to/dsh-world-qq
pnpm install --prod
dsh plugin --profile web add link:/path/to/dsh-world-qq
```

Windows PowerShell 示例：

```powershell
cd F:\company\2\dsh-world-qq
pnpm install --prod
dsh plugin --profile web add link:F:/company/2/dsh-world-qq
```

> `link:` 方式会链接本地目录，插件自己的依赖（目前是 `ws`）需要先在插件目录里安装好，所以要先执行 `pnpm install --prod`。

安装后可以检查组合结果：

```bash
dsh --profile web --dump-config
```

输出中应能看到 `dsh-world-qq` 这一层以及 `id: dsh-world-qq` 的配置行。

---

## 建议同步安装插件

1. **`dsh-xiaomi-tts`**：语音发送目前适配 `dsh-xiaomi-tts`，需要安装并启用后才能使用 QQ 发语音功能（模型在回复里写 `[[tts:要念的文字]]`）。未安装时文字聊天、语音识别和本地语音消息发送不受影响，只是 TTS 合成不可用。

---

## 让 AI 帮你安装

把下面这段话直接发给你的 AI 助手即可。它会先确认环境，再安装、配置并验证，不需要你手动一步步操作。

```text
请帮我安装并配置 DSH 插件 dsh-world-qq。

插件来源：
- GitHub：https://github.com/Autumn-leaves-myn/dsh-world-qq
- 如果本机已有目录，请使用本地路径：<填写绝对路径>

请严格按仓库 README 的「AI 安装指南」执行：
1. 先确认 DSH_HOME、当前 profile 名和 worldId，不要猜测；如果缺失就问我。
2. 安装前先关闭该世界的原生 QQ，避免两个 QQ 通道冲突。
3. 使用 dsh plugin --profile <profile> add 安装插件，并用 dsh --profile <profile> --dump-config 验证。
4. 如果我要用 QQ 发语音，请同步安装并启用 dsh-xiaomi-tts（TTS 目前适配它）。
5. 在 profile 的 cordis.patch.yml 中按 README 示例写入配置；保留文件里已有内容，不要覆盖其他插件配置，不要把 Token 写进 YAML。
6. 重启或重载 DSH 后，检查侧栏「世界 QQ」的连接状态和诊断日志，告诉我改了哪些文件、还有哪些配置需要我补充。

约束：不要修改 dsh-world 源码；不要直接改 node_modules 里的插件文件；不要写入或重置任何账号密码。
```

### AI 安装指南

#### 0. 先收集信息，不要猜

需要确认：

- `DSH_HOME`：未设置时默认为 `~/.dsh`；Windows 下是 `%USERPROFILE%\.dsh`。如果 DSH 实例使用自定义 home，以实际环境变量或启动配置为准
- profile 名：`$DSH_HOME/profiles/<profile>` 下的目录名，常见为 `web`；Desktop 使用 `desktop`
- `worldId`：`$DSH_HOME/worlds/<worldId>` 的目录名；可读取 `$DSH_HOME/worlds/.selected-world`
- 主人 QQ 号、OneBot WebSocket 地址、白名单私聊/群号
- OneBot Token：不要在对话或 YAML 中回显明文，提示用户在「世界 QQ」页面填写

#### 1. 检查环境

```bash
dsh --version
pnpm --version
```

确认 `$DSH_HOME/worlds/<worldId>/archive.sqlite` 存在。不存在说明世界尚未初始化或尚未运行过，需要先在 dsh-world 里创建并启动一次世界。

#### 2. 关闭世界原生 QQ

优先在 dsh-world 控制台关闭原生 QQ；也可以将 `<DSH_HOME>/worlds/<worldId>/world.json` 中的 `qqEnabled` 设为 `false`。

注意：如果 `world.json` 仍为 `qqEnabled: true`，插件会进入 `blocked` 状态并拒绝连接。不要通过设置 `forceStart: true` 绕过，除非你明确知道自己在做什么。

#### 3. 安装插件

二选一：

```bash
# 从 GitHub 安装
dsh plugin --profile <profile> add github:Autumn-leaves-myn/dsh-world-qq
```

```bash
# 从本地目录安装
cd <插件目录>
pnpm install --prod
dsh plugin --profile <profile> add link:<插件目录的绝对路径>
```

如果是 `desktop` profile，必须先完全退出 DSH Desktop，再执行 `dsh plugin --profile desktop ...`。

如果用户需要 QQ 发语音，同步安装并启用 `dsh-xiaomi-tts`；TTS 目前适配它，未安装时不影响文字聊天和语音识别，只是无法合成并发送语音。

#### 4. 验证安装

```bash
dsh --profile <profile> --dump-config
```

确认：

- 输出包含 `dsh-world-qq` 组合包层
- 存在 `id: dsh-world-qq` 的插件行
- 没有出现插件加载或版本兼容性报错

也可以检查 `$DSH_HOME/profiles/<profile>/package.json`：`dependencies` 里有 `dsh-world-qq`，`dsh.profile.bundles` 里也包含 `dsh-world-qq`。

#### 5. 写入配置

编辑 `$DSH_HOME/profiles/<profile>/cordis.patch.yml`。

**重要：DSH 的 patch 会替换目标行的整个 `config`，不是深度合并。** 如果文件里已经有 `id: dsh-world-qq` 的条目，请直接修改它，不要重复追加；没有的话再追加。保留文件中其他插件条目。

建议写入完整配置（未填的字段会使用插件默认值）：

```yaml
- id: dsh-world-qq
  name: dsh-world-qq
  config:
    enabled: true
    forceStart: false
    worldId: my-world
    agentPreset: standard
    downloadGroupContextImages: true
    qq:
      wsUrl: ws://127.0.0.1:3001
      selfId: ''
      ownerQQ: '10001'
      allowPrivate: ['10001']
      allowGroups: []
      groupTrigger: mention
      groupTriggers: {}
      groupKeywords: []
      aliases: {}
      autoReply: true
      contextMessages: 6
      bindHomeSession: owner
      mutedUntil: ''
      batchQuietMs: 3000
      batchMaxMessages: 5
      downloadFiles: true
      downloadVideos: true
      downloadStickers: true
      sendStickers: true
      mediaMaxMb: 25
      filesDir: qq收到的文件
      videosDir: qq收到的视频
      stickersDir: qq收到的表情
      forwardOwn: true
      ownerAlwaysReply: false
      splitSentences: false
      ttsEnabled: false
      ttsMaxChars: 200
      qzoneWatch: false
      qzoneWatchMinutes: 5
      heartbeatSeconds: 30
      replyTimeoutMs: 600000
    asr:
      endpoint: ''
      provider: ''
      model: ''
      language: ''
```

说明：

- `worldId` 必填；没有配置且读不到 `.selected-world` 时插件不会启动
- `wsUrl` 填 OneBot 实现实际监听的地址；未填时插件默认使用 `ws://127.0.0.1:3003`，示例中的 `3001` 只是常见端口
- `allowPrivate` 至少放入主人 QQ；`allowGroups` 为空表示不接群聊
- `ownerQQ` 用于主人识别、家会话绑定和 `ownerAlwaysReply`
- `qq.accessToken` 和 `asr.apiKey` 建议通过页面保存到 DSH `credentials`，不要写进 YAML；插件也兼容读取世界目录下的 `qq-native.json`
- 如果只需要最小配置，可以只写 `enabled`、`worldId`、`qq.wsUrl`、`qq.ownerQQ`、`qq.allowPrivate`、`qq.allowGroups`，其余字段按代码默认值运行

#### 6. 重启并验收

重启 DSH（或让 profile 重新加载），然后检查：

1. 左侧栏出现「世界 QQ」
2. 状态为已启用，连接状态正常，账号显示机器人 QQ
3. 配置页能读取到当前世界、预设、已知私聊/群
4. 给主人私聊发 `/ping`，能收到回复
5. 若配置了群聊：在群里 `@` 机器人或触发关键词，能收到回复
6. 诊断页没有持续报错，发送队列没有堆积

验收通过后，把改动过的文件路径和仍需用户补充的信息（例如 Token、ASR Key）报告给用户。

#### 7. 回滚

```bash
dsh plugin --profile <profile> remove dsh-world-qq
```

然后从 `$DSH_HOME/profiles/<profile>/cordis.patch.yml` 删除 `id: dsh-world-qq` 的配置条目，重启 DSH。世界目录下的 `qq-world-*.json` 等数据文件可按需保留或删除。

---

## 切换自原生 QQ 的完整流程

1. 在 dsh-world 控制台关闭原生 QQ，或把 `<world>/world.json` 的 `qqEnabled` 设为 `false`
2. 安装并启用本插件
3. 配置 OneBot 地址、主人 QQ 和白名单
4. 重启/重新加载 profile
5. 在「世界 QQ」页面确认连接成功

插件默认会读取 `<DSH_HOME>/worlds/<worldId>/qq-native.json` 作为 QQ 参数后备，因此已有原生 QQ 配置可以直接复用；`config.qq` 中的值会覆盖世界文件，页面保存的热配置优先级最高。

---

## 配置参考

### 顶层配置

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `false` | 是否启用插件；`false` 时只提供配置页面，不连接 QQ |
| `forceStart` | `false` | 世界原生 QQ 仍开启时是否强制启动；仅调试使用 |
| `worldId` | 空 | 要接入的世界 ID；为空时尝试读取 `.selected-world` |
| `agentPreset` | `standard` | 新会话使用的 Agent 预设 |
| `downloadGroupContextImages` | `true` | 群聊图片即使未 `@` 也先保存，供后续上下文使用 |
| `dshHome` | 环境变量或 `~/.dsh` | 高级用法：显式指定 DSH home |
| `qq` | 见下表 | QQ 连接、白名单、触发和媒体配置 |
| `asr` | 见下表 | 语音识别配置 |

### `qq` 配置

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `wsUrl` | `ws://127.0.0.1:3003` | OneBot v11 WebSocket 地址 |
| `accessToken` | 空 | OneBot Token；建议存 DSH credentials，不写 YAML |
| `selfId` | 空 | 机器人 QQ；一般由 OneBot 登录信息自动识别 |
| `ownerQQ` | 空 | 主人 QQ，用于家会话绑定和主人判断 |
| `allowPrivate` | `[]` | 允许的私聊 QQ 号列表 |
| `allowGroups` | `[]` | 允许的群号列表 |
| `groupTrigger` | `mention` | 群聊默认触发方式：`mention` 或 `all` |
| `groupTriggers` | `{}` | 按群覆盖触发方式，例如 `{ "123456": "all" }` |
| `groupKeywords` | `[]` | 群聊关键词，命中即触发 |
| `aliases` | `{}` | 群/私聊备注名，用于展示 |
| `autoReply` | `true` | 是否自动回复 |
| `contextMessages` | `6` | 保留的最近上下文条数，0–50 |
| `bindHomeSession` | `owner` | 哪些聊天绑定家会话：`owner` / `all` / `none` |
| `mutedUntil` | 空 | 静音截止时间（ISO 时间字符串） |
| `batchQuietMs` | `3000` | 消息合并静默窗口，毫秒 |
| `batchMaxMessages` | `5` | 单轮最多合并消息数，1–20 |
| `downloadFiles` | `true` | 下载收到的文件和群文件 |
| `downloadVideos` | `true` | 下载收到的视频 |
| `downloadStickers` | `true` | 下载收藏表情 |
| `sendStickers` | `true` | 允许发送收藏表情 |
| `mediaMaxMb` | `25` | 单个媒体文件最大下载大小，1–100 |
| `filesDir` | `qq收到的文件` | 房间内文件保存目录（相对路径） |
| `videosDir` | `qq收到的视频` | 房间内视频保存目录 |
| `stickersDir` | `qq收到的表情` | 房间内表情保存目录 |
| `forwardOwn` | `true` | 把 `schedule` 来源的回合结果转发到主人 QQ |
| `ownerAlwaysReply` | `false` | 群内主人发言无需 `@` 也回复 |
| `splitSentences` | `false` | 按句子拆成多条短消息发送 |
| `ttsEnabled` | `false` | 允许模型用 `[[tts:...]]` 显式请求语音 |
| `ttsMaxChars` | `200` | 单条 TTS 最大字数，1–1000 |
| `qzoneWatch` | `false` | 定时检查 QQ 空间新评论/回复并唤醒世界 |
| `qzoneWatchMinutes` | `5` | 空间检查间隔，5–60 分钟 |
| `heartbeatSeconds` | `30` | 主动心跳间隔，0 关闭，最大 300 |
| `replyTimeoutMs` | `600000` | 等待世界回复的超时时间，60 秒–1 小时 |
| `clientPath` | 空 | SnowLuma 客户端启动路径，用于页面「启动 SnowLuma」按钮 |
| `webuiUrl` | 空 | OneBot WebUI 地址，用于页面跳转 |

### `asr` 配置

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `endpoint` | 空 | OpenAI 兼容的 `/audio/transcriptions` 完整 URL |
| `apiKey` | 空 | HTTP ASR Key；建议存 DSH credentials |
| `provider` | 空 | 指定本地 `speechToText` provider，如 `sensevoice-local` |
| `model` | 空 | HTTP ASR 模型名 |
| `language` | 空 | 识别语言，例如 `zh` |

### 配置优先级

QQ 参数按以下顺序合并，后面的覆盖前面的：

1. `<world>/qq-native.json`（原生 QQ 配置，作为后备）
2. profile 配置里的 `config.qq`
3. `<world>/qq-world-settings.json`（配置页保存的热更新字段）

配置页中可热更新的字段包括白名单、自动回复、静音时间、群触发/关键词、备注、上下文条数、消息合并、`forwardOwn`、`ownerAlwaysReply`、`splitSentences`、`ttsEnabled`、`ttsMaxChars`、`qzoneWatch` 等；连接参数、启停开关、媒体目录/上限等修改后会通过 `configEditor` 保存并重载插件。

---

## 回复标记

模型可以在回复里使用以下标记，插件会转换成对应的 QQ 消息段。代码块里的标记不会被解析。

| 标记 | 作用 |
| --- | --- |
| `[[img:路径]]` | 发送房间内图片 |
| `[[voice:路径]]` | 发送房间内语音 |
| `[[video:路径]]` | 发送房间内视频 |
| `[[file:路径]]` | 发送房间内文件 |
| `[[sticker:名称或序号]]` | 发送收藏表情；也可填房间内表情图片路径 |
| `[[tts:要念的文字]]` | 请求 TTS 合成并发送语音（需开启 `ttsEnabled` 且有可用语音服务） |
| `[[face:id]]` | 发送 QQ 系统表情 |
| `[[at:QQ]]` | `@` 指定 QQ |
| `[[reply:消息ID]]` | 引用指定消息 |
| `[[quote]]` | 引用当前消息 |
| `[[qzone:正文]]` | 发一条 QQ 空间说说 |
| `[[forward]]` / `[[forward:群号]]` | 把当前段作为合并转发发送；指定群号时该群必须在白名单 |

---

## 模型可用工具

工具只注册给主人私聊使用的家会话；群聊会话不会获得这些工具。

### 聊天与消息

| 工具 | 作用 |
| --- | --- |
| `qq_chats` | 列出可访问的私聊/群聊及未读数量 |
| `qq_history` | 读取聊天记录，读取后标记已读 |
| `qq_send` | 发送消息、戳一戳、发说说；会拒绝在当前 QQ 回合重复发送同一会话 |
| `qq_recall` | 撤回消息 |
| `qq_react` | 表情回应 |
| `qq_members` | 查询群成员 |
| `qq_stickers` | 列出收藏表情及名称/序号 |
| `qq_file` | 读取已下载到房间的文件 |

### QQ 空间工具

| 工具 | 作用 |
| --- | --- |
| `qq_qzone_post` | 发说说（支持文字和房间内图片） |
| `qq_qzone_posts` | 查看说说列表 |
| `qq_qzone_feeds` | 查看动态流 |
| `qq_qzone_comments` | 查看评论 |
| `qq_qzone_like` | 点赞/取消赞 |
| `qq_qzone_comment` | 发表评论 |
| `qq_qzone_delete` | 删除说说 |
| `qq_qzone_set_right` | 修改说说权限 |
| `qq_qzone_public_feeds` | 查看推荐动态 |
| `qq_qzone_public_like` | 给推荐动态点赞/取消赞 |

> QQ 空间工具依赖 OneBot 实现支持 SnowLuma 空间扩展；不支持时会返回明确的失败提示。

### 主人私聊命令

主人私聊支持简单命令：`/ping`、`/status`、`/help`。

---

## 数据文件与权限

插件只读写 DSH home 和当前世界目录，不修改 `dsh-world` 源码。

| 路径 | 用途 |
| --- | --- |
| `<world>/qq-world-settings.json` | 热更新配置（白名单、触发、上下文、媒体开关等） |
| `<world>/qq-world-contexts.json` | 最近聊天上下文缓存 |
| `<world>/qq-world-outbox.json` | 持久化发送队列 |
| `<world>/archive.sqlite` | 复用世界的 `channelSessions` 表保存会话映射 |
| `<world>/room/qq收到的文件` | 下载的入站文件/群文件 |
| `<world>/room/qq收到的视频` | 下载的入站视频 |
| `<world>/room/qq收到的表情` | 下载的入站表情 |

敏感信息处理：

- OneBot Access Token 和 ASR API Key 通过 DSH `credentials` 保存，不写入 `cordis.patch.yml`
- 旧的世界 `qq-native.json` 或手动配置中的值仍作为后备读取
- 白名单之外的消息会被拦截，且不会触发转发展开、群资料查询或媒体下载
- 入站消息按 `selfId + message_id` 去重，无 ID 时使用发送者/时间/内容指纹

---

## 常见问题

### 插件显示 blocked：原生 QQ 仍开启

先把 `<world>/world.json` 的 `qqEnabled` 设为 `false`，或在 dsh-world 控制台关闭原生 QQ，再重启插件。不要用 `forceStart: true` 长期绕过。

### 插件启动后没有连接 OneBot

检查 `qq.wsUrl` 是否和 OneBot 实际监听地址一致，Token 是否正确，OneBot 是否已登录机器人 QQ。可以打开「世界 QQ」的「诊断与日志」查看最近事件，或点「立即重连」。

### 群里 `@` 了但没回复

依次检查：群号是否在 `allowGroups`、`groupTrigger` / `groupTriggers` 是否正确、`autoReply` 是否开启、`mutedUntil` 是否在静音期、OneBot 是否把消息送到了插件。主人可在群内用 `ownerAlwaysReply` 免 `@`。

### 语音显示未识别

按顺序检查：OneBot 是否支持 `fetch_ptt_text` / `get_record_text`；DSH 是否启用了本地 `speechToText`（例如官方语音输入 bundle 的 SenseVoice）；模型首次使用可能需要后台下载，下一条语音再试；也可以配置 HTTP ASR 作为后备。

### 消息发不出去 / 队列堆积

发送队列只在「发送前未连接」时自动重试，避免重复发送。检查 OneBot 连接和日志；确认后可以在诊断页清空待发队列。超时或连接中断的发送不会自动重试，需要模型重新回复。

### QQ 空间工具报错

多数是 OneBot 实现不支持对应的 SnowLuma 空间扩展动作，换用支持扩展的实现或关闭相关功能。

### `archive not found`

说明 `<DSH_HOME>/worlds/<worldId>/archive.sqlite` 不存在。先启动一次 dsh-world 世界，让它初始化世界目录。

### 安装后侧栏没有「世界 QQ」

确认插件已加入 profile 的 `dsh.profile.bundles`，并且 DSH 已重启或重载；用 `dsh --profile <profile> --dump-config` 检查是否有 `dsh-world-qq` 层。

---

## 开发与调试

本插件是纯 ESM JavaScript，无需构建步骤，`index.js` 是服务端入口，`client.js` 是 Web 配置页面。

```bash
cd /path/to/dsh-world-qq
pnpm install
dsh plugin --profile web add link:/path/to/dsh-world-qq
```

修改代码后重启 DSH 或在 profile 支持时重载即可。卸载：

```bash
dsh plugin --profile web remove dsh-world-qq
```

并清理 profile `cordis.patch.yml` 中的 `dsh-world-qq` 配置条目。

当前版本：`0.12.0`（见 `package.json`）。
