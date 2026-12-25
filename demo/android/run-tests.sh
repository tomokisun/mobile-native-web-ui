#!/usr/bin/env bash
# Runs the demo UI tests on the connected emulator. Results land in demo/android/results:
# JUnit XML from each run and from each checked recording.
set -uo pipefail
cd "$(dirname "$0")"
rm -rf results && mkdir -p results
STATUS=0
RECORDED=com.example.mnwui.demo.uitests.WebViewLifetimeTest#WVW07_transitionsForRecording

(cd ../releases && exec python3 -m http.server 8790 --bind 127.0.0.1) > results/server.log 2>&1 &
SERVER=$!
trap 'kill $SERVER' EXIT
adb reverse tcp:8790 tcp:8790
adb emu geo fix 139.7671 35.6812
# One picture for the photo picker.
adb exec-out screencap -p > results/photo.png
adb push results/photo.png /sdcard/Pictures/photo.png
adb shell content call --uri content://media --method scan_volume --arg external_primary

# run <name> <runner argument>
run() {
  adb logcat -c
  ./gradlew :uitests:connectedDebugAndroidTest "-Pandroid.testInstrumentationRunnerArguments.$2" > "results/$1.log" 2>&1 || STATUS=1
  find uitests/build/outputs/androidTest-results -name '*.xml' -exec cp {} "results/$1.xml" \;
  adb logcat -d > "results/$1-logcat.txt"
  python3 - "results/$1.xml" <<'PY' || tail -40 "results/$1.log"
import sys, xml.etree.ElementTree as ET
for case in ET.parse(sys.argv[1]).iter('testcase'):
    failure = case.find('failure')
    print(('FAIL ' if failure is not None else 'ok   ') + case.get('name'), case.get('time') + 's')
    if failure is None: continue
    lines = (failure.text or '').splitlines()
    trace = next((i for i, line in enumerate(lines) if line.startswith('\tat ')), len(lines))
    print('     ' + '\n     '.join(lines[:trace] + [line for line in lines[trace:] if '.uitests.' in line][:4]))
PY
}

run main "notClass=$RECORDED"

for theme in light dark; do
  adb shell cmd uimode night "$([ $theme = dark ] && echo yes || echo no)"
  adb shell 'date +%s.%N; exec screenrecord --time-limit 180 /sdcard/run.mp4' > results/started.txt &
  RECORDER=$!
  run "transitions-$theme" "class=$RECORDED"
  adb shell pkill -INT screenrecord; wait $RECORDER; sleep 1
  adb pull /sdcard/run.mp4 "results/$theme.mp4"
  STARTED=$(head -1 results/started.txt)
  at() { sed -n "s/^.*WVW07 *: $1 \([0-9.]*\).*/\1/p" "results/transitions-$theme-logcat.txt" | head -1; }
  python3 ../tools/frames.py "results/$theme.mp4" --theme "$theme" --name "android_$theme" --junit "results/frames-$theme.xml" \
    --start "$(python3 -c "print($(at begin) - $STARTED)")" --end "$(python3 -c "print($(at end) - $STARTED)")" || STATUS=1
done
adb shell cmd uimode night no
echo "Crashes and web errors:"
grep -hE -A14 "FATAL EXCEPTION" results/main-logcat.txt | head -80
grep -hE "chromium.*(CONSOLE|ERROR)" results/main-logcat.txt | cut -c1-240 | sort -k7 -u | head -30
exit $STATUS
