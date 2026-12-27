#!/usr/bin/env bash
# Runs the instrumented tests on the connected device and prints their result.
# ONLY=ShellTest#name runs one of them, and REPEAT=10 does so ten times.
set -uo pipefail
cd "$(dirname "$0")"
apk=build/outputs/apk
mkdir -p results
adb install -r "$apk/debug/testhost-debug.apk"
adb install -r "$apk/androidTest/debug/testhost-debug-androidTest.apk"
node ../../tools/dev-server.mjs 5199 > results/dev-server.log 2>&1 &
trap "kill $!" EXIT
adb logcat -c
for _ in $(seq "${REPEAT:-1}"); do
  adb shell am instrument -w ${ONLY:+-e class "dev.mnwui.testhost.$ONLY"} dev.mnwui.testhost.test/androidx.test.runner.AndroidJUnitRunner | tee results/tests.txt
  grep -q '^OK (' results/tests.txt || failures=$((${failures:-0} + 1))
done
[ -z "${REPEAT:-}" ] || echo "${failures:-0} of $REPEAT runs failed"
adb pull /sdcard/Android/data/dev.mnwui.testhost/files/screenshots results/ || true
adb logcat -d > results/logcat.txt
if [ -n "${failures:-}" ]; then
  grep -E 'AndroidRuntime|chromium|mnwui' results/logcat.txt | tail -60
  tail -40 results/dev-server.log
  exit 1
fi
