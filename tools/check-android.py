#!/usr/bin/env python3
"""Installs an APK of examples/starter on the connected device, opens an item and goes back.

It needs nothing inside the app, so it can check the minified release build.
"""
import sys

from android_ui import adb, launch, tap, wait

launch(sys.argv[1], "com.example.starter")
tap("マグカップ")
wait("2400円")
adb("shell", "input", "keyevent", "BACK")
tap("このアプリについて")
wait("バージョン 1.0.0")
