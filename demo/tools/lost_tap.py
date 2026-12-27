"""Prints what the app and the page logged around the taps that opened nothing."""
import re
import sys

lines = [line for line in open(sys.argv[1], errors='replace').read().splitlines() if re.search(r'LOSTTAP|MNWUI  ', line)]
start, lost, good = 0, 0, 0
for i, line in enumerate(lines):
    if 'LOSTTAP' not in line:
        continue
    if ': begin ' in line:
        start = i
    if ': result ' in line:
        print(line[:200])
        failed = ' lost ' in line
        if (failed and lost < 6) or (not failed and good < 1):
            lost, good = lost + failed, good + (not failed)
            print('\n'.join('    ' + part[:300] for part in lines[start:i]))
    if ': total ' in line:
        print(line)
