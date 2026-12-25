#!/usr/bin/env python3
"""Summarize a Phase 0 scenario run as Markdown.

usage: summarize.py metrics.csv [host-memory.csv] [--title TITLE]
metrics.csv comes from the iOS or Android PoC (Metrics export); host-memory.csv is
"at_ms,pid,kb" rows for the WebView content processes: WebContent RSS sampled on the
simulator host (iOS), or renderer PSS from dumpsys meminfo (Android).
"""
import argparse
import csv
import sys
from collections import defaultdict


def pct(values, p):
    if not values:
        return float('nan')
    v = sorted(values)
    k = (len(v) - 1) * p / 100
    lo, hi = int(k), min(int(k) + 1, len(v) - 1)
    return v[lo] + (v[hi] - v[lo]) * (k - lo)


def stats(values):
    return f"{pct(values, 50):.0f} / {pct(values, 75):.0f} / {pct(values, 95):.0f} (n={len(values)})"


def num(row, key):
    try:
        return float(row.get(key) or 'nan')
    except ValueError:
        return float('nan')


def main(metrics_path, host_path=None, title="Phase 0 simulator run"):
    rows = list(csv.DictReader(open(metrics_path)))
    out = [f"# {title}", "", "値はミリ秒、P50 / P75 / P95。シミュレータとエミュレータの値は実機の参考にとどまる。", ""]

    phase, case = None, None
    q2, q4_restore, q1 = [], [], []
    q3 = defaultdict(lambda: {"tap": [], "ready": 0, "hit": 0, "n": 0})
    for r in rows:
        name = r["name"]
        if name == "phase":
            phase = r.get("phase")
        elif name == "q2.warm":
            q2.append(num(r, "ms"))
        elif name == "q3.case":
            case = (r.get("capacity"), r.get("delay"))
        elif name == "push" and phase == "q3" and case:
            c = q3[case]
            c["tap"].append(num(r, "tapToPush"))
            c["n"] += 1
            c["ready"] += r.get("via") == "ready"
            c["hit"] += r.get("spareHit") == "true"
        elif name == "screen.restore" and phase == "q4":
            q4_restore.append(num(r, "ms"))
        elif name == "q1.sample":
            q1.append((float(r["at"]), int(num(r, "count")), num(r, "footprintMB")))

    out += ["## Q2 予備のウォームアップ(生成→runtime.ready)", "", stats(q2), ""]
    out += ["## Q3 タップ→push開始", "", "| 予備 | delay | タップ→push | ready到達率 | 予備ヒット率 |", "|---|---|---|---|---|"]
    for (cap, delay), c in sorted(q3.items(), key=lambda kv: (-int(kv[0][0]), int(kv[0][1]))):
        n = max(c["n"], 1)
        out.append(f"| {'あり' if cap == '1' else 'なし'} | {delay}ms | {stats(c['tap'])} | {c['ready'] / n:.0%} | {c['hit'] / n:.0%} |")
    out += ["", "## Q4 休眠からの復元(1つ下に上がってから)", "", stats(q4_restore), ""]

    out += ["## Q1 WebView枚数とメモリ", ""]
    host = defaultdict(lambda: defaultdict(int))
    if host_path:
        for r in csv.reader(open(host_path)):
            if len(r) == 3 and r[0].isdigit():
                host[int(r[0])][r[1]] = int(r[2])
    out += ["| 枚数 | アプリ MB | WebViewプロセス合計 MB | WebViewプロセス数 |", "|---|---|---|---|"]
    for at, count, app_mb in q1:
        near = min(host, key=lambda t: abs(t - at)) if host else None
        procs = host[near] if near is not None and abs(near - at) < 3000 else {}
        total = sum(procs.values()) / 1024 if procs else float('nan')
        out.append(f"| {count} | {app_mb:.1f} | {total:.0f} | {len(procs) if procs else '-'} |")
    print("\n".join(out))

    # A run where screens never render still "finishes"; make CI notice.
    names = [r["name"] for r in rows]
    problems = []
    if "screen.ready.web" not in names:
        problems.append("no screen ever reported ready")
    if "screen.restore.failed" in names:
        problems.append(f"{names.count('screen.restore.failed')} restores failed")
    return problems


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('metrics')
    parser.add_argument('host', nargs='?')
    parser.add_argument('--title', default='Phase 0 simulator run')
    parser.add_argument('--check', action='store_true', help='exit 1 when screens failed to render')
    args = parser.parse_args()
    problems = main(args.metrics, args.host, args.title)
    if args.check and problems:
        sys.exit('scenario check failed: ' + '; '.join(problems))
