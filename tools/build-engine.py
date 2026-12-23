"""Build the COPG hook engine (engine/) for arm64-v8a and armeabi-v7a from the pinned sources.

Run tools/fetch-engine.py first. Writes <out>/<abi>/liblsplant.so and libcopghook.so (default .build/engine).
NDK is taken from --ndk, $ANDROID_NDK_HOME or $ANDROID_HOME/ndk/<newest>; CMake/Ninja from PATH or the SDK.
"""
import argparse,os,shutil,subprocess,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--ndk');p.add_argument('--cmake');p.add_argument('--out',default=str(root/'.build/engine'))
p.add_argument('--abi',action='append',choices=['arm64-v8a','armeabi-v7a'],help='repeatable; default: both')
a=p.parse_args()
sdk=Path(os.environ.get('ANDROID_HOME') or os.environ.get('ANDROID_SDK_ROOT') or Path(os.environ.get('LOCALAPPDATA',''))/'Android/Sdk')
def newest(d):
    v=sorted(x for x in d.iterdir() if x.is_dir()) if d.is_dir() else []
    return v[-1] if v else None
ndk=Path(a.ndk or os.environ.get('ANDROID_NDK_HOME') or newest(sdk/'ndk') or '')
if not (ndk/'build/cmake/android.toolchain.cmake').is_file():sys.exit('NDK not found; pass --ndk')
cmake=a.cmake or shutil.which('cmake') or (str(newest(sdk/'cmake')/'bin/cmake') if newest(sdk/'cmake') else None)
if not cmake:sys.exit('CMake not found; pass --cmake')
ninja=shutil.which('ninja') or str(Path(cmake).parent/('ninja.exe' if os.name=='nt' else 'ninja'))
src=root/'.build/engine-src'
if not (src/'lsplant').is_dir():sys.exit('Run tools/fetch-engine.py first')
for abi in a.abi or ['arm64-v8a','armeabi-v7a']:
    build=root/'.build/engine-cmake'/abi;out=Path(a.out)/abi
    subprocess.run([cmake,'-G','Ninja','-S',str(root/'engine'),'-B',str(build),f'-DCMAKE_MAKE_PROGRAM={Path(ninja).as_posix()}',
        f'-DCMAKE_TOOLCHAIN_FILE={ndk.as_posix()}/build/cmake/android.toolchain.cmake',f'-DANDROID_ABI={abi}','-DANDROID_PLATFORM=android-29',
        '-DANDROID_STL=c++_static','-DCMAKE_BUILD_TYPE=Release',f'-DCOPG_ENGINE_SRC={src.as_posix()}'],check=True)
    subprocess.run([cmake,'--build',str(build)],check=True)
    out.mkdir(parents=True,exist_ok=True)
    for name in ['liblsplant.so','libcopghook.so']:
        found=next(build.rglob(name),None)
        if not found:sys.exit(f'{abi}: {name} was not built')
        shutil.copy2(found,out/name);print(out/name,found.stat().st_size)
