#!/usr/bin/env bash
# Runs the UI tests on a simulator against the chat server. Results land in results/.
# ONLY="testA testB" runs just those, ITERATIONS=5 each of them five times.
set -uo pipefail
cd "$(dirname "$0")"
rm -rf results && mkdir -p results/pictures
UDID=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin)["devices"]; print(next(x["udid"] for k in sorted(d, reverse=True) if "iOS" in k for x in d[k] if x["name"].startswith("iPhone")))')
xcrun simctl boot "$UDID" || true
# Hardware keyboards hide the software one.
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false

REPLIES=off node ../server/src/main.ts > results/server.log 2>&1 &
trap "kill $!" EXIT

run() {
  xcodebuild "$@" -project Chat.xcodeproj -scheme Chat -destination "id=$UDID" \
    -derivedDataPath DerivedData -parallel-testing-enabled NO >> results/test.log 2>&1
}
run build-for-testing || { grep "error:" results/test.log | sort -u; tail -20 results/test.log; exit 1; }
xcrun simctl bootstatus "$UDID" > /dev/null
export TEST_RUNNER_PICTURES="$PWD/results/pictures"
STATUS=0
packed() { echo "packed-begin $(basename "$1") $(wc -l < "$1")"; xz -9 -c "$1" | base64 | fold -w 50000 | sed 's/^/packed /'; echo; echo "packed-end"; }
# The system's own log around the presses that did nothing, and around one that worked.
dump() {
  grep "^home:" results/test.log | tail -n +$((SEEN + 1)) > results/round.log
  SEEN=$(grep -c "^home:" results/test.log)
  BAD=$(awk '$3=="press" {t=$2} $3=="STUCK" {print t}' results/round.log | head -2)
  GOOD=$(awk '$3=="press" {t=$2} $3=="left" {g=t} END {print g}' results/round.log)
  for time in $BAD $GOOD; do
    AT="$(date +%Y-%m-%d) ${time%.*}"
    FROM=$(date -j -v-3S -f "%Y-%m-%d %H:%M:%S" "$AT" "+%Y-%m-%d %H:%M:%S")
    TO=$(date -j -v+45S -f "%Y-%m-%d %H:%M:%S" "$AT" "+%Y-%m-%d %H:%M:%S")
    xcrun simctl spawn "$UDID" log show --start "$FROM" --end "$TO" --info --style compact \
      --predicate 'process IN {"Chat", "Preferences", "SpringBoard", "backboardd", "testmanagerd", "runningboardd"}' | cut -c1-500 | grep -vE ' (I |Db) +(testmanagerd|backboardd)' > "results/system-${time//:/}.log"
    packed "results/system-${time//:/}.log"
  done
}
SEEN=0
only() { run test-without-building -test-iterations "$2" "-only-testing:ChatUITests/ChatTests/$1" || STATUS=1; dump; }
(while sleep 1; do
  [ -e results/pictures/stuck ] || continue
  rm results/pictures/stuck
  for name in Chat Preferences SpringBoard; do
    PID=$(pgrep -x "$name" | head -1)
    [ -n "$PID" ] && sample "$PID" 2 -file "results/sample-$name-$(date +%H%M%S).txt" > /dev/null 2>&1
  done
done) &
WATCH=$!
for round in 1 2 3 4 5; do
  only testHomeAfterReading 1
  only testHome 1
  [ $round = 5 ] && break
  xcrun simctl shutdown "$UDID"; xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" > /dev/null
done
kill $WATCH

grep -E "error:|Test Case.*(passed|failed)|Executed" results/test.log | awk '!seen[$0]++'
grep "^home:" results/test.log | tee results/home.log
for file in results/sample-*; do [ -e "$file" ] && packed "$file"; done
echo "::group::Screens at failure"; sed -n '/^=== screen at failure/,/^=== end of screen/p' results/test.log; echo "::endgroup::"
echo "::group::What the app said"
xcrun simctl spawn "$UDID" log show --last 1h --style compact --predicate 'process == "Chat" AND eventMessage BEGINSWITH "chat:"' \
  | sed -n 's/^.*\([0-9][0-9]:[0-9][0-9]:[0-9][0-9]\.[0-9]*\).*chat:/\1/p' | cut -c1-400 | tail -700
echo "::endgroup::"
echo "::group::Pictures"
for file in results/pictures/*.png; do
  sips -Z 700 -s format jpeg -s formatOptions 60 "$file" --out "${file%.png}.jpg" > /dev/null
  echo "picture $(basename "$file" .png) $(base64 -i "${file%.png}.jpg" | tr -d '\n')"
done
echo "::endgroup::"
exit $STATUS
