#!/usr/bin/env python3
"""Launches, or uses, every variant in turn on the connected emulator: run.py <apks dir> <experiment.json> <out.json>

Round 0 only warms caches. The traces come last, because recording one takes time itself.
"""
import json
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[2] / 'comparison'))
import run as comparison  # noqa: E402

TRACE = """
buffers { size_kb: 131072 fill_policy: DISCARD }
data_sources { config { name: "linux.process_stats" process_stats_config { scan_all_processes_on_start: true } } }
data_sources { config { name: "linux.ftrace" ftrace_config {
  ftrace_events: "sched/sched_switch" ftrace_events: "sched/sched_waking" ftrace_events: "sched/sched_process_exit"
  ftrace_events: "task/task_newtask" ftrace_events: "task/task_rename"
  atrace_categories: "am" atrace_categories: "wm" atrace_categories: "view" atrace_categories: "gfx"
  atrace_categories: "webview" atrace_categories: "dalvik" atrace_categories: "res" atrace_categories: "binder_driver"
  atrace_apps: "*"
} } }
duration_ms: 20000
"""
ON_DEVICE = '/data/misc/perfetto-traces/launch'


def record(name, out):
    recorder = subprocess.Popen(['adb', 'shell', f'perfetto --txt -c - -o {ON_DEVICE}'], stdin=subprocess.PIPE, text=True)
    recorder.stdin.write(TRACE)
    recorder.stdin.close()
    time.sleep(2)
    comparison.drive(name, 'launch')
    recorder.wait(timeout=60)
    comparison.adb('pull', ON_DEVICE, out)


def main(apks, experiment, out):
    plan = json.loads(Path(experiment).read_text())
    names = [v['name'] for v in plan['variants']]
    mode = plan.get('mode', 'launch')
    comparison.APPS = {name: f'dev.mnwui.compare.{name}/dev.mnwui.compare.sdk.MainActivity' for name in names}
    comparison.prepare(apks)
    results = []
    for i in range(plan['rounds'] + 1):
        for position, name in enumerate(comparison.order(names, i)):
            samples = comparison.drive(name, mode)
            if i and samples:
                samples.pop('blankFrame', None)
                results.append({'round': i, 'position': position, 'variant': name, 'samples': samples})
                Path(out).write_text(json.dumps(results))
        print(f'round {i}', flush=True)
    if not results:
        sys.exit('nothing was measured')
    for i in range(plan.get('traces', 0)):
        for name in names:
            record(name, f'{apks}/{name}-{i}.pftrace')


if __name__ == '__main__':
    main(*sys.argv[1:])
