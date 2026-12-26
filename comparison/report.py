#!/usr/bin/env python3
"""Puts the apps side by side: report.py <sizes.json> <shard.json>...

Each run of an app is reduced to the median of its samples. The first table has the median of
those. The others compare each app with the SDK in the same round of the same machine: positive
means the app's number is larger. The last line is the same data as JSON.
"""
import json
import math
import sys
from collections import defaultdict
from pathlib import Path
from statistics import median

sys.path.insert(0, str(Path(__file__).parent.parent / 'bench'))
from compare import hodges_lehmann  # noqa: E402

BASE = 'sdk'
APPS = ['sdk', 'compose', 'react-native', 'ionic']


def main(sizes, *shards):
    runs = defaultdict(lambda: defaultdict(dict))
    missed = dict.fromkeys(APPS, 0)
    count = dict.fromkeys(APPS, 0)
    for shard in shards:
        for run in json.loads(Path(shard).read_text()):
            count[run['app']] += 1
            missed[run['app']] += len(run['samples'].pop('missedTaps', []))
            for metric, values in run['samples'].items():
                runs[metric][run['app']][shard, run['round']] = median(values)

    summary = {}
    print('| 項目 | ' + ' | '.join(APPS) + ' |\n|---' + '|---' * len(APPS) + '|')
    for metric in sorted(runs):
        summary[metric] = {app: {'median': round(median(runs[metric][app].values()), 2)} for app in APPS if runs[metric][app]}
        print(f'| {metric} | ' + ' | '.join(str(summary[metric].get(app, {}).get('median', '')) for app in APPS) + ' |')
    print('| 起動した回数 | ' + ' | '.join(str(count[app]) for app in APPS) + ' |')
    print('| 無視されたタップ | ' + ' | '.join(str(missed[app]) for app in APPS) + ' |')

    print('\n| 項目 | ' + ' | '.join(f'{app} − {BASE} [95%区間]' for app in APPS[1:]) + ' |\n|---' + '|---' * (len(APPS) - 1) + '|')
    for metric in sorted(runs):
        cells = []
        for app in APPS[1:]:
            ours, theirs = runs[metric][BASE], runs[metric][app]
            differences = [theirs[key] - ours[key] for key in theirs if key in ours]
            if len(differences) < 3:
                cells.append('')
                continue
            estimate, low, high = hodges_lehmann(differences)
            summary[metric][app].update(difference=round(estimate, 2), low=round(low, 2) if math.isfinite(low) else None, high=round(high, 2) if math.isfinite(high) else None)
            cells.append(f'{estimate:+.1f} [{low:+.1f}, {high:+.1f}]')
        print(f'| {metric} | ' + ' | '.join(cells) + ' |')

    size = json.loads(Path(sizes).read_text())
    print('\n| 大きさ(バイト) | ' + ' | '.join(APPS) + ' |\n|---' + '|---' * len(APPS) + '|')
    for key in size[BASE]:
        print(f'| {key} | ' + ' | '.join(f'{size[app][key]:,}' for app in APPS) + ' |')
    print('\nJSON ' + json.dumps({'metrics': summary, 'sizes': size, 'runs': count, 'missed': missed}))


if __name__ == '__main__':
    main(*sys.argv[1:])
