#!/usr/bin/env bash
# Temporary: closes the in-app browser, follows dark mode, and checks that the simulator still switches afterwards.
cd "$(dirname "$0")"
ONLY="NavigationTests/testNAV15_externalLinkOpensInAppBrowser WebFeelTests/testWEB07_followsDarkMode" ./run-tests.sh; STATUS=$?
UDID=$(xcrun simctl list devices booted -j | python3 -c 'import json,sys; print(next(x["udid"] for v in json.load(sys.stdin)["devices"].values() for x in v))')
for theme in dark light dark; do
  xcrun simctl ui "$UDID" appearance $theme
  xcrun simctl launch "$UDID" com.apple.Preferences > /dev/null; sleep 6
  xcrun simctl io "$UDID" screenshot --type=png /tmp/shot.png 2> /dev/null
  echo "probe: after the tests, $theme: brightness=$(ffmpeg -v error -i /tmp/shot.png -vf scale=1:1:flags=area,format=gray -f rawvideo - | od -An -tu1)"
  xcrun simctl terminate "$UDID" com.apple.Preferences
done
exit $STATUS
