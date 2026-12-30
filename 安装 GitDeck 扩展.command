#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
if ! command -v npm >/dev/null || ! command -v git >/dev/null; then
  echo '请先安装 Node.js（包含 npm）和 Git。'
  exit 1
fi
if [[ ! -x node_modules/.bin/vite || ! -d node_modules/fflate ]]; then npm ci; fi
npm run build:extension
echo '打开 Chrome 的 chrome://extensions 页面，开启「开发者模式」。'
echo '点击「加载已解压的扩展程序」，选择 Finder 中选中的 dist-extension 文件夹。'
echo '如果已加载过 GitDeck，请点击该扩展的「重新加载」按钮。'
echo '首次打开 GitDeck 时，点击「初始化助手」，按提示安装本机助手。'
open -R "$PWD/dist-extension"
