@echo off
chcp 65001 >nul
title FGO 剧情视觉小说客户端 - 启动引导
cd /d "%~dp0"

echo ========================================================
echo   FGO 剧情视觉小说桌面客户端 v2.0
echo ========================================================
echo.

:: 1. 如果已安装 Electron 运行时，直接秒开客户端并关闭黑框
if exist "%~dp0node_modules\electron\dist\electron.exe" (
    start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
    exit /b 0
)

:: 2. 检查系统是否已安装 Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [提示] 检测到当前电脑尚未安装 Node.js 运行环境。
    where winget >nul 2>nul
    if %errorlevel% equ 0 (
        echo [自动安装] 正在通过 Windows 内置 winget 自动安装 Node.js LTS...
        echo 请在弹出的系统授权窗口中点击“是”。
        echo.
        winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
        set "PATH=%PATH%;%ProgramFiles%\nodejs;%LocalAppData%\Programs\nodejs"
    )
)

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo.
    echo [需要手动确认] 未能自动完成 Node.js 安装。
    echo 即将为您打开 Node.js 官网下载页，安装完成后再次双击本文件即可。
    start "" "https://nodejs.org/zh-cn/"
    pause
    exit /b 1
)

:: 3. 首次运行自动安装客户端依赖（仅需执行一次）
echo [首次初始化] 正在自动安装 Electron 桌面运行环境（已启用国内高速镜像）...
echo 完成后会自动启动客户端，以后双击即可秒开。
echo.
set "ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/"
call npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
if %errorlevel% neq 0 (
    echo.
    echo [提示] 国内镜像安装遇到波动，正在自动切换官方源重试...
    set "ELECTRON_MIRROR="
    call npm install --no-audit --no-fund
)

if %errorlevel% neq 0 (
    echo.
    echo [错误] 依赖安装失败，请检查网络连接或代理设置后重试。
    pause
    exit /b 1
)

echo.
echo [启动中] 安装完成，正在启动 FGO 剧情视觉小说客户端...
if exist "%~dp0node_modules\electron\dist\electron.exe" (
    start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
    exit /b 0
) else (
    call npm start
)
