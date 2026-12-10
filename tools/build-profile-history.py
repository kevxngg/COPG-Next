#!/usr/bin/env python3
"""Rebuild module/profile-history.json from the git history of module/COPG.json.

Phones only ever add new content on their own. This file lets the WebUI also
offer two changes, always with the user's confirmation:

  * updates: a device profile that was corrected in the repo. Every earlier
    published version of it is listed; a phone whose profile is exactly one of
    those versions (so the user never edited it) is offered the new one.
  * retired: a device profile removed from the repo. A phone whose profile is
    exactly one of its published versions, with no apps assigned to it, is
    offered its removal.

Usage:
  python tools/build-profile-history.py                  # refresh versions
  python tools/build-profile-history.py --retire PACKAGES_FOO_DEVICE
  python tools/build-profile-history.py --unretire PACKAGES_FOO_DEVICE

Retire a profile only after deleting it (and its PACKAGES_ group) from
module/COPG.json. Run it again after every profile change, then commit both files.
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = 'module/COPG.json'
HISTORY = ROOT / 'module' / 'profile-history.json'
KEY = re.compile(r'^PACKAGES_[A-Z0-9_().-]{1,60}_DEVICE$')
SKIP = {'PACKAGES_THISDEVICE_DEVICE'}


def git(*args):
    return subprocess.run(['git', *args], cwd=ROOT, check=True, capture_output=True,
                          text=True, encoding='utf-8').stdout


def canon(obj):
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(',', ':'))


def devices(cfg):
    return {k: v for k, v in cfg.items() if KEY.match(k) and k not in SKIP and isinstance(v, dict)}


def published_versions():
    """{key: [distinct versions, oldest first]} across every commit of COPG.json."""
    seen = {}
    for sha in reversed(git('log', '--format=%H', '--', CONFIG).split()):
        try:
            cfg = json.loads(git('show', f'{sha}:{CONFIG}'))
        except (subprocess.CalledProcessError, json.JSONDecodeError):
            continue
        for key, prof in devices(cfg).items():
            versions = seen.setdefault(key, {})
            versions.setdefault(canon(prof), prof)
    return {k: list(v.values()) for k, v in seen.items()}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--retire', action='append', default=[], metavar='KEY')
    ap.add_argument('--unretire', action='append', default=[], metavar='KEY')
    args = ap.parse_args()

    current = devices(json.loads((ROOT / CONFIG).read_text(encoding='utf-8')))
    old = json.loads(HISTORY.read_text(encoding='utf-8')) if HISTORY.exists() else {}
    retired = (set((old.get('retired') or {}).keys()) | set(args.retire)) - set(args.unretire)
    history = published_versions()

    for key in sorted(retired):
        if not KEY.match(key) or key in SKIP:
            sys.exit(f'not a device profile key: {key}')
        if key in current:
            sys.exit(f'{key} is still in {CONFIG}; delete it there first')
        if key not in history:
            sys.exit(f'{key} was never published in {CONFIG}')

    updates = {}
    for key, prof in sorted(current.items()):
        prev = [v for v in history.get(key, []) if canon(v) != canon(prof)]
        if prev:
            updates[key] = prev
    out = {
        'updates': updates,
        'retired': {k: {'versions': history[k]} for k in sorted(retired)},
    }
    HISTORY.write_text(json.dumps(out, indent=2, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')
    print(f'{len(updates)} corrected, {len(retired)} retired -> {HISTORY.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
