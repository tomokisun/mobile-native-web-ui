#!/usr/bin/env python3
"""Goes through the apps of build-apps.sh on the connected device. $1 is their directory."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.append(str(ROOT / "tools"))
from android_ui import adb, launch, tap, wait  # noqa: E402

apps = Path(sys.argv[1])


def start(folder: str, package: str) -> None:
    print(f"== {folder}")
    launch(str(apps / folder / "android/app/build/outputs/apk/release/app-release.apk"), package)


def back() -> None:
    adb("shell", "input", "keyevent", "BACK")


start("new", "com.acme.starterkit")
tap("マグカップ")
wait("2400円")

start("vite/mobile", "com.example.shop")
wait("shop from env")
wait("cart 0")
tap("item")
wait("loaded 3")
tap("add 0")
wait("add 1")
tap("back")
wait("cart 1")

start("cra/mobile", "com.example.cra")
wait("home from env")
tap("about")
wait("about page")
back()
wait("home from env")

start("rr5/mobile", "com.example.rr5")
wait("home from config")
tap("old")
wait("item 9")
tap("back")
wait("home from config")

start("next/mobile", "com.example.nextshop")
wait("home from env")
tap("item")
wait("item 8 x")
back()
wait("home from env")
tap("settings")
wait("settings page")
