#!/usr/bin/env bash
# Builds the PoC for a connected iPhone, runs the Phase 0 scenarios on it, records process memory
# with Instruments (Activity Monitor), and leaves everything in results/ plus results-ios.zip.
#
# usage: scripts/measure-device.sh TEAM_ID DEVICE_UDID
#   TEAM_ID      Apple Developer Team ID (Xcode > Settings > Accounts; a free Personal Team works)
#   DEVICE_UDID  from `xcrun xctrace list devices`
set -euo pipefail
cd "$(dirname "$0")/.."

TEAM=${1:?usage: $0 TEAM_ID DEVICE_UDID}
UDID=${2:?usage: $0 TEAM_ID DEVICE_UDID}
BUNDLE="com.mnwui.poc.$(echo "$TEAM" | tr '[:upper:]' '[:lower:]')"
APP=DerivedData/Build/Products/Release-iphoneos/MNWUIPoC.app

echo "==> Building web runtime and app ($BUNDLE)"
(cd ../web && npm ci --silent && npm run build --silent)
xcodegen --quiet
xcodebuild build -quiet \
  -project MNWUIPoC.xcodeproj -scheme MNWUIPoC -configuration Release \
  -destination "id=$UDID" -derivedDataPath DerivedData -allowProvisioningUpdates \
  DEVELOPMENT_TEAM="$TEAM" PRODUCT_BUNDLE_IDENTIFIER="$BUNDLE" CODE_SIGN_STYLE=Automatic

echo "==> Installing"
xcrun devicectl device install app --device "$UDID" "$APP"

rm -rf results && mkdir -p results
echo "==> Recording process memory with Instruments"
xcrun xctrace record --template 'Activity Monitor' --device "$UDID" --all-processes \
  --time-limit 30m --output results/activity.trace >results/xctrace.log 2>&1 &
TRACE=$!
trap 'kill -INT $TRACE 2>/dev/null || true' EXIT
sleep 8

echo "==> Running scenarios (about 10 minutes; keep the phone unlocked)"
xcrun devicectl device process launch --device "$UDID" --terminate-existing \
  --environment-variables '{"MNWUI_SCENARIO": "all", "MNWUI_ITERATIONS": "30"}' "$BUNDLE"

fetch() {
  xcrun devicectl device copy from --device "$UDID" --domain-type appDataContainer \
    --domain-identifier "$BUNDLE" --source "Documents/$1" --destination "results/$1" >/dev/null 2>&1
}
for _ in $(seq 1 600); do
  fetch scenario-done && break
  sleep 2
done
fetch scenario-done || { echo "scenarios did not finish; is the phone locked?"; exit 1; }
fetch metrics-latest.csv

kill -INT $TRACE 2>/dev/null || true
wait $TRACE 2>/dev/null || true
xcrun xctrace export --input results/activity.trace --toc > results/activity-toc.xml 2>/dev/null || true

MODEL=$(xcrun devicectl device info details --device "$UDID" 2>/dev/null | awk -F': ' '/marketingName/ {print $2; exit}')
python3 ../tools/summarize.py results/metrics-latest.csv --title "Phase 0 iOS device run (${MODEL:-$UDID})" | tee results/summary.md
(cd results && zip -qr ../results-ios.zip .)
echo "==> Done: poc/ios/results-ios.zip"
