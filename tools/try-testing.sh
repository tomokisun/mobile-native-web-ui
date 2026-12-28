#!/usr/bin/env bash
# Runs examples/testing outside the repository, with the npm packages as users will get them.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
app=${1:?usage: tools/try-testing.sh <empty directory>}
node "$root/tools/pack-npm.mjs"
mkdir -p "$app"
git -C "$root/examples/testing" ls-files -z --cached --others --exclude-standard | (cd "$root/examples/testing" && xargs -0 cp --parents -t "$app")
cd "$app"
rm package-lock.json
npm install --no-fund --no-audit "$root"/.release/npm/*.tgz
[ -n "${CHROMIUM_PATH:-}" ] || npx playwright install --with-deps chromium
npx tsc
npm test
npm run e2e
