#!/usr/bin/env bash
# Runs the UI tests on the connected emulator against the chat server. Results land in results/.
# ONLY="testA testB" runs just those.
set -uo pipefail
cd "$(dirname "$0")"
rm -rf results && mkdir -p results
APP=com.example.mnwui.chat
REPLIES=off node ../server/src/main.ts > results/server.log 2>&1 &
trap "kill $!" EXIT
adb reverse tcp:8791 tcp:8791
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -r uitests/build/outputs/apk/debug/uitests-debug.apk
adb logcat -G 16M; adb logcat -c
class=$APP.uitests.ChatTest
[ -n "${ONLY:-}" ] && class=$(printf "$class#%s," $ONLY | sed 's/,$//')
for round in $(seq 14); do
  adb shell am instrument -w -r -e class "$class#staysInPlaceWhileMessagesCome" $APP.uitests/androidx.test.runner.AndroidJUnitRunner >> results/tests.txt
done
adb logcat -d > results/logcat.txt
adb pull /sdcard/Pictures/chat results/pictures

python3 - <<'PY'
import re
test = None
for block in re.split(r'INSTRUMENTATION_STATUS_CODE: ', open('results/tests.txt').read()):
    name = re.search(r'INSTRUMENTATION_STATUS: test=(\w+)', block)
    stack = re.search(r'INSTRUMENTATION_STATUS: stack=(.*?)(?=\nINSTRUMENTATION_STATUS:|\Z)', block, re.S)
    if stack: print('FAIL', name[1], '\n   ', '\n    '.join(line for line in stack[1].splitlines() if not re.match(r'\s+at (?!com\.example)', line)))
PY
tail -5 results/tests.txt
echo "::group::What the app said"
grep -c "^OK (" results/tests.txt; grep "ChatTest *:" results/logcat.txt
grep -E " Chat *: | chromium: .*CONSOLE|AndroidRuntime" results/logcat.txt | cut -c1-400 | tail -700
echo "::endgroup::"
echo "::group::Pictures"
for file in results/pictures/*.png; do
  convert "$file" -resize x700 -quality 60 "${file%.png}.jpg"
  echo "picture $(basename "$file" .png) $(base64 -w0 "${file%.png}.jpg")"
done
echo "::endgroup::"
! grep -q FAILURES results/tests.txt
