"""Fetch the pinned hook-engine sources (engine/sources.json) into .build/engine-src.

Each source is the GitHub tarball of an exact commit. The first fetch records its SHA-256 with
--record; later fetches must match it. Nothing prebuilt is downloaded.
"""
import argparse,hashlib,io,json,shutil,tarfile,urllib.request
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--record',action='store_true',help='write missing SHA-256 values to engine/sources.json')
a=p.parse_args()
root=Path(__file__).resolve().parents[1];spec_file=root/'engine/sources.json';spec=json.loads(spec_file.read_text(encoding='utf-8'))
out=(root/'.build/engine-src').resolve();assert out.parent==(root/'.build').resolve()
if out.exists():shutil.rmtree(out)
out.mkdir(parents=True)
changed=False
for name,s in spec.items():
    if name.startswith('_'):continue
    url=f"https://codeload.github.com/{s['repo']}/tar.gz/{s['commit']}"
    data=urllib.request.urlopen(url,timeout=120).read()
    digest=hashlib.sha256(data).hexdigest()
    if s.get('sha256'):
        if s['sha256']!=digest:raise SystemExit(f'{name}: SHA-256 mismatch {digest}')
    elif a.record:s['sha256']=digest;changed=True
    else:raise SystemExit(f'{name}: no recorded SHA-256; run with --record after reviewing the commit')
    target=(out/(s.get('into') or name)).resolve();assert str(target).startswith(str(out))
    if target.exists():shutil.rmtree(target)
    target.mkdir(parents=True)
    with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as t:
        for m in t.getmembers():
            parts=Path(m.name).parts[1:]
            if not parts or m.issym() or m.islnk() or '..' in parts:continue
            dest=target.joinpath(*parts)
            if m.isdir():dest.mkdir(parents=True,exist_ok=True)
            elif m.isfile():dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(t.extractfile(m).read())
    print(name,s['commit'][:7],digest[:12])
if changed:spec_file.write_text(json.dumps(spec,indent=2)+'\n',encoding='utf-8',newline='\n')
print(out)
