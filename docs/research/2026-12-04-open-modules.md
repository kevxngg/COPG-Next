# Módulos públicos para COPG Next — comprobación del 4 de diciembre de 2026

Se inspeccionaron fuentes fijadas a commits públicos, las licencias de esos mismos commits y la arquitectura local de Next. No se instalaron módulos ni se ejecutaron binarios de terceros. Los JSON de GitHub y los archivos descargados se conservaron como evidencia local fuera del repositorio; los enlaces primarios fijados permiten comprobar los hallazgos. Consultas públicas a `api.github.com` y `raw.githubusercontent.com`; los enlaces siguientes apuntan a los propietarios de cada proyecto.

## Resultado y orden recomendado

1. **Identificadores de bajo coste:** Next ya tiene Android ID por semilla. Se puede ampliar la implementación propia con serial estable por paquete y usuario usando sus mecanismos existentes de Build y propiedades COW. AppGuard aporta ejemplos de separación por dominio y validación, pero es GPL: no copiar su implementación a Next Apache. Incluir el usuario en la derivación es una decisión que debe quedar explícita; el ejemplo de AppGuard solo usa paquete+semilla.
2. **OpenGL ES básico:** el motor Apache de pkssky ofrece un ejemplo pequeño de `GL_VENDOR`/`GL_RENDERER`, pero necesita adaptar el mecanismo de hooking y las cargas tardías. Es una ampliación acotada, no la recuperación de todo el GPU spoof oficial. Su callback y sus cadenas deben permanecer vivos: no se puede conservar el DLCLOSE actual en los procesos que lo activen.
3. **Fused location:** ningún candidato leído ofrece una implementación FLP de Google directamente compatible con el proxy Binder local de Next. Los getters de `Location` son una cobertura parcial para objetos ya recibidos; no producen un `Task<Location>` o callback cuando FLP no entrega ubicación. Mantener esta limitación visible hasta implementar y probar esa ruta.
4. **Frecuencia de pantalla:** se puede implementar una solicitud por ventana siguiendo la API Android y verificando el modo realmente concedido. Lost Xposed muestra una intervención pequeña, pero depende de ART/libxposed y su código es GPL. No presentarlo como desbloqueo garantizado de FPS.
5. **Vulkan completo:** tratarlo como trabajo separado. Usar el código Apache de Khronos para estudiar despacho, alias y estructuras `pNext`, con una aplicación de prueba propia. Copiar únicamente un `vkGetPhysicalDeviceProperties` no cubre consultas mediante punteros de función, `Properties2KHR`, propiedades extendidas o memoria.

## 1. pkssky/COPG — GPU GL y mapa de propiedades (Apache-2.0)

Commit: [`2153d1af77afa4cb1e5ba290d0f4facf33c86056`](https://github.com/pkssky/COPG/tree/2153d1af77afa4cb1e5ba290d0f4facf33c86056). [Licencia](https://github.com/pkssky/COPG/blob/2153d1af77afa4cb1e5ba290d0f4facf33c86056/LICENSE).

Fuentes leídas:

- [`src/spoof/gpu.cpp`](https://github.com/pkssky/COPG/blob/2153d1af77afa4cb1e5ba290d0f4facf33c86056/src/spoof/gpu.cpp): reemplaza únicamente `glGetString(GL_VENDOR/GL_RENDERER)` con cadenas de vida global. Registra dos patrones de bibliotecas (`libGLESv2.so`, `libGLESv1_cm.so`).
- [`src/spoof/props.cpp`](https://github.com/pkssky/COPG/blob/2153d1af77afa4cb1e5ba290d0f4facf33c86056/src/spoof/props.cpp): tabla de propiedades Build, callbacks de bionic y serial derivado. El propio comentario reconoce que publicar Android ID como `persist.sys.copg.aid` no cambia `Settings.Secure.ANDROID_ID`.
- [`src/include/zygisk.hpp`](https://github.com/pkssky/COPG/blob/2153d1af77afa4cb1e5ba290d0f4facf33c86056/src/include/zygisk.hpp), [`src/zygisk_module.cpp`](https://github.com/pkssky/COPG/blob/2153d1af77afa4cb1e5ba290d0f4facf33c86056/src/zygisk_module.cpp): usa API PLT de Zygisk antigua basada en patrones de nombre. No importar esa cabecera ni sustituir la ABI actual de Next.

**Reutilizable:** idea/fragmento GL y parser del manifest conservando atribuciones Apache. **Coste pendiente:** escoger una API de hooking compatible, interceptar llamadas del consumidor correcto, cargas tardías y `eglGetProcAddress`; preservar originales por ruta y estabilidad de cadenas. No cubre EGL, GL_VERSION, GLSL, extensiones ni Vulkan. La tabla props es referencia; Next ya tiene COW y Android ID funcional, por lo que reemplazar su motor supondría una regresión.

**Prueba necesaria:** app de diagnóstico EGL+GLES1/2/3 con llamadas directas y `eglGetProcAddress`, antes y después de cargar una biblioteca con `dlopen`, controles sin selección y reapertura. Confirmar que el renderizado sigue funcionando y que no se activa en aplicaciones no seleccionadas.

## 2. ByteDance ByteHook — infraestructura de hooks PLT (MIT)

Commit: [`a8bd254f6e53022b65136f40d10ae3763b6ef8ad`](https://github.com/bytedance/bhook/tree/a8bd254f6e53022b65136f40d10ae3763b6ef8ad). [Licencia](https://github.com/bytedance/bhook/blob/a8bd254f6e53022b65136f40d10ae3763b6ef8ad/LICENSE).

Fuentes leídas: [`bytehook/src/main/cpp/include/bytehook.h`](https://github.com/bytedance/bhook/blob/a8bd254f6e53022b65136f40d10ae3763b6ef8ad/bytehook/src/main/cpp/include/bytehook.h), [`bh_task_manager.c`](https://github.com/bytedance/bhook/blob/a8bd254f6e53022b65136f40d10ae3763b6ef8ad/bytehook/src/main/cpp/bh_task_manager.c), [`bh_dl_monitor.c`](https://github.com/bytedance/bhook/blob/a8bd254f6e53022b65136f40d10ae3763b6ef8ad/bytehook/src/main/cpp/bh_dl_monitor.c).

**Reutilizable:** biblioteca MIT de hooking de imports con filtros de consumidores, originales, unhook y seguimiento de nuevas bibliotecas. `bh_task_manager_post_dlopen` refresca ELFs y aplica tareas; la ruta de inicialización/finalización usa ShadowHook. Es infraestructura para implementar GL, no un módulo que ya falsee GPU.

**Coste pendiente:** dependencia adicional y su árbol de licencias, inicialización nativa bajo Zygisk sin asumir un Application Java, orden con otros hooks y residencia. Hookear imports PLT no modifica por sí solo un puntero devuelto por `eglGetProcAddress`/`vkGetInstanceProcAddr`. No equivale a hooks inline sobre cada driver. Pruebas ABI, dlopen/dlclose repetidos, coexistencia, CFI/BTI y Android/ROM reales antes de empaquetar.

## 3. Khronos Vulkan-Profiles — capa oficial de simulación (código Apache-2.0)

Commit: [`7db71d954eca4560a353cc4d4f3e2c906824efdf`](https://github.com/KhronosGroup/Vulkan-Profiles/tree/7db71d954eca4560a353cc4d4f3e2c906824efdf). [Licencias por clase de archivo](https://github.com/KhronosGroup/Vulkan-Profiles/blob/7db71d954eca4560a353cc4d4f3e2c906824efdf/LICENSE.md): código leído con cabecera Apache; documentación/CMake tienen CC-BY-4.0. GitHub devuelve `NOASSERTION`, de modo que no se usó su etiqueta automática como licencia del código.

Fuentes leídas:

- [`layer/profiles_interface.cpp`](https://github.com/KhronosGroup/Vulkan-Profiles/blob/7db71d954eca4560a353cc4d4f3e2c906824efdf/layer/profiles_interface.cpp): exporta negociador de capa, `vkGetInstanceProcAddr`, `vkGetDeviceProcAddr`, creación y enumeración.
- [`scripts/gen_profiles_layer.py`](https://github.com/KhronosGroup/Vulkan-Profiles/blob/7db71d954eca4560a353cc4d4f3e2c906824efdf/scripts/gen_profiles_layer.py#L2617): contiene el código generado para Properties/Properties2/KHR, Features/Features2/KHR y `FillPNextChain`; [despacho y carga de identidad](https://github.com/KhronosGroup/Vulkan-Profiles/blob/7db71d954eca4560a353cc4d4f3e2c906824efdf/scripts/gen_profiles_layer.py#L3597) incluyen vendorID, deviceID y deviceName.
- [`layer/profiles_settings.cpp`](https://github.com/KhronosGroup/Vulkan-Profiles/blob/7db71d954eca4560a353cc4d4f3e2c906824efdf/layer/profiles_settings.cpp), [`layer/TUTORIAL.md`](https://github.com/KhronosGroup/Vulkan-Profiles/blob/7db71d954eca4560a353cc4d4f3e2c906824efdf/layer/TUTORIAL.md): configuración y límites de la simulación.

**Reutilizable:** referencia autorizada de cobertura y una capa para pruebas de desarrollo. **Coste pendiente:** compilar generadores/dependencias, integrar selección por proceso y carga de capa en Android o construir wrappers propios. La ruta oficial usa configuración de capas y propiedades de depuración; no es una incorporación automática a un módulo Zygisk de aplicaciones arbitrarias. La simulación no añade capacidades reales. Nunca activar features/extensiones inexistentes como consecuencia de escoger un nombre de GPU. Validar aliases, pNext, múltiples GPU, memoria y entradas obtenidas por dispatcher en un diagnóstico propio.

## 4. noobexon1/XposedFakeLocation — Location getters y callbacks (MIT)

Commit: [`70609870cdc48728c43ac8f6e2d45f3c1b304c8e`](https://github.com/noobexon1/XposedFakeLocation/tree/70609870cdc48728c43ac8f6e2d45f3c1b304c8e). [Licencia MIT](https://github.com/noobexon1/XposedFakeLocation/blob/70609870cdc48728c43ac8f6e2d45f3c1b304c8e/LICENSE).

Fuentes leídas bajo `app/src/main/java/com/noobexon/xposedfakelocation/xposed/`: [`hooks/LocationApiHooks.kt`](https://github.com/noobexon1/XposedFakeLocation/blob/70609870cdc48728c43ac8f6e2d45f3c1b304c8e/app/src/main/java/com/noobexon/xposedfakelocation/xposed/hooks/LocationApiHooks.kt), [`hooks/LocationManagerApiHooks.kt`](https://github.com/noobexon1/XposedFakeLocation/blob/70609870cdc48728c43ac8f6e2d45f3c1b304c8e/app/src/main/java/com/noobexon/xposedfakelocation/xposed/hooks/LocationManagerApiHooks.kt), [`hooks/CallbackArgumentHooks.kt`](https://github.com/noobexon1/XposedFakeLocation/blob/70609870cdc48728c43ac8f6e2d45f3c1b304c8e/app/src/main/java/com/noobexon/xposedfakelocation/xposed/hooks/CallbackArgumentHooks.kt), [`ModuleEntry.kt`](https://github.com/noobexon1/XposedFakeLocation/blob/70609870cdc48728c43ac8f6e2d45f3c1b304c8e/app/src/main/java/com/noobexon/xposedfakelocation/xposed/ModuleEntry.kt).

**Reutilizable:** getters de Location, campos opcionales por API y gestión de identidad de callbacks (descartar wrappers al fallar registro; liberar al desregistrar). Los getters pueden cubrir objetos llegados desde FLP cuando la app los consulta por esos métodos. **Coste pendiente:** requiere libxposed moderno/ART, mientras Next usa proxies Binder y JNI. No incluye un hook explícito de FusedLocationProviderClient/Task en los archivos inspeccionados. Un getter no crea datos ni callbacks cuando no hay fix; tampoco modifica automáticamente serialización de Parcel, campos directos o código nativo. No copiar su logging de coordenadas originales a la ruta habitual de Next.

**Prueba necesaria:** FLP getLastLocation/getCurrentLocation, Task éxito/null/error, LocationCallback y removeLocationUpdates, sin fix real, LocationResult con varios elementos, cancelación y control no seleccionado. Solo tras pasar esas pruebas afirmar cobertura de FLP.

## 5. imkamaran/AppGuard — identificadores y sesiones de ubicación (GPL-3.0)

Commit: [`7b2d2f39ba3036e270fe08bfc303dcd4971d660c`](https://github.com/imkamaran/AppGuard/tree/7b2d2f39ba3036e270fe08bfc303dcd4971d660c). [Licencia](https://github.com/imkamaran/AppGuard/blob/7b2d2f39ba3036e270fe08bfc303dcd4971d660c/LICENSE).

Fuentes leídas: [`IdentifierHooks.kt`](https://github.com/imkamaran/AppGuard/blob/7b2d2f39ba3036e270fe08bfc303dcd4971d660c/app/src/main/java/io/github/imkamaran/appguard/hook/IdentifierHooks.kt), [`SyntheticIds.kt`](https://github.com/imkamaran/AppGuard/blob/7b2d2f39ba3036e270fe08bfc303dcd4971d660c/policy/src/main/kotlin/io/github/imkamaran/appguard/policy/SyntheticIds.kt), [`LocationHooks.kt`](https://github.com/imkamaran/AppGuard/blob/7b2d2f39ba3036e270fe08bfc303dcd4971d660c/app/src/main/java/io/github/imkamaran/appguard/hook/LocationHooks.kt).

**Hallazgo:** SHA-256 con prefijo de dominio por tipo, paquete y semilla produce identidad estable; validación de semilla y formato, tratamiento del Android ID cero. Hook de `Settings.Secure.getString` y escritura/readback de campos Build. LocationHooks preserva errores, comprueba permisos, despacha callbacks fuera del hook y cancela sesiones al retirar listeners. No se observó implementación FLP en ese archivo.

**Uso recomendado:** referencia de contratos y casos de prueba o módulo externo independiente si el usuario desea LSPosed. No copiar código GPL dentro de Next y distribuirlo como Apache solamente. Una incorporación literal requiere revisar y cumplir las obligaciones GPL del resultado y dependencias. Next ya resuelve Android ID por su mecanismo propio; añadir todo AppGuard no está justificado.

## 6. uraniam9/lost-xposed — solicitud de frecuencia por ventana (GPL-3.0)

Commit: [`709069c888e7ad90a506036ebcb986396a919adb`](https://github.com/uraniam9/lost-xposed/tree/709069c888e7ad90a506036ebcb986396a919adb). [Licencia](https://github.com/uraniam9/lost-xposed/blob/709069c888e7ad90a506036ebcb986396a919adb/LICENSE).

Fuente leída: [`lostxposed/features/displayprofiles/src/main/kotlin/dev/lostxposed/features/displayprofiles/DisplayProfilesFeature.kt`](https://github.com/uraniam9/lost-xposed/blob/709069c888e7ad90a506036ebcb986396a919adb/lostxposed/features/displayprofiles/src/main/kotlin/dev/lostxposed/features/displayprofiles/DisplayProfilesFeature.kt), con `DisplayProfile.kt` del mismo directorio. Intercepta `WindowManagerImpl.addView` de dos argumentos y escribe `WindowManager.LayoutParams.preferredRefreshRate`. También interviene Resources para densidad/fuente.

**Uso recomendado:** referencia de un alcance mínimo y diagnóstico veraz, o módulo externo. La preferencia es una solicitud; ni garantiza modo físico ni aumenta los FPS del renderer. La ruta leída no reaplica al actualizar LayoutParams con updateViewLayout, y no cubre `Surface.setFrameRate`/ANativeWindow explícitos. Next necesita una ruta de integración propia: su proxy de LocationManager no intercepta métodos Java arbitrarios. Confirmar frecuencia soportada, valor solicitado/concedido, recreación de ventanas, app que cambia su propia preferencia y apagado/restauración. Aplican las mismas obligaciones GPL si se copia.

## 7. varma322/android-gps-setter — cobertura de proveedores del sistema (GPL-3.0)

Commit: [`05c6ca082255bb4493ad08d9ebec898ac2f6e574`](https://github.com/varma322/android-gps-setter/tree/05c6ca082255bb4493ad08d9ebec898ac2f6e574). [Licencia](https://github.com/varma322/android-gps-setter/blob/05c6ca082255bb4493ad08d9ebec898ac2f6e574/LICENSE).

Fuente leída: [`app/src/main/java/io/github/jqssun/gpssetter/xposed/LocationHook.kt`](https://github.com/varma322/android-gps-setter/blob/05c6ca082255bb4493ad08d9ebec898ac2f6e574/app/src/main/java/io/github/jqssun/gpssetter/xposed/LocationHook.kt). Contiene generación periódica de fixes, detección de LocationProviderManager, cambios sobre LocationResult, limpieza de caché al parar y hooks por app de Location/getLastKnownLocation.

**Hallazgo:** explica por qué un fix anterior puede seguir en la caché de Android/GMS y por qué interceptar solo LocationManager en la app no equivale a FLP. La ruta amplia usa system_server y productores de `gps`, `network`, `fused`; no mantiene por sí sola el aislamiento por paquete de Next. No incorporar esa ruta global para suplir la carencia de un proxy FLP local. Además requiere libxposed y compatibilidad con internals Android. Código GPL: referencia/alternativa externa, no copia Apache. Validar restauración de caché y no alterar apps de control si se explora un diseño propio.

## 8. VD171/COPG-VD — virtualización COW de propiedades (AGPL-3.0-or-later)

Commit: [`9dee6d77332ab7ece9341244b2c2d98d97bd96e2`](https://github.com/VD171/COPG-VD/tree/9dee6d77332ab7ece9341244b2c2d98d97bd96e2). [`zygisk/prop_virtualizer.cpp`](https://github.com/VD171/COPG-VD/blob/9dee6d77332ab7ece9341244b2c2d98d97bd96e2/zygisk/prop_virtualizer.cpp) declara AGPL-3.0-or-later expresamente; la presencia de `LICENSE-APACHE` para materiales heredados no vuelve Apache ese archivo.

Fuente leída: prop_virtualizer.cpp, su cabecera y `zygisk/spoof_module.cpp`. Enumera propiedades existentes, remapea regiones `/dev/__properties__/` como MAP_PRIVATE, escribe valor+serial y restaura protección. **No se recomienda copiar:** Next ya tiene su propia ruta COW y la misma limitación de propiedades existentes/cortas; no aporta GPU, FLP ni identificadores modernos, e introduciría obligaciones AGPL. Es evidencia de arquitectura, no un nuevo motor original publicado. La cobertura de propiedades largas, flags bionic, cambios de versión y procesos secundarios requiere validación propia.

## Comprobación separada del original y forks

El 4 de diciembre se volvieron a consultar ramas de original y los principales candidatos nativos. Las puntas siguen coincidiendo con la investigación anterior:

| Repositorio/rama | Commit actual |
| --- | --- |
| AlirezaParsi/COPG JSON | `306ec8dceb0c331b145fb400edf78c6618d8b3a9` |
| AlirezaParsi/COPG bkp | `21836fa59c3fbffb9424be3ca1873ed1d0f0f384` |
| AlirezaParsi/COPG rewrite | `037131093178df0154d0771c5d21490ef9a20f04` |
| pkssky/COPG JSON | `2153d1af77afa4cb1e5ba290d0f4facf33c86056` |
| VD171/COPG-VD main | `9dee6d77332ab7ece9341244b2c2d98d97bd96e2` |
| omzsk/COPG JSON | `4f0496672cd1da507b259d5020218bd7a600d110` |
| ouy09103-wq/COPG JSON | `a17d7e17e274931abfa19d2efae3b8978e658f0f` |
| cy3158/COPG JSON | `a322cf19cf4b73a060c93dcd35f1ac7ca97ce5c2` |

Fuentes primarias: [ramas del original](https://api.github.com/repos/AlirezaParsi/COPG/branches?per_page=100), [forks](https://api.github.com/repos/AlirezaParsi/COPG/forks?per_page=100), y enlaces a commits anteriores. El árbol actual del original carece de fuentes C/C++/Java de su motor moderno. La API devolvió 53 forks públicos; los tres registros ya detectados previamente `trantuanminhdwxf50754`, `wszmx332650748` y `marbeast823` devolvieron 404 al consultar ramas. `kevxngg/COPG-Next` conservaba las cuatro puntas del original al hacer esta consulta.

Esta comprobación no reescaneó todos los historiales ni todas las ramas de todos los forks. Sí confirma que los candidatos nativos previamente identificados no cambiaron. Los snapshots históricos de ouy/cy son posteriores al a4880a6 conocido, pero no contienen el motor moderno publicado con la release. pkssky ofrece una reimplementación independiente; VD ofrece otra implementación y licencia. No se encontró una fuente nueva del GPU/FLP moderno del original en las referencias comprobadas. No debe afirmarse que ninguno existe en cualquier repositorio posible.

## Criterio para integrar

Cada incorporación debe conservar su atribución y licencia exacta, fallar de forma segura al desactivarse o carecer de soporte, y demostrar aislamiento con una app de control. Los fuentes y análisis anteriores justifican diseñar la integración; no constituyen una validación en el teléfono. No se verificó funcionamiento de ninguno de estos módulos sobre la ROM del usuario en esta investigación.
