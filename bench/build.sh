#!/bin/bash
# Builds one variant: build.sh <name> <git ref> <out dir> [patch]
# The SDK comes from the ref (plus patch); the host app always comes from this checkout.
set -euo pipefail
name=$1 ref=$2 out=$3 patch=${4:-}
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
src=$out/src-$name
mkdir -p "$out"
git -C "$repo" worktree add --detach "$src" "$ref" >/dev/null
[ -z "$patch" ] || git -C "$src" apply --verbose "$repo/bench/$patch"
rm -rf "$src/bench/app" && mkdir -p "$src/bench" && cp -R "$repo/bench/app" "$src/bench/app"
cd "$src"
npm ci --prefer-offline --no-audit --no-fund >/dev/null
npx vite build bench/app/web --config bench/app/web/vite.config.ts --logLevel warn
cd bench/app/ios
xcodegen --quiet
xcodebuild build -project Bench.xcodeproj -scheme Bench -configuration Release \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath DerivedData \
  CODE_SIGNING_ALLOWED=NO PRODUCT_BUNDLE_IDENTIFIER="dev.mnwui.bench.$name" >build.log 2>&1 \
  || { grep -E "error:|BUILD" build.log; exit 1; }
cp -R DerivedData/Build/Products/Release-iphonesimulator/Bench.app "$out/$name.app"
echo "built $name ($(git -C "$src" rev-parse --short HEAD)${patch:+ + $patch})"
