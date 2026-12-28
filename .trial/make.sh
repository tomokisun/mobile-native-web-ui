#!/bin/bash
# "公開前に試す" in docs/getting-started.md, then the screens of .trial/web. Usage: make.sh <folder>
set -euo pipefail
sdk="$PWD"; mkdir -p "$1"; cd "$1"
(cd "$sdk" && npm ci && node tools/pack-npm.mjs) > pack.log 2>&1
mkdir mnwui-tools && (cd mnwui-tools && npm init -y && npm install "$sdk"/.release/npm/*.tgz) > tools.log 2>&1
mnwui-tools/node_modules/.bin/mnwui new genba --title 日報
rm genba/web/src/screens/*.tsx genba/web/test/*.ts
cp -R "$sdk/.trial/web/." genba/web/
cd genba/web && npm install --no-audit --no-fund "$sdk"/.release/npm/*.tgz
