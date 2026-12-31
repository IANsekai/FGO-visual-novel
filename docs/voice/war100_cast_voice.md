# 冬木：库·丘林（Caster）与芙芙叫声接入

- **后续更新（2027-01-01）：** 本文记录的是库·丘林 / 芙芙首次接入时的生产批次。当前游戏已有 Mash 91、Cu 100、Olga 326、Lev 108、Fou 22，共 647 条；奥尔加/雷夫见 [cast_expansion.md](cast_expansion.md)，Mash/Cu 情绪重塑见 [emotion_rework.md](emotion_rework.md)。下文“未改玛修音频”“default_1 参考”“旧 voiceKey”“仅 213 条”等描述是历史记录。
- 接入日期：2027-01-01（Asia/Shanghai）
- 目标分支：`new-test`
- 目标客户端：`D:\fgo\fgo-vn-mainline\FGO剧情视觉小说.exe`
- 运行资源目录：`D:\fgo\fgo-vn-mainline-resources`
- 范围：`war_id=100` 主线 31 个剧本（`0100000010` ~ `0100001111`）
- 本次没有改玛修权重、玛修音频或芙芙训练模型；原有 91 条玛修索引全部保留。

## 结果

| 项目 | 数量 | 说明 |
|---|---:|---|
| 扫描剧本 | 31 | 与 `D:\fgo\voice-training\fuyuki_cast_report.md` 的冬木全员盘点范围相同 |
| 写入/更新的索引文件 | 19 | 18 个有库·丘林或芙芙语音的剧本，另加原有的空索引 `0100000010` |
| 库·丘林（Caster） | **100 句 / 13 个剧本** | GPT e2 + SoVITS e2，`default_1` 参考音 |
| 芙芙官方叫声映射 | **22 句 / 8 个剧本** | 来自 Atlas JP event 80586 官方叫声池 |
| 保留的玛修条目 | 91 | 原 4 个脚本中的玛修条目逐条保留 |
| 合并后总条目 | 213 | 100 + 22 + 91 |
| 芙芙跳过 | 1 句 | `0100000810` 第 19 句（低置信 angry），官方池无 angry 叫声 |

库·丘林 100 句全部通过自动 QA（seed 42，100/100，`needs_review=0`），合计音频 552.87 秒。音频为 Opus（24 kHz 输入重采样、32 kbps、单声道），ffprobe 显示 48000 Hz 是因为 Opus 固定解码率。 

## 索引与运行契约

索引仍写在 `<resourceDir>/assets/Voice/index/{scriptId}.json`，但现在是多角色索引：

- 每条 entry 的 `modelId` 为 `cu_chulainn_caster`、`fou_official` 或原有的 `mash_kyrielight`。
- 顶层 `modelId` 在混合索引中写为 `fuyuki_cast`；阅读器只使用顶层 `scriptId` 与 entries，不依赖顶层 `modelId` 过滤。
- 库·丘林音频：`assets/Voice/cu_chulainn_caster/{voiceKey}.opus`。
- 芙芙音频：`assets/Voice/fou_official/{voiceKey}.opus`。
- 完整 16 条官方芙芙叫声另存于 `assets/Voice/fou_official_pool/`，并附 `official_pool.json`。映射只使用其中需要的声音。
- 对话序号与 `cnHash` 用游戏自己的 `scripts/voice/reader-catalog.mjs`（FGO_Reader 编译器，`masterName=御主`、男性）生成。库·丘林和芙芙新增条目的 `cnHash` 全部与运行中的 CN 文本一致。
- 库·丘林合成时先把 `[&男:女]` 解析为男性分支、`[#汉字:假名]` 解析为汉字、无读音的 `[#文本]` 保留文本，再交给 production cleaner；`[%1]` 仍按既有配置替换为主角名「立香」。

没有修改客户端代码；现有 `new-test` 主线的 `VoiceManager` 已按 `dialogueIndex` + `cnHash` 通用解析任意模型路径。

## 库·丘林语音

- 选定：`GPT e2 + SoVITS e2`，参考音 `default_1`（`cu_chulainn_caster_p0_home_007_ref.wav`）。
- GPT：`D:\fgo\voice-training\characters\cu_chulainn_caster\training\all\gpt\weights\cu_chulainn_caster_v4_ja_all_b4a2-e2.ckpt`
- SoVITS：`D:\fgo\voice-training\characters\cu_chulainn_caster\training\all\sovits\weights\cu_chulainn_caster_v4_ja_all_e2_s124_l32.pth`
- 固定推理参数：`top_k=15`、`top_p=1.0`、`temperature=1.0`、`repetition_penalty=1.35`、`sample_steps=8`、`seed_sequence=[42,100,2026]`。
- 100 句的剧本分布：`0620` 6、`0621` 6、`0630` 10、`0631` 15、`0810` 12、`0840` 6、`0841` 3、`0850` 8、`0930` 10、`0931` 7、`1030` 7、`1110` 6、`1111` 4。
- 生成音频与 manifest 在工作目录 `D:\fgo\fgo-vn-mainline-resources\voice_build\war100_cast\cu_audio\`。

## 芙芙官方叫声

官方活动 80586（JP，`svtId 9800200`）的 16 条叫声已经全部复制到游戏资源目录。芙芙的 Fuyuki 台词没有逐句官方音频，因此按 voice-training 预填的情绪标签从官方池中选择；这是**官方叫声复用**，不是逐句 Fuyuki 录音。

映射规则：

- normal 2 句使用 `C020`、`C120`。
- curious 2 句使用 `C140`、`C010`。
- happy 12 句使用 `C030`、`C110`、`C130`、`C160`（4 条不同情绪音频循环复用）。
- tired 6 句使用 `C040`。
- angry 1 句（`0100000810` dialogueIndex 19，`ファーーーーー?`）**未写入**：官方池没有 angry 条目，未用其他情绪冒充。

22 句映射与跳过原因保存在运行目录的 `voice_manifest_cast.json`（字段 `fou_mapping`）和 `voice_build/war100_cast/fou_plan.json`。映射后的 22 条 entry 共用 21 个不同的 Opus 文件（同一句/同一音频的组合会复用）。

## 验证

1. `tools/voice/war100_cast_voice.py --phase verify`：`status=OK`，31 个剧本、213 条 entry、库·丘林 100、芙芙 22、玛修保留 91/91，`problems=[]`。
2. 运行期 `LocalStorageManager.getLocalVoiceIndex()` 读取真实主线资源目录，验证 `0100000620` 的 6 条库·丘林 entry 与 `0100000011` 的 55 条玛修 + 11 条芙芙 entry，并确认音频文件存在。
3. `npm test`：ADV、语音、更新器、存储布局测试全部通过。
4. 抽样 ffprobe：库·丘林与芙芙文件均为单声道 Opus，时长与索引一致；库·丘林总时长 552.87 秒。
5. 保护基线复核：玛修 3818/3818 受保护文件 SHA-256 仍一致（见 voice-training 的 `protected_baseline_verification.json`）。

## 重新生成

```powershell
cd C:\Users\admin\Documents\deepseek-harness\default-workspace\fgo-visual-novel
& 'D:\dsh-bot\gpt-sovits\GPT-SoVITS-v4-nvidia50\GPT-SoVITS-v4-20250529-nvidia50\runtime\python.exe' `
  -s tools\voice\war100_cast_voice.py --phase all
```

`--phase prepare` 会重新编译 31 个剧本的 reader catalog；`--phase synthesize` 只补缺失的库·丘林音频；`--phase index` 会保留非库·丘林/芙芙的所有已有 entry（包括玛修）；`--phase verify` 会校验 `cnHash`、音频路径与保留条目。脚本会同时把索引、音频和 manifest 镜像到仓库 `data/`（该目录被 `.gitignore` 忽略）。

## 未纳入本次范围

- 其他未训练角色仍无 Fuyuki 语音；玛修语音仍只覆盖原来的 4 个脚本。
- 芙芙官方活动池没有 angry 条目，所以上述 1 句沉默。
- 没有把芙芙 16 条音频塞进剧本的 `[se]` 演出；它们通过对白语音通道播放。
