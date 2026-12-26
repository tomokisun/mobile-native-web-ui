#!/usr/bin/env bash
# Runs the instrumented tests on the connected device and prints their result.
set -uo pipefail
cd "$(dirname "$0")"
apk=build/outputs/apk
mkdir -p results
adb install -r "$apk/debug/testhost-debug.apk"
adb install -r "$apk/androidTest/debug/testhost-debug-androidTest.apk"
node ../../tools/dev-server.mjs 5199 > results/dev-server.log 2>&1 &
trap "kill $!" EXIT
adb logcat -c
adb shell am instrument -w dev.mnwui.testhost.test/androidx.test.runner.AndroidJUnitRunner | tee results/tests.txt
adb pull /sdcard/Android/data/dev.mnwui.testhost/files/screenshots results/ || true
adb logcat -d > results/logcat.txt
if ! grep -q '^OK (' results/tests.txt; then
  grep -E 'AndroidRuntime|chromium|mnwui' results/logcat.txt | tail -60
  tail -40 results/dev-server.log
  exit 1
fi
