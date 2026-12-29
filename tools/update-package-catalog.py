"""Generate inert package recommendations from a pinned upstream config snapshot."""
import argparse,json,hashlib
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--config',required=True,type=Path);p.add_argument('--names',required=True,type=Path)
p.add_argument('--output',default='webroot/data/package-presets.json',type=Path)
p.add_argument('--extras',default=Path(__file__).with_name('extra-packages.json'),type=Path,help='games added by COPG Next')
p.add_argument('--revision',required=True);p.add_argument('--release',required=True)
a=p.parse_args();config=json.loads(a.config.read_text(encoding='utf-8'));names=json.loads(a.names.read_text(encoding='utf-8'))
rows={}
for key,items in config.items():
 if not key.startswith('PACKAGES_') or not isinstance(items,list):continue
 for raw in items:
  package,*tags=raw.split(':')
  if package not in rows:rows[package]={'package':package,'name':names.get(package,package),'deviceKey':key,'suggestedTags':tags}
for game in json.loads(a.extras.read_text(encoding='utf-8'))['packages']:
 if game['package'] not in rows:rows[game['package']]={**game,'deviceKey':None,'suggestedTags':[]}
data={'schemaVersion':1,'source':{'repository':'AlirezaParsi/COPG','revision':a.revision,'release':a.release,'configSha256':hashlib.sha256(a.config.read_bytes()).hexdigest()},'packages':list(rows.values())}
a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')
print(json.dumps({'presets':len(rows),'bytes':a.output.stat().st_size,'release':a.release}))
