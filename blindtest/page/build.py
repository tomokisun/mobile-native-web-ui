#!/usr/bin/env python3
"""Puts captures next to the page: build.py <out dir> [--ios <captures>] [--android <captures>]"""
import argparse
import hashlib
import json
import shutil
from pathlib import Path

from PIL import Image

SHOTS = {
    "ios": ["items", "item", "settings", "scrolled"],
    "android": ["items", "item", "settings", "press-row", "press-button"],
}

parser = argparse.ArgumentParser()
parser.add_argument("out", type=Path)
for name in SHOTS:
    parser.add_argument(f"--{name}", type=Path)
args = parser.parse_args()

args.out.mkdir(parents=True, exist_ok=True)
pairs = []
for name, shots in SHOTS.items():
    if not (captures := getattr(args, name)):
        continue
    for shot in [f"{look}-{shot}" for look in ("light", "dark") for shot in shots]:
        pair = {"os": "iOS" if name == "ios" else "Android"}
        for side in ("native", "sdk"):
            source = captures / f"{shot}-{side}.webp"
            # The name must not give the answer away.
            target = args.out / f"{hashlib.sha256(f'{name}-{shot}-{side}'.encode()).hexdigest()[:12]}.webp"
            Image.open(source).save(target, quality=95, method=6)
            pair[side] = target.name
        pairs.append(pair)
(args.out / "pairs.json").write_text(json.dumps(pairs, indent=1))
shutil.copy(Path(__file__).with_name("index.html"), args.out)
