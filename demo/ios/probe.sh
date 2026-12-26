#!/usr/bin/env bash
# Temporary: finds out when the simulator stops keeping an app's scene.
cd "$(dirname "$0")"
APP=com.example.mnwui.MNWUIDemo
UDID=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin)["devices"]; print(next(x["udid"] for k in sorted(d, reverse=True) if "iOS" in k for x in d[k] if x["name"].startswith("iPhone")))')
xcrun simctl boot "$UDID"
xcodebuild build -project MNWUIDemo.xcodeproj -scheme MNWUIDemo -destination "id=$UDID" -derivedDataPath DerivedData > /tmp/build.log 2>&1 || { grep error: /tmp/build.log; exit 1; }
xcrun simctl bootstatus "$UDID" -b > /dev/null
said() { xcrun simctl spawn "$UDID" log show --last "$1" --style compact --predicate 'process == "MNWUIDemo" AND eventMessage BEGINSWITH "demo: scene"' | grep 'demo:' | sed 's/^.*demo: scene/  /;s/session [0-9A-F-]*, //'; }
install() { xcrun simctl uninstall "$UDID" $APP; xcrun simctl install "$UDID" DerivedData/Build/Products/Debug-iphonesimulator/MNWUIDemo.app; }
size() { echo "  saved: $(find "$(xcrun simctl get_app_container "$UDID" $APP data)/Library/Saved Application State" -name data.data -exec stat -f %z {} + | tr '\n' ' ')"; }
start() { xcrun simctl launch "$UDID" $APP "$@" > /dev/null; sleep 12; }
behind() { xcrun simctl launch "$UDID" com.apple.Preferences > /dev/null; sleep 10; }
end() { xcrun simctl terminate "$UDID" $APP; sleep 3; }
# try <label> [launch arguments]: kept once, then ended in front, then three more rounds
try() {
  echo "probe: $1"; shift; install
  start "$@"; behind; end; size
  start "$@"; end; size
  for _ in 1 2 3; do start "$@"; behind; size; end; done
  said 2m
}
install; start; sleep 45
try "the shell's screens"
try "a plain activity" -demoPlainActivity YES
exit 0
