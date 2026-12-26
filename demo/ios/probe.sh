#!/usr/bin/env bash
# Temporary: finds out when the simulator gives an app its saved scene back.
cd "$(dirname "$0")"
APP=com.example.mnwui.MNWUIDemo
UDID=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin)["devices"]; print(next(x["udid"] for k in sorted(d, reverse=True) if "iOS" in k for x in d[k] if x["name"].startswith("iPhone")))')
xcrun simctl boot "$UDID"
xcodebuild build -project MNWUIDemo.xcodeproj -scheme MNWUIDemo -destination "id=$UDID" -derivedDataPath DerivedData > /tmp/build.log 2>&1 || { grep error: /tmp/build.log; exit 1; }
xcrun simctl bootstatus "$UDID" -b > /dev/null
said() { xcrun simctl spawn "$UDID" log show --last "$1" --style compact --predicate 'process == "MNWUIDemo" AND eventMessage BEGINSWITH "demo: scene"' | grep 'demo:' | sed 's/^.*demo:/  /'; }
install() { xcrun simctl uninstall "$UDID" $APP; xcrun simctl install "$UDID" DerivedData/Build/Products/Debug-iphonesimulator/MNWUIDemo.app; }
# cycle <seconds in the background> <terminate|kill> <again|-> [launch arguments]
cycle() {
  local wait=$1 end=$2 again=$3 pid; shift 3
  pid=$(xcrun simctl launch "$UDID" $APP "$@" | awk '{print $2}'); sleep 12
  xcrun simctl launch "$UDID" com.apple.Preferences > /dev/null; sleep "$wait"
  if [ "$again" = again ]; then xcrun simctl launch "$UDID" $APP > /dev/null; sleep 5; fi
  if [ "$end" = kill ]; then kill -9 "$pid"; else xcrun simctl terminate "$UDID" $APP; fi
  sleep 3
}
# try <label> <cycle arguments>: a cycle that connects with saved screens shows that the one before was kept
try() {
  local label=$1; shift
  install; for _ in 1 2 3 4 5; do cycle "$@"; done
  echo "probe: $label"; said 3m | tail -10
}
install; xcrun simctl launch "$UDID" $APP > /dev/null; sleep 60
try "terminated in the background" 8 terminate -
try "killed in the background" 8 kill -
try "killed in the background, reset" 8 kill - -demoReset YES
try "killed after 25 s" 25 kill -
try "back in front, then killed" 8 kill again
DATA=$(xcrun simctl get_app_container "$UDID" $APP data)
find "$DATA/Library" "$DATA/SystemData" -type f -mmin -5 | sed "s#$DATA##" | grep -v WebKit | head -30
