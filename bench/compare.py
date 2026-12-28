#!/usr/bin/env python3
"""Compare variants against the first one: compare.py <base name> <sizes dir|-> <shard.json>...

Each launch is reduced to the median of its samples, then variant and base are paired within
the same round of the same runner. The effect is the Hodges-Lehmann estimate over those pairs
with its distribution-free 95% interval, so one slow launch cannot move the verdict.
"""
import json
import math
import sys
from collections import defaultdict
from pathlib import Path
from statistics import mean, median

MIN_EFFECT = 0.01


def higher_is_better(name):
    return name == 'scroll.fps' or name.endswith('Rate') and name != 'warm.paintedRate' and not name.lower().endswith('blankrate')


def absolute(name):
    """Rates and near-zero values have no meaningful ratio; they are compared as differences."""
    return name.endswith(('Rate', '.lateFrameMs', '.processes', '.missed', 'Percent'))


def reduce(name, values):
    return mean(values) if absolute(name) else median(values)


def hodges_lehmann(d):
    """Estimate and 95% interval (inverted Wilcoxon signed-rank test, normal approximation)."""
    n = len(d)
    walsh = sorted((d[i] + d[j]) / 2 for i in range(n) for j in range(i, n))
    m = len(walsh)
    k = int(m / 2 - 1.96 * math.sqrt(n * (n + 1) * (2 * n + 1) / 24))
    if k < 1:
        return median(walsh), -math.inf, math.inf
    return median(walsh), walsh[k - 1], walsh[m - k]


def verdict(name, est, lo, hi):
    if lo <= 0 <= hi:
        return '差なし'
    better = (est > 0) == higher_is_better(name)
    small = not absolute(name) and abs(est) < MIN_EFFECT
    return ('改善' if better else '悪化') + ('(1%未満)' if small else '')


def main(base, sizes, *shards):
    runs = defaultdict(dict)
    variants = []
    for shard in shards:
        for r in json.loads(Path(shard).read_text()):
            if r['variant'] not in variants:
                variants.append(r['variant'])
            for metric, values in r['samples'].items():
                if values:
                    runs[metric].setdefault((shard, r['round']), {})[r['variant']] = reduce(metric, values)
    others = sorted(v for v in variants if v != base)
    if sizes != '-':
        table = {p.stem: json.loads(p.read_text()) for p in sorted(Path(sizes).glob('*.json'))}
        keys = list(table.get(base, {}))
        print('## サイズ(バイト)\n\n| | ' + ' | '.join(keys) + ' |\n|---' * 1 + '|---' * len(keys) + '|')
        for name, row in table.items():
            print(f'| {name} | ' + ' | '.join(f'{row[k]:,}' for k in keys) + ' |')
        print()
    for other in others:
        print(f'## {other} と {base} の比較\n')
        print(f'| 項目 | {base} | {other} | 差 | 95%区間 | 検出限界 | 判定 | 組 |\n|---|---|---|---|---|---|---|---|')
        for metric in sorted(runs):
            pairs = [(p[base], p[other]) for p in runs[metric].values() if base in p and other in p]
            is_absolute = absolute(metric)
            if not is_absolute:
                pairs = [p for p in pairs if min(p) > 0]
            if len(pairs) < 3:
                continue
            est, lo, hi = hodges_lehmann([b - a if is_absolute else math.log(b / a) for a, b in pairs])
            if not is_absolute:
                est, lo, hi = (math.expm1(x) if math.isfinite(x) else x for x in (est, lo, hi))
            fmt = (lambda x: f'{x:+.2f}') if is_absolute else (lambda x: f'{x:+.1%}')
            limit = (hi - lo) / 2
            print(f'| {metric} | {median(a for a, _ in pairs):.2f} | {median(b for _, b in pairs):.2f} | {fmt(est)} '
                  f'| {fmt(lo)} 〜 {fmt(hi)} | ±{fmt(limit)[1:]} | {verdict(metric, est, lo, hi)} | {len(pairs)} |')
        print()


if __name__ == '__main__':
    main(*sys.argv[1:])
