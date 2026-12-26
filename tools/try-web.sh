#!/usr/bin/env bash
# Builds and tests a copy of examples/starter/web outside the repository, with the npm
# packages as users will get them. The copy stays in $1 for the native builds.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
app=${1:?usage: tools/try-web.sh <empty directory>}
node "$root/tools/pack-npm.mjs"
mkdir -p "$app"
cp -R "$root/examples/starter/." "$app"
cd "$app/web"
npm install --no-fund --no-audit "$root"/.release/npm/*.tgz
npx tsc --skipLibCheck false
npm test
npm run build
npx mnwui-release keygen --key "$app/release-key.pem" > /dev/null
npx mnwui-release publish dist --out "$app/cdn" --key "$app/release-key.pem"
node "$root/tools/check-dev-server.mjs" "$app/web"
node "$root/tools/check-updates.mjs" build "$app"
