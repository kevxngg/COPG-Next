"""Package the open COPG Next ARM64 engine and WebUI without active app targets."""
import argparse,hashlib,json,re,stat,subprocess,tempfile,zipfile
from pathlib import Path

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--native-dir',required=True,type=Path)
p.add_argument('--runtime-dex',required=True,type=Path)
p.add_argument('--strip-tool',required=True,type=Path)
p.add_argument('--output',required=True,type=Path)
p.add_argument('--engine-dir',type=Path,help='liblsplant.so + libcopghook.so from tools/build-engine.py (optional)')
p.add_argument('--version',default='0.3.0-test1');p.add_argument('--version-code',default=6,type=int)
a=p.parse_args();root=Path(__file__).resolve().parents[1]
if not re.fullmatch(r'[0-9A-Za-z._-]{1,50}',a.version) or a.version_code<1:raise ValueError('Invalid version')
files={}
for folder in ['module','webroot']:
 for f in (root/folder).rglob('*'):
  if f.is_file():files[f.relative_to(root/folder).as_posix() if folder=='module' else f.relative_to(root).as_posix()]=f.read_bytes()
if any(n.startswith('webroot/device-cache/') for n in files):raise ValueError('Do not publish a phone cache')
config=json.loads(files['COPG.json'])
if any(v for k,v in config.items() if k.startswith('PACKAGES_') and isinstance(v,list)) or config.get('app_environment') or any(config.get('cpu_spoof',{}).get(k) for k in ['blacklist','cpu_only_packages']):raise ValueError('Package defaults must have zero active targets')
scratch=root/'.build';scratch.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=scratch,prefix='package-') as temp:
 stage=Path(temp).resolve();assert stage.parent==scratch.resolve()
 for target,source in [('zygisk/arm64-v8a.so','libspoof.so'),('controller_arm64','controller_arm64')]:
  f=stage/Path(target).name;f.write_bytes((a.native_dir/source).read_bytes())
  subprocess.run([str(a.strip_tool),'--strip-unneeded',str(f)],check=True)
  files[target]=f.read_bytes()
files['runtime/classes.dex']=a.runtime_dex.read_bytes()
if a.engine_dir:
 # Hook engine, loaded only by apps with an engine feature. LGPL notice and source pointers ship with it.
 for name in ['liblsplant.so','libcopghook.so']:
  body=(a.engine_dir/name).read_bytes()
  if body[:4]!=b'ELF':raise ValueError(name+' is not an ELF library')
  files['engine/'+name]=body
 for f in (root/'engine').rglob('*'):
  if f.is_file() and (f.name in ['NOTICE.md','sources.json'] or 'licenses' in f.parts):files[f.relative_to(root).as_posix()]=f.read_bytes()
for f in (root/'runtime').rglob('*'):
 if f.is_file() and (f.name=='NOTICE.md' or 'third_party' in f.parts):files[f.relative_to(root).as_posix()]=f.read_bytes()
for name in ['LICENSE','NOTICE.txt']:files[name]=(root/name).read_bytes()
files['module.prop']=f'''id=COPG
name=COPG Next (prueba ARM64)
version={a.version}
versionCode={a.version_code}
author=AlirezaParsi, kevxngg (COPG Next)
description=Catalogo sin activar; Build, CPU, Android ID exacto, SIM, ubicacion y region por app. Android12+ para entorno.
support=https://github.com/kevxngg/COPG-Next/issues
updateJson=https://raw.githubusercontent.com/kevxngg/COPG-Next/JSON/update.json
minMagisk=20.4
banner=banner.png
'''.encode()
files['PRUEBA.txt']=('COPG Next '+a.version+' ARM64. La configuracion incluida tiene cero objetivos; una actualizacion conserva tus selecciones.\nEntorno SIM/ubicacion/region requiere Android12+.\nNo incluye el motor cerrado ni desbloquea PRO del original.\nConserva configuracion al actualizar. Respaldar antes de cambiar de modulo.\n').encode()
for name,body in list(files.items()):
 if name.endswith(('.sh','.prop')) or Path(name).name in ['update-binary','updater-script']:files[name]=body.replace(b'\r\n',b'\n')
revision=subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True).strip()
dirty=bool(subprocess.check_output(['git','-C',str(root),'status','--porcelain'],text=True).strip())
manifest={'hook_engine':bool(a.engine_dir),'version':a.version,'source_revision':revision,'source_dirty':dirty,'abi':'arm64-v8a','android_min_api':29,'environment_min_api':31,'default_targets':0,'files':{n:hashlib.sha256(b).hexdigest() for n,b in sorted(files.items())}}
files['BUILD-MANIFEST.json']=(json.dumps(manifest,indent=2)+'\n').encode()
a.output.parent.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(a.output,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for name,body in sorted(files.items()):
  mode=0o755 if name.endswith('.sh') or name.startswith('zygisk/') or Path(name).name in ['controller_arm64','update-binary'] else 0o644
  item=zipfile.ZipInfo(name);item.create_system=3;item.external_attr=(stat.S_IFREG|mode)<<16;item.compress_type=zipfile.ZIP_DEFLATED;z.writestr(item,body)
with zipfile.ZipFile(a.output) as z:assert z.testzip() is None
print(json.dumps({'output':str(a.output),'bytes':a.output.stat().st_size,'sha256':hashlib.sha256(a.output.read_bytes()).hexdigest(),'source_revision':revision,'source_dirty':dirty,'default_targets':0}))
