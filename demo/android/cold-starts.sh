#!/usr/bin/env bash
# Temporary: starts the app as the first thing after a boot, again and again.
end=$((SECONDS + 2700))
for round in $(seq 30); do
  [ $SECONDS -lt $end ] || break
  echo "== round $round"
  ONLY=com.example.mnwui.demo.uitests.ColdStartTest REPEAT=1 bash demo/android/run-tests.sh | grep -E "^(ok|FAIL)"
  if grep -q "TestRunner *: failed" demo/android/results/*-logcat.txt; then
    grep -hE "TestRunner|ColdStart|UiDevice|QueryController|UiAutomation|Accessib|ActivityTaskManager|WindowManager|ANR|not respond|Skipped|Displayed" demo/android/results/*-logcat.txt | cut -c1-260 | tail -220
  else
    grep -h "ColdStart" demo/android/results/*-logcat.txt | cut -c1-330
  fi
  adb reboot; adb wait-for-device
  until [ "$(adb shell getprop sys.boot_completed 2> /dev/null | tr -d '\r')" = 1 ]; do sleep 1; done
  adb shell input keyevent 82
done
