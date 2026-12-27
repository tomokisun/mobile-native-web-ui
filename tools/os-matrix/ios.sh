#!/usr/bin/env bash
# Runs the SDK's tests on the given iOS versions, one after the other, with one build.
#   ios.sh 17.0 18.6     ("latest" is the newest one installed)
# ONLY=ShellTests/testName REPEAT=10 repeats one test, to find out about one that fails now and then.
# A version that is not installed is downloaded, which needs Xcode 26: Xcode 27 only offers iOS 26 and later.
set -uo pipefail
cd "$(dirname "$0")/../../ios/TestHost"
mkdir -p results
summary="${GITHUB_STEP_SUMMARY:-/dev/null}"
xcodebuild -version
df -h / | tail -1

# Prints "identifier version" of the runtime, or nothing.
runtime() {
  xcrun simctl list runtimes available -j | python3 -c '
import json, sys
want = sys.argv[1]
found = [r for r in json.load(sys.stdin)["runtimes"] if r["platform"] == "iOS"]
found.sort(key=lambda r: [int(n) for n in r["version"].split(".")])
found = [r for r in found if want == "latest" or (r["version"] + ".").startswith(want + ".")]
if found: print(found[-1]["identifier"], found[-1]["version"])' "$1"
}

# The first Pro the runtime supports: an old one, since those are what old versions run on. Not just the first iPhone,
# because iOS 27 lists its phones in changing order, and the iPhone Duo puts its bars at the side, where two tests don't look.
device() {
  xcrun simctl list runtimes available -j | python3 -c '
import json, re, sys
r = next(r for r in json.load(sys.stdin)["runtimes"] if r["identifier"] == sys.argv[1] and r["version"] == sys.argv[2])
phones = [d for d in r["supportedDeviceTypes"] if re.fullmatch(r"iPhone \d+ Pro", d["name"])]
print(phones[0]["identifier"])' "$@"
}

# After its first boot a simulator launches some 250 processes. Until they are done, iOS 27 can stand still
# for over a minute at a time, app and page alike, and that is longer than a test waits.
settle() {
  local from=$SECONDS quiet=0 idle all=""
  while [ $quiet -lt 3 ] && [ $((SECONDS - from)) -lt 600 ]; do
    idle=$(top -l 2 -s 5 -n 0 | awk '/^CPU usage/ { idle = $7 } END { print int(idle) }')
    all+=" ${idle:-?}"
    if [ "${idle:-0}" -ge 50 ]; then quiet=$((quiet + 1)); else quiet=0; fi
  done
  echo "Waited $((SECONDS - from)) s for the simulator to settle, load$(uptime | sed 's/.*averages*//'), idle %:$all"
}

(which xcodegen || brew install xcodegen) > /dev/null
xcodegen > /dev/null
xcodebuild build-for-testing -project TestHost.xcodeproj -scheme TestHost -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath DerivedData > results/build.log 2>&1 || { grep -E "error:|\*\*" results/build.log | sort -u | head -40; tail -40 results/build.log; exit 1; }
grep -E "warning: " results/build.log | grep MNWUI | sort -u | head -40 || true

select=()
[ -z "${ONLY:-}" ] || select+=("-only-testing:TestHostTests/$ONLY")
[ -z "${REPEAT:-}" ] || select+=(-test-iterations "$REPEAT")

node ../../tools/dev-server.mjs 5199 > results/dev-server.log 2>&1 &
trap 'kill $(jobs -p) || true' EXIT

status=0
echo "| iOS | 端末 | 結果 | 落ちたテスト |
|---|---|---|---|" >> "$summary"
for want in "$@"; do
  echo "::group::iOS $want"
  read -r id version <<< "$(runtime "$want")"
  if [ -z "${id:-}" ]; then
    time xcodebuild -downloadPlatform iOS -buildVersion "$want" 2>&1 | tr '\r' '\n' | tail -1
    read -r id version <<< "$(runtime "$want")"
    # Or every process loads its libraries one by one: the first boot took 16 minutes, and WebKit's processes 90 seconds.
    time xcrun simctl runtime dyld_shared_cache update --all > results/cache.log 2>&1 || tail -5 results/cache.log
  fi
  if [ -z "${id:-}" ]; then
    echo "::endgroup::"; echo "::error::iOS $want is not available"; xcrun simctl list runtimes
    echo "| $want | | 入手できない | |" >> "$summary"; status=1; continue
  fi
  type=$(device "$id" "$version")
  udid=$(xcrun simctl create "matrix $version" "$type" "$id")
  export TEST_RUNNER_SCREENSHOT_DIR="$PWD/results/$version"
  mkdir -p "$TEST_RUNNER_SCREENSHOT_DIR"
  log="results/$version.log"
  # A simulator that is still booting stalls WebKit's processes for seconds.
  time xcrun simctl bootstatus "$udid" -b > /dev/null
  settle
  python3 push-server.py "$udid" dev.mnwui.TestHost &
  push=$!
  # xcodebuild can wait for good after a test that hung, and then nobody would see its log.
  (sleep "${LIMIT:-2100}" && echo "The tests take longer than ${LIMIT:-2100} s" && pkill -x xcodebuild) &
  watcher=$!
  xcodebuild test-without-building -project TestHost.xcodeproj -scheme TestHost -destination "id=$udid" \
    -derivedDataPath DerivedData -parallel-testing-enabled NO -test-timeouts-enabled YES -maximum-test-execution-time-allowance 600 \
    ${select[@]+"${select[@]}"} 2>&1 | tee "$log" | grep --line-buffered -E "^Test Case.*(passed|failed)|exceeded execution time|: error: -\["
  # Of xcodebuild, not of grep.
  if [ "${PIPESTATUS[0]}" = 0 ]; then result=OK; else result=NG; status=1; fi
  pkill -P $watcher; kill $push $watcher 2> /dev/null
  xcrun simctl delete "$udid"
  echo "::endgroup::"
  # A test that ends the app is only in the list at the end.
  failed=$(sed -n '/^Failing tests:/,/^$/s/^[[:space:]][[:space:]]*//p' "$log" | sort -u | paste -sd, -)
  echo "iOS $version on ${type##*.}: $result ${failed}"
  grep -E "error:|Fatal error|Executed|\*\* TEST" "$log" | sort -u | head -60
  if [ "$result" = NG ]; then grep -A16 "timed out:" "$log" | head -80; echo "::group::log tail"; tail -40 "$log"; echo "::endgroup::"; fi
  echo "| $version | ${type##*.} | $result | ${failed} |" >> "$summary"
done
exit $status
