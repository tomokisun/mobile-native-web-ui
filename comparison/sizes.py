#!/usr/bin/env python3
"""What a phone with a 64-bit ARM chip downloads and stores: sizes.py <apks dir>

Play sends each phone only the native code for its own chip, so the other chips are left out.
"""
import json
import sys
import zipfile
import zlib
from pathlib import Path


def size(apk):
    entries = [e for e in zipfile.ZipFile(apk).infolist() if not e.filename.startswith('lib/') or e.filename.startswith('lib/arm64-v8a/')]
    kinds = {'native': 'lib/', 'web': 'assets/'}
    total = lambda chosen, field: sum(getattr(e, field) for e in chosen)
    # Libraries are stored uncompressed in an APK; deflate shows what a download needs.
    archive = zipfile.ZipFile(apk)
    download = sum(len(zlib.compress(archive.read(e), 6)) for e in entries)
    return {
        'download': download,
        'installed': total(entries, 'file_size'),
        'dex': total([e for e in entries if e.filename.endswith('.dex')], 'file_size'),
        **{kind: total([e for e in entries if e.filename.startswith(prefix)], 'file_size') for kind, prefix in kinds.items()},
    }


apps = {apk.stem: size(apk) for apk in sorted(Path(sys.argv[1]).glob('*.apk')) if apk.stem != 'driver'}
print(json.dumps(apps))
