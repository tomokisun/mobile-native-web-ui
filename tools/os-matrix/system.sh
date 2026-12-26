# Stops and starts Android without its kernel, on an emulator where adb is root.
stop_system() { adb shell stop; adb shell setprop sys.boot_completed 0; }

start_system() {
  adb shell start
  until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] && adb shell pm path android > /dev/null; do sleep 2; done
  # It comes back locked, and nothing behind the lock gets the focus.
  adb shell input keyevent 82
  adb shell wm dismiss-keyguard
}

# Right after the start, adb now and then closes the connection instead.
root() {
  for _ in 1 2 3 4 5; do
    if adb root; then adb wait-for-device; return; fi
    sleep 5
  done
  return 1
}
