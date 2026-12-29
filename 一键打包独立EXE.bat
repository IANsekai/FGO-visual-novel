@echo off
chcp 65001 >nul
title FGO 剧情视觉小说客户端 - 一键打包独立 EXE
cd /d "%~dp0"

echo ========================================================
echo   一键打包为 Windows 独立绿色便携版 (.exe)
echo ========================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [提示] 请先双击运行「双击启动客户端.bat」自动配置运行环境。
    pause
    exit /b 1
)

set "ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/"
set "ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/"

if not exist "%~dp0node_modules\electron-builder" (
    echo [步骤 1/2] 正在安装打包组件...
    call npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
    if %errorlevel% neq 0 (
        echo [错误] 组件安装失败，请检查网络。
        pause
        exit /b 1
    )
)

echo [步骤 2/2] 正在编译生成独立绿色版 .exe（无需 Node.js 即可运行）...
call npm run build:win-portable
if %errorlevel% neq 0 (
    echo [错误] 打包失败，请查看上方报错信息。
    pause
    exit /b 1
)

echo.
echo ========================================================
echo   打包成功！产物位于 dist 文件夹中，即将自动打开。
echo ========================================================
explorer "%~dp0dist"
pause
