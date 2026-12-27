#!/usr/bin/env bash
# Builds the app and captures both variants on a simulator: capture.sh <out dir>
set -euo pipefail
mkdir -p "$1"
out=$(cd "$1" && pwd)
cd "$(dirname "$0")"
UDID=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin)["devices"]; print(next(x["udid"] for k in sorted(d, reverse=True) if "iOS" in k for x in d[k] if x["name"].startswith("iPhone")))')
xcrun simctl boot "$UDID" || true
xcodegen --quiet
xcodebuild build-for-testing -project BlindTest.xcodeproj -scheme BlindTest -destination "id=$UDID" \
  -derivedDataPath DerivedData > build.log 2>&1 || { grep -E "error:|BUILD" build.log; exit 1; }
xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl list devices booted > "$out/device.txt"
xcrun simctl status_bar "$UDID" override --time 9:41 --dataNetwork wifi --wifiBars 3 --cellularBars 4 --batteryState discharging --batteryLevel 100

run() { # label, tests...
  export TEST_RUNNER_OUT="$out" TEST_RUNNER_LABEL="$1"
  local only=()
  for name in "${@:2}"; do only+=("-only-testing:BlindTestUITests/CaptureTests/$name"); done
  xcodebuild test-without-building -project BlindTest.xcodeproj -scheme BlindTest -destination "id=$UDID" \
    -derivedDataPath DerivedData -parallel-testing-enabled NO "${only[@]}" > "test-$1.log" 2>&1 || failed=1
  grep -E "error:|Test Case.*(passed|failed)|^STEP" "test-$1.log" | sort -u | tee -a "$out/steps.txt"
}

failed=0
xcrun simctl ui "$UDID" appearance light
run light testStillsNative testStillsSDK
xcrun simctl ui "$UDID" content_size extra-extra-extra-large
run larger testStillsNative testStillsSDK
xcrun simctl ui "$UDID" content_size accessibility-medium
run large testStillsNative testStillsSDK
xcrun simctl ui "$UDID" content_size large
xcrun simctl ui "$UDID" appearance dark
run dark testStillsNative testStillsSDK
xcrun simctl ui "$UDID" appearance light
for variant in Native SDK; do
  xcrun simctl io "$UDID" recordVideo --codec h264 --force "$out/motion-$variant.mov" 2> "record-$variant.log" &
  recorder=$!
  until grep -q "Recording started" "record-$variant.log"; do sleep 0.2; done
  echo "RECORDING $variant $(python3 -c 'import time; print(time.time())')" >> "$out/steps.txt"
  run "motion$variant" "testMotion$variant"
  kill -INT "$recorder" && wait "$recorder" || true
done
exit "$failed"
