# Compatibilidad de COPG Next con COPG 7.8.2

Comparación del 4 de diciembre de 2026 con la [release oficial v7.8.2](https://github.com/AlirezaParsi/COPG/releases/tag/v7.8.2), publicada el 21 de noviembre. Se instaló temporalmente el original con listas vacías y opciones globales apagadas, se inspeccionó su editor en el teléfono y se restauró Next desde una copia verificada. No se modificó su licencia ni se reutilizaron sus binarios PRO.

## Incorporaciones de Next

| Función | Implementación y alcance |
| --- | --- |
| Catálogo oficial | 75 paquetes sugeridos, separados de las apps activadas, más 17 juegos añadidos por COPG Next (`tools/extra-packages.json`); 13 llevan un dispositivo «Para probar» que «Activar todos» no incluye. Configuración nueva sin objetivos. Sincronizar conserva perfiles propios y no activa los ejemplos. |
| Perfiles Build | PRODUCT y DEVICE independientes, 16 campos avanzados, incluidos BASE_OS/RADIO/SKU/ODM_SKU. Perfiles parciales conservan los campos omitidos. Campos no disponibles en la API se ignoran. |
| Propiedades COW | Editor PROPS validado; solo propiedades existentes, valores de hasta 91 bytes. Las propiedades originalmente largas se omiten para conservar el formato bionic. Cambios privados del proceso. |
| Android ID | Literal `aid=<16 hex>` y derivación heredada por paquete/semilla. API 31+ usa un proxy residente de Settings que conserva permisos, errores y otros valores Secure. No cubre consultas SQL o transacciones Binder manuales. |
| CPU | Perfiles por app, incluido Snapdragon 8 Elite Gen 5. Montaje únicamente en el namespace privado comprobado de cada proceso. Sin alternativa global. |
| Procesos secundarios | Build, CPU e ID autorizados por directorio de datos y UID; un nombre de proceso ajeno no concede acceso al perfil. |
| SIM, ubicación y región | Motor propio, no el binario PRO original. Selectores de operador/país/ciudad, idioma asociado a región y mapa. El editor de paquete muestra una tarjeta por grupo con su estado y resumen; cada tarjeta abre solo su sección. [Alcance preciso](APP-ENVIRONMENT.md). |
| Boot ID | Etiquetas del original: `bootid` (estable por app, derivado de una sal local de 32 bytes), `bootid=rnd` (nuevo en cada arranque del proceso) y `bootid=<uuid>`. Se monta `/proc/sys/kernel/random/boot_id` en el mismo namespace privado que la CPU; el archivo temporal se borra al terminar. La ruta de ashmem se resuelve antes del montaje para no romper `libcutils`. Solo perfiles de tipo dispositivo. |
| Ocultar ubicación simulada | Etiqueta `mock`. API 31+: el proceso sustituye `Location.CREATOR`, de modo que las `Location` deserializadas con ese creador llegan con `isMock()` falso (probado con LocationManager; PendingIntent y Google Play Services sin certificar) y sin el extra `mockLocation`; `mock_location` (Secure) se lee `0`. No cambia coordenadas ni proveedores, ni ubicaciones creadas dentro de la propia app. |
| GSF ID | Etiquetas `gsf` (derivado) y `gsf=<decimal>`. API 31+: proxy del proveedor `com.google.android.gsf.gservices` que solo sustituye la fila `android_id`; el resto de valores pasa intacto. El derivado es SHA-256 del ID real y el paquete: estable por dispositivo y app. |
| ID de publicidad | Etiquetas `gaid` (derivado) y `gaid=<uuid>`. API 31+: las conexiones al servicio adid de Google Play Services pasan por un relevo local que sustituye solo la respuesta de `getId`. Un dispositivo con el ID eliminado (ceros) los sigue viendo en modo derivado; el literal se aplica siempre. |
| Torre de telefonía | Etiqueta `cell=<lac>,<ci>[,<mcc>[,<mnc>]]` del original. API 31+: los creadores `CellInfo*`/`CellIdentity*` del proceso reescriben solo la celda registrada (serving) al deserializarla, así que `getAllCellInfo`, `requestCellInfoUpdate` y `getCellLocation` coinciden. Las celdas vecinas, el GPS y la red real no cambian; MCC/MNC solo si se indican. Sin red no hay nada que reescribir. |
| Origen de instalación Play | Etiqueta `playsrc`. API 31+: el `IPackageManager` de la app devuelve `com.android.vending` como instalador de su propio paquete (`getInstallerPackageName`, `getInstallSourceInfo` con firma de Play y `PACKAGE_SOURCE_STORE`). A diferencia del original, se hace dentro de la app y no en system_server; los demás paquetes y el registro real no cambian. No supera PairIP. |
| Widevine (DRM) | Etiquetas del original: `drm` (L1), `drm=L1\|L2\|L3`, `drmid=<hex par>` (deviceUniqueId) y `drmsys=<número>` (systemId); un valor inválido desactiva la función. API 31+ y **primer uso del motor de hooks** (LSPlant + ShadowHook, ver [engine/NOTICE.md](../engine/NOTICE.md)), cargado solo en las apps con `drm`. Solo cambian los objetos `MediaDrm` de Widevine que crea la app: `getPropertyString("securityLevel"/"systemId")` y `getPropertyByteArray("deviceUniqueId")`. Sin literal, el ID (32 bytes) y el systemId (10000–99999) se derivan del valor real y el paquete (SHA-256), no con la fórmula del original. El DRM real, sus claves, la calidad de reproducción, ClearKey y las demás apps no cambian: un servidor de licencias sigue viendo el nivel real. Probado en el teléfono con las apps de diagnóstico. |
| Ocultar opciones de desarrollador | Etiqueta `hidedev`. API 31+: `adb_enabled`, `adb_wifi_enabled`, `development_settings_enabled` (Global) y `mock_location` (Secure) se leen como `0` mediante el proxy de Settings; el resto de claves pasa intacto. Propiedades `sys.usb.config`, `sys.usb.state`, `persist.sys.usb.config` sin `adb` e `init.svc.adbd=stopped` mediante COW, solo en el proceso. No cambia nada global. |
| Persistencia | Escritura transaccional de configuración/lista/catálogo, rechazo de edición concurrente durante sincronización y conservación de copias de recuperación si falla un rollback. Importaciones CPU conservan sus metadatos al actualizar. |

Los cambios de entorno e identificador necesitan reiniciar el proceso seleccionado. No se anuncia invisibilidad del runtime residente. Las pruebas Android se hacen con los paquetes de diagnóstico propios y un control sin selección; no certifican automáticamente cada API, ROM o app externa.

### Evidencia física (Android 13, ARM64, KernelSU + ZygiskNext)

Con el `.so` de esta revisión y solo los paquetes de diagnóstico seleccionados: Build avanzado, lectura directa `ContentResolver.call` de Android ID y otra clave Secure en proceso principal, remoto y con nombre alternativo; control sin selección e impostor sin acceso; perfiles parciales; Android ID exacto inválido falla cerrado; semilla heredada; CPU en namespace privado (principal y remoto) con control y namespace root sin cambios, sin workers huérfanos ni zombis; reversión completa; SIM, región y ubicación; Boot ID estable (principal y remoto, igual al relanzar), nuevo por arranque, literal y combinado con CPU, con control y namespace root reales y sin archivos temporales restantes; ocultación de desarrollador en principal y remoto, combinada con Android ID exacto, sin tocar otras claves ni el control; ubicación simulada de un proveedor de prueba propio recibida sin marca mock (el control la sigue viendo marcada); GSF ID derivado estable y literal; relevo GAID activo, ceros respetados y literal aplicado; literales inválidos fallan cerrados; reversión completa. Torre: celda registrada reescrita en lista, actualización asíncrona y ubicación de celda, operador real conservado salvo MCC/MNC indicados, vecinas y control reales, valor inválido sin efecto. `playsrc`: instalador, origen, firma y tipo de origen de Play en la app seleccionada; otros paquetes y control reales. El caso de una propiedad del sistema realmente larga no se pudo cubrir porque el teléfono de prueba no tiene ninguna.

El controlador se ejecuta como instancia única: un reinicio suave que vuelve a lanzar `service.sh` ya no deja procesos duplicados.

## Funciones que siguen pendientes

El árbol público actual del original contiene la UI y los datos, pero no las fuentes del motor moderno entregado en su ZIP. El historial y los forks comprobados aportan implementaciones históricas o alternativas, sin equivalencia completa con ese motor. La [investigación de módulos](research/2026-12-04-open-modules.md) incluye commits, licencias y pruebas necesarias.

Next todavía no implementa GPU/Vulkan, IMEI/IMSI/ICCID por slot (desde Android 10 una app normal recibe `SecurityException` al leerlos, así que solo afectaría a apps privilegiadas y no se puede verificar con las apps de diagnóstico), OAID/App Set ID, MAC/BT, uptime falso, aislamiento por usuario Android, solicitud de frecuencia/DPI, proxy por app, WebView canvas/UA, FLAG_SECURE, ocultación de VPN, parches de instalación/almacenamiento/audio, ni el conjunto de integraciones especiales anunciado por el original. El [estudio de motores de hooking](research/2026-12-04-hook-engines.md) resume qué funciones PRO tienen implementaciones open source compatibles y cuáles necesitan un motor ART. Las etiquetas importadas desconocidas se conservan, pero conservar una etiqueta no ejecuta su función.

La ruta de Google Play Services para `mock` y la biblioteca cliente oficial de publicidad no se han probado con apps reales: las pruebas usan un proveedor de prueba propio y el mismo protocolo Binder que el cliente. La ubicación de Next cubre LocationManager con permisos y callbacks compatibles. Google Fused Location/Tasks queda sin certificar: interceptar getters o cambiar un mapa de datos no demuestra esa cobertura. Las funciones históricas del controlador (DND, brillo automático, pantalla activa y logd) son ajustes temporales del sistema y requieren pruebas independientes antes de atribuirles compatibilidad general.

## Reproducir las comprobaciones

Desde la raíz del repositorio:

```powershell
node --test tests/*.test.cjs
python tools/test-identifier-runtime.py --jdk "$env:USERPROFILE/.jdks/jdk-17.0.21.1+2"
python tools/build-diagnostics.py --sdk "$env:LOCALAPPDATA/Android/Sdk" --jdk "$env:USERPROFILE/.jdks/jdk-17.0.21.1+2"
```

El último comando genera dos APK de prueba y una clave local desechable bajo `.build/`; no se distribuyen claves privadas ni lecturas de teléfonos. Los contratos C++ están en `tests/native-profile-tests.cpp` y `tests/cpu-namespace-tests.cpp`. El standalone CPU valida transporte y rechazo sin montar nada; la comprobación del montaje efectivo exige el teléfono con root y Zygisk.

`tools/package-module.py` empaqueta una compilación ARM64 y el DEX, verifica que los valores distribuidos no seleccionen apps y registra revisiones/hashes en `BUILD-MANIFEST.json`. El instalador conserva la configuración del usuario, los CPU personalizados y la caché de fotos. Next y el original comparten `id=COPG`; se sustituyen, no son instalaciones paralelas.
