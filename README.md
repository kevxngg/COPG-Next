# COPG Next

Fork de [COPG de Alireza Parsi](https://github.com/AlirezaParsi/COPG), mantenido en [kevxngg/COPG-Next](https://github.com/kevxngg/COPG-Next).

Panel para administrar perfiles de dispositivo, CPU, SIM/operador, ubicación Android e idioma/zona horaria por aplicación en Android con root. Esta versión usa superficies opacas, tema claro predeterminado y fuentes del sistema. Mantiene temas oscuro y AMOLED, traducciones, búsqueda, filtros, copia de seguridad y edición de perfiles.

## Estado de desarrollo

- Se recuperó la base nativa pública del commit `a4880a6`; no es el nativo del upstream v7.8.2.
- Se alinearon modelos CPU (`cpu=<modelo>`, incluido `sd8elite_g5`), Android ID exacto o derivado por aplicación y 16 campos Build avanzados. PRODUCT y DEVICE se editan por separado; los perfiles parciales conservan los campos reales que no especifican.
- CPU, Build y Android ID se comprobaron con una app de diagnóstico en un teléfono ARM64 con root. La fuente también incluye propiedades COW y los ajustes DND, brillo, pantalla y logging del controlador histórico; esto no certifica cada ROM o función.
- SIM/operador, ubicación Android e idioma/zona horaria tienen un motor propio por aplicación, con controles independientes y apagados por defecto. Consulta [alcance y uso](docs/APP-ENVIRONMENT.md). No se incorpora un desbloqueo PRO del upstream ni se anuncia GPU. Las etiquetas desconocidas importadas se conservan al editar.
- La compilación ARM64 para API 29 es una comprobación de compilación, no una certificación de compatibilidad o rendimiento en Android.
- Fotos automáticas del modelo con caché local y catálogos de países/ciudades/operadores; las descargas y la lista de apps se cargan fuera de la navegación crítica. El catálogo de paquetes oficial v7.8.2 está visible sin activar las suplantaciones de sus ejemplos. Las instalaciones nuevas empiezan con cero apps seleccionadas y sincronizar conserva perfiles y selecciones del usuario.

## Vista previa

Desde la raíz del repositorio, en PowerShell:

```powershell
$previewDir = Join-Path (Split-Path (Get-Location).Path -Parent) 'work/copg-next-preview'
New-Item -ItemType Directory -Force -Path $previewDir | Out-Null
Copy-Item webroot $previewDir -Recurse -Force
Copy-Item module/COPG.json,module/list.json $previewDir -Force
python -m http.server 8080 --bind 127.0.0.1 --directory $previewDir
```

Abre http://127.0.0.1:8080/webroot/. La vista previa no ejecuta hooks ni persiste perfiles en Android. Repite las copias al cambiar los archivos.

## Desarrollo y pruebas

[Guía de desarrollo](DEVELOPMENT.md) · [Procedencia del nativo y compilación](NATIVE-SOURCES.md) · [Diseño](DESIGN.md)

```powershell
node --test tests/*.test.cjs
```

El proyecto no necesita dependencias npm para ejecutar la interfaz o estas pruebas. Para compilar necesita el NDK Android, CMake, JDK 17 y SDK Android 36/build-tools 36.0.0 para el helper Java; `NATIVE-SOURCES.md` incluye los comandos de Windows. `build.sh` empaqueta desde Termux y el workflow de GitHub compila tres arquitecturas. La versión de pruebas actual es 0.3.0-test1; las comprobaciones físicas descritas corresponden a ARM64/API 33.

## Instalación en Android

Requiere root, un gestor compatible con módulos, una implementación Zygisk soportada y un host WebUI. La configuración de compilación del fork establece API 29 (Android 10) como base; las nuevas funciones de entorno requieren API 31 (Android 12) o superior y contratos compatibles del framework. No debe asumirse compatibilidad con Android 9 por el README histórico.

El identificador interno sigue siendo `COPG`: comparte rutas y datos con el módulo original, por lo que no se instala como un segundo módulo independiente. La autoactualización del módulo está deshabilitada hasta publicar una release propia. La sincronización de perfiles apunta al fork y conserva los perfiles y selecciones existentes mediante escritura transaccional.

Android ID en API 31+ usa un runtime residente que intercepta únicamente la lectura `GET_secure/android_id` del proveedor Settings dentro del proceso seleccionado. Conserva las demás lecturas, errores y permisos. No certifica consultas SQL directas ni llamadas Binder construidas manualmente. Consulta la [comparación con el original](docs/UPSTREAM-COMPATIBILITY.md) para las funciones todavía pendientes.

## Créditos y licencia

Trabajo original de **Alireza Parsi**. Cambios de COPG Next para **kevxngg**. Licencia [Apache-2.0](LICENSE), con avisos propios de las dependencias incluidas. Se conservan banner e icono originales.

La [documentación upstream archivada](docs/UPSTREAM.md) describe otra versión y contiene servicios, enlaces y prestaciones que no constituyen promesas de COPG Next.
