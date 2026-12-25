#!/usr/bin/env python3
"""Run variants alternately on one booted simulator: run.py <udid> <apps dir> <experiment.json> <out.json>

Each round launches every variant once. The order rotates and flips between rounds, so
slow drift of a shared runner lands on every variant equally. Round 0 only warms caches.
"""
import json
import re
import subprocess
import sys
import time
from pathlib import Path

PREFIX = 'com.example.mnwui.bench.'
TIMEOUT = 600
UNIT = {'B': 1 / 1048576, 'KB': 1 / 1024, 'MB': 1, 'GB': 1024}


def sh(*cmd, check=True):
    return subprocess.run(cmd, check=check, capture_output=True, text=True).stdout


def webkit_memory():
    """Footprint (MB) of the simulator's WebKit processes, summed by kind."""
    totals, count = {'WebContent': 0.0, 'GPU': 0.0, 'Networking': 0.0}, 0
    for line in sh('ps', '-axo', 'pid=,rss=,command=').splitlines():
        m = re.match(r'\s*(\d+)\s+(\d+)\s+(.*com\.apple\.WebKit\.(WebContent|GPU|Networking).*)', line)
        if not m or 'CoreSimulator' not in m[3]:
            continue
        found = re.search(r'Footprint:\s*([\d.]+)\s*(B|KB|MB|GB)', sh('sudo', '-n', 'footprint', '-p', m[1], check=False))
        totals[m[4]] += float(found[1]) * UNIT[found[2]] if found else int(m[2]) / 1024
        count += m[4] == 'WebContent'
    return {**totals, 'processes': count}


def launch(udid, name, sections, scale):
    bundle = PREFIX + name
    docs = Path(sh('xcrun', 'simctl', 'get_app_container', udid, bundle, 'data').strip()) / 'Documents'
    for old in docs.glob('bench*'):
        old.unlink()
    sh('xcrun', 'simctl', 'launch', '--terminate-running-process', udid, bundle,
       '-mnwuiBench', sections, '-mnwuiBenchScale', scale)
    memory, deadline = {}, time.time() + TIMEOUT
    result = docs / 'bench.json'
    while not result.exists():
        if time.time() > deadline:
            raise TimeoutError(name)
        for request in docs.glob('bench-mem-*'):
            answer = request.with_name(request.name + '.ok')
            if request.suffix != '.ok' and not answer.exists():
                point = request.name.removeprefix('bench-mem-')
                memory.update({f'memory.{point}.{k}': [v] for k, v in webkit_memory().items()})
                answer.touch()
        time.sleep(0.2)
    samples = json.loads(result.read_text())
    sh('xcrun', 'simctl', 'terminate', udid, bundle, check=False)
    time.sleep(1)
    return {**samples, **memory}


def order(names, i):
    k = i // 2 % len(names)
    turned = names[k:] + names[:k]
    return turned[::-1] if i % 2 else turned


def main(udid, apps, experiment, out):
    plan = json.loads(Path(experiment).read_text())
    names = [v['name'] for v in plan['variants']]
    rounds, sections, scale = plan['rounds'], plan.get('sections', 'all'), str(plan.get('scale', 1))
    for name in names:
        sh('xcrun', 'simctl', 'install', udid, f'{apps}/{name}.app')
    results = []
    for i in range(rounds + 1):
        for position, name in enumerate(order(names, i)):
            started = time.time()
            try:
                samples = launch(udid, name, sections, scale)
            except TimeoutError:
                print(f'round {i} {name}: timed out', flush=True)
                continue
            print(f'round {i} {name}: {time.time() - started:.0f}s', flush=True)
            if i:
                results.append({'round': i, 'position': position, 'variant': name, 'samples': samples})
    Path(out).write_text(json.dumps(results))


if __name__ == '__main__':
    main(*sys.argv[1:])
