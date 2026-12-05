"""Run the JVM contract fixture for app-local Android ID provider interception."""
import argparse,os,shutil,subprocess,tempfile
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--jdk',type=Path);a=p.parse_args()
root=Path(__file__).resolve().parents[1];suffix='.exe' if os.name=='nt' else ''
def executable(name):
 if a.jdk:return str(a.jdk/('bin/'+name+suffix))
 value=shutil.which(name)
 if not value:raise RuntimeError('Provide --jdk or put Java tools on PATH')
 return value
scratch=root/'.build';scratch.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=scratch,prefix='identifier-test-') as directory:
 out=Path(directory).resolve();assert out.parent==scratch.resolve()
 sources=list((root/'tests/identifier-fixture/src').rglob('*.java'))+[root/'runtime/java/com/kevxngg/copg/runtime'/name for name in ['Reflect.java','IdentifierSpoof.java']]
 subprocess.run([executable('javac'),'-d',str(out),*[str(s) for s in sources]],check=True)
 subprocess.run([executable('java'),'-cp',str(out),'com.kevxngg.copg.runtime.IdentifierFixture'],check=True)
