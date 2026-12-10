"""Reject partial cached releases before mixing them with a new static site."""
import hashlib
import json
from pathlib import Path
import sys


def verify(site, generation):
    api = site/'api/v2'
    atlas = site/'pocasi/data/atlas'
    pointer = json.loads((api/'manifest.json').read_text())
    manifest = json.loads((atlas/'manifest.json').read_text())
    inventory = json.loads((api/'inventory.json').read_text())
    entries = inventory['assets']
    if (pointer['generation']!=generation or manifest['version']!=generation or
        inventory['generation']!=generation or not entries or
        set(entries)!={item.name for item in atlas.iterdir() if item.name!='manifest.json'}):
        raise ValueError('Cached release has missing files or inconsistent identifiers')
    for name, metadata in entries.items():
        path=atlas/name
        if not path.is_file() or path.stat().st_size!=metadata['bytes']:
            raise ValueError(f'Cached file length mismatch: {name}')
        if hashlib.sha256(path.read_bytes()).hexdigest()!=metadata['sha256']:
            raise ValueError(f'Cached file hash mismatch: {name}')
    adaptive=pointer['adaptive']
    if sum(path.stat().st_size for path in site.rglob('*') if path.is_file())>(adaptive['budgetMiB']-20)*1024**2:
        raise ValueError('Cached deployment exceeds budget')
    print(f'Cached generation {generation} and {len(entries)} hashes verified')


if __name__=='__main__':
    verify(Path(sys.argv[1]),sys.argv[2])
