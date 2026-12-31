#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/local/go/bin:$PATH"
if [[ ! -x node_modules/.bin/vite || ! -d node_modules/fflate ]]; then npm ci; fi
npm run build
if command -v go >/dev/null; then
  npm run build:store
  npm run test:store
  echo '正式扩展和配套助手已生成。上传商店前，请先发布对应版本的助手并验证公开下载。'
  open -R "$PWD/GitDeck-Store.zip"
else
  echo '已生成离线版。未检测到 Go，本次未更新商店版。正式构建需要 Go 1.25 或更高版本。'
  open -R "$PWD/GitDeck-Chrome.zip"
fi
