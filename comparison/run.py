#!/usr/bin/env python3
"""Measures every app in turn on the connected emulator: run.py <apks dir> <rounds> <out.json> [shots]

The order rotates and flips between rounds, so slow drift of the machine lands on every app equally.
Round 0 only warms caches.
"""
import json
import re
import subprocess
import sys
import time
from pathlib import Path

APPS = {
    'sdk': 'dev.mnwui.compare.sdk/.MainActivity',
    'compose': 'dev.mnwui.compare.compose/.MainActivity',
    'react-native': 'com.helloworld/.MainActivity',
    'ionic': 'dev.mnwui.compare.ionic/.MainActivity',
}
DRIVER = 'dev.mnwui.compare.driver'


def adb(*args, check=True):
    done = subprocess.run(['adb', *args], capture_output=True, text=True, timeout=300)
    if check and done.returncode:
        sys.exit(f'adb {" ".join(args)}: {done.stdout}{done.stderr}')
    return done.stdout


def install(apk):
    # The package manager may refuse for a while after the emulator has booted.
    for _ in range(10):
        if 'Success' in adb('install', '-r', apk, check=False):
            return
        time.sleep(5)
    adb('install', '-r', apk)


def drive(name, mode):
    out = adb('shell', 'am', 'instrument', '-r', '-w', '-e', 'component', APPS[name], '-e', 'mode', mode, f'{DRIVER}/.Driver', check=False)
    if answer := re.search(r'INSTRUMENTATION_RESULT: answer=(.*)', out):
        return json.loads(answer[1])
    print(f'{name}: {out.strip()[-3000:]}', flush=True)
    return None


def order(names, i):
    k = i // 2 % len(names)
    turned = names[k:] + names[:k]
    return turned[::-1] if i % 2 else turned


def main(apks, rounds, out, shots=None):
    install(f'{apks}/driver.apk')
    # The same width in dp as a Pixel 6 with fewer pixels, because the emulator paints with the CPU.
    adb('shell', 'wm', 'size', '720x1600')
    adb('shell', 'wm', 'density', '280')
    adb('shell', 'cmd', 'uimode', 'night', 'no')
    for name in APPS:
        install(f'{apks}/{name}.apk')
        # Play installs compile the hot code of an app; compiling all of it treats every app alike.
        print(name, adb('shell', 'cmd', 'package', 'compile', '-m', 'speed', '-f', APPS[name].split('/')[0]).strip(), flush=True)
    time.sleep(10)
    if shots:
        for name in APPS:
            print('SHOTS', name, json.dumps(drive(name, 'shots')), flush=True)
    results = []
    for i in range(int(rounds) + 1):
        for name in order(list(APPS), i):
            started = time.time()
            samples = drive(name, 'measure')
            print(f'round {i} {name}: {time.time() - started:.0f}s {"ok" if samples else "FAILED"}', flush=True)
            if i and samples:
                results.append({'round': i, 'app': name, 'samples': samples})
                Path(out).write_text(json.dumps(results))
    if not results:
        sys.exit('nothing was measured')


if __name__ == '__main__':
    main(*sys.argv[1:])
