#!/usr/bin/env bash
# Runs the UI tests while it writes down what the host, the emulator and the app use. Tells how the emulator died.
set -uo pipefail
cd "$(dirname "$0")/../.."
APP=com.example.mnwui.demo
QEMU=$(pgrep -o qemu-system)
echo "emulator $QEMU: $(tr '\0' ' ' < /proc/$QEMU/cmdline)"
sudo mkdir -p /cores && sudo chmod 777 /cores
sudo sysctl -w kernel.core_pattern=/cores/core.%e.%p kernel.print-fatal-signals=1
sudo prlimit --pid "$QEMU" --core=unlimited
free -m; nproc; df -h / | tail -1

sample() {
  local n=0
  while kill -0 "$QEMU" 2> /dev/null; do
    local host guest graphics=''
    host=$(awk '/MemAvailable|SwapFree/ {printf "%s%d ", $1, $2/1024}' /proc/meminfo; awk '/VmRSS|RssShmem|VmSize|Threads/ {printf "%s%d ", $1, ($3=="kB" ? $2/1024 : $2)}' "/proc/$QEMU/status"; echo -n "fds:$(ls "/proc/$QEMU/fd" | wc -l) maps:$(wc -l < "/proc/$QEMU/maps")")
    guest=$(timeout 8 adb shell "grep -E 'MemAvailable|SwapFree' /proc/meminfo; ps -A -o RSS,NAME" 2> /dev/null | awk '/MemAvailable|SwapFree/ {printf "g%s%d ", $1, $2/1024} $2 ~ /mnwui|sandboxed_process|surfaceflinger|composer|system_server/ {n=split($2, p, "."); printf "%s:%d ", substr($2, 1, 60), $1/1024}')
    if [ $((n % 3)) = 0 ]; then graphics=$(timeout 8 adb shell dumpsys meminfo "$APP" 2> /dev/null | awk '/Native Heap:|Java Heap:|Graphics:|TOTAL PSS:|WebViews:|ViewRootImpl:|Activities:|AppContexts:/ {gsub(/ +/, " "); printf "%s;", $0}'); fi
    echo "MEM $(date -u +%T) $host | $guest | $graphics"
    n=$((n + 1)); sleep 8
  done
  echo "MEM $(date -u +%T) THE EMULATOR IS GONE"
}
sample &
SAMPLER=$!
adb logcat -v time > /tmp/live-logcat.txt &

mkdir -p ~/.gradle
[ -z "${ROUNDS:-}" ] || echo "android.testInstrumentationRunnerArguments.rounds=$ROUNDS" >> ~/.gradle/gradle.properties
bash demo/android/run-tests.sh
STATUS=$?

if timeout 20 adb get-state; then kill $SAMPLER; echo "The emulator survived"; exit $STATUS; fi
which gdb > /dev/null || sudo apt-get install -y gdb > /dev/null 2>&1
# The process stays until its core is written.
for _ in $(seq 40); do kill -0 "$QEMU" 2> /dev/null || break; sleep 5; done
if kill -0 "$QEMU" 2> /dev/null; then
  echo "== The emulator hangs"; grep State "/proc/$QEMU/status"
  sudo timeout 300 gdb -batch -iex "set debuginfod enabled off" -p "$QEMU" -ex 'thread apply all bt 14' 2>&1 | cut -c1-240 | head -900
fi
echo "== kernel"; sudo dmesg | tail -60
free -m; df -h / | tail -1
echo "== crash reports"; find /tmp ~/.android "$ANDROID_HOME/emulator" -newer /tmp/live-logcat.txt \( -name '*.dmp' -o -name '*crash*' \) 2> /dev/null | head
echo "== logcat"; tail -120 /tmp/live-logcat.txt | cut -c1-260
ls -la /cores
CORE=$(ls -S /cores | head -1)
if [ -n "$CORE" ]; then
  echo "== shaders that index an array with a computed position"
  strings -n 6 "/cores/$CORE" | grep -aE "scale.*\[.*pos|bias.*\[.*pos|uthresholds|uscale_|ubias_" | sort | uniq -c | sort -rn | cut -c1-300 | head -20
  strings -n 6 "/cores/$CORE" | grep -a -m1 -A45 -B25 -E "uscale_.*\[" | cut -c1-200
  BINARY=$(find "$ANDROID_HOME/emulator/qemu" -name 'qemu-system-x86_64-headless' | head -1)
  LIBS="$ANDROID_HOME/emulator/lib64:$ANDROID_HOME/emulator/lib64/vulkan:$ANDROID_HOME/emulator/lib64/gles_swiftshader"
  echo "== backtrace"
  timeout 600 gdb -batch -iex "set debuginfod enabled off" -iex "set solib-search-path $LIBS" -ex 'p $_siginfo' -ex 'bt 40' -ex 'info registers' -ex 'x/6i $pc-12' "$BINARY" "/cores/$CORE" 2>&1 | cut -c1-240 | head -900
fi
exit 1
