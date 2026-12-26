#!/usr/bin/env bash
# Temporary: finds out how a simulator on the runner can be brought to dark mode, then runs a few UI tests.
cd "$(dirname "$0")"
xcodebuild -version; xcrun simctl list runtimes
dark() { # dark <label> <udid>: prints how bright the system's Settings app looks, 0-255
  xcrun simctl launch "$2" com.apple.Preferences > /dev/null; sleep 6
  xcrun simctl io "$2" screenshot --type=png /tmp/shot.png 2> /dev/null
  echo "probe: $1: setting=$(xcrun simctl ui "$2" appearance) brightness=$(ffmpeg -v error -i /tmp/shot.png -vf scale=1:1:flags=area,format=gray -f rawvideo - | od -An -tu1)"
  xcrun simctl terminate "$2" com.apple.Preferences
}
xcrun simctl list devices available -j | python3 -c '
import json, sys
for runtime, devices in sorted(json.load(sys.stdin)["devices"].items(), reverse=True):
    phones = [d["udid"] for d in devices if d["name"].startswith("iPhone")]
    if "iOS" in runtime and phones: print(runtime.rsplit(".", 1)[1], phones[0])' > /tmp/phones.txt
cat /tmp/phones.txt
while read -r runtime udid <&3; do
  xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b > /dev/null
  xcrun simctl ui "$udid" appearance dark; dark "$runtime set after boot" "$udid"
  sleep 20; dark "$runtime 20 s later" "$udid"
  xcrun simctl spawn "$udid" launchctl kickstart -k system/com.apple.SpringBoard; sleep 15; dark "$runtime springboard restarted" "$udid"
  xcrun simctl shutdown "$udid"; xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b > /dev/null; dark "$runtime booted again" "$udid"
  xcrun simctl shutdown "$udid"
done 3< /tmp/phones.txt
ONLY="NavigationTests/testNAV15_externalLinkOpensInAppBrowser StateTests/testLIF03_returnsToSameScreenAfterProcessDeath WebViewLifetimeTests/testWVW03_hibernatedScreenKeepsScrollAndInput" ./run-tests.sh
