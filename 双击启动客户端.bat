@echo off
chcp 65001 >nul
title FGO 剧情视觉小说客户端 - 启动引导
cd /d "%~dp0"

echo ========================================================
echo   FGO 剧情视觉小说桌面客户端 v2.1
echo ========================================================
echo.

if exist "%~dp0node_modules\electron\dist\electron.exe" (
    start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
    exit /b 0
)

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [提示] 检测到当前电脑尚未安装 Node.js 运行环境。
    where winget >nul 2>nul
    if %errorlevel% equ 0 (
        echo [自动安装] 正在通过 Windows 内置 winget 自动安装 Node.js LTS...
        winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
        set "PATH=%PATH%;%ProgramFiles%\nodejs;%LocalAppData%\Programs\nodejs"
    )
)

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [需要手动确认] 未能自动完成 Node.js 安装，即将打开官网下载页。
    start "" "https://nodejs.org/zh-cn/"
    pause
    exit /b 1
)

echo [首次初始化] 正在自动安装 Electron 桌面运行环境（已启用国内高速镜像）...
set "ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/"
call npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
if %errorlevel% neq 0 (
    echo [提示] 切换官方源重试...
    set "ELECTRON_MIRROR="
    call npm install --no-audit --no-fund
)

if %errorlevel% neq 0 (
    echo [错误] 依赖安装失败，请检查网络连接或代理设置后重试。
    pause
    exit /b 1
)

if exist "%~dp0node_modules\electron\dist\electron.exe" (
    start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
    exit /b 0
) else (
    call npm start
)
