#!/usr/bin/env bash
# Starts the latest demo on a simulator. Needs a Mac with Xcode and nothing else.
set -euo pipefail
APP=com.example.mnwui.MNWUIDemo
FILE=${1:-}

xcrun -f simctl > /dev/null 2>&1 || { echo "Xcodeを入れてから、もう一度実行してください。"; exit 1; }
DIR=$(mktemp -d); trap 'rm -rf "$DIR"' EXIT
if [ -z "$FILE" ]; then
  FILE=$DIR/demo.zip
  curl -fL --progress-bar -o "$FILE" https://github.com/tomokisun/mobile-native-web-ui/releases/download/demo/mnwui-demo-ios-simulator.zip
fi
ditto -xk "$FILE" "$DIR"

# A phone that is already running, or else the newest one.
UDID=$(xcrun simctl list devices available -j | /usr/bin/python3 -c '
import json, sys
devices = json.load(sys.stdin)["devices"]
version = lambda runtime: [int(n) for n in runtime.rsplit("iOS-", 1)[1].split("-")]
phones = [d for r in sorted((r for r in devices if "iOS-" in r), key=version, reverse=True) for d in devices[r] if d["name"].startswith("iPhone")]
if phones: print(next((p for p in phones if p["state"] == "Booted"), phones[0])["udid"])')
[ -n "$UDID" ] || { echo "Xcodeの設定からiOSシミュレータを追加してください。"; exit 1; }
xcrun simctl bootstatus "$UDID" -b > /dev/null
open -a Simulator
xcrun simctl install "$UDID" "$DIR/MNWUIDemo.app"
xcrun simctl launch "$UDID" $APP
