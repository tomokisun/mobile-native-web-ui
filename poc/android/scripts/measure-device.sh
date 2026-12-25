#!/usr/bin/env bash
# Builds the release APK, runs the Phase 0 scenarios on the phone connected over USB,
# and leaves everything in results/ plus results-android.zip.
#
# usage: scripts/measure-device.sh
#   Needs JDK 17, Node 22 and the Android SDK (ANDROID_HOME, or Android Studio's default location).
set -euo pipefail
cd "$(dirname "$0")/.."

export ANDROID_HOME=${ANDROID_HOME:-$HOME/Library/Android/sdk}
export PATH="$ANDROID_HOME/platform-tools:$PATH"
[ "$(adb devices | grep -c 'device$')" = 1 ] || { echo "connect exactly one phone with USB debugging on"; adb devices; exit 1; }

echo "==> Building web runtime and APK"
(cd ../web && npm ci --silent && npm run build --silent)
./gradlew --quiet assembleRelease

rm -rf results
MODEL=$(adb shell getprop ro.product.model | tr -d '\r')
echo "==> Running scenarios on $MODEL (about 10 minutes; keep the screen on)"
adb shell svc power stayon usb || true
TITLE="Phase 0 Android device run ($MODEL)" bash scripts/run-scenario.sh
(cd results && zip -qr ../results-android.zip .)
echo "==> Done: poc/android/results-android.zip"
