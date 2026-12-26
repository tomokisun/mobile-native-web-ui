# Stops and starts Android without its kernel, on an emulator where adb is root.
stop_system() { adb shell stop; adb shell setprop sys.boot_completed 0; }

start_system() {
  adb shell start
  until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] && adb shell pm path android > /dev/null; do sleep 2; done
  # It comes back locked, and nothing behind the lock gets the focus.
  adb shell input keyevent 82
  adb shell wm dismiss-keyguard
}
