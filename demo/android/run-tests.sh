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
# The default buffer forgets the first tests of a run before their log is read.
adb logcat -G 32M

# run <name> <runner argument>
run() {
  adb logcat -c
  ./gradlew :uitests:connectedDebugAndroidTest "-Pandroid.testInstrumentationRunnerArguments.$2" > "results/$1.log" 2>&1 || STATUS=1
  find uitests/build/outputs/androidTest-results -name '*.xml' -exec cp {} "results/$1.xml" \;
  adb logcat -d > "results/$1-logcat.txt"
  python3 - "results/$1.xml" "results/$1-logcat.txt" <<'PY' || tail -40 "results/$1.log"
import re, sys, xml.etree.ElementTree as ET
log = open(sys.argv[2], errors='replace').read().splitlines()
for case in ET.parse(sys.argv[1]).iter('testcase'):
    failure = case.find('failure')
    print(('FAIL ' if failure is not None else 'ok   ') + case.get('name'), case.get('time') + 's')
    if failure is None: continue
    lines = (failure.text or '').splitlines()
    trace = next((i for i, line in enumerate(lines) if line.startswith('at ') or line.startswith('\tat ')), len(lines))
    print('     ' + '\n     '.join(lines[:trace] + [line for line in lines[trace:] if '.uitests.' in line and 'reportScreen' not in line][:4]))
    # What the app logged during the test.
    name = re.escape(case.get('name'))
    edges = [i for i, line in enumerate(log) if re.search(rf'TestRunner *: (started|finished): {name}\(', line)]
    if len(edges) == 2:
        said = [line for line in log[edges[0]:edges[1]] if re.search(r' (MNWUI|chromium|TestRunner|AndroidRuntime|ActivityManager: Kill\w*) *:', line)]
        print('     log: ' + '\n     log: '.join(line[:220] for line in said[:40]))
PY
}

# ONLY="package.Class#test" runs just that, REPEAT times.
if [ -n "${ONLY:-}" ]; then
  for round in $(seq "${REPEAT:-1}"); do
    [ $((round % 2)) = 0 ] && adb shell 'for i in 1 2 3 4 5 6; do (setsid timeout 90 sh -c "while :; do :; done" >/dev/null 2>&1 </dev/null &) ; done'
    run "only-$round" "class=$ONLY"
    grep -E 'EXP ' "results/only-$round-logcat.txt" | sed -E 's/^[0-9-]+ //; s/ +[0-9]+ +[0-9]+ / /' | cut -c1-260
  done
  exit $STATUS
fi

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
  echo "Shell timings while recording ($theme):"
  grep -E " MNWUI *:.*(push|render|restore|tab)" "results/transitions-$theme-logcat.txt" | cut -c1-300
  python3 ../tools/frames.py "results/$theme.mp4" --theme "$theme" --name "android_$theme" --junit "results/frames-$theme.xml" \
    --start "$(python3 -c "print($(at begin) - $STARTED)")" --end "$(python3 -c "print($(at end) - $STARTED)")" || STATUS=1
done
adb shell cmd uimode night no
echo "Crashes and web errors:"
grep -hE -A14 "FATAL EXCEPTION" results/main-logcat.txt | head -80
grep -hE "chromium.*(CONSOLE|ERROR)" results/main-logcat.txt | cut -c1-240 | sort -k7 -u | head -30
exit $STATUS
