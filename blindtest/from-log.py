#!/usr/bin/env python3
"""Extracts the captures from a job log: gh api repos/<repo>/actions/jobs/<id>/logs | from-log.py <folder>"""
import base64
import io
import sys
import tarfile

lines = (line.split(" ", 1)[-1].strip() for line in sys.stdin)
data, inside = [], False
for line in lines:
    if line == "CAPTURES END":
        inside = False
    if inside:
        data.append(line)
    if line == "CAPTURES BEGIN":
        inside = True
with tarfile.open(fileobj=io.BytesIO(base64.b64decode("".join(data)))) as tar:
    tar.extractall(sys.argv[1], filter="data")
