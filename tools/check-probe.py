"""Compare what a diagnostic app read with the profile it was given: check-probe.py plain.json full.json COPG.json package.
Prints one row per section: OK (reads the profile), REAL (still the phone's own value) or DIFF (something else)."""
import json,sys,re

plain,full,config,package=sys.argv[1:5]
load=lambda p:json.load(open(p,encoding='utf-8'))
P,F,C=load(plain),load(full),load(config)
key,line=next((k,x) for k,v in C.items() if isinstance(v,list) for x in v if isinstance(x,str) and x.split(':')[0]==package)
D=C.get(key+'_DEVICE',{});T={}
for t in line.split(':')[1:]:
    a,_,b=t.partition('=');T[a]=b or True
E=C.get('app_environment',{}).get(package,{})
gpus=load('module/GPU/manifest.json');G=next((g for g in gpus if g['key']==T.get('gpu')),{})
rows=[]
def get(doc,path):
    for p in path.split('/'):
        if isinstance(doc,str):
            try:doc=json.loads(doc)
            except ValueError:return None
        doc=doc.get(p) if isinstance(doc,dict) else (doc[int(p)] if isinstance(doc,list) and p.isdigit() and int(p)<len(doc) else None)
    return doc
def row(name,path,want,test=None):
    if want is None or want=='':return
    got,real=get(F,path),get(P,path)
    ok=test(got) if test else str(got).lower()==str(want).lower()
    rows.append(('OK' if ok else 'REAL' if got==real else 'DIFF',name,want,got,real))
A='activity/'
for field,name in {'MODEL':'model','BRAND':'brand','MANUFACTURER':'manufacturer','DEVICE':'device','PRODUCT':'product','BOARD':'board','HARDWARE':'hardware','FINGERPRINT':'fingerprint','ID':'build_id','DISPLAY':'display','INCREMENTAL':'incremental','SECURITY_PATCH':'security_patch','SOC_MODEL':'soc_model','SOC_MANUFACTURER':'soc_manufacturer'}.items():row('Build.'+field,A+name,D.get(field))
if T.get('cow'):
    row('prop model',A+'prop_model',D.get('MODEL'));row('prop fingerprint',A+'prop_fingerprint',D.get('FINGERPRINT'));row('prop board',A+'prop_board',D.get('BOARD'))
    S='gpu/system/props/'
    row('prop soc',S+'ro.soc.model',D.get('SOC_MODEL'))
    chips=dict(re.findall(r'\{"([^"]+)", "([a-z]+)"\}',open('src/include/profile_compat.hpp',encoding='utf-8').read().split('chipPlatforms[]')[1].split('};')[0]))
    row('prop platform',S+'ro.board.platform',D.get('PROPS',{}).get('ro.board.platform') or chips.get(D.get('SOC_MODEL')))
def ids(text):return re.findall(r'^CPU (?:implementer|variant|part|revision)\s*: (\S+)',text or '',re.M)
if isinstance(T.get('cpu'),str):
    want=open('module/CPU/cpuinfo_'+T['cpu'],encoding='utf-8').read();row('/proc/cpuinfo',A+'cpuinfo',f"{len(ids(want))//4} cores {' '.join(ids(want)[:4])}",lambda g:ids(g)==ids(want))
if G:
    row('GL renderer','gpu/gl',G['renderer'],lambda g:G['renderer'] in json.dumps(g) and (get(P,'gpu/gl/renderer') or 'Adreno (TM) 610') not in json.dumps(g))
    row('Vulkan name','gpu/vk',G['renderer'],lambda g:G['renderer'] in json.dumps(g) and 'Adreno (TM) 610' not in json.dumps(g))
if T.get('sysfs'):
    files,real=[get(x,'gpu/system/files') or {} for x in (F,P)]
    n='/sys/class/kgsl/kgsl-3d0/gpu_model'
    if G.get('sysfs_model') and real.get(n) not in (None,'absent','denied'):rows.append(('OK' if files.get(n)==G['sysfs_model'] else 'REAL' if files.get(n)==real[n] else 'DIFF','/sys gpu_model',G['sysfs_model'],files.get(n),real[n]))
    if isinstance(T.get('cpu'),str):
        # Core type always comes from the cpuinfo text; clocks and chip number only for chips in sysChips.
        table=open('src/include/cpu_namespace.hpp',encoding='utf-8').read().split('sysChips[]={')[1].split('};')[0]
        known={m[0]:(m[1],m[2].split(',')) for m in re.findall(r'\{"([^"]+)",(\d+),\d+,\{([^}]*)\}',table)}.get(T['cpu'])
        i=ids(open('module/CPU/cpuinfo_'+T['cpu'],encoding='utf-8').read())
        for cpu in (0,7):
            n=f'/sys/devices/system/cpu/cpu{cpu}/regs/identification/midr_el1'
            if n in files and real.get(n) not in ('absent','denied'):
                im,va,pa,rev=[int(x,0) for x in i[cpu*4:cpu*4+4]];want='0x%016x'%(im<<24|va<<20|0xf0000|pa<<4|rev);rows.append(('OK' if files[n]==want else 'REAL' if files[n]==real[n] else 'DIFF',f'/sys cpu{cpu} core type',want,files[n],real[n]))
        if known:
            for n,want in [('/sys/devices/soc0/soc_id',known[0])]+[(f'/sys/devices/system/cpu/cpu{cpu}/cpufreq/{f}',known[1][k]) for cpu,k in ((7,7),) for f in ('cpuinfo_max_freq','scaling_max_freq')]:
                if real.get(n) not in (None,'absent','denied') and want!='0':rows.append(('OK' if files.get(n)==want else 'REAL' if files.get(n)==real[n] else 'DIFF',n.replace('/sys/devices/',''),want,files.get(n),real[n]))
row('Android ID',A+'android_id',T.get('aid'));row('Android ID (call)',A+'android_id_call',T.get('aid'));row('Boot ID',A+'boot_id',T.get('bootid'));row('GSF ID',A+'gsf_id',T.get('gsf'))
row('Advertising ID','gaid',T.get('gaid'),lambda g:str(T['gaid']) in json.dumps(g))
if T.get('hidedev'):
    for k,w in (('dev_settings','0'),('adb_enabled','0'),('adbd_state','stopped')):row('hidedev '+k,A+k,w)
if T.get('mock'):row('mock flag','mock_test/is_mock','False')
if T.get('playsrc'):row('installer',A+'installer','com.android.vending')
row('DRM level',A+'widevine/securityLevel',T.get('drm'));row('DRM id',A+'widevine/deviceUniqueId',T.get('drmid'));row('DRM system',A+'widevine/systemId',T.get('drmsys'))
if T.get('cell'):lac,ci=T['cell'].split(',')[:2];row('cell',A+'cells',f'{lac}/{ci}',lambda g:any(c.get('registered') and str(c.get('area'))==lac and str(c.get('cid'))==ci for c in g or []))
row('refresh','tweaks/refresh',T.get('refresh'),lambda g:round(float(g))==int(T['refresh']));row('dpi','tweaks/dpi',T.get('dpi'))
for k in ('imei','imsi','iccid'):row(k.upper(),'tweaks/'+k,T.get(k))
for k,n in (('wifimac','wifi_mac'),('btmac','bt_mac')):
    if T.get(k):row(n,'tweaks/'+n,T[k].replace('-',':'))
if T.get('proxy'):row('proxy','tweaks/proxy',T['proxy'][::-1].replace('-',':',1)[::-1])
if T.get('hidevpn'):row('hide VPN','tweaks/vpn_transport','False',lambda g:g in (False,None))
if T.get('ram'):
    n=int(T['ram'])*1024**3;row('RAM total','tweaks/ram_total',f"~{T['ram']} GB",lambda g:.85*n<g<=n);row('RAM advertised','tweaks/ram_advertised',f"~{T['ram']} GB",lambda g:.85*n<g<=n)
    row('/proc/meminfo','tweaks/meminfo',f"~{T['ram']} GB",lambda g:.85*n<int(re.findall(r'\d+',g)[0])*1024<=n)
if T.get('nothermal'):row('thermal','tweaks/thermal_status','0');row('battery temp','tweaks/battery_temp','<= 400',lambda g:0<g<=400)
if T.get('gamemode'):row('game mode','tweaks/game_mode','2')
if T.get('hdr'):row('HDR','tweaks/hdr_types','HDR10+HLG',lambda g:{2,3}<=set(g or []))
sim=E.get('sim',{})
if sim.get('enabled'):row('SIM operator',A+'sim_operator',sim['operator']);row('SIM name',A+'sim_name',sim['carrier']);row('SIM country',A+'sim_country',sim['country']);row('network',A+'network_operator',sim['operator'])
loc=E.get('location',{})
if loc.get('enabled'):row('last GPS','last_gps',f"{loc['latitude']},{loc['longitude']}",lambda g:g and abs(g['latitude']-loc['latitude'])<.01 and abs(g['longitude']-loc['longitude'])<.01)
reg=E.get('region',{})
if reg.get('enabled'):
    for k in ('locale','resources'):row('language '+k,A+k,reg['locale'],lambda g:str(g).startswith(reg['locale']))
    for k in ('timezone','zone_id'):row(k,A+k,reg['timezone'])
def show(v):
    v=v if isinstance(v,str) else json.dumps(v,ensure_ascii=False);v=v.replace('\n',' ');return v if len(v)<58 else v[:55]+'...'
bad=[r for r in rows if r[0]!='OK']
for state,name,want,got,real in rows:print(f'{state:5}{name:46}{show(want):60}'+('' if state=='OK' else f' got={show(got)} real={show(real)}'))
print(f'{len(rows)-len(bad)} of {len(rows)} sections read the profile');sys.exit(bool(bad))
