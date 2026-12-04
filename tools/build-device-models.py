"""Build lazy model-name shards from Google's downloaded public device CSV."""
import argparse, csv, hashlib, json, re, unicodedata
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--source', required=True, type=Path)
parser.add_argument('--output', default='webroot/data/device-models', type=Path)
parser.add_argument('--snapshot-date', required=True)
args = parser.parse_args()

def bucket(model):
    folded = unicodedata.normalize('NFD', model.lower())
    folded = re.sub('[^a-z0-9]', '', folded)
    value = 2166136261
    for char in folded:
        value = ((value ^ ord(char)) * 16777619) & 0xffffffff
    return value % 64

rows = csv.reader(args.source.read_text(encoding='utf-16').splitlines())
next(rows)  # Retail Branding, Marketing Name, Device, Model
groups = [[] for _ in range(64)]
for row in sorted({tuple(row) for row in rows if len(row) == 4 and row[1] and row[3]}):
    groups[bucket(row[3])].append(row)
args.output.mkdir(parents=True, exist_ok=True)
for number, group in enumerate(groups):
    (args.output / f'{number}.json').write_text(
        json.dumps(group, ensure_ascii=False, separators=(',', ':')) + '\n',
        encoding='utf-8', newline='\n')
digest = hashlib.sha256(args.source.read_bytes()).hexdigest()
(args.output / 'NOTICE.md').write_text(
    '# Device model names\n\nBrand, marketing name, device and model facts extracted '
    f'from Google Play public supported devices CSV, retrieved {args.snapshot_date}. '
    'Source: https://storage.googleapis.com/play_public/supported_devices.csv . '
    'No IDs or telemetry. Reduced and split into64 small model-hash shards for COPG Next; '
    f'only one shard loaded for the current phone. Source SHA256: {digest}\n',
    encoding='utf-8', newline='\n')
print(json.dumps({'rows': sum(map(len, groups)), 'shards': 64, 'source_sha256': digest}))
