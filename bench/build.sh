#!/bin/bash
# Builds one variant of the PoC: build.sh <name> <git ref> <out dir> [patch]
set -euo pipefail
name=$1 ref=$2 out=$3 patch=${4:-}
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
src=$out/src-$name
mkdir -p "$out"
git -C "$repo" worktree add --detach "$src" "$ref" >/dev/null
[ -z "$patch" ] || git -C "$src" apply --verbose "$repo/bench/$patch"
(cd "$src/poc/web" && npm ci --prefer-offline --no-audit --no-fund >/dev/null && npm run build)
cd "$src/poc/ios"
xcodegen --quiet
xcodebuild build -project MNWUIPoC.xcodeproj -scheme MNWUIPoC -configuration Release \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath DerivedData \
  CODE_SIGNING_ALLOWED=NO PRODUCT_BUNDLE_IDENTIFIER="com.example.mnwui.bench.$name" >build.log 2>&1 \
  || { grep -E "error:|BUILD" build.log; exit 1; }
cp -R DerivedData/Build/Products/Release-iphonesimulator/MNWUIPoC.app "$out/$name.app"
echo "built $name ($(git -C "$src" rev-parse --short HEAD)${patch:+ + $patch})"
