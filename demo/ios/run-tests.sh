#!/usr/bin/env bash
# Builds the demo and runs its UI tests on a simulator. Results land in demo/ios/results:
# one JSON per xcodebuild run, one JUnit file per checked recording.
set -uo pipefail
cd "$(dirname "$0")"
rm -rf results && mkdir -p results
STATUS=0

UDID=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin)["devices"]; print(next(x["udid"] for k in sorted(d, reverse=True) if "iOS" in k for x in d[k] if x["name"].startswith("iPhone")))')
xcrun simctl boot "$UDID" || true

xcodebuild build-for-testing -project MNWUIDemo.xcodeproj -scheme MNWUIDemo -destination "id=$UDID" \
  -derivedDataPath DerivedData > results/build.log 2>&1 || { grep -E "error:" results/build.log | sort -u; tail -20 results/build.log; exit 1; }
xcrun simctl bootstatus "$UDID" -b > /dev/null
# Hardware keyboards hide the software one, which the keyboard items need.
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false

python3 ../tools/host.py ../releases "$UDID" > results/server.log 2>&1 &
SERVER=$!
trap 'kill $SERVER' EXIT
xcrun simctl location "$UDID" set 35.6812,139.7671

# run <name> <xcodebuild test selection>...
run() {
  local name=$1 failed attempt; shift
  for attempt in 1 2 3; do
    failed=0
    rm -rf "results/$name.xcresult"
    xcodebuild test-without-building -project MNWUIDemo.xcodeproj -scheme MNWUIDemo -destination "id=$UDID" \
      -derivedDataPath DerivedData -parallel-testing-enabled NO -resultBundlePath "results/$name.xcresult" "$@" \
      > "results/$name.log" 2>&1 || failed=1
    # xcodebuild sometimes loses sight of the booted simulator. No test has started then, so it may try again.
    grep -q "Unable to find a device" "results/$name.log" || break
    echo "$name: xcodebuild did not see the simulator"; sleep 20
  done
  [ $failed = 0 ] || STATUS=1
  grep -E "error:|audit issue|measured:|Test Case.*(passed|failed)|Executed" "results/$name.log" | awk '!seen[$0]++'
  sed -n '/^=== screen at failure/,/^=== end of screen/p' "results/$name.log" > "results/$name-screens.txt"
  echo "::group::$name: screens at failure"; cat "results/$name-screens.txt"; echo "::endgroup::"
  xcrun xcresulttool get test-results tests --path "results/$name.xcresult" > "results/$name.json"
}

# What the app says about itself.
app_log() { xcrun simctl spawn "$UDID" log show --last 2h --style compact --predicate 'process == "MNWUIDemo" AND eventMessage BEGINSWITH "demo:"' | grep 'demo:' | sed 's/^.*\([0-9][0-9]:[0-9][0-9]:[0-9][0-9]\.[0-9]*\).*demo:/\1 demo:/'; }

# record <theme>: goes through the transitions and judges every frame
record() {
  local theme=$1 RECORDER STARTED STOPPED
  xcrun simctl ui "$UDID" appearance "$theme"
  echo "appearance: $(xcrun simctl ui "$UDID" appearance)"
  if [ "$theme" = dark ]; then
    # Tells a simulator that ignores the setting from an app that does.
    xcrun simctl launch "$UDID" com.apple.Preferences > /dev/null; sleep 5
    xcrun simctl io "$UDID" screenshot --type=jpeg results/settings.jpg 2> /dev/null; sips -Z 400 results/settings.jpg > /dev/null
    echo "settings in dark: data:image/jpeg;base64,$(base64 -i results/settings.jpg | tr -d '\n')"
    xcrun simctl terminate "$UDID" com.apple.Preferences
  fi
  rm -f results/record.log
  xcrun simctl io "$UDID" recordVideo --codec h264 --force "results/$theme.mp4" 2> results/record.log &
  RECORDER=$!
  until grep -qs "Recording started" results/record.log; do sleep 0.1; done
  STARTED=$(python3 -c 'import time; print(time.time())')
  # Only changes are recorded, so make one now: it pins the start of the file to this moment.
  xcrun simctl status_bar "$UDID" override --time "$([ "$theme" = dark ] && echo 9:42 || echo 9:41)"
  run "transitions-$theme" "-only-testing:$RECORDED"
  STOPPED=$(python3 -c 'import time; print(time.time())')
  kill -INT $RECORDER; wait $RECORDER
  echo "recording: $(python3 -c "print(round($STOPPED - $STARTED, 1))")s by the clock, $(ffprobe -v error -show_entries format=start_time,duration -of csv=p=0 "results/$theme.mp4") in the file"
  at() { sed -n "s/^.*WVW07 $1 \([0-9.]*\).*/\1/p" "results/transitions-$theme.log" | head -1; }
  python3 ../tools/frames.py "results/$theme.mp4" --theme "$theme" --name "ios_$theme" --junit "results/frames-$theme.xml" \
    --start "$(python3 -c "print($(at begin) - $STARTED)")" --end "$(python3 -c "print($(at end) - $STARTED)")" || STATUS=1
  echo "Shell timings while recording ($theme):"
  app_log | sed -n '/scene connects/h;/scene connects/!H;${x;p;}' | grep -E "demo: (push|screen|tab|webview)" | cut -c1-260
}

OFFLINE=MNWUIDemoUITests/OfflineTests/testOFF01_opensWithoutNetwork
# Has to run before the others: when an app that just came back is ended in front, the simulator stops keeping
# its scenes, even across a new install. That happens with any activity, not only with the shell's.
RESTORED=MNWUIDemoUITests/StateTests/testLIF03_returnsToSameScreenAfterProcessDeath
RECORDED=MNWUIDemoUITests/WebViewLifetimeTests/testWVW07_transitionsForRecording

# The first page on a simulator that has just booted takes minutes, which is not what the tests are about.
# The test runner is just as slow the first time, so the warm-up is a test of its own that covers no item.
xcodebuild test-without-building -project MNWUIDemo.xcodeproj -scheme MNWUIDemo -destination "id=$UDID" \
  -derivedDataPath DerivedData -parallel-testing-enabled NO -only-testing:MNWUIDemoUITests/WarmUp > results/warm-up.log 2>&1
grep "measured: warm-up" results/warm-up.log

# ONLY="Class/test Class/test" runs just those, REPEAT times each.
if [ -n "${ONLY:-}" ]; then
  run only $(printf -- '-only-testing:MNWUIDemoUITests/%s ' $ONLY) ${REPEAT:+-test-iterations $REPEAT}
  app_log; exit $STATUS
fi

# RECORDINGS=3 checks just the transitions, three times in each theme.
if [ -n "${RECORDINGS:-}" ]; then
  for _ in $(seq "$RECORDINGS"); do for theme in light dark; do record $theme; done; done
  exit $STATUS
fi

# When the app cannot even start, say why and stop there.
run smoke -only-testing:MNWUIDemoUITests/NavigationTests/testNAV01_pushShowsRenderedScreen
if [ $STATUS != 0 ]; then
  python3 - <<'PY' || exit 1
import glob, sys, json, os
for path in sorted(glob.glob(os.path.expanduser('~/Library/Logs/DiagnosticReports/MNWUIDemo*.ips')))[-1:]:
    report = json.loads(open(path).read().split('\n', 1)[1])
    print(report.get('exception'), report.get('termination'), report.get('asi'))
    for frame in report['threads'][report['faultingThread']]['frames'][:20]: print(' ', frame.get('symbol'), frame.get('sourceFile', ''), frame.get('sourceLine', ''))
    sys.exit(1)
PY
fi

run restored "-only-testing:$RESTORED"
run main "-skip-testing:$OFFLINE" "-skip-testing:$RECORDED" "-skip-testing:$RESTORED" -skip-testing:MNWUIDemoUITests/WarmUp
echo "::group::What the app said"; app_log; echo "::endgroup::"

# The simulator follows the host's proxy settings, so a dead proxy takes it offline.
SERVICE=$(networksetup -listallnetworkservices | sed -n 2p)
proxy() { sudo networksetup -setwebproxystate "$SERVICE" "$1"; sudo networksetup -setsecurewebproxystate "$SERVICE" "$1"; }
sudo networksetup -setwebproxy "$SERVICE" 127.0.0.1 9
sudo networksetup -setsecurewebproxy "$SERVICE" 127.0.0.1 9
trap 'proxy off; kill $SERVER' EXIT
run offline "-only-testing:$OFFLINE"
proxy off
trap 'kill $SERVER' EXIT

for theme in light dark; do record $theme; done
xcrun simctl ui "$UDID" appearance light
exit $STATUS
