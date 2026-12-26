#!/usr/bin/env python3
"""Installs an APK of examples/starter on the connected device, opens an item and goes back.

It needs nothing inside the app, so it can check the minified release build.
"""
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

PACKAGE = "com.example.starter"


def adb(*args: str) -> str:
    return subprocess.run(["adb", *args], capture_output=True, text=True).stdout


def find(label: str) -> tuple[int, int] | None:
    dump = adb("exec-out", "uiautomator", "dump", "/dev/tty")
    if "<hierarchy" not in dump:
        return None
    tree = ET.fromstring(dump[dump.index("<hierarchy"):dump.rindex(">") + 1])
    for node in tree.iter("node"):
        if label in (node.get("text"), node.get("content-desc")):
            left, top, right, bottom = map(int, re.findall(r"-?\d+", node.get("bounds", "")))
            if right > left and bottom > top:
                return (left + right) // 2, (top + bottom) // 2
    return None


def wait(label: str, timeout: float = 90) -> tuple[int, int]:
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if spot := find(label):
            print(f"found {label}")
            return spot
        time.sleep(1)
    print(adb("exec-out", "uiautomator", "dump", "/dev/tty")[:6000])
    print("\n".join(adb("logcat", "-d", "-v", "brief", "*:W").splitlines()[-80:]))
    sys.exit(f"{label} never appeared")


subprocess.run(["adb", "install", "-r", sys.argv[1]], check=True)
adb("logcat", "-c")
subprocess.run(["adb", "shell", "am", "start", "-W", "-n", f"{PACKAGE}/.MainActivity"], check=True)
x, y = wait("マグカップ")
adb("shell", "input", "tap", str(x), str(y))
wait("2400円")
adb("shell", "input", "keyevent", "BACK")
x, y = wait("このアプリについて")
adb("shell", "input", "tap", str(x), str(y))
wait("バージョン 1.0.0")
