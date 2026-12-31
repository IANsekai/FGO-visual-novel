# data/：随分支留档的游戏语音与脚本

本目录下的语音资源属于游戏内容，已随 `new-test` 分支留档：

- `assets/Voice/`：全部 853 个 Opus 文件和 32 个索引/池 JSON，约 17.9 MB。包含当前 5 个模型：
  `mash_kyrielight`、`cu_chulainn_caster`、`olga_marie`、`lev_lainur`、`fou_official`；
  旧音频也保留。
- `scripts_jp/`：冬木序章日文脚本文本。
- `voice_manifest_emotion_rework*.json`：当前 31 个剧本 / 647 条的生产清单。
- `voice_manifest_cast*.json`、`review_list_cast.md`：上一版权威清单，保留作历史。

个人状态不随分支提交：`data/state/` 已由 `.gitignore` 排除。

## 完整运行资源的边界

完整的 `D:\fgo\fgo-vn-mainline-resources` 约 10.7 GB，其中：

- `assets/Voice` 约 17.9 MB（已在 Git）；
- `scripts/jp`、`wars`、`catalog`、`manifest.json` 等文本/配置（部分在运行目录）；
- `assets/Back` 约 4.13 GB、`CharaFigure` 约 2.23 GB、`Movie` 约 1.89 GB、
  `Image` 约 1.22 GB、`Bgm` 约 1.10 GB、`Se` 约 134 MB。

10.7 GB 的其余媒体不适合直接放进普通 Git（单一文件最大约 52 MB，仓库体积会失控）。
可选方案：

1. **Git LFS**：适合需要常驻 Git 的团队，但 GitHub LFS 免费额度仅约 1 GB，10.7 GB 需要额外数据包；
2. **GitHub Release 分卷归档**：把 `assets` 打成若干 `.7z` 分卷作为 Release 附件，分支保持轻量；
3. **外部云盘/硬盘 + `full_assets_manifest.json`**：仓库保留资源清单和哈希，媒体放外部存储。

当前分支采用“代码 + 语音 + 日文脚本 + 清单”的轻量留档方式；完整的 10.7 GB 资源仍在
`D:\fgo\fgo-vn-mainline-resources`，没有擅自塞入 Git。
