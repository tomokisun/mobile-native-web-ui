#!/usr/bin/env bash
# Replaces the WebView of a running emulator with a build of Chromium, as Google Play does on real phones.
#   webview.sh 1333730|latest
# Needs an AOSP image ("default"), whose provider has Chromium's own package name.
set -euo pipefail
bucket=https://storage.googleapis.com/chromium-browser-snapshots/AndroidDesktop_x64
revision=$1
[ "$revision" = latest ] && revision=$(curl -fsS "$bucket/LAST_CHANGE")
directory=$(mktemp -d)
curl -fsS --retry 3 -o "$directory/chrome.zip" "$bucket/$revision/chrome-android-desktop.zip"
unzip -qj "$directory/chrome.zip" '*/apks/SystemWebView.apk' -d "$directory"
rm "$directory/chrome.zip"

. "$(dirname "$0")/system.sh"
adb root; adb wait-for-device
# The image's own WebView is signed with another key, so it cannot be updated, only taken away. Its partition is
# read-only on some versions: an empty directory over it, and Android starts again without the package.
path=$(adb shell pm path com.android.webview | head -1 | tr -d '\r' | sed 's/^package://')
empty="mount -t tmpfs tmpfs $(dirname "$path")"
adb shell setenforce 0
stop_system
# Android 10 knows only the first way, Android 14 only the second.
adb shell "nsenter -t 1 -m -- $empty || nsenter --mount=/proc/1/ns/mnt $empty"
start_system
adb install -r "$directory/SystemWebView.apk"
adb shell cmd webviewupdate set-webview-implementation com.android.webview
rm -r "$directory"
