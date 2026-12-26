#!/bin/bash
# Builds one variant: build.sh <ios|android> <name> <git ref> <out dir> [patch]
# The SDK comes from the ref (plus patch); the host app always comes from this checkout.
set -euo pipefail
platform=$1 name=$2 ref=$3 out=$4 patch=${5:-}
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
src=$out/src-$name
mkdir -p "$out/sizes"
git -C "$repo" worktree add --detach "$src" "$ref" >/dev/null
[ -z "$patch" ] || git -C "$src" apply --verbose "$repo/bench/$patch"
rm -rf "$src/bench/app" && mkdir -p "$src/bench" && cp -R "$repo/bench/app" "$src/bench/app"
cd "$src"
npm ci --prefer-offline --no-audit --no-fund >/dev/null
npx vite build bench/app/web --config bench/app/web/vite.config.ts --logLevel warn
# The demo's screens, for the `demo` section. They come from this checkout too, only the SDK differs.
rm -rf demo/web/src && cp -R "$repo/demo/web/src" "$repo/demo/web/index.html" "$repo/demo/web/vite.config.ts" demo/web/
npx vite build demo/web --config demo/web/vite.config.ts --outDir "$src/bench/app/web/demo" --emptyOutDir --logLevel warn
if [ "$platform" = ios ]; then
  cd bench/app/ios
  xcodegen --quiet
  xcodebuild build -project Bench.xcodeproj -scheme Bench -configuration Release \
    -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath DerivedData \
    CODE_SIGNING_ALLOWED=NO PRODUCT_BUNDLE_IDENTIFIER="dev.mnwui.bench.$name" >build.log 2>&1 \
    || { grep -E "error:|BUILD" build.log; exit 1; }
  cp -R DerivedData/Build/Products/Release-iphonesimulator/Bench.app "$out/$name.app"
  native=$(wc -c <"$out/$name.app/Bench")
else
  android/gradlew -p bench/app/android --quiet :app:assembleRelease -Pvariant="$name"
  cp bench/app/android/app/build/outputs/apk/release/app-release.apk "$out/$name.apk"
  native=$(unzip -p "$out/$name.apk" 'classes*.dex' | wc -c)
fi
web=$src/bench/app/web/dist
all() { find "$web" -type f -exec cat {} +; }
jq -n --argjson web "$(all | wc -c)" --argjson gz "$(all | gzip -9 | wc -c)" --argjson native "$native" \
  '{"Web資産": $web, "Web資産(gzip)": $gz, "ネイティブ": $native}' >"$out/sizes/$name.json"
echo "built $name ($(git -C "$src" rev-parse --short HEAD)${patch:+ + $patch})"
