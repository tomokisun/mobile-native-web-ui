#!/usr/bin/env python3
"""Prints a folder of captures as base64 for the job log: to-log.py <folder>.

Artifacts cannot be downloaded everywhere, the log can. `from-log.py` turns it back into files.
"""
import base64
import io
import sys
import tarfile
from pathlib import Path

from PIL import Image

folder = Path(sys.argv[1])
buffer = io.BytesIO()
with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
    for path in sorted(folder.iterdir()):
        if path.suffix == ".png":
            webp = path.with_suffix(".webp")
            Image.open(path).convert("RGB").save(webp, lossless=True)
            path = webp
        tar.add(path, path.name)
text = base64.b64encode(buffer.getvalue()).decode()
print("CAPTURES BEGIN")
for start in range(0, len(text), 8000):
    print(text[start:start + 8000])
print("CAPTURES END")
