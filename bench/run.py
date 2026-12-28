#!/usr/bin/env python3
"""Run variants alternately on one simulator or emulator.

usage: run.py ios <udid> <apps dir> <experiment.json> <out.json>
       run.py android - <apps dir> <experiment.json> <out.json>

Each round launches every variant once. The order rotates and flips between rounds, so
slow drift of a shared runner lands on every variant equally. Round 0 only warms caches.
"""
import json
import re
import subprocess
import sys
import time
from pathlib import Path

PREFIX = 'dev.mnwui.bench.'
TIMEOUT = 600
MAX_TIMEOUTS = 2  # A variant that hangs is dropped, so the others still get their rounds.
UNIT = {'B': 1 / 1048576, 'KB': 1 / 1024, 'MB': 1, 'GB': 1024}


def sh(*cmd, check=True):
    return subprocess.run(cmd, check=check, capture_output=True, text=True).stdout


class Simulator:
    def __init__(self, udid):
        self.udid = udid

    def install(self, apps, name):
        sh('xcrun', 'simctl', 'install', self.udid, f'{apps}/{name}.app')

    def start(self, name, sections, scale):
        bundle = PREFIX + name
        self.docs = Path(sh('xcrun', 'simctl', 'get_app_container', self.udid, bundle, 'data').strip()) / 'Documents'
        for old in self.docs.glob('bench*'):
            old.unlink()
        sh('xcrun', 'simctl', 'launch', '--terminate-running-process', self.udid, bundle, '-mnwuiBench', sections, '-mnwuiBenchScale', scale)

    def files(self):
        return [p.name for p in self.docs.glob('bench*')]

    def read(self):
        return (self.docs / 'bench.json').read_text()

    def answer(self, request):
        (self.docs / f'{request}.ok').touch()

    def stop(self, name):
        sh('xcrun', 'simctl', 'terminate', self.udid, PREFIX + name, check=False)

    def memory(self, name):
        """Footprint (MB) of the app and of the simulator's WebKit processes, summed by kind."""
        totals = {'app': 0.0, 'WebContent': 0.0, 'GPU': 0.0, 'Networking': 0.0}
        count = 0
        for line in sh('ps', '-axo', 'pid=,rss=,command=').splitlines():
            m = re.match(r'\s*(\d+)\s+(\d+)\s+(.*)', line)
            if not m or 'CoreSimulator' not in m[3]:
                continue
            kind = re.search(r'com\.apple\.WebKit\.(WebContent|GPU|Networking)', m[3])
            if not kind and f'/{name}.app/' not in m[3] and '/Bench.app/' not in m[3]:
                continue
            found = re.search(r'Footprint:\s*([\d.]+)\s*(B|KB|MB|GB)', sh('sudo', '-n', 'footprint', '-p', m[1], check=False))
            totals[kind[1] if kind else 'app'] += float(found[1]) * UNIT[found[2]] if found else int(m[2]) / 1024
            count += bool(kind) and kind[1] == 'WebContent'
        return {**totals, 'processes': count}


class Emulator:
    KINDS = ['Java Heap', 'Native Heap', 'Code', 'Stack', 'Graphics', 'Private Other', 'System']
    kinds = []

    def install(self, apps, name):
        sh('adb', 'install', '-r', f'{apps}/{name}.apk')

    def start(self, name, sections, scale):
        bundle = PREFIX + name
        self.dir = f'/sdcard/Android/data/{bundle}/files'
        sh('adb', 'shell', 'am', 'force-stop', bundle)
        sh('adb', 'shell', f'rm -f {self.dir}/bench*', check=False)
        sh('adb', 'shell', 'am', 'start', '-n', f'{bundle}/dev.mnwui.bench.MainActivity', '--es', 'mnwuiBench', sections, '--es', 'mnwuiBenchScale', scale)

    def files(self):
        return sh('adb', 'shell', f'ls {self.dir}', check=False).split()

    def read(self):
        return sh('adb', 'exec-out', 'cat', f'{self.dir}/bench.json')

    def profile(self):
        return sh('adb', 'exec-out', 'cat', f'{self.dir}/bench-profile.txt')

    def answer(self, request):
        pass  # The app waits a fixed time.

    def stop(self, name):
        sh('adb', 'shell', 'am', 'force-stop', PREFIX + name)

    def memory(self, name):
        """PSS (MB) of the app and of the renderer all its WebViews share."""
        report = lambda process: sh('adb', 'shell', 'dumpsys', 'meminfo', process, check=False).partition('App Summary')[2]
        size = lambda kind, text: sum(int(kb) for kb in re.findall(rf'{kind}:\s*(\d+)', text)) / 1024
        pss = lambda process: size('TOTAL PSS', report(process))
        app = report(PREFIX + name)
        renderers = re.findall(r'^\s*(\d+) \S*sandboxed_process\S*$', sh('adb', 'shell', 'ps', '-A', '-o', 'PID,NAME'), re.M)
        kinds = {f'app.{kind}': size(kind, app) for kind in self.kinds}
        return {'app': size('TOTAL PSS', app), 'renderer': sum(map(pss, renderers)), 'processes': len(renderers), **kinds}


def launch(device, name, sections, scale):
    device.start(name, sections, scale)
    memory, deadline = {}, time.time() + TIMEOUT
    while 'bench.json' not in (files := device.files()):
        if time.time() > deadline:
            raise TimeoutError(name)
        for request in files:
            point = request.removeprefix('bench-mem-')
            # A checkpoint can come round again within one launch; the first one counts.
            if request.startswith('bench-mem-') and not request.endswith('.ok') and f'{request}.ok' not in files:
                if not any(key.startswith(f'memory.{point}.') for key in memory):
                    memory.update({f'memory.{point}.{k}': [v] for k, v in device.memory(name).items()})
                device.answer(request)
        time.sleep(0.2)
    samples = json.loads(device.read())
    if 'bench-profile.txt' in files:
        print(device.profile(), flush=True)
    device.stop(name)
    time.sleep(1)
    return {**samples, **memory}


def order(names, i):
    k = i // 2 % len(names)
    turned = names[k:] + names[:k]
    return turned[::-1] if i % 2 else turned


def main(platform, udid, apps, experiment, out):
    plan = json.loads(Path(experiment).read_text())
    names = [v['name'] for v in plan['variants']]
    rounds, sections, scale = plan['rounds'], ','.join(plan.get('sections', ['all'])), str(plan.get('scale', 1))
    device = Simulator(udid) if platform == 'ios' else Emulator()
    if plan.get('memoryKinds'):
        device.kinds = Emulator.KINDS
    for name in names:
        device.install(apps, name)
    results, timeouts = [], dict.fromkeys(names, 0)
    for i in range(rounds + 1):
        for position, name in enumerate(order(names, i)):
            if timeouts[name] >= MAX_TIMEOUTS:
                continue
            started = time.time()
            try:
                samples = launch(device, name, sections, scale)
            except TimeoutError:
                print(f'round {i} {name}: timed out', flush=True)
                device.stop(name)
                timeouts[name] += 1
                continue
            print(f'round {i} {name}: {time.time() - started:.0f}s', flush=True)
            if i:
                results.append({'round': i, 'position': position, 'variant': name, 'samples': samples})
                Path(out).write_text(json.dumps(results))
    if not results:
        sys.exit('no launch finished')


if __name__ == '__main__':
    main(*sys.argv[1:])
