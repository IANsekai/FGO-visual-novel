#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "未检测到 Node.js，请先安装 Node.js 18+ (https://nodejs.org/zh-cn/) 后再双击运行。"
  exit 1
fi

if [ ! -d "node_modules/electron" ]; then
  echo "[首次初始化] 正在自动安装 Electron 运行环境（仅需一次）..."
  export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
  npm install --registry=https://registry.npmmirror.com --no-audit --no-fund || npm install --no-audit --no-fund
fi

exec npm start
