#!/usr/bin/env bash
# Fetches a public React app at a fixed commit, runs `mnwui add` in it and builds the screens into
# <directory>/<app>. With EDITS=0 nothing is changed by hand. The code of the apps stays out of the repository.
#   realapps/prepare.sh <directory> <app>...
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(dirname "$here")
mkdir -p "$1" && out=$(cd "$1" && pwd)
shift
field() { node -p "require('$here/apps.json')['$1'].$2"; }

[ -d "$root/.release/npm" ] || node "$root/tools/pack-npm.mjs" > /dev/null
if [ ! -d "$out/cli/node_modules" ]; then
  mkdir -p "$out/cli" && cd "$out/cli"
  npm init -y > /dev/null
  npm install --silent --no-fund --no-audit "$root"/.release/npm/*.tgz
fi

for name in "$@"; do
  app="$out/$name"
  if [ ! -d "$app/.git" ]; then
    git init -q "$app"
    git -C "$app" fetch -q --depth 1 "https://github.com/$(field "$name" repo)" "$(field "$name" commit)"
    GIT_LFS_SKIP_SMUDGE=1 git -C "$app" checkout -q FETCH_HEAD
    # Install scripts of the apps never run.
    (cd "$app/$(field "$name" dir)" && bash -c "$(field "$name" install)") > "$out/$name-install.log" 2>&1 || { tail -30 "$out/$name-install.log"; exit 1; }
  fi
  cd "$app/$(field "$name" dir)"
  # Without the edits of an earlier run.
  git checkout -q .
  rm -rf mobile
  "$out/cli/node_modules/.bin/mnwui" add > "$out/$name-add.log"
  # In the order a person works: the edits also cover what stops the install.
  [ "${EDITS:-1}" = 0 ] || [ ! -f "$here/edits/$name.mjs" ] || node "$here/edits/$name.mjs" "$PWD"
  cd mobile/web
  packages=$(ls "$root"/.release/npm/*.tgz)
  # An edit may drop a package that the app cannot use.
  grep -q '"@mnwui/adapters"' package.json || packages=$(grep -v adapters <<< "$packages")
  npm install --no-fund --no-audit --ignore-scripts $packages > "$out/$name-packages.log" 2>&1 || { echo "$name: npm install failed"; tail -20 "$out/$name-packages.log"; exit 1; }
  npm run build > "$out/$name-build.log" 2>&1 || { echo "$name: build failed"; tail -30 "$out/$name-build.log"; exit 1; }
  echo "$name: built"
done
