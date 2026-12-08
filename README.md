<div align="center">

<img src="module/banner.png" width="560" alt="COPG Next" />

# COPG Next

**Perfiles de dispositivo, CPU, GPU, identificadores y región por app, para Android con root.**
Lo configuras todo desde un WebUI dentro de tu gestor de root.

[![Release](https://img.shields.io/github/v/release/kevxngg/COPG-Next?style=for-the-badge&color=1b6b5a&label=versi%C3%B3n)](https://github.com/kevxngg/COPG-Next/releases)
[![Zygisk](https://img.shields.io/badge/Zygisk-Next%20%7C%20ReZygisk-34d399?style=for-the-badge)](#requisitos)
[![Android](https://img.shields.io/badge/Android-10%2B-3ddc84?style=for-the-badge&logo=android&logoColor=white)](#requisitos)
[![License](https://img.shields.io/badge/licencia-Apache--2.0-a78bfa?style=for-the-badge)](LICENSE)

[Cómo funciona](#cómo-funciona) · [Requisitos](#requisitos) · [Instalación](#instalación) · [Funciones](#funciones) · [WebUI](#webui) · [Preguntas](#preguntas-frecuentes) · [Desarrollo](#desarrollo)

</div>

> [!NOTE]
> **COPG Next es una bifurcación (fork) de [COPG](https://github.com/AlirezaParsi/COPG), el módulo original de Alireza Parsi.**
> La idea, el formato de configuración, el catálogo de juegos y buena parte del WebUI vienen de su trabajo. COPG Next reescribe el motor nativo como código abierto (Apache-2.0) y añade funciones nuevas. No incluye, no copia y no desbloquea los binarios ni las funciones PRO del original. Si buscas el módulo oficial, ve al [repositorio de Alireza Parsi](https://github.com/AlirezaParsi/COPG).

---

## Qué hace

Cuando abres una app de tu lista, COPG Next le hace creer que está en otro teléfono. Puede cambiar el modelo, la CPU, la GPU, los identificadores, la SIM, la ubicación y la región. El resto del sistema y las demás apps siguen viendo tu teléfono real.

- **Por app.** Cada juego puede tener su propio dispositivo y sus propias opciones.
- **Sin reiniciar.** Un cambio se aplica la próxima vez que abres la app.
- **Nada activado por defecto.** Una instalación nueva no toca ninguna app hasta que tú la añades.

## Cómo funciona

```
 arranque ─► zygote (+ Zygisk) ─► abres un juego ─► COPG Next lee tu configuración
                                                      │
                     ¿está en tu lista? ── no ──► la app arranca normal, sin cambios
                                                      │ sí
                                                      ▼
               aplica el perfil en el proceso de esa app, antes de que ejecute su código:
               Build/props · /proc/cpuinfo · GPU (OpenGL/Vulkan) · IDs · SIM · región
```

1. **Zygote** es el proceso de Android del que nacen todas las apps. **Zygisk** (Zygisk Next o ReZygisk) permite que un módulo actúe justo cuando zygote crea una app nueva.
2. COPG Next se carga ahí. Si la app está en tu `COPG.json`, aplica su perfil **solo dentro de ese proceso**.
3. Las propiedades se cambian con copias privadas por proceso (COW) y el `/proc/cpuinfo` falso se monta solo en el espacio de la app.
4. Para la GPU y los identificadores, un motor de hooks (LSPlant + ShadowHook) se carga **únicamente** en las apps que usan esas funciones.

## Requisitos

| | Necesitas |
|---|---|
| **Android** | 10 o superior. Identificadores y región piden Android 12+. |
| **Arquitectura** | ARM64 (`arm64-v8a`). El motor de GPU e identificadores es solo de 64 bits. |
| **Root** | KernelSU, APatch o Magisk. Solo uno instalado. |
| **Zygisk** | [Zygisk Next](https://github.com/Dr-TSNG/ZygiskNext) o [ReZygisk](https://github.com/PerformanC/ReZygisk). En Magisk, el Zygisk integrado debe estar **desactivado**. |
| **WebUI** | Un gestor con soporte de WebUI: KernelSU, APatch, o [KsuWebUI](https://github.com/5ec1cff/KsuWebUIStandalone) / [MMRL](https://github.com/MMRLApp/MMRL) con Magisk. |

## Instalación

1. Descarga el ZIP de la última [release](https://github.com/kevxngg/COPG-Next/releases).
2. Flashéalo desde tu gestor de root (no desde recovery).
3. Reinicia el teléfono.
4. Abre el WebUI del módulo, ve a **Biblioteca → Paquetes → Añadir**, elige la app y asígnale un dispositivo.
5. Pulsa **⋮ → Relanzar con el perfil** para aplicarlo.

### Qué verás al flashear

```
  ___ ___  ___  ___   _  _         _
 / __/ _ \| _ \/ __| | \| |_____ _| |_
| (_| (_) |  _/ (_ | | .` / -_) \ /  _|
 \___\___/|_|  \___| |_|\_\___/_\_\\__|

  Device spoofing for games and apps
  Fork of COPG by AlirezaParsi

  Device  : Xiaomi 24116RACCG
  Android : 16 (API 36)
  ABI     : arm64-v8a
```

Después, el instalador comprueba tu entorno y **se detiene con un mensaje claro** si algo falta:

- Que no estés en recovery y que tengas Android 10 o superior.
- Que haya **una sola** solución de root (KernelSU, APatch o Magisk).
- Que **Zygisk Next o ReZygisk** estén instalados y activos. En Magisk, que el Zygisk integrado esté apagado.
- La arquitectura del teléfono, para instalar el controlador correcto.

Las nuevas versiones aparecen como actualización en tu gestor de root (KernelSU, APatch o Magisk), sin descargar el ZIP a mano.

El identificador del módulo es `COPG`, así que **reemplaza al COPG original** en lugar de instalarse junto a él. Al actualizar se conservan tu configuración, tus CPU personalizadas y la caché de fotos.

## Funciones

✅ disponible · 🧪 implementado, todavía sin verificar en un teléfono real · ⏳ pendiente (todavía no implementado, aunque el editor conserve la etiqueta al importar perfiles del original)

<details open>
<summary><b>Dispositivo y hardware</b></summary>

- ✅ **Perfil de dispositivo**: marca, modelo, fabricante, huella, SDK y 16 campos Build avanzados. Los perfiles parciales conservan los valores reales que no indican.
- ✅ **CPU** (`cpu=<modelo>`): `/proc/cpuinfo` falso solo para la app, con modelos como Snapdragon 8 Elite y 8 Elite Gen 5. También el modo **Bloquear CPU**.
- ✅ **GPU** (`gpu=<modelo>`): la app lee el nombre, el fabricante y los IDs de la GPU elegida en OpenGL ES y en Vulkan. Incluye Adreno 650 a 840 e Immortalis G720/G925. Si el modelo trae versiones de driver, también cambian `GL_VERSION`, la versión de GLSL, la de EGL y la versión de API de Vulkan. La GPU real, las extensiones y el rendimiento no cambian; con `novk` solo se cambia OpenGL.
- ✅ **Propiedades COW**: editor de propiedades del sistema, privado para cada proceso.
- ✅ **Pantalla** (`refresh=<hz>`, `dpi=<n>`): frecuencia de refresco y densidad que lee la app.
- ⏳ Sensores.

</details>

<details open>
<summary><b>Identidad</b></summary>

- ✅ **Android ID** por app: derivado del perfil o exacto (`aid=<16 hex>`).
- ✅ **Boot ID**: estable por app, nuevo en cada arranque o fijo.
- ✅ **GSF ID** e **ID de publicidad**: derivados o fijos.
- ✅ **Widevine / DRM**: nivel L1/L2/L3, deviceUniqueId y systemId. El servidor de licencias sigue viendo el nivel real.
- ✅ **IMEI, IMSI e ICCID** (`imei=`, `imsi=`, `iccid=`) y **MAC Wi‑Fi/Bluetooth** (`wifimac=`, `btmac=`).
- ⏳ OAID.
- ❌ Uptime falso: no se hará. Mover el reloj de arranque rompe los temporizadores internos de la app.

</details>

<details open>
<summary><b>Red, ubicación y región</b></summary>

- ✅ **SIM / operador**: país, operador (MCC/MNC) y nombre, con SIM virtual si no tienes ninguna.
- ✅ **Ubicación**: país, ciudad (sin conexión) o un punto en el mapa.
- ✅ **Región**: idioma y zona horaria por app, enlazados al país.
- ✅ **Torre de telefonía** (`cell=<lac>,<ci>`): solo la celda registrada.
- ✅ **Proxy por app** (`proxy=<host>-<puerto>`): lo respetan HttpURLConnection y OkHttp; las apps con red propia lo ignoran.
- ✅ **Ocultar VPN** (`hidevpn`): la app no ve el transporte VPN ni las interfaces tun/ppp. El tráfico sigue por la VPN.

</details>

<details open>
<summary><b>Privacidad y app</b></summary>

- ✅ **Ocultar opciones de desarrollador y depuración USB** (`hidedev`).
- ✅ **Ocultar ubicación simulada** (`mock`).
- ✅ **Origen de instalación Play** (`playsrc`). No supera PairIP.
- ✅ Etiquetas del original para **No molestar**, **brillo automático**, **pantalla encendida** y **detener logging** mientras juegas.
- 🧪 **Permitir capturas** (`allowss`): se ignora FLAG_SECURE en la app.
- ⏳ Huella de canvas en WebView. El User-Agent ya sale del modelo falso.
- ❌ Micrófono simultáneo: lo decide el sistema, no la app.

</details>

## Juegos y dispositivos incluidos

**29 perfiles de dispositivo**: REDMAGIC 9 Pro y 11 Pro, Black Shark 4 y 5 Pro, ASUS ROG Phone 6D Ultimate y 8, Xiaomi 11T Pro, 13, 13 Pro y 14, OnePlus 8 Pro y 13, Samsung Galaxy Z Fold5 y Tab S9 Ultra, Sony Xperia 1 III, Lenovo Legion Y700, realme 15 Pro, Infinix GT 50 Pro, Huawei Mate 80 Pro Max y la gama Google Pixel 9 y 10, además de **Este teléfono** y **Perfil aleatorio**.

**Catálogo de 75 juegos** del original, desactivados hasta que tú los actives: Call of Duty: Mobile, PUBG Mobile y New State, Free Fire, Mobile Legends, Honor of Kings, Arena of Valor, Wild Rift, Delta Force, Arena Breakout, Fortnite, Wuthering Waves, Brawl Stars, EA Sports FC Mobile y muchos más.

Los FPS o gráficos extra dependen de cada juego y de su servidor. COPG Next no los garantiza.

## WebUI

- **Inicio**: estado del módulo, Zygisk, root, kernel y número de perfiles.
- **Biblioteca**: dispositivos y paquetes con búsqueda, filtros por marca y orden. Puedes **compartir** un dispositivo como archivo JSON e **importarlo** en otro teléfono (sin números de serie ni Android ID).
- **Acciones por app** (⋮): editar, relanzar con el perfil, forzar detención, borrar datos o desinstalar. Las acciones destructivas siempre piden confirmación.
- **Ajustes**: tema claro, oscuro o AMOLED, color de acento, 8 idiomas, estado de las integraciones (Zygisk, root, motor), copia de seguridad e **informe de errores** en un clic.

## Preguntas frecuentes

**¿Tengo que reiniciar al cambiar un perfil?**
No. Cierra y vuelve a abrir la app, o usa ⋮ → Relanzar con el perfil. Solo hace falta reiniciar al instalar o actualizar el módulo.

**¿Es indetectable para los anti-trampas?**
No se promete. El motor de hooks solo se carga en las apps que usan GPU, identificadores o DRM.

**¿Funciona junto a LSPosed o Vector?**
La GPU y todo lo que no usa hooks Java, sí. Si LSPosed/Vector ya engancha ART en la misma app, el motor Java de COPG se retira para no colgarla: en esa app no se aplican DRM, pantalla, IMEI/MAC, proxy, VPN ni capturas. Quita la app del ámbito de tus módulos Xposed si necesitas esas funciones. Si un juego tiene un anti-trampas estricto, úsalo bajo tu propio riesgo.

**Activé la GPU y el juego falla o se ve raro.**
El juego puede estar activando funciones de la otra GPU que tu driver no tiene. Desactiva la opción o prueba otro modelo.

**¿Incluye las funciones PRO del original?**
No. COPG Next tiene su propio motor. Lo pendiente está marcado arriba y en la [comparación con el original](docs/UPSTREAM-COMPATIBILITY.md).

**¿Funciona en mi ROM?**
Se prueba en ARM64 con Android 13 y 16, KernelSU y Zygisk Next. Otras combinaciones pueden funcionar, pero no están certificadas.

## Desarrollo

[Guía de desarrollo](DEVELOPMENT.md) · [Procedencia del código nativo](NATIVE-SOURCES.md) · [Diseño](DESIGN.md) · [Entorno por app](docs/APP-ENVIRONMENT.md)

```powershell
node --test tests/*.test.cjs
```

El WebUI y las pruebas no necesitan dependencias npm. Para compilar necesitas el NDK de Android, CMake 3.28+, JDK 17 y el SDK 36; los comandos están en [NATIVE-SOURCES.md](NATIVE-SOURCES.md). GitHub Actions compila y publica las releases.

Para ver el WebUI en el navegador sin teléfono:

```powershell
$previewDir = Join-Path (Split-Path (Get-Location).Path -Parent) 'work/copg-next-preview'
New-Item -ItemType Directory -Force -Path $previewDir | Out-Null
Copy-Item webroot $previewDir -Recurse -Force
Copy-Item module/COPG.json,module/list.json $previewDir -Force
python -m http.server 8080 --bind 127.0.0.1 --directory $previewDir
```

Luego abre http://127.0.0.1:8080/webroot/.

## Créditos y licencia

- **[Alireza Parsi](https://github.com/AlirezaParsi)**: autor de COPG, el módulo original del que nace este proyecto.
- **[kevxngg](https://github.com/kevxngg)**: mantenimiento de COPG Next, motor abierto y funciones nuevas.

El código está bajo [Apache-2.0](LICENSE). El motor de hooks incluye LSPlant (LGPL-3.0, como librería aparte), ShadowHook (MIT) y xDL (MIT); los avisos completos están en [engine/NOTICE.md](engine/NOTICE.md) y [NOTICE.txt](NOTICE.txt). Las fotos de teléfonos y los iconos de apps pertenecen a sus propietarios ([fuentes](webroot/images/phones/SOURCES.md)).

La [documentación archivada del original](docs/UPSTREAM.md) describe otra versión y sus servicios; no son promesas de COPG Next.
