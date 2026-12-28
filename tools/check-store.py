#!/usr/bin/env python3
"""Checks a release build of examples/starter (an .app or an .apk) for what a store refuses on upload.

`mnwui store` reads an app's settings. This looks at what the SDK puts into the build.
"""
import os
import plistlib
import re
import subprocess
import sys
import zipfile
from pathlib import Path

# Symbols and selectors of the APIs that need a reason in a privacy manifest, by the category the manifest names.
# https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api
REASON_APIS = {
    "UserDefaults": {"_OBJC_CLASS_$_NSUserDefaults"},
    "SystemBootTime": {"_mach_absolute_time", "systemUptime"},
    "ActiveKeyboards": {"activeInputModes"},
    "FileTimestamp": {
        "_stat", "_fstat", "_fstatat", "_lstat", "_getattrlist", "_getattrlistbulk", "_fgetattrlist", "_getattrlistat", "fileModificationDate",
        "_NSFileCreationDate", "_NSFileModificationDate", "_NSURLContentModificationDateKey", "_NSURLCreationDateKey",
    },
    "DiskSpace": {
        "_statfs", "_statvfs", "_fstatfs", "_fstatvfs", "_NSFileSystemFreeSize", "_NSFileSystemSize", "_NSURLVolumeAvailableCapacityKey",
        "_NSURLVolumeAvailableCapacityForImportantUsageKey", "_NSURLVolumeAvailableCapacityForOpportunisticUsageKey", "_NSURLVolumeTotalCapacityKey",
    },
}
# Only debug builds may contain these.
PRIVATE_SELECTORS = {"_killWebContentProcess"}
ORIENTATIONS = {f"UIInterfaceOrientation{name}" for name in ("Portrait", "PortraitUpsideDown", "LandscapeLeft", "LandscapeRight")}

TARGET_SDK = 36
PERMISSIONS = {"android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE", "android.permission.USE_BIOMETRIC"}

problems: list[str] = []


def expect(ok: object, problem: str) -> None:
    if not ok:
        problems.append(problem)


def run(*args: str) -> str:
    return subprocess.run(args, capture_output=True, text=True, errors="replace", check=True).stdout


def check_ios(app: Path) -> None:
    info = plistlib.loads((app / "Info.plist").read_bytes())
    print({key: info.get(key) for key in ("DTXcode", "DTSDKName", "MinimumOSVersion", "CFBundleShortVersionString", "CFBundleVersion")})
    expect(int(info.get("DTXcode", 0)) >= 2600, "built with an Xcode before 26")
    expect(info.get("CFBundleIcons", {}).get("CFBundlePrimaryIcon", {}).get("CFBundleIconName"), "no app icon")
    expect(ORIENTATIONS <= set(info.get("UISupportedInterfaceOrientations~ipad", [])), "not every orientation on an iPad")
    for key in ("NSCameraUsageDescription", "NSLocationWhenInUseUsageDescription", "ITSAppUsesNonExemptEncryption"):
        expect(key in info, f"no {key}")

    manifests = list(app.glob("**/PrivacyInfo.xcprivacy"))
    print("privacy manifests:", [str(path.relative_to(app)) for path in manifests])
    expect(manifests, "the SDK's privacy manifest is missing")
    declared = {
        entry["NSPrivacyAccessedAPIType"].removeprefix("NSPrivacyAccessedAPICategory")
        for path in manifests for entry in plistlib.loads(path.read_bytes())["NSPrivacyAccessedAPITypes"] if entry["NSPrivacyAccessedAPITypeReasons"]
    }

    binary = str(app / info["CFBundleExecutable"])
    symbols = {line.split()[-1] for line in run("nm", "-u", binary).splitlines() if line.strip()}
    strings = set(run("strings", "-a", binary).splitlines())
    expect(len(symbols) > 100 and "requestLocation" in strings, "the SDK is not in this binary, so nothing was checked")
    used = {category: sorted(apis & (symbols | strings)) for category, apis in REASON_APIS.items() if apis & (symbols | strings)}
    print("APIs that need a reason:", used, "declared:", sorted(declared))
    for category in used.keys() - declared:
        expect(False, f"PrivacyInfo.xcprivacy gives no reason for {category}: {used[category]}")
    expect(not strings & PRIVATE_SELECTORS, f"private API in a release build: {sorted(strings & PRIVATE_SELECTORS)}")


def check_android(apk: Path) -> None:
    tools = max(Path(os.environ["ANDROID_HOME"], "build-tools").iterdir(), key=lambda path: [int(n) for n in re.findall(r"\d+", path.name)])
    badging = run(str(tools / "aapt2"), "dump", "badging", str(apk))
    print("\n".join(line for line in badging.splitlines() if re.match(r"package|uses-permission|targetSdk|application-debug|native-code", line)))
    target = re.search(r"targetSdkVersion:'(\d+)'", badging)
    expect(target and int(target[1]) >= TARGET_SDK, f"targets an SDK below {TARGET_SDK}")
    expect("application-debuggable" not in badging, "the release build is debuggable")
    expect(re.search(r"application:.* icon='[^']+'", badging), "no app icon")
    package = re.search(r"package: name='([^']+)'", badging)[1]
    asked = {name for name in re.findall(r"uses-permission: name='([^']+)'", badging) if not name.startswith(package)}
    expect(asked <= PERMISSIONS, f"permissions the app did not ask for: {sorted(asked - PERMISSIONS)}")
    libraries = [name for name in zipfile.ZipFile(apk).namelist() if name.endswith(".so")]
    expect(not libraries, f"native code, which has to support 16 KB pages: {libraries}")


build = Path(sys.argv[1])
(check_ios if build.suffix == ".app" else check_android)(build)
if problems:
    sys.exit("\n".join(problems))
print("ok")
