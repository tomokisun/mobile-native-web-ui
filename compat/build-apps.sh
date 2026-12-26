#!/usr/bin/env bash
# Runs `mnwui add` in copies of the apps in apps/ and `mnwui new`, outside the repository and with
# the packages as npm users get them, and builds the results into $1. It prints only errors.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
out=${1:?usage: compat/build-apps.sh <empty directory>}
node "$root/tools/pack-npm.mjs" > /dev/null
mkdir -p "$out"/cli && cd "$out"/cli
npm init -y > /dev/null
npm install --silent --no-fund --no-audit "$root"/.release/npm/*.tgz
mnwui() { "$out/cli/node_modules/.bin/mnwui" "$@"; }
build() {
  cd "$1"
  npm install --silent --no-fund --no-audit "$root"/.release/npm/*.tgz
  npm run build > build.log 2>&1 || { cat build.log; exit 1; }
}

mnwui new "$out/new" --title 'A & B' --id com.acme.starterkit > /dev/null
(build "$out/new/web") & pids=($!)
for app in vite cra next rr5; do
  cp -R "$root/compat/apps/$app" "$out/$app"
  (
    cd "$out/$app"
    # Their own build tools are not needed.
    npm install --silent --no-fund --no-audit --omit=dev
    mnwui add > add.log
    if [ "$app" = vite ]; then
      # The step that `mnwui check` asks for.
      cat >> mobile/web/src/main.tsx <<'TS'

import { shareStore } from '@mnwui/adapters/stores';
import { useCart } from '../../../src/cart';
shareStore('cart', useCart, ['count']);
TS
    fi
    build "$out/$app/mobile/web"
  ) & pids+=($!)
done
for pid in "${pids[@]}"; do wait "$pid"; done
