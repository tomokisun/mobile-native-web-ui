#!/usr/bin/env bash
# Installs the release APK on the running emulator, runs the Phase 0 scenarios,
# samples WebView renderer memory with dumpsys, and summarizes the results.
# Works for the CI emulator and for a phone connected over USB (one adb device at a time).
set -euo pipefail
cd "$(dirname "$0")/.."

PKG=com.example.mnwui.poc
APK=app/build/outputs/apk/release/app-release.apk
DEVICE_DIR=/sdcard/Android/data/$PKG/files
mkdir -p results

adb install -r "$APK"
adb shell rm -f "$DEVICE_DIR/scenario-done" || true
adb logcat -c || true

# Q1: renderer processes (sandboxed_process) are sampled as "at_ms,pid,pss_kb".
(
  while true; do
    now=$(python3 -c 'import time; print(int(time.time() * 1000))') # BSD date has no %3N
    adb shell dumpsys meminfo 2>/dev/null \
      | sed -n 's/^ *\([0-9,]*\)K: .*sandboxed_process[^ ]* (pid \([0-9]*\).*/\1 \2/p' \
      | tr -d ',' | awk -v t="$now" '{print t","$2","$1}' >> results/host-memory.csv || true
    sleep 2
  done
) &
SAMPLER=$!
trap 'kill $SAMPLER 2>/dev/null || true' EXIT

adb shell am start -W -n "$PKG/.MainActivity" --es mnwuiScenario all --ei mnwuiIterations 30
for _ in $(seq 1 1200); do
  adb shell test -f "$DEVICE_DIR/scenario-done" && break
  sleep 1
done
kill $SAMPLER 2>/dev/null || true

adb pull "$DEVICE_DIR/metrics-latest.csv" results/ || true
adb exec-out screencap -p > results/final.png || true
adb logcat -d -s MNWUIMetrics:D AndroidRuntime:E chromium:E > results/logcat.txt || true
adb shell test -f "$DEVICE_DIR/scenario-done"

python3 ../tools/summarize.py results/metrics-latest.csv results/host-memory.csv --title "${TITLE:-Phase 0 Android emulator run}" | tee results/summary.md
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then cat results/summary.md >> "$GITHUB_STEP_SUMMARY"; fi
echo "::group::metrics-latest.csv"; cat results/metrics-latest.csv; echo "::endgroup::"
echo "::group::host-memory.csv"; cat results/host-memory.csv; echo "::endgroup::"
echo "::group::logcat errors"; grep -E " E " results/logcat.txt | tail -50 || true; echo "::endgroup::"
python3 ../tools/summarize.py results/metrics-latest.csv --check > /dev/null
