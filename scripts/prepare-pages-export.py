#!/usr/bin/env python3
"""Relocate Expo assets that Wrangler excludes as node_modules content.

Changes generated output only. Run after expo export, before pages deploy.
"""
import argparse
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('directory')
args = parser.parse_args()
root = Path(args.directory).resolve()
if not (root / 'index.html').is_file():
    parser.error('directory must contain an exported index.html')
source = root / 'assets' / 'node_modules'
target = root / 'assets' / 'vendor'
if source.exists():
    if target.exists():
        parser.error('both asset directories exist; use a fresh Expo export')
    source.rename(target)
count = 0
for path in root.rglob('*'):
    if path.is_file() and path.suffix in {'.js', '.css', '.html', '.json', '.map'}:
        text = path.read_text()
        updated = text.replace('assets/node_modules/', 'assets/vendor/')
        if updated != text:
            path.write_text(updated)
            count += 1
print(f'Pages asset references prepared: {count} files updated')
