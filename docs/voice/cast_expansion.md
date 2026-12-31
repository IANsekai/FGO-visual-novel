# 冬木：奥尔加玛丽 / 雷夫·所罗门语音接入（2027-01-01）

- 目标分支：`new-test`
- 目标客户端：`D:\fgo\fgo-vn-mainline\FGO剧情视觉小说.exe`
- 运行资源：`D:\fgo\fgo-vn-mainline-resources`
- 游戏镜像：仓库 `data/`
- 范围：在已有 Mash 91 / Cu 100 / Fou 22 的基础上，补齐已训练但未接入的 **U-奥尔加玛丽 326 句 + 雷夫·莱诺尔 / 所罗门 108 句**。
- 未加入：罗曼医生及其他未训练角色。

## 当前数据

| 模型 | 条数 | 说明 |
|---|---:|---|
| `mash_kyrielight` | 91 | 2027-01-01 情绪重塑版，保留 |
| `cu_chulainn_caster` | 100 | 2027-01-01 情绪重塑版，保留 |
| `olga_marie` | 326 | 新增；GPT e2 + SoVITS e2，stage3_director 参考池 |
| `lev_lainur` | 108 | 新增；GPT e2 + SoVITS e2，标准语音参考池 |
| `fou_official` | 22 | 官方叫声，未变 |
| **合计** | **647** | **31 个索引文件** |

Olga 的 331 条 Fuyuki 台词中有 5 条只含省略号/舞台停顿（如 `………………。`、`[line 6]。`），在 seed 42/100/2026 下均输出静音，已按“无发音内容”跳过，不写入索引；清单在 `D:\fgo\voice-training\experiments\emotion_director\expansion\skipped_silence.json`。

## 模型与参考

- Olga：`olga_marie_v4_ja_all_b4a2-e2.ckpt` + `olga_marie_v4_ja_all_e2_s186_l32.pth`；参考池只使用 stage3_director（prefix 2），排除 stage12_president / shared。
- Lev：`lev_lainur_v4_ja_all_b4a2-e2.ckpt` + `lev_lainur_v4_ja_all_e2_s116_l32.pth`；数据集只有标准语音 prefix 0。
- 雷夫参考池 11 条、奥尔加参考池 9 条，全部裁剪到 3–7 秒；试听与来源见 `D:\fgo\voice-training\experiments\emotion_director\expansion\refs_preview.html`、`refs_summary.md`。
- B 逻辑继续生效：Olga #10 `0100001111_065` 精确复现候选 B 的 `c3cf5921720c`（seed 42，9.7165 秒）；当前全文没有其他句内拆分。

## 写入与验证

- 新增 **434 条 entry**（Olga 326 + Lev 108），新音频文件 431 个（相同 `voiceKey` 复用）。
- 现有 213 条 Mash/Cu/Fou 的 entry 与音频逐条保留；旧音频被覆盖 0 个。
- 31 个索引文件、647 条 entry；`LocalStorageManager.getLocalVoiceIndex()` 真实读取通过，缺失音频 0。`npm test` 通过。
- 保护基线 **3818/3818**、权重快照 **21/21** 复核通过。
- 合并前索引备份：`D:\fgo\voice-training\experiments\emotion_director\expansion\backups\20270101-cast-expansion`。可用 `D:\fgo\voice-training\experiments\emotion_director\rework\rollback_from_backup.py --backup-dir <备份目录> --apply` 回滚索引。
- 完整报告：`D:\fgo\voice-training\experiments\emotion_director\expansion\REPORT.md`；独立复核：`...\expansion\verification.json`。
- 当前生产清单：运行时根 `voice_manifest_emotion_rework.json`（5 个模型、31 个剧本、647 条），仓库 `data/` 有镜像。

## 注意

旧生产脚本 `tools/voice/war100_cast_voice.py --phase all` 会按旧方案覆盖索引；当前以 `experiments/emotion_director/expansion/` 和 `rework/` 的产物为准。玛修仍只覆盖原先 3 个剧本（91 句），库·丘林为 13 个剧本（100 句），本轮没有扩大它们的覆盖范围。
