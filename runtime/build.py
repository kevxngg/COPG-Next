"""Build the selected-process runtime from source; no downloaded binaries."""
import argparse, os, subprocess, shutil
from pathlib import Path

p=argparse.ArgumentParser()
p.add_argument('--sdk',default=os.environ.get('ANDROID_HOME') or os.environ.get('ANDROID_SDK_ROOT'))
p.add_argument('--jdk',default=os.environ.get('JAVA_HOME'))
p.add_argument('--output',default='build/runtime')
a=p.parse_args()
if not a.sdk or not a.jdk:p.error('Pass --sdk and --jdk, or set ANDROID_HOME and JAVA_HOME')
sdk,jdk,out=Path(a.sdk).resolve(),Path(a.jdk).resolve(),Path(a.output).resolve()
android=sdk/'platforms/android-36/android.jar'
tools=sdk/'build-tools/36.0.0'
classes=(out/'classes').resolve()
if classes.parent != out or classes.name != 'classes':raise ValueError('Invalid classes output directory')
if classes.exists():shutil.rmtree(classes)
classes.mkdir(parents=True,exist_ok=True)
source=Path(__file__).resolve().parent/'java'
sources=sorted(source.rglob('*.java'))
suffix='.exe' if os.name=='nt' else ''
subprocess.run([str(jdk/('bin/javac'+suffix)),'-encoding','UTF-8','-source','8','-target','8','-classpath',str(android),'-d',str(classes),*[str(s) for s in sources]],check=True)
subprocess.run([str(jdk/('bin/java'+suffix)),'-Xmx1g','-cp',str(tools/'lib/d8.jar'),'com.android.tools.r8.D8','--release','--min-api','31','--lib',str(android),'--output',str(out),*[str(c) for c in classes.rglob('*.class')]],check=True)
print(out/'classes.dex')

# WebUI downloader for phones without curl (runs through app_process, Android 10+).
# Kept out of classes.dex so the per-app runtime stays exactly as it was.
fetch_classes=(out/'fetch-classes').resolve();fetch_out=(out/'fetch').resolve()
for d in (fetch_classes,fetch_out):
    if d.parent != out:raise ValueError('Invalid fetch output directory')
    if d.exists():shutil.rmtree(d)
    d.mkdir(parents=True)
fetch_sources=sorted((Path(__file__).resolve().parent/'fetch').rglob('*.java'))
subprocess.run([str(jdk/('bin/javac'+suffix)),'-encoding','UTF-8','-source','8','-target','8','-classpath',str(android),'-d',str(fetch_classes),*[str(s) for s in fetch_sources]],check=True)
subprocess.run([str(jdk/('bin/java'+suffix)),'-Xmx1g','-cp',str(tools/'lib/d8.jar'),'com.android.tools.r8.D8','--release','--min-api','29','--lib',str(android),'--output',str(fetch_out),*[str(c) for c in fetch_classes.rglob('*.class')]],check=True)
shutil.move(str(fetch_out/'classes.dex'),str(out/'fetch.dex'))
print(out/'fetch.dex')
