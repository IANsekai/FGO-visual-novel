# 冬木离线日语语音（war_id=100）

> **2027-01-01 当前状态：已接入 5 个模型——Mash 91、Cu 100、Olga 326、Lev 108、Fou 22，共 647 条 / 31 个剧本。** 玛修/库·丘林为情绪重塑版，Olga/Lev 为新接入；Fou 官方叫声和旧音频全部保留。奥尔加/雷夫的模型、QA、跳过句、备份与回滚见 [cast_expansion.md](cast_expansion.md)；Mash/Cu 重塑见 [emotion_rework.md](emotion_rework.md)。下文是 2026-12-31 / 2027-01-01 早间生产批次的历史说明，其中“仅 213 条”“未新增 Olga/Lev”“旧 voiceKey”等表述不再代表当前索引。

本目录记录冬木序章第 1 节（quest `1000000`，脚本 `0100000010` / `0100000011`）的
「日配中字」垂直闭环实现。目标分支为 **`new-test`（主线）**，目标客户端为
`D:\fgo\fgo-vn-mainline\FGO剧情视觉小说.exe`。为消除章节序号歧义，构建同时
额外覆盖了第 2 节「燃烧的城市」（quest `1000001`）。

## 数据产物

主线客户端实际运行资源目录为 `D:\fgo\fgo-vn-mainline-resources`
（设置与存档在 `D:\fgo\fgo-vn-mainline\data\state`，该目录的 `resourceDir`
指向主线资源目录）：

- 脚本：`<data>/scripts_jp/{scriptId}.txt`（4 份，缺失时才从 Atlas JP 下载）
- 语音：`<data>/assets/Voice/{mash_kyrielight,cu_chulainn_caster,fou_official}/{voice_key}.opus`
- 索引：`<data>/assets/Voice/index/{scriptId}.json`
- 当前生产清单：`<data>/voice_manifest_emotion_rework.json`
- 上一版生产清单：`<data>/voice_manifest_cast.json`（历史）
- 旧玛修生产清单：`<data>/voice_manifest.json`
- 生产质检复核清单：`<data>/review_list.md`
- 构建中间件：`<data>/voice_build/war100/`（catalog、plan、lines、日志）

当前同时在仓库 `data/` 镜像了 `scripts_jp/`、`assets/Voice/` 与语音清单，便于在
`resourceDir` 未配置或开发默认数据目录时直接验证；这些语音、索引、JP 脚本和清单
已随 `new-test` 分支留档。只有个人存档 `data/state/` 继续被 `.gitignore` 排除。

完整运行目录 `D:\fgo\fgo-vn-mainline-resources` 约 10.7 GB，其中图片/BGM/视频/立绘等
大体积媒体不在普通 Git 中；可选 Git LFS、Release 分卷或外部存储，设计与边界见
[data/README.md](../../data/README.md)。

## 对齐与语音构建

```powershell
cd C:\Users\admin\Documents\deepseek-harness\default-workspace\fgo-visual-novel
python tools\voice\war100_voice_pipeline.py --phase prepare
python tools\voice\war100_voice_pipeline.py --phase synthesize
python tools\voice\war100_voice_pipeline.py --phase index
```

或直接使用生产 Python 环境运行一次完整流程：

```powershell
& 'D:\dsh-bot\gpt-sovits\GPT-SoVITS-v4-nvidia50\GPT-SoVITS-v4-20250529-nvidia50\runtime\python.exe' `
  -s tools\voice\war100_voice_pipeline.py --phase all
```

`prepare` 阶段调用 `scripts/voice/reader-catalog.mjs`，用 `FGO_Reader` 编译器的
`messageCatalog` 作为对白序号、CN 文本和 speaker 的唯一口径；对齐详情见
[`war100_section1_alignment_report.md`](war100_section1_alignment_report.md)。

## 索引契约

每个脚本索引包含 `scriptId`、`modelId`、`entries`。每条 entry 包含：

| 字段 | 说明 |
|---|---|
| `scriptId` | 脚本 ID |
| `dialogueIndex` | 1-based `messageCatalog` 序号，与阅读器当前对白一致 |
| `cnHash` | 固定以御主名 `御主`、男性编译出的 CN 文本的 SHA-1 |
| `assetId` | 该句所属玛修立绘 assetId（`98001000` 或 `8001000`） |
| `modelId` | 玛修 `mash_kyrielight`；扩展角色见 [war100_cast_voice.md](war100_cast_voice.md)（库·丘林 `cu_chulainn_caster`、芙芙 `fou_official`） |
| `voiceKey` | 情绪导演版为 `sha1(modelId|emotion|speed_factor|normalized_text_jp)[:12]`；旧生产键为 `sha1(modelId|emotion|normalized_text_jp)[:12]` |
| `audioRelPath` | `assets/Voice/{modelId}/{voiceKey}.opus` |
| `durationSec` | Opus 成品时长 |

运行时只有 `dialogueIndex` 命中且规范化 CN 文本的 SHA-1 等于 `cnHash` 才会播放；
索引缺失、dialogueIndex 错位、CN 文本变化或音频文件缺失均静默跳过。
hash 文本使用固定御主名编译，避免玩家改名导致全章语音失配。

## 客户端行为

- `fgo-local://` 协议：`.opus` 映射到 `audio/ogg`，既有 Range/HEAD 实现继续生效。
- `VoiceManager` 使用独立 `HTMLAudioElement`；不占用 ADV 脚本 `voice`/SE 通道。
- 当前对白变化、回退、跳读、切换小节、返回标题、进入选项时立即停止并清理语音。
- BGM 独立 `duckFactor`：播放语音时 150 ms 内平滑到 `0.58`，结束或打断后 250 ms 内
  回到 `1.0`，最终音量始终 clamp 到 `[0, 1]`，不覆写剧本 BGM 目标音量。
- 设置面板提供「语音音量」与「静音语音」，写入主进程 `settings.json`
  （`voiceVolume` / `voiceMuted`）。
- 当前对白有语音时，对白区显示「重播语音」按钮。
- Auto 模式遇到有语音的对白，会等待语音自然结束后再停 600 ms 推进下一句。

## 启动与验证

正常桌面环境直接打开主线客户端：

```powershell
D:\fgo\fgo-vn-mainline\FGO剧情视觉小说.exe
```

不要使用公共桌面上的旧「FGO 剧情视觉小说」快捷方式：它指向
`D:\fgo\fgo-vn-desktop`，那是较早的 `desk` 包，不包含本次主线语音改动。
本次已将 `new-test` 构建部署到 `D:\fgo\fgo-vn-mainline\resources\app.asar`。

进入 **章节选择 → 第一部 → 序章：燃烧污染都市 冬木 → 第 1 节 序章**。
第 1 节中第一句可发声的玛修台词是 `0100000011` 的第 4 句：读者进入该句后，
对白区会出现「重播语音」，并播放
`assets/Voice/mash_kyrielight/cff077f85b75.opus`（2027-01-01 情绪重塑版）。

开发环境若由运行时注入了 `ELECTRON_RUN_AS_NODE=1`，需要先清除该变量再启动，
否则 Electron 会以 Node 模式运行导致主进程报 `protocol` 未定义。这是启动环境问题，
不是客户端代码问题。

建议验证步骤：

1. 启动后进入第 1 节序章，确认首段广播剧情结束后进入 `？？？` 的玛修对白。
2. 纯省略号句（第 3 句）不显示重播按钮；第 4 句显示并播放语音。
3. 播放期间确认 BGM 音量降低、语音结束后恢复；点击「重播语音」可独立重播。
4. 打开右下设置，确认「语音音量」与「静音语音」可调；重新打开客户端后设置保留。
5. 点击「下一句」/回退/记录跳转/主菜单，语音应立即停止。

## 自动验证

```powershell
npm test
npm run build:reader
```

新增覆盖：

- `reader/tests/voice-invariants.test.ts`：索引命中/错位跳过、sha1 契约、
  duckFactor 叠加与 `[0, 1]` 边界、自然结束/打断恢复、Auto 600 ms。
- `scripts/test-voice-ipc.cjs`：settings 默认值与持久化、无索引返回 `null`、
  路径安全、`.opus` MIME、索引 IPC 与 Range 接线。

2026-12-31 的打包主线客户端（`D:\fgo\fgo-vn-mainline`）旧生产批次实机验证：第 1 节 004 句播放了
`fgo-local://data/assets/Voice/mash_kyrielight/ccdab371fca1.opus`（voice volume
0.85，duration 4.5365 s，自然结束）；期间 BGM `BGM_EVENT_2` 从剧本目标 0.1
平滑压到 0.058，结束后恢复 0.1；设置面板显示语音音量 85% 与静音语音开关。
