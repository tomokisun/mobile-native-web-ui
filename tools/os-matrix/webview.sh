#!/usr/bin/env bash
# Replaces the WebView of a running emulator with a build of Chromium, as Google Play does on real phones.
#   webview.sh 1333730|latest
# Needs an AOSP image ("default"), whose provider has Chromium's own package name, started with -writable-system.
set -euo pipefail
bucket=https://storage.googleapis.com/chromium-browser-snapshots/AndroidDesktop_x64
revision=$1
[ "$revision" = latest ] && revision=$(curl -fsS "$bucket/LAST_CHANGE")
directory=$(mktemp -d)
curl -fsS --retry 3 -o "$directory/chrome.zip" "$bucket/$revision/chrome-android-desktop.zip"
unzip -qj "$directory/chrome.zip" '*/apks/SystemWebView.apk' -d "$directory"
rm "$directory/chrome.zip"

booted() { adb wait-for-device; until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; do sleep 2; done; }
adb root; adb wait-for-device
# Verified boot has to be off before the system can be written to, and that takes a restart.
if ! adb remount; then adb disable-verity || true; adb reboot; booted; adb root; adb wait-for-device; adb remount; fi
# The image's own WebView is signed with another key, so it cannot be updated, only replaced.
path=$(adb shell pm path com.android.webview | head -1 | tr -d '\r' | sed 's/^package://')
adb shell rm -rf "$(dirname "$path")"
adb reboot; booted
adb install -r "$directory/SystemWebView.apk"
adb shell cmd webviewupdate set-webview-implementation com.android.webview
rm -r "$directory"
