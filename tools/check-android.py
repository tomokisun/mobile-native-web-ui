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


def nodes() -> list[ET.Element]:
    dump = adb("exec-out", "uiautomator", "dump", "/dev/tty")
    if "<hierarchy" not in dump:
        return []
    return list(ET.fromstring(dump[dump.index("<hierarchy"):dump.rindex(">") + 1]).iter("node"))


def find(label: str) -> tuple[int, int] | None:
    # A WebView may join the texts of a row into one node.
    for node in nodes():
        if label in node.get("text", "") or label in node.get("content-desc", ""):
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
    for node in nodes():
        print(node.get("class"), node.get("bounds"), repr(node.get("text")), repr(node.get("content-desc")))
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
