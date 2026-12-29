# FGO 剧情视觉小说桌面客户端

将 FGO 主线与活动剧情以视觉小说形态在本地阅读的 Electron 桌面客户端。

## 普通用户：运行安装程序

1. 双击收到的 `FGO-VN-Setup-2.1.0.exe`（源码仓库中位于 `dist/`）。
2. 安装器会自动完成安装、创建桌面与开始菜单快捷方式，并启动客户端。
3. 以后从桌面或开始菜单打开「FGO 剧情视觉小说」即可使用。

安装版不需要安装 Node.js，也不需要再运行任何 `.bat` 脚本。首次使用部分剧情时需要联网获取数据；已下载的章节、存档和阅读进度保存在用户数据目录中（Windows 默认是 `%APPDATA%\fgo-vn-desktop\data`），升级或卸载客户端不会删除它们。可在客户端「📦 全章节与离线」面板点击「打开数据目录」查看实际位置。

> 安装包当前未做代码签名，Windows SmartScreen 可能提示“未知发布者”。选择“更多信息 → 仍要运行”即可。

## 便携版

执行 `npm run build:win-portable` 生成单个绿色版 EXE，数据仍保存在该 EXE 旁边的 `data/` 目录，可以整体拷贝带走。

## 源码开发

需要 Node.js 18+。

```bash
npm ci
npm start
```

也可以双击 `双击启动客户端.bat`，首次会自动安装运行环境。

## 制作 Windows 安装包

```bash
npm ci
npm run build:win
```

安装包输出到 `dist/FGO-VN-Setup-<版本>.exe`。`npm run build:installer` 是同一命令的别名。

安装器采用 per-user 一键安装：不要求管理员权限，默认安装到当前用户目录，自动创建桌面/开始菜单快捷方式，安装完成后直接启动。卸载入口显示为「FGO 剧情视觉小说」。

## 版本

- 当前版本：`2.1.0`
- 源码入口：`src/main/main.js`
