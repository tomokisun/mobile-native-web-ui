#!/usr/bin/env python3
"""Captures both variants on the connected emulator: capture.py <out dir>"""
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

PACKAGE = "dev.mnwui.blindtest"
OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)


def adb(*args: str) -> str:
    return subprocess.run(["adb", *args], capture_output=True, text=True).stdout


def shell(command: str) -> str:
    return adb("shell", command)


def bounds(label: str) -> tuple[int, int, int, int] | None:
    dump = adb("exec-out", "uiautomator", "dump", "/dev/tty")
    if "<hierarchy" not in dump:
        return None
    for node in ET.fromstring(dump[dump.index("<hierarchy"):dump.rindex(">") + 1]).iter("node"):
        if (node.get("text", "") or node.get("content-desc", "")).startswith(label):
            box = tuple(map(int, re.findall(r"-?\d+", node.get("bounds", ""))))
            if box[2] > box[0] and box[3] > box[1]:
                return box
    return None


def find(label: str, timeout: float = 60) -> tuple[int, int]:
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if box := bounds(label):
            return (box[0] + box[2]) // 2, (box[1] + box[3]) // 2
        time.sleep(0.5)
    shoot(f"missing-{label}")
    sys.exit(f"{label} never appeared")


def tap(label: str) -> None:
    x, y = find(label)
    shell(f"input tap {x} {y}")


def shoot(name: str, wait: float = 1.5) -> None:
    time.sleep(wait)
    data = subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True).stdout
    (OUT / f"{name}.png").write_bytes(data)


def pressed(label: str, name: str) -> None:
    """A finger resting on the control, once its feedback has settled, and lifted outside of it."""
    x, y = find(label)
    shoot(name)
    before = (OUT / f"{name}.png").read_bytes()
    # The emulator sometimes drops the touch.
    for _ in range(5):
        shell(f"input motionevent DOWN {x} {y}")
        shoot(name, 1)
        shell(f"input motionevent CANCEL {x} {y}")
        time.sleep(0.5)
        if (OUT / f"{name}.png").read_bytes() != before:
            return
    sys.exit(f"{label} shows no press")


def launch(variant: str) -> None:
    shell(f"am force-stop {PACKAGE}")
    shell(f"am start -W -n {PACKAGE}/.MainActivity --es variant {variant}")
    find("マグカップ 1")
    time.sleep(3)


def stills(variant: str, label: str, presses: bool) -> None:
    launch(variant)
    shoot(f"{label}-items-{variant}")
    if presses:
        pressed("ノート 3", f"{label}-press-row-{variant}")
    tap("マグカップ 1")
    find("価格")
    shoot(f"{label}-item-{variant}")
    if presses and bounds("カートに入れる"):
        pressed("カートに入れる", f"{label}-press-button-{variant}")
    shell("input keyevent BACK")
    time.sleep(1)
    shell("input swipe 500 1500 500 1000 1500")
    shoot(f"{label}-scrolled-{variant}")
    tap("設定")
    find("バージョン") if label != "large" else time.sleep(3)
    shoot(f"{label}-settings-{variant}")


def parts(variant: str, label: str) -> None:
    """The parts that the shop does not use, each screen over a new start."""
    for screen, text in (("inputs", "領収書"), ("display", "雨の日")):
        launch(variant)
        # To the running activity (FLAG_ACTIVITY_SINGLE_TOP).
        shell(f"am start -W -f 0x20000000 -n {PACKAGE}/.MainActivity --es screen {screen}")
        find(text)
        shoot(f"{label}-{screen}-{variant}")
        if screen == "inputs" and label == "light":
            # The dump leaves out the label of an empty field in a page.
            shell("input tap 540 390")
            time.sleep(1)
            shell("input text Hanako")
            shoot(f"{label}-typing-{variant}")


def motion(variant: str) -> None:
    launch(variant)
    x, y = find("マグカップ 1")
    recorder = subprocess.Popen(["adb", "shell", "screenrecord", "--bit-rate", "6000000", "/sdcard/motion.mp4"])
    time.sleep(2)
    shell(f"input tap {x} {y}")
    time.sleep(2)
    shell("input keyevent BACK")
    time.sleep(2)
    shell("input swipe 500 1700 500 900 200")
    time.sleep(3)
    shell("pkill -INT screenrecord")
    recorder.wait()
    time.sleep(1)
    adb("pull", "/sdcard/motion.mp4", str(OUT / f"motion-{variant}.mp4"))


def clean_status_bar() -> None:
    for command in ("enter", "clock -e hhmm 0941", "battery -e level 100 -e plugged false", "network -e wifi show -e level 4 -e fully true", "notifications -e visible false"):
        shell(f"am broadcast -a com.android.systemui.demo -e command {command}")


subprocess.run(["adb", "install", "-r", sys.argv[2]], check=True)
shell("settings put global sysui_demo_allowed 1")
clean_status_bar()
(OUT / "device.txt").write_text(shell("getprop ro.build.version.sdk; wm size; wm density; dumpsys webviewupdate | head -5"))

VARIANTS = ("native", "sdk")
shell("cmd uimode night no")
for variant in VARIANTS:
    stills(variant, "light", presses=True)
    parts(variant, "light")
shell("cmd uimode night yes")
for variant in VARIANTS:
    stills(variant, "dark", presses=True)
    parts(variant, "dark")
shell("cmd uimode night no")
shell("settings put system font_scale 1.5")
time.sleep(2)
# The new text size starts the status bar over.
clean_status_bar()
for variant in VARIANTS:
    stills(variant, "large", presses=False)
    parts(variant, "large")
shell("settings put system font_scale 1.0")
time.sleep(2)
clean_status_bar()
for variant in VARIANTS:
    motion(variant)
