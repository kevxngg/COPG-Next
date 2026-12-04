# COPG Next: recuperación de fuentes nativas

## Resultado y procedencia

Se recuperó `src/` desde el commit público `a4880a6c982ec973832ac74439c63e672a9ec279` (16 de junio de 2026):

- Commit: https://github.com/AlirezaParsi/COPG/commit/a4880a6c982ec973832ac74439c63e672a9ec279
- Árbol: https://github.com/AlirezaParsi/COPG/tree/a4880a6c982ec973832ac74439c63e672a9ec279/src
- Referencia que conserva el commit: `refs/pull/65/head` del repositorio original.

Los seis archivos se extrajeron con `git show <commit>:<ruta>` y sus hashes de blob coincidían con el original al recuperarlos. Se conservaron los avisos de autoría y licencias de cada archivo; el commit contiene licencia Apache-2.0 a nivel de repositorio y dependencias con sus propios avisos.

| Archivo | Función |
| --- | --- |
| `src/spoof_module.cpp` | Módulo Zygisk y proceso companion; perfiles, CPU, Build, propiedades COW y Android ID históricos. |
| `src/unified_controller.cpp` | Controlador residente, observación de configuración y ajustes por aplicación. |
| `src/atexit.cpp` | Soporte de finalización de la biblioteca. |
| `src/include/zygisk.hpp` | API de Zygisk. |
| `src/include/json.hpp` | Biblioteca JSON incluida. |
| `src/CMakeLists.txt` | Compilación de `libspoof.so`. |

## Alcance de la búsqueda

Se consultaron las referencias públicas del original y se descargaron 4 ramas (`JSON`, `rewrite`, `bkp`, `screenshots`), 68 etiquetas y 60 referencias de PR. La búsqueda abarcó los objetos alcanzables y el historial de 2345 commits distintos del checkout ampliado, incluidos nombres `.cpp`, `.h`, `.hpp`, CMake y `.gitmodules`.

Las puntas de las ramas actuales no contienen el `src/` necesario. El snapshot más reciente con modificaciones bajo `src/` encontrado en ese conjunto es el commit recuperado. Esto no prueba que no exista código más reciente en repositorios privados, forks externos o referencias eliminadas que GitHub ya no publique.

## Compilación comprobada

En Windows se compilaron correctamente, con las ampliaciones de COPG Next descritas abajo:

- `libspoof.so`: biblioteca compartida Android AArch64.
- `controller_arm64`: ejecutable Android AArch64.

Herramientas instaladas usadas: NDK `29.0.14206865`, CMake `3.31.6`, Ninja y Clang 21; objetivo `arm64-v8a`, Android API 29. Los artefactos de comprobación están en `../work/native-build/arm64-v8a` respecto a la raíz del repositorio. No se han ejecutado en Android ni empaquetado como módulo instalable.

Desde la raíz del repositorio, PowerShell:

```powershell
$ndkRoot = Join-Path $env:LOCALAPPDATA 'Android/Sdk/ndk/29.0.14206865'
$cmakeRoot = Join-Path $env:LOCALAPPDATA 'Android/Sdk/cmake/3.31.6/bin'
& "$cmakeRoot/cmake.exe" -S src -B ../work/native-build/arm64-v8a -G Ninja "-DCMAKE_MAKE_PROGRAM=$cmakeRoot/ninja.exe" "-DCMAKE_TOOLCHAIN_FILE=$ndkRoot/build/cmake/android.toolchain.cmake" -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-29
if ($LASTEXITCODE -ne 0) { throw 'Falló la configuración CMake' }
& "$cmakeRoot/cmake.exe" --build ../work/native-build/arm64-v8a
if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación Zygisk' }
& "$ndkRoot/toolchains/llvm/prebuilt/windows-x86_64/bin/aarch64-linux-android29-clang++.cmd" -std=c++17 -O3 -Os -fPIE -pie -static-libstdc++ -fdata-sections -ffunction-sections '-Wl,--gc-sections' -I src/include src/unified_controller.cpp -o ../work/native-build/arm64-v8a/controller_arm64
if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación del controlador' }
```

## Compatibilidad pendiente

Este snapshot histórico no equivale al nativo de v7.8.2. No debe publicarse como si implementara todas las opciones del README y de la capa de datos actuales.

Se han corregido en código las diferencias expuestas por la WebUI:

- CPU: `cpu=<modelo>` y `with_cpu` usan `CPU/cpuinfo_<modelo>`, con selección predeterminada `sd8elite`, validación de claves y prioridad de bloqueo explícito. Se conserva la elección también para la lista CPU-only.
- Android ID: requiere etiqueta `aid` y semilla; deriva un valor estable por paquete con la misma fórmula FNV-1a/splitmix64 que JavaScript.
- Los 12 campos Build avanzados se asignan a su clase JNI correspondiente y se incorporan a las propiedades COW; el original puede omitir propiedades largas, y los campos ausentes en una versión de Android se ignoran.
- Los perfiles distribuidos ya no incluyen etiquetas GPU sin implementación. La UI conserva etiquetas desconocidas al editar configuraciones importadas, pero no las anuncia como funcionales.
- Se mantiene la atribución y se identifica el código nuevo en `src/include/profile_compat.hpp`.

No se ha recuperado ni reproducido toda la versión 7.8.2. La compilación y las pruebas estáticas no verifican JNI, namespaces, root, SELinux, hooks o rendimiento en el teléfono. Falta la integración en un dispositivo físico antes de publicar un ZIP instalable.

## Localhost

Se observó un 404 en `http://127.0.0.1:8080/webroot/`. El servidor Python usaba una ruta relativa que no encontraba el directorio de vista previa. Se reinició ese proceso con la ruta absoluta del staging y se verificó en el navegador el panel COPG Next con 29 dispositivos y 75 paquetes.

Los campos Android, ABI, root y kernel aparecen como `—` porque el navegador del PC no proporciona el puente Android. El indicador de inicio se corrigió: ahora muestra `Browser preview` en el PC, sin atribuir un estado activo a Android.

## Búsqueda ampliada de SIM, ubicación y región

Se revisaron el original y los forks públicos accesibles el 2 de diciembre de 2026. Se encontraron motores alternativos y snapshots históricos adicionales, pero ninguna implementación integrable de las tres funciones solicitadas. Los commits, límites y pruebas necesarias se documentan en [el informe de investigación](docs/research/2026-12-02-sim-location-region.md). No se sustituyó el motor ni se añadieron controles para funciones pendientes.
