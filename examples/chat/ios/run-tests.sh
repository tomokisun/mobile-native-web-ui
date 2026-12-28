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
if [ -n "${ONLY:-}" ]; then
  run test-without-building ${ITERATIONS:+-test-iterations $ITERATIONS} $(printf -- '-only-testing:ChatUITests/ChatTests/%s ' $ONLY) || STATUS=1
else
  # First, because a simulator stops keeping the screens of an app once it was ended in front after they came back.
  RESTORED=ChatUITests/ChatTests/testReturnsToTheSamePlaceAfterTheEndOfTheApp
  run test-without-building "-only-testing:$RESTORED" || STATUS=1
  run test-without-building "-skip-testing:$RESTORED" || STATUS=1
fi

grep -E "error:|Test Case.*(passed|failed)|Executed|^measured:" results/test.log | awk '!seen[$0]++'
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
