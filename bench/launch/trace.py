#!/usr/bin/env python3
"""Prints where the time of a launch goes: trace.py <file.pftrace>..."""
import sys

from perfetto.trace_processor import TraceProcessor

BUCKET = 100


def rows(tp, sql):
    return list(tp.query(sql))


def report(path):
    tp = TraceProcessor(trace=path)
    marks = {r.name: r.ts for r in rows(tp, "select name, ts from slice where name in ('launch.asked', 'launch.shown')")}
    start, end = marks['launch.asked'], marks['launch.shown']
    window = f'(max(0, min(ts + dur, {end}) - max(ts, {start})))'
    print(f'\n## {path}: {(end - start) / 1e6:.0f} ms until shown\n')

    print('CPU ms by thread')
    for r in rows(tp, f"""select process.name as process, thread.name as thread, sum({window}) / 1e6 as ms from sched
                          join thread using (utid) left join process using (upid) where not is_idle and ts < {end} and ts + dur > {start}
                          group by utid order by ms desc limit 30"""):
        print(f'{r.ms:8.0f}  {r.process}  {r.thread}')

    # New processes keep the name of the zygote for a while, so they are known by what they do.
    app = f"upid in (select upid from slice join thread_track on slice.track_id = thread_track.id join thread using (utid) where slice.name = 'bindApplication' and slice.ts > {start})"
    threads = rows(tp, f"""select utid, tid, thread.name as name, process.name as process, is_main_thread as main from thread left join process using (upid)
                           where ({app} and (is_main_thread or thread.name = 'RenderThread'))
                              or thread.name = 'CrRendererMain'""")
    print(f'\nBusy share per {BUCKET} ms ("#" is a tenth, "." waits for a CPU)')
    for t in threads:
        print(f'{t.process} {t.name}')
        states = rows(tp, f"select ts, dur, state from thread_state where utid = {t.utid} and dur > 0 and ts < {end} and ts + dur > {start}")
        for bucket in range(0, (end - start) // 1_000_000, BUCKET):
            a, b = start + bucket * 1_000_000, start + (bucket + BUCKET) * 1_000_000
            share = lambda wanted: sum(max(0, min(s.ts + s.dur, b) - max(s.ts, a)) for s in states if s.state in wanted) / (b - a) * 10
            print(f'{bucket:6} {"#" * round(share(("Running",)))}{"." * round(share(("R", "R+")))}')

    for t in threads:
        print(f'\nSlices of {t.process} {t.name}: start, length, name')
        for r in rows(tp, f"""select slice.ts, slice.dur, depth, slice.name from slice join thread_track on slice.track_id = thread_track.id
                              where utid = {t.utid} and slice.dur > 8e6 and depth < 7 and slice.ts < {end} and slice.ts + slice.dur > {start} order by slice.ts, depth"""):
            print(f'{(r.ts - start) / 1e6:7.0f} {r.dur / 1e6:6.0f} {"  " * r.depth}{r.name[:110]}')
    tp.close()


if __name__ == '__main__':
    for path in sys.argv[1:]:
        report(path)
