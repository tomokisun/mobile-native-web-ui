#!/usr/bin/env bash
# Runs the SDK's tests on the running emulator and reports its versions.
#   android.sh factory|1333730|latest
set -uo pipefail
cd "$(dirname "$0")/../.."
. tools/os-matrix/system.sh
if [ "$1" != factory ]; then
  bash tools/os-matrix/webview.sh "$1" || exit 1
elif [ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" = 29 ]; then
  # Android 10 now and then starts before the emulator has told it the size of its heap, and dies with 16 MB.
  root
  stop_system; start_system
fi
api=$(adb shell getprop ro.build.version.sdk | tr -d '\r')
release=$(adb shell getprop ro.build.version.release | tr -d '\r')
webview=$(adb shell dumpsys webviewupdate | grep -m1 'Current WebView package' | sed -E 's/.*, ([0-9.]+)\).*/\1/' | tr -d '\r')
echo "Android $release (API $api), WebView $webview"
# Right after the start, Android itself is slow enough to ask about apps that do not answer, and that takes the focus.
adb shell settings put global hide_error_dialogs 1
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null
adb shell dumpsys window | grep mCurrentFocus

result=OK
: > run.log
# Before Android 15, accessibility stays on in a process once a test had it on, and this one needs it off.
if [ -z "${ONLY:-}" ] && [ "$api" -lt 35 ]; then
  ONLY=ShellTest#goingBackTwiceKeepsTheScrollPosition timeout 300 bash android/testhost/run-tests.sh >> run.log 2>&1 || result=NG
fi
limit=${LIMIT:-1500}
# Which test does not end, and what its threads wait for. A killed run leaves neither in its log.
what_hangs() {
  sleep $((limit - 30)) || return
  echo; echo "The tests take longer than $limit s. The last ones:"
  adb logcat -d -s TestRunner:I | tail -6
  adb shell 'su 0 debuggerd -j $(pidof dev.mnwui.testhost)' | grep -aE -A25 '^"(main|Instr: )'
}
run_tests() {
  what_hangs >> run.log 2>&1 &
  local watcher=$! code
  timeout "$limit" bash android/testhost/run-tests.sh >> run.log 2>&1
  code=$?
  pkill -P $watcher; kill $watcher 2> /dev/null
  return $code
}
# Snapshots of Chromium contain its developers' own checks, and a failed one ends the app. The WebViews on phones have none.
failed_in_chromium() { grep -aA1 '^java.lang.AssertionError$' run.log | grep -q 'at WV\.'; }
if ! run_tests; then
  if [ "$1" != factory ] && failed_in_chromium; then
    echo "A check inside Chromium failed, so the tests run once more"
    grep -aA6 '^java.lang.AssertionError$' run.log
    run_tests || result=NG
  else
    result=NG
  fi
fi
tail -150 run.log
[ $result = OK ] || adb shell dumpsys window | grep mCurrentFocus
failed=$(grep -aoE '^[0-9]+\) [A-Za-z0-9_]+\(' run.log | sed -E 's/^[0-9]+\) (.*)\(/\1/' | sort -u | paste -sd, -)
echo "RESULT Android $release (API $api), WebView $webview: $result $failed"
echo "| $release (API $api) | $webview | $result | $failed |" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
[ $result = OK ]
