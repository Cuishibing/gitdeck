#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
if [[ ! -x node_modules/.bin/vite || ! -d node_modules/fflate ]]; then npm ci; fi
npm run build
npm run build:draft
echo 'GitDeck-Chrome.zip 包含离线助手。GitDeck-Store-Draft.zip 仅用于首次获取商店 ID。'
open -R "$PWD/GitDeck-Chrome.zip"
