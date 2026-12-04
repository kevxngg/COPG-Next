"""Generate bounded local UI catalogs from downloaded, pinned source snapshots."""
import json,zipfile,unicodedata,collections,hashlib,shutil,argparse
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--source',required=True);ap.add_argument('--output',default='webroot/data/places');a=ap.parse_args();b=Path(a.source);out=Path(a.output);(out/'cities').mkdir(parents=True,exist_ok=True)
def dump(path,value):path.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8',newline='\n')
def fold(s):return ''.join(c for c in unicodedata.normalize('NFD',s.lower()) if not unicodedata.combining(c))
admin={f[0]:f[1] for f in (line.split('\t') for line in (b/'admin1CodesASCII.txt').read_text(encoding='utf-8').splitlines())}
city=collections.defaultdict(list);capital={};tz=collections.defaultdict(list)
for l in (b/'timeZones.txt').read_text().splitlines()[1:]:
 f=l.split('\t');tz[f[0]].append(f[1])
with zipfile.ZipFile(b/'cities500.zip') as z:
 for l in z.read('cities500.txt').decode().splitlines():
  f=l.split('\t');cc=f[8]
  row={'id':f[0],'name':f[1],'area':admin.get(cc+'.'+f[10],f[10]),'latitude':float(f[4]),'longitude':float(f[5]),'timezone':f[17],'population':int(f[14] or 0)}
  city[cc].append(row)
  if f[7]=='PPLC':capital[cc]=row
countries=[]
for l in (b/'countryInfo.txt').read_text(encoding='utf-8').splitlines():
 if not l or l.startswith('#'):continue
 f=l.split('\t');cc=f[0]
 if not len(cc)==2 or cc in ('AN','CS'):continue
 rows=sorted(city[cc],key=lambda r:-r['population']);center=capital.get(cc) or (rows[0] if rows else None)
 languages=[]
 for lang in f[15].split(','):
  if not lang:continue
  tag=lang if '-' in lang else lang+'-'+cc
  if tag not in languages:languages.append(tag)
 countries.append({'code':cc,'name':f[4],'languages':languages or ['en-'+cc],'timezone':center['timezone'] if center else (tz[cc][0] if tz[cc] else 'Etc/UTC'),'zones':sorted(set(tz[cc] or ['Etc/UTC'])),'center':[center['latitude'],center['longitude']] if center else [0,0]})
 dump(out/'cities'/f'{cc}.json',[{k:v for k,v in r.items() if k!='population'} for r in rows])
dump(out/'countries.json',countries)
operators=collections.defaultdict(list);seen=set()
for r in json.loads((b/'mcc.json').read_bytes()):
 cc=r['iso'].upper();plmn=r['mcc']+r['mnc'];label=r.get('network','').strip();name=' '.join(label.replace('\\',' ').replace(',',' ').split())
 if not len(cc)==2 or not plmn.isdigit() or len(plmn) not in (5,6) or not name or (cc,plmn,name) in seen:continue
 while len(name.encode())>24:name=name[:-1]
 seen.add((cc,plmn,name));operators[cc].append({'operator':plmn,'name':name,'label':label,'country':cc.lower()})
for records in operators.values():records.sort(key=lambda r:(r['label'].casefold(),r['operator']))
dump(out/'operators.json',operators)
manifest={'generated':'2026-12-04','country_count':len(countries),'city_count':sum(len(city[c['code']]) for c in countries),'operator_count':sum(map(len,operators.values())),'operator_countries':len(operators),'source_sha256':{n:hashlib.sha256((b/n).read_bytes()).hexdigest() for n in ['countryInfo.txt','cities500.zip','timeZones.txt','admin1CodesASCII.txt','mcc.json']},'mcc_commit':json.loads((b/'mcc-head.json').read_bytes())['sha']};dump(out/'manifest.json',manifest)
(out/'NOTICE.md').write_text('''# Place and operator catalog credits\n\nGeoNames cities500, countryInfo and timeZones, retrieved 2026-12-04 from https://download.geonames.org/export/dump/ . CC BY 4.0: https://creativecommons.org/licenses/by/4.0/ . Data extracted, reduced and grouped by country for COPG Next. Cities500 covers towns with population >500 and capitals; it is not every named locality.\n\nMCC/MNC table by Mustafa Al-Bassam and contributors, https://github.com/musalbas/mcc-mnc-table , commit 45b06a15ee614ba3d71ddf2b45717225894d0dd8 (MIT, attached). Reduced to country, PLMN and operator names; some display names shortened to fit the runtime. Historical and MVNO records may occur; this is a profile catalog, not a live service availability register.\n''',encoding='utf-8')
shutil.copy2(b/'mcc-LICENSE',out/'MCC-LICENSE.txt')
vendor=out.parent.parent/'vendor'/'leaflet';vendor.mkdir(parents=True,exist_ok=True)
for n in ['leaflet.js','leaflet.css']:shutil.copy2(b/n,vendor/n)
shutil.copy2(b/'leaflet-LICENSE',vendor/'LICENSE.txt');print(manifest)
