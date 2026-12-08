"""Build two local-only diagnostic APKs; signing key and readings never belong in Git."""
import argparse,os,shutil,subprocess,zipfile
from pathlib import Path

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--sdk',required=True,type=Path);p.add_argument('--jdk',required=True,type=Path)
p.add_argument('--ndk',default='29.0.14206865');p.add_argument('--output',type=Path)
a=p.parse_args();root=Path(__file__).resolve().parents[1];out=(a.output or root/'.build/diagnostics').resolve();out.mkdir(parents=True,exist_ok=True)
sdk,jdk=a.sdk.resolve(),a.jdk.resolve();bt=sdk/'build-tools/36.0.0';android=sdk/'platforms/android-36/android.jar';suffix='.exe' if os.name=='nt' else ''
def run(*args):subprocess.run([str(v) for v in args],check=True)
key=out/'test-only.jks'
if not key.exists():run(jdk/('bin/keytool'+suffix),'-genkeypair','-keystore',key,'-alias','diagnostic','-keyalg','RSA','-keysize','2048','-validity','3650','-dname','CN=COPG Next diagnostic','-storepass','copg-test-only','-keypass','copg-test-only')
ndk=sdk/'ndk'/a.ndk/'toolchains/llvm/prebuilt'/('windows-x86_64' if os.name=='nt' else 'linux-x86_64')/'bin'
native=out/'libcopgdiag.so';run(ndk/('aarch64-linux-android31-clang++'+('.cmd' if os.name=='nt' else '')),'-shared','-fPIC','-static-libstdc++','-O2',root/'tests/android/read-properties.cpp','-lEGL','-lGLESv2','-ldl','-o',native)
for package in ['com.kevxngg.copgprobe','com.kevxngg.copgcontrol']:
 folder=out/package.split('.')[-1];folder.mkdir(exist_ok=True)
 src,classes,dex=[folder/name for name in ['src','classes','dex']]
 for directory in [src,classes,dex]:
  assert directory.resolve().parent==folder.resolve()
  if directory.exists():shutil.rmtree(directory)
  directory.mkdir()
 for f in (root/'tests/android/source').glob('*.java'):(src/f.name).write_text(f.read_text(encoding='utf-8').replace('com.kevxngg.copgprobe',package),encoding='utf-8')
 alternate='com.kevxngg.copgcontrol' if package.endswith('copgprobe') else 'com.kevxngg.copgprobe'
 manifest=f'''<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="{package}"><uses-sdk android:minSdkVersion="31" android:targetSdkVersion="33"/>
<uses-permission android:name="android.permission.READ_PHONE_STATE"/><uses-permission android:name="android.permission.INTERNET"/><uses-permission android:name="android.permission.ACCESS_NETWORK_STATE"/><uses-permission android:name="android.permission.ACCESS_WIFI_STATE"/><uses-permission android:name="android.permission.ACCESS_FINE_LOCATION"/><uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION"/><uses-permission android:name="com.google.android.providers.gsf.permission.READ_GSERVICES"/>
<queries><package android:name="com.google.android.gms"/><package android:name="com.google.android.gsf"/></queries>
<application android:name=".ProbeApp" android:label="COPG Next diagnostic" android:debuggable="true" android:theme="@android:style/Theme.Material.Light.NoActionBar">
<provider android:name=".EarlyProvider" android:authorities="{package}.early" android:exported="false"/><service android:name=".RemoteService" android:process=":copg_remote" android:exported="false"/>
<activity android:name=".RemoteActivity" android:process=":copg_remote" android:exported="true"/><activity android:name=".AlternateActivity" android:process="{alternate}" android:exported="true"/>
<activity android:name=".ProbeActivity" android:exported="true"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity></application></manifest>'''
 (folder/'AndroidManifest.xml').write_text(manifest,encoding='utf-8')
 run(jdk/('bin/javac'+suffix),'-encoding','UTF-8','-source','8','-target','8','-classpath',android,'-d',classes,*src.glob('*.java'))
 run(jdk/('bin/java'+suffix),'-cp',bt/'lib/d8.jar','com.android.tools.r8.D8','--min-api','31','--lib',android,'--output',dex,*classes.rglob('*.class'))
 run(bt/('aapt2'+suffix),'link','-I',android,'--manifest',folder/'AndroidManifest.xml','-o',folder/'unsigned.apk')
 with zipfile.ZipFile(folder/'unsigned.apk','a') as z:z.write(dex/'classes.dex','classes.dex');z.write(native,'lib/arm64-v8a/libcopgdiag.so')
 run(bt/('zipalign'+suffix),'-f','4',folder/'unsigned.apk',folder/'aligned.apk')
 run(jdk/('bin/java'+suffix),'-jar',bt/'lib/apksigner.jar','sign','--ks',key,'--ks-pass','pass:copg-test-only','--key-pass','pass:copg-test-only','--out',folder/'probe.apk',folder/'aligned.apk')
 print(folder/'probe.apk')
