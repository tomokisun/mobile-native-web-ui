#!/bin/bash
# Builds the comparison's SDK app from one version of the SDK: build.sh <name> <git ref> <out dir> [patch]
# The app comes from this checkout; the patch may change both.
set -euo pipefail
name=$1 ref=$2 out=$3 patch=${4:-}
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
src=$out/src-$name
mkdir -p "$out/sizes"
git -C "$repo" worktree add --detach "$src" "$ref" >/dev/null
rm -rf "$src/comparison" && cp -R "$repo/comparison" "$src/comparison"
[ -z "$patch" ] || git -C "$src" apply --verbose "$repo/bench/launch/$patch"
cd "$src"
npm ci --prefer-offline --no-audit --no-fund >/dev/null
npx vite build comparison/sdk --config comparison/sdk/vite.config.ts --logLevel warn
android/gradlew -p comparison/android --quiet :sdk:assembleRelease :driver:assembleRelease -Pvariant="$name"
cp comparison/android/sdk/build/outputs/apk/release/sdk-release.apk "$out/$name.apk"
cp comparison/android/driver/build/outputs/apk/release/driver-release.apk "$out/driver.apk"
jq -n --argjson apk "$(wc -c <"$out/$name.apk")" --argjson dex "$(unzip -p "$out/$name.apk" 'classes*.dex' | wc -c)" '{"APK": $apk, "dex": $dex}' >"$out/sizes/$name.json"
echo "built $name ($(git -C "$src" rev-parse --short HEAD)${patch:+ + $patch})"
