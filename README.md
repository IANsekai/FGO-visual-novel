# FGO 剧情视觉小说桌面客户端

将 FGO 主线与活动剧情以视觉小说形态在本地阅读的 Electron 桌面客户端。

> **`new-test` 主线专用分支**：目录、章节选择与下载器只保留主线章节和已筛选的主线物语，移除「活动与支线」入口并拒绝下载活动章节；客户端可以通过 `resourceDir`、`FGO_VN_RESOURCE_DIR` 或独立的安装目录使用单独的主线资源目录。客户端更新检测默认分支为 `new-test`。

## 下载安装包

[**⬇️ 点击下载 Windows 安装包（FGO-VN-Setup-1.0.2.exe）**](https://github.com/IANsekai/FGO-visual-novel/releases/latest/download/FGO-VN-Setup-1.0.2.exe)

点击上方链接即可直接下载（Windows 10/11 x64）。如果下载没有开始，也可以在仓库右侧的 **Releases → v1.0.2 → Assets** 中找到并下载 `FGO-VN-Setup-1.0.2.exe`。

## 普通用户：运行安装程序

1. 运行获取到的 `FGO-VN-Setup-1.0.2.exe`。
2. 按向导选择安装位置，等待安装完成后客户端会自动启动，并创建桌面与开始菜单快捷方式。
3. 以后从桌面或开始菜单打开「FGO 剧情视觉小说」即可使用。

安装版不需要安装 Node.js，也不需要再运行任何 `.bat` 脚本。首次使用部分剧情时需要联网获取数据。已下载的剧本、图片、动画、章节数据、存档、设置和阅读进度统一保存在**安装目录下的 `data`**；浏览器缓存保存在**安装目录下的 `cache`**。Windows 安装版不再把 data 写入 `%APPDATA%\fgo-vn-desktop\data`，也不再把离线资源默认写到 `D:\FGO-VN-Data`。从旧版本升级时，首次启动会自动把旧的 AppData data、已配置的资源目录和旧缓存迁入安装目录，并清理已迁走的旧目录。可在客户端「📦 全章节与离线」面板查看实际路径。

安装目录中同时提供 `卸载.lnk`（标准卸载程序为 `Uninstall FGO剧情视觉小说.exe`），也可以从 Windows「设置 → 应用」中卸载。

> 安装包当前未做代码签名，Windows SmartScreen 可能提示“未知发布者”。选择“更多信息 → 仍要运行”即可。
>
> 如果客户端提示“无法写入存档文件（权限不足）”，请检查 `<安装目录>\data` 的写入权限，并确认安装目录可写。Windows 安装版默认把数据放在安装目录内；卸载客户端前请先备份 `<安装目录>\data`，因为卸载程序可能会删除整个安装目录。

## 主菜单与存档

- 标题主菜单提供「新游戏」「继续游戏」「存档管理」「章节选择」「资源管理」「检查更新」；继续游戏读取自动存档，存档管理可读取、改备注、删除已有存档及清空自动存档。
- 资源管理可把章节所需的剧本文字、背景、立绘、特殊背景/CG 图层、剧情动画和 BGM 下载到本地；支持单章、勾选、全部主线批量下载、补全校验与删除离线资源。阅读时优先使用本地文件，减少在线加载延迟，也可开启纯离线模式。
- 离线资源和 state 默认都保存在 `<安装目录>\data`，浏览器缓存在 `<安装目录>\cache`。可在资源管理里把资源目录改到其他位置；更改资源目录只移动剧本、媒体、章节数据与下载清单，不会移动 `data/state` 或 `cache`。如果目标磁盘不可用，程序会给出提示并保留原来的资源路径配置。
- 客户端支持脚本中的 `movie` / `criMovie` 过场动画：自动播放，播完后继续剧情；可跳过动画会提供跳过按钮，不可跳过的重要演出会保持播放，离线资源缺失或加载失败时会明确提示。
- 阅读内核已替换为基于 AGPL-3.0-only 的开源 `FGO_Reader` ADV 引擎：支持真实时间轴、`charaMoveEase`/`charaMoveScaleEase` 缓动、`charaDepth`/`charaScale`/`charaRoll`、`sceneSet` 与 `imageSet` 独立图层、`charaFadein` 位置参数、子层/子镜头、相机、遮罩、转场和进度条。终章第 9 节不再把特殊背景压成静态 CSS，第 6 节过场动画与第 9 节 `talk_mov376` 仍按小节对应。
- 修复了上游引擎对 `[skip true]` 的误读：该指令只表示“允许跳过”，不再导致剧情未经点击就自动越过未读对白。工具栏的跳读按钮会遵循脚本中的跳过许可。
- 阅读界面常驻「返回标题」和「存档/读档」（Ctrl+S）入口；打开存档面板前会先写入当前 ADV 精确进度，并临时调整阅读器层级，让现有的 12 个存档槽与自动存档都可用于当前引擎；读取后恢复原章节、剧本和选择轨迹。
- 修复子层生命周期：`subCameraOff` 现在会停止全部子相机、清除可见性与透明度并取消尚未完成的淡入，`subCameraOn` 也会收缩渲染窗口数量，避免旧子层在后续演出中“复活”为矩形贴片。
- 修复 `imageSet` 图层锚点：`sceneSet` 背景与 `imageSet` 图片现在使用各自的原生几何；图片类图层以脚本槽位为中心放置 1024×1024 图框，修正终章第 6/9 节 CG 仅露出边缘、人物/背景错位的问题。
- 修复脚本 BGM 音量高于 1 时写入 `HTMLMediaElement.volume` 抛错并导致阅读器退出的问题；音频边界现在统一把音量限制到 `[0, 1]`。
- 在线更新只替换渲染层；当更新包含主进程或预加载代码变更时，客户端会拒绝不完整的热更新并提示安装完整安装包。新安装包会比旧的界面覆盖包更新，避免出现“界面显示 2.8.1、实际安装核心仍是 2.2.1”的版本混淆。
- 安装版 v1.0.2 起将 data 与 cache 统一收进安装目录；首次启动会把旧版的 AppData data、旧资源目录和旧浏览器缓存迁移到安装目录，保留存档、设置、阅读进度、Local Storage 和 IndexedDB 数据，并清理旧目录。迁移采用暂存、校验后再切换的方式，失败时保留旧数据。
- 阅读引擎会优先使用安装目录 data（或用户设置的资源目录）里的背景、特殊图层、立绘合并图、影片和 BGM；缺少的资源才按当前网络模式请求 Atlas。
- 章节内的小节按 `quest.priority` 从高到低排序，而不是按地图 `spots` 或 quest id 排序；标题会清理 `[dl:...]` 等游戏标记（例如第 5 节恢复为 `Ø.`），带 `branch` 的同剧本重复项不会重复列出。终章等结构明确的章节会按官方小节号显示，前情提要与附属战单独标记并排除在正式节数之外；旧存档和阅读进度通过 `questId` 自动迁移，终章第 9 节为「异闻带宇宙」。
- 游戏过程中的「🏠 主菜单」按钮会先保存当前阅读位置，再返回标题画面。
- 自动存档不再逐句点击写入，而是在开始游戏、切换章节/小节、返回主菜单以及手动保存时写入；逐句阅读期间只在内存中保存当前显示位置。

## 便携版

执行 `npm run build:win-portable` 生成单个绿色版 EXE，数据与缓存分别保存在该 EXE 旁边的 `data/`、`cache/` 目录，可以整体拷贝带走。

## 源码开发

需要 Node.js 20.19+（推荐 22.12+）。

```bash
npm ci
npm start
```

`npm start` 会先运行 `npm run build:reader`，把 `reader/src/` 中的 ADV 引擎打包到 `src/renderer/reader/engine.js`。修改引擎或桥接层后可单独运行：

```bash
npm run build:reader
```

回归测试覆盖子层关闭/重启、淡入取消、音量限幅，以及安装包与旧界面覆盖包的更新时间判断：

```bash
npm test
```

旧的批处理启动/打包脚本已移除；开发和构建统一使用 npm 命令。

## 制作 Windows 安装包

```bash
npm ci
npm run build:win
```

安装包输出到 `dist/FGO-VN-Setup-<版本>.exe`。`npm run build:installer` 是同一命令的别名。

安装器采用向导式安装：会显示并允许修改安装位置，默认安装到当前用户目录、不要求管理员权限，也支持切换到全部用户安装。安装完成后自动创建桌面/开始菜单快捷方式并启动客户端。卸载入口显示为「FGO 剧情视觉小说」，程序目录内还会创建 `卸载.lnk`。

## 自动构建与发布

- 推送到 `main`：GitHub Actions 自动安装依赖、构建 Windows 安装包，并创建或更新 `v<package.json 版本号>` Release；同名安装包附件会被本次构建覆盖。README 和 Release 中的 `releases/latest` 下载链接会指向最新的正式版本。
- 推送到 `new-test`、`test` 或手动触发非 `main` 分支：只构建并上传 Actions 构建产物，不覆盖正式 Release。
- 主线开发流程约定：日常主线改动默认推送到 `new-test`，客户端更新面板默认也检查 `new-test`；`test` 与 `main` 保持各自既有用途。
- 构建脚本会把提交 SHA 写入 `buildSha` 字段，并把构建时间写入 `buildDate` 字段。客户端更新面板与标题页会显示“当前运行版本 + 构建 SHA”和“安装包内置版本 + 构建 SHA”；即使版本号暂时相同，只要远端提交不同，普通“检查更新”也会提示更新。
- 正式发布新版本前，请先更新并提交 `package.json` 的 `version`。如果版本号不变，Release 标签和安装包文件名保持不变，但附件会替换为最新提交的构建。
- 安装新版本时，如果旧的界面热更新覆盖层早于安装包构建，客户端会自动忽略旧覆盖层并改用安装包内置页面，避免升级后仍显示旧版本。
- 更新检测优先读取 GitHub 公开的 Git 引用端点获取精确提交号，并从提交 Patch 提取说明；更新文件优先下载仓库 ZIP 快照。GitHub API 只作为备用通道，因此不会因未认证 API 的每小时 60 次限额而无法检查更新。

## 版本

- 当前版本：`1.0.2`
- 源码入口：`src/main/main.js`

## 数据来源

- 客户端代码与在线更新仓库：[IANsekai/FGO-visual-novel](https://github.com/IANsekai/FGO-visual-novel)
- 章节目录、剧本文字、立绘、背景与 BGM：Atlas Academy 的 CN API，不是从 GitHub 仓库直接拉取剧情。
  - 章节目录：`https://api.atlasacademy.io/export/CN/basic_war.json`
  - 章节/剧本详情：`https://api.atlasacademy.io/nice/CN`
  - 资源文件：`https://static.atlasacademy.io/CN`
  - Atlas Academy API 项目：[atlasacademy/fgo-game-data-api](https://github.com/atlasacademy/fgo-game-data-api)
- 客户端每次启动都会在后台刷新一次章节目录；也可以在「资源管理」中手动点击「拉取全服所有章节」。

## 许可证与第三方代码

从本版本起，整个项目按 **GNU Affero General Public License v3.0 only（AGPL-3.0-only）** 发布。阅读渲染器基于 [SkyDream01/FGO_Reader](https://github.com/SkyDream01/FGO_Reader)（AGPL-3.0-only，集成提交 `5a8e587`），其 ADV 编译器、执行器、时间轴、舞台合成和音频通道源码保留在 [`reader/src/`](./reader/src/)；本项目对其进行了 Windows 桌面接入、本地资源映射、旧存档桥接和跳过语义修复。详细归属与修改说明见 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)，完整许可证见 [`LICENSE`](./LICENSE)。
