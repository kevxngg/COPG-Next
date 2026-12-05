# Motores de hooking y funciones PRO: candidatos open source

Revisión del 4 de diciembre de 2026, solo de lectura. Licencias comprobadas en el archivo LICENSE de cada commit fijado. Ningún proyecto de esta lista se ha probado en el teléfono; todo lo que no está en [UPSTREAM-COMPATIBILITY.md](../UPSTREAM-COMPATIBILITY.md) como implementado sigue pendiente.

## Motores

| Motor | Commit | Licencia | Uso posible en Next |
| --- | --- | --- | --- |
| [LSPlant](https://github.com/LSPosed/LSPlant/tree/afa900775f9d3a39970b0d6b7c7d4202ded61042) | `afa9007` | LGPL-3.0 | Hooks ART (Java) de Android 5 a 17. Solo como `.so` separado y sustituible, con fuente fijada y aviso. |
| [ShadowHook](https://github.com/bytedance/android-inline-hook/tree/5a3721710b088435369fd79a2bb8f5b32df82dcd) | `5a37217` (v2.0.1) | MIT | Inline hook nativo; LSPlant lo necesita como backend. |
| [xDL](https://github.com/hexhacking/xDL/tree/1e0b6254165a2ddcbd32f77a371700c69155acf8) | `1e0b625` | MIT | Resolver símbolos privados de `libart`. |
| [Dobby](https://github.com/jmpews/Dobby/tree/5dfc8546954ce3b3198132ab13fddb89ee92cdd7) | `5dfc854` | Apache-2.0 | Alternativa a ShadowHook; sin cambios de código desde 2024. |
| PLT de Zygisk API v4 | — | — | Ya disponible (`pltHookRegister`); suficiente para funciones libc importadas. |

Descartados: Pine y SandHook (licencia Anti-996, no OSI), YAHFA (GPL-3.0), epic (sin soporte moderno), And64InlineHook y xHook (sin mantenimiento o redundantes).

Integración prevista si se adopta: cargar LSPlant + ShadowHook + xDL después de `postAppSpecialize` solo en procesos seleccionados y solo cuando una función lo pida; esos procesos mantienen la biblioteca residente. Los callbacks viven en el DEX residente que Next ya inyecta. Riesgo: un hook ART expone la misma superficie que LSPosed (ArtMethod, trampolines) ante anti-tamper.

## Motor adoptado (actualización del 4 de diciembre de 2026)

`engine/` compila desde fuentes fijadas (`engine/sources.json`, SHA-256 de cada tarball) con NDK r29 y CMake 3.28+:

- **LSPlant [`d8b5d1d`](https://github.com/LSPosed/LSPlant/tree/d8b5d1dbb664abc606644036822e4bb64547edf6)** (9 sep 2026), como `liblsplant.so` separado y sin modificar (LGPL-3.0). v6.4 se descartó tras probarla: en el ART mainline del teléfono (373041800) no existe `ClassLinker::FixupStaticTrampolines` y v6.4 lo trata como fatal; los commits posteriores lo toleran y usan `MarkVisiblyInitialized`. Los commits desde `1dc6ef5` exigen NDK r30 y `import std`.
- **ShadowHook v1.0.10 [`5ccd915`](https://github.com/bytedance/android-inline-hook/tree/5ccd9152b447afc99a139fa58efc6368cd3b7476)** con su xDL, enlazado estáticamente en `libcopghook.so` (MIT). v1.1+ y v2 enganchan el enlazador del sistema en `shadowhook_init` y necesitan `libshadowhook_nothing.so` en la ruta de la app; v1.0.10 solo resuelve símbolos al iniciar.
- `engine/xdl_prefix.c` añade la búsqueda por prefijo en `.symtab` que LSPlant necesita para símbolos con sufijo `.__uniq.*`.

Carga: el nativo lee los dos `.so` en `preAppSpecialize` solo si el paquete tiene `drm`, y en `postAppSpecialize` los carga desde memfd con `android_dlopen_ext`, llama a `copg_hook_attach` y registra los nativos de `HookEngine`. Si cualquier paso falla, la función queda desactivada y la app arranca sin cambios. Tamaño: `liblsplant.so` 552 KB, `libcopghook.so` 257 KB.

## Funciones PRO

| Función | Sin motor nuevo | Referencia reutilizable (licencia) |
| --- | --- | --- |
| Boot ID (+ por arranque) | **Implementado** (montaje en namespace privado) | — |
| Ocultar depuración/ADB | **Implementado** (Settings por app + COW) | stealth-devopts (MIT), aunque cambia ajustes globales |
| GSF ID | **Implementado** (proxy del proveedor `gservices`) | — |
| IMEI/IMSI/ICCID por slot | Sí, ampliando proxies de telefonía | DeviceSpoofLab-Hooks (MIT) |
| LAC/CI de torre | **Implementado** (creadores `CellInfo`/`CellIdentity` del proceso) | — |
| Marca mock en `Location` | **Implementado** (sustitución de `Location.CREATOR` en el proceso) | HideMockLocation (Apache-2.0) usa hooks ART |
| `/proc/uptime` | Sí, montaje en namespace | — |
| `SystemClock.elapsedRealtime` | No: vDSO; ART o inline | Sin candidato sólido |
| GAID | **Implementado** (relevo de `IServiceConnection` en `bindService`) | — |
| App Set ID | Sí, mismo relevo con callback `IAppSetIdCallback` | DeviceSpoofLab-Hooks (referencia) |
| OAID | Parcial; Xiaomi necesita ART | Solo GPL (referencia) |
| Install source | **Implementado** (proxy `IPackageManager` de la app) | — |
| Cuentas, wallpaper | Sí, proxies de `account`, `wallpaper` | Solo GPL (referencia) |
| Ocultar VPN (normal) | Sí, `IConnectivityManager` + `/proc/net` | vpnhide (MIT, sin el kmod) |
| Ocultar VPN (agresivo) | PLT de API v4 o inline | vpnhide (MIT) |
| Widevine | **Implementado** con el motor (hooks ART de `MediaDrm`) | — |
| Sensores, WebView canvas | Necesitan ART (motor ya disponible) | DeviceSpoofLab-Hooks (MIT) |
| GPU GL / Vulkan | Necesitan nativo | Análisis previo (Apache) |
| MAC WiFi/BT | Beneficio pequeño: Android 11+ ya devuelve `02:00:00:00:00:00` | DeviceSpoofLab-Hooks (MIT) |
| PairIP | Necesita ART y la VM detecta hooks | pairipfix sin licencia: no utilizable |

Commits de referencia: [DeviceSpoofLab-Hooks `3d02bef`](https://github.com/yubunus/DeviceSpoofLab-Hooks/tree/3d02befd919f3c63a054d8437f248ad5d1174524) (LICENSE MIT con condiciones de uso añadidas al final, por eso GitHub lo marca NOASSERTION; no se ha copiado código, solo se usó como referencia del protocolo), [HideMockLocation `db9c71e`](https://github.com/ThePieMonster/HideMockLocation/tree/db9c71ee209d766b0a47c8ed7bd915ea0b56b14b), [stealth-devopts `62c3858`](https://github.com/cramqin/stealth-devopts/tree/62c3858474c9e3e0bcfb7f3195538808a3f219c5), [vpnhide `5b4a554`](https://github.com/okhsunrog/vpnhide/tree/5b4a554deb4f345fc463f33558b6003789e219ad).

Proyectos GPL/AGPL (Doppel, AndroidFaker, box_for_magisk, BetterKnownInstalled, DisableFlagSecure, Duck-ToolBox `language-spoof`, HMA-OSS) solo sirven como referencia de arquitectura: copiar su código exigiría relicenciar Next a GPL-3.0, decisión que corresponde al propietario del repositorio.

## Orden propuesto

1. Con los mecanismos actuales (hechos: Boot ID, depuración, mock, GSF, GAID, torre, install source): App Set ID (protocolo broker de Play Services con SafeParcel en el callback). IMEI/IMSI/ICCID solo importa en apps privilegiadas desde Android 10. `/proc/uptime` se descarta como montaje fijo: el valor quedaría congelado y no coincidiría con `SystemClock`; el original suma un desfase con hooks de reloj.
2. VPN en modo normal; el agresivo empieza por PLT antes de usar inline.
3. LSPlant + ShadowHook + xDL activado por función y por app: hecho para Widevine; quedan sensores, canvas, Fused y reloj Java.

Sin verificar: tamaño compilado de LSPlant/ShadowHook, si LSPlant puede hookear métodos `@CriticalNative` de `SystemClock`, ruta interna del OAID de Xiaomi y cachés de `hasSystemFeature` en Android 14+.
