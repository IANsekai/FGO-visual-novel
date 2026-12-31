# 冬木序章当前语音：情绪导演重塑（2027-01-01）

> **后续扩展（2027-01-01）：** 本页记录 Mash 91 / Cu 100 的情绪重塑阶段。随后已补齐 Olga 326 + Lev 108，当前总数为 647 条 / 31 个剧本；请以 [cast_expansion.md](cast_expansion.md) 为当前状态，本页保留为本阶段记录。

- 目标分支：`new-test`
- 目标客户端：`D:\fgo\fgo-vn-mainline\FGO剧情视觉小说.exe`
- 运行资源：`D:\fgo\fgo-vn-mainline-resources`
- 游戏镜像：仓库 `data/`
- 范围：当前游戏已有 TTS 的冬木主线 **玛修 91 句 + 库·丘林（Caster）100 句**；**芙芙 22 条官方叫声不改**；**未新增 Olga/Lev**。

## 结论

| 项目 | 当前状态 |
|---|---:|
| 索引文件 | 19 |
| 总条目 | 213 |
| 玛修条数 | 91（情绪导演版） |
| 库·丘林条数 | 100（情绪导演版） |
| 芙芙条数 | 22（官方叫声，未改） |
| 自动 QA | 191 / 191 通过，`needs_review=0` |
| 旧音频被覆盖 | 0 个（新 `voiceKey` 与旧键无冲突） |
| 旧音频文件仍在 | 191 / 191 |
| 新音频复制 | 191 个 |
| 缺失音频 | 0 |
| 独立复核 | `OK`（191 个 Opus 经 ffprobe，时长问题 0） |

当前生产清单是运行时根目录的 `voice_manifest_emotion_rework.json`，仓库 `data/` 有同一份镜像；上一版 `voice_manifest_cast.json` 保留作历史。

## B 方案

用户在 #10（`0100001111_065`）的候选中选择 **B**：`sad`、`speed_factor=0.98`、参考 `olga_sad_battle_041`。导演规则已固定：

- 非拆分句命中 `死にたくない` / `消えたくない` / `助かりません`，或同时含 `助けて` 与 `死に`，映射为 `sad 0.98`，使用 sad 首选参考；
- 句内反转优先。玛修 `0100000011_178` 仍为 `sad 0.98 → panic 1.06` 两段；
- 当前游戏目标集中没有触发独立 B 规则的句子；B 已为后续加入 Olga 准备。

选择记录：`D:\fgo\voice-training\experiments\emotion_director\round2_olga10\selection.json`。

## 参考池与生成

- 参考池：玛修 7 条（`experiments/emotion_director/rework/refs/mash_kyrielight/emotion_ref_pool.json`）；库·丘林 11 条（`.../refs/cu_chulainn_caster/emotion_ref_pool.json`）。
- 库·丘林参考全部为标准语音 `voice_prefix=0` / `bucket=all`，有日文逐字稿，裁剪后 3–7 秒。
- 导演：实际使用规则模式（环境无 LLM API key）；191 条分布 neutral 153、panic 17、sad 9、angry 8、happy 4，1 条句内拆分。
- 权重：玛修与库·丘林均为 **GPT e2 + SoVITS e2**；推理参数 `top_k=15, top_p=1.0, temperature=1.0, repetition_penalty=1.35, sample_steps=8`。
- QA：191/191 通过。玛修 `0100000011_105` 在 seed 42 下 `max_repeat_run=26` 超过阈值 25，seed 100 通过；其余 190 条 seed 42。

## 引擎侧读取

- `LocalStorageManager.getLocalVoiceIndex()` 实际读取运行时索引，得到 19 个脚本、213 条 entry：Mash 91 / Cu 100 / Fou 22；缺失音频 0。
- `npm test` 通过：ADV、Voice、Voice IPC、Updater、Storage layout 不变量全部通过。
- 游戏客户端不需要重建：本次只更新资源目录中的索引和音频，现有 `VoiceManager` 已按 `dialogueIndex` + `cnHash` 通用解析 `modelId` 和 `audioRelPath`。

## 备份与回滚

- 合并前索引备份：`D:\fgo\voice-training\experiments\emotion_director\rework\backups\20270101-emotion-rework`。
- 回滚脚本：`D:\fgo\voice-training\experiments\emotion_director\rework\rollback_from_backup.py --backup-dir <备份目录> --apply`；先不带 `--apply` 查看计划。本次没有覆盖旧音频，因此只需恢复索引。
- 独立复核：`D:\fgo\voice-training\experiments\emotion_director\rework\verification.json`。
- 完整报告：`D:\fgo\voice-training\experiments\emotion_director\rework\REPORT.md`。
- 旧版/重塑版抽查页：`D:\fgo\voice-training\experiments\emotion_director\rework\spot_check.html`（12 句，自包含）。

## 注意

上一版生产脚本 `tools/voice/war100_cast_voice.py --phase all` 会按旧参考重新合成并写回索引。若重跑会把当前情绪版覆盖回旧音色；当前产物以 `D:\fgo\voice-training\experiments\emotion_director\rework\` 的输入、音频和合并报告为准。
