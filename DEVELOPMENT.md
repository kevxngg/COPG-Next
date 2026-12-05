# COPG Next: guía de desarrollo

Fork: https://github.com/kevxngg/COPG-Next · Rama revisada: `JSON` · Base: `306ec8d`.

## Qué contiene

COPG es un módulo para Android con root. Su documentación describe perfiles por aplicación para cambiar el dispositivo y CPU que ve una app, además de opciones de identidad, gráficos, red y ajustes de uso. La WebUI administra perfiles y etiquetas en JSON; la aplicación efectiva depende de componentes nativos que no están en este checkout. Las prestaciones y garantías publicitadas en el README original no se han probado aquí. El cambio de nombre no habilita las funciones PRO ni sustituye sus servicios.

## Organización

| Ruta | Función |
| --- | --- |
| `webroot/index.html` | Panel principal, biblioteca, ajustes y diálogos. |
| `webroot/css/` | Estilos, temas y componentes visuales. |
| `webroot/js/copg-data.js` | Modelo, lectura/escritura de JSON y puente `ksu.exec` para comandos Android. |
| `webroot/js/state.js`, `boot.js` | Estado e inicialización. |
| `webroot/js/library.js`, `modals.js`, `*picker.js` | Edición de perfiles y selección de aplicaciones, CPU y dispositivos. |
| `webroot/js/lang/` | Traducciones disponibles. |
| `module/COPG.json` | Perfiles de dispositivo y paquetes con etiquetas de opciones. |
| `module/list.json` | Nombres legibles de aplicaciones. |
| `module/CPU/`, `module/GPU/` | Perfiles CPU y manifiestos. |
| `module/customize.sh` | Detecta el entorno e instala el controlador de la arquitectura correspondiente. |
| `module/service.sh` | Espera al arranque y lanza el controlador. |
| `module/META-INF/` | Entrada del instalador del módulo. |
| `build.sh` | Compilación y empaquetado en Termux. |
| `.github/workflows/json.yml` | Compilación multi-ABI y publicación opcional. |
| `module.yaml`, `docs/upstream-update.json` | Metadatos y referencia de actualización. |

No hay `package.json`, aplicación Node, Gradle ni suite de pruebas en esta rama. La WebUI usa HTML, CSS y JavaScript sin un paso de compilación frontend.

## Vista previa local en Windows

Requiere Python 3 y un navegador. Desde la raíz del repositorio, en PowerShell:

```powershell
$previewDir = Join-Path (Split-Path (Get-Location).Path -Parent) 'work/copg-next-preview'
New-Item -ItemType Directory -Force -Path $previewDir | Out-Null
Copy-Item -Path webroot -Destination $previewDir -Recurse -Force
Copy-Item -Path module/COPG.json,module/list.json -Destination $previewDir -Force
python -m http.server 8080 --bind 127.0.0.1 --directory $previewDir
```

Abre http://127.0.0.1:8080/webroot/. Detén el servidor con Ctrl+C. Repite las copias después de editar los archivos: esta carpeta es una copia de trabajo, no un servidor con recarga automática.

La estructura es importante: `copg-data.js` solicita `../COPG.json` y `../list.json`. Servir solo `webroot/` muestra el panel pero no carga los perfiles del repositorio. Sin `ksu.exec`, la interfaz entra en modo vista previa: los cambios de perfiles son de sesión, no se escriben en Android; la información del sistema queda sin datos reales. Hay recursos CSS externos que pueden necesitar conexión.

## Ejecución real y compilación

Hace falta un dispositivo Android con root, un gestor compatible (Magisk, KernelSU o APatch), una implementación Zygisk admitida por el instalador y un host WebUI con puente `ksu`. ADB facilita copiar archivos y revisar registros. El README excluye el Zygisk integrado de Magisk.

**Fuentes recuperadas:** `src/` se restauró inicialmente sin modificaciones desde el commit `a4880a6c982ec973832ac74439c63e672a9ec279` del original, conservado en la referencia del PR #65. Incluye los dos C++, `atexit.cpp`, los headers y CMake. Es una base del 16 de junio de 2026, no el código nativo de v7.8.2. COPG Next añade compatibilidad CPU por modelo, Android ID opt-in y derivación por paquete, y los campos Build avanzados. Consulta [NATIVE-SOURCES.md](NATIVE-SOURCES.md) para procedencia, compilación y limitaciones. El contrato expuesto por la WebUI se ha alineado en código. Las pruebas de CPU/Build/Android ID de revisiones anteriores no certifican cada dispositivo nuevo; el entorno SIM/ubicación/región tiene su propia validación y alcance en [docs/APP-ENVIRONMENT.md](docs/APP-ENVIRONMENT.md).

Las rutas previstas por los scripts originales son:

- Termux en Android: Bash, clang, zip y llvm; acceso a almacenamiento mediante `termux-setup-storage`. `bash build.sh <version> <versionCode>` compila para la arquitectura del dispositivo. El script intenta instalar herramientas faltantes y usa por defecto 0.3.0-test1 del fork.
- Entorno de compilación Linux: el workflow usa JDK 17, SDK Android 36, build-tools 36.0.0, NDK r29, CMake, herramientas C++ y zip. Compila ARM64, ARMv7 y x86_64 con objetivo Android API 29. No equivale a ejecutar `build.sh` directamente en PowerShell.

La base de compilación y los metadatos del fork se alinearon a API 29 (Android 10). Esto debe validarse en un teléfono. Las declaraciones de Android 9 del README upstream archivado no son una promesa de este fork.

## Cómo hacer cambios

1. Crear una rama desde `JSON`, por ejemplo `git switch -c feat/mi-cambio`.
2. Para interfaz, editar `webroot/`; para perfiles, editar `module/COPG.json`, `module/list.json` y los manifiestos correspondientes. Actualizar traducciones cuando cambie texto traducible.
3. Copiar de nuevo los archivos a la carpeta de vista previa y revisar el flujo en navegador. Validar sintaxis de JavaScript con `node --check <archivo>` y JSON con `python -m json.tool <archivo>`.
4. Probar la integración en Android antes de afirmar que los cambios de sistema funcionan. La vista previa no ejecuta hooks ni comprueba capacidades de root.
5. Revisar `git diff`, hacer commit y publicar en el fork cuando el cambio esté preparado.

## Nombre, compatibilidad y publicación

El nombre visible es **COPG Next** y el repositorio remoto es **COPG-Next**. Se conserva el identificador interno `COPG`, las rutas `/data/adb/modules/COPG`, el objeto JavaScript `COPG`, los nombres JSON y los nombres de ZIP por compatibilidad. No permite instalar este fork y el original como módulos independientes; eso requeriría migrar el identificador y todas sus referencias, incluidos los componentes nativos.

Se mantienen la licencia Apache-2.0 y la atribución original. El banner e icono siguen siendo los del proyecto de origen.

La sincronización de perfiles apunta a `kevxngg/COPG-Next`, rama `JSON`. Los cambios locales nuevos deben subirse antes de que se sirvan desde GitHub. La propiedad `updateJson` se ha retirado de ambos generadores hasta publicar una release propia; los datos de actualización del original se archivaron en `docs/upstream-update.json`. El workflow de notificación del mirror original queda restringido al repositorio del autor y no se ejecuta en el fork.

El workflow de compilación selecciona `JSON` por defecto y nombra los ZIP `COPG-Next-*`. No se ha publicado ninguna release. Telegram requiere secretos propios si se activa; no hace falta para desarrollar la WebUI.

## Verificación de COPG Next ligero

`node --test tests/*.test.cjs` ejecuta las regresiones de enumeración compartida, iconos, refresco y conservación de etiquetas. `tests/native-profile-tests.cpp` contiene pruebas estáticas de claves CPU y derivación/opt-in de Android ID; se comprueba con Clang del NDK usando `-std=c++17 -fsyntax-only -I src/include`.

La vista previa usa superficies opacas en todos los temas y claro como predeterminado. Conserva preferencias guardadas. No reconstruye filas al volver a una lista sin cambios. Se probaron búsqueda, edición, cambio CPU y guardado de sesión en navegador a 390px, con un repaso a 320px. Esto no mide los FPS o la GPU del teléfono.

## Fotos automáticas del teléfono

`device-photo-cache.js` identifica el modelo a partir del snapshot de propiedades ya leído. `device-art.js` usa primero las fotos incluidas y consulta el servicio únicamente cuando el avatar de «Este dispositivo» entra en pantalla. Un índice local de Google Play convierte códigos de modelo a nombres comerciales: 53.722 registros repartidos en 64 archivos; se carga solo el fragmento necesario. Regeneración: `python tools/build-device-models.py --source <supported_devices.csv> --snapshot-date YYYY-MM-DD`.

La consulta externa envía marca/modelo a las APIs de Wikipedia y Wikimedia Commons. Exige coincidencia del modelo y una fotografía libre con autor/licencia. No envía identificadores, aplicaciones ni ubicación. Si falta una foto exacta, conserva el icono. La descarga HTTPS ocurre en segundo plano (curl o fetch con límite/timeout) y valida un raster de hasta 256 KiB y su decodificación. Se guardan una imagen y metadatos en `webroot/device-cache`, que el instalador conserva al actualizar. Los accesos concurrentes comparten trabajo y se serializan los reemplazos. Reutiliza el archivo sin red tras reabrir; los fallos esperan una hora y los modelos sin foto siete días. Los créditos se abren al tocar la foto descargada. No requiere reiniciar ni modificar perfiles por aplicación.

## Motor de entorno por aplicación

`runtime/java/com/kevxngg/copg/runtime` contiene los proxies locales de telefonía, LocationManager y región. `runtime/build.py` usa JDK 17 y SDK/build-tools 36 para generar classes.dex (API mínima 31). Las salidas Java anteriores se limpian para impedir clases obsoletas. `src/include/environment_profile.hpp` valida paquetes y valores; `environment_bridge.hpp` carga el helper en memoria y comunica la instalación diferida al nativo. No se modifica system_server.

El arranque difiere la instalación hasta H.BIND_APPLICATION: el caché de servicios del framework debe inicializarse primero. Las propiedades privadas se confirman por grupo y se restauran si falla su instalación. La biblioteca permanece cargada en procesos con entorno habilitado para mantener válidos los callbacks JNI; no se carga el helper en aplicaciones sin perfil.

### Motor de hooks (`engine/`)

`python tools/fetch-engine.py` descarga LSPlant, DexBuilder, parallel-hashmap y ShadowHook en los commits de `engine/sources.json` y comprueba el SHA-256 de cada tarball (`--record` solo al fijar un commit nuevo). `python tools/build-engine.py` compila `liblsplant.so` y `libcopghook.so` para arm64-v8a con el NDK (CMake 3.28+ y Ninja); `tools/package-module.py --engine-dir .build/engine` los añade al ZIP con `engine/NOTICE.md` y `engine/licenses/`. Solo las apps con una función de motor (hoy `drm`) los cargan; `HookEngine` (Java) expone `install(miembro, Hook, cambios)` y cada instalación se deshace si su grupo falla. La clase `HookEngine.Hook` debe seguir siendo pública: la clase que genera LSPlant vive en otro DEX.

`tests/environment.test.cjs` cubre independencia, validación, persistencia sin pérdida, colisiones al renombrar y caché de zona horaria. `tests/environment-native-tests.cpp` puede compilarse para ARM64 y ejecutarse sin root en Android para verificar validación y ranuras. El diagnóstico físico lee APIs públicas en proceso principal/secundario, junto a un control sin perfil; no usa banderas internas del runtime como prueba de funcionamiento.
