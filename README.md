<div align="center">

<img src="module/banner.png" width="560" alt="COPG Next" />

# 🎮 COPG Next

**Perfiles de dispositivo, CPU, identificadores y entorno por aplicación para Android con root, administrados desde un WebUI ligero.**

[![Release](https://img.shields.io/github/v/release/kevxngg/COPG-Next?style=for-the-badge&color=1b6b5a&label=versi%C3%B3n)](https://github.com/kevxngg/COPG-Next/releases)
[![Zygisk](https://img.shields.io/badge/Zygisk-compatible-34d399?style=for-the-badge)](#-instalación)
[![Android](https://img.shields.io/badge/Android-10%2B-3ddc84?style=for-the-badge&logo=android&logoColor=white)](#-instalación)
[![License](https://img.shields.io/badge/licencia-Apache--2.0-a78bfa?style=for-the-badge)](LICENSE)

[Funciones](#-funciones) · [Juegos y dispositivos](#-juegos-y-dispositivos-incluidos) · [WebUI](#-webui) · [Instalación](#-instalación) · [Preguntas](#-preguntas-frecuentes) · [Desarrollo](#-desarrollo-y-pruebas)

</div>

---

## ✨ Qué es

COPG Next es un módulo **Zygisk** que hace que cada app elegida vea el teléfono, la CPU, los identificadores, la SIM, la ubicación y la región que tú configures, sin cambiar nada para el resto de apps. Es un fork de [COPG de Alireza Parsi](https://github.com/AlirezaParsi/COPG) con motor propio y código abierto (Apache-2.0): no incluye ni desbloquea los binarios PRO del original.

- Todo se aplica **por app** y se activa al volver a abrir esa app. No hace falta reiniciar el teléfono.
- Las funciones vienen **apagadas**: una instalación nueva no selecciona ninguna app.
- Lo que aquí aparece como pendiente **no está implementado** todavía, aunque el editor conserve su etiqueta al importar perfiles del original.

## 🧰 Funciones

> **Leyenda**: ✅ implementado y probado en un teléfono ARM64 con Android 13 · ⏳ pendiente. Las funciones de identificadores y entorno necesitan Android 12 (API 31) o superior.

<details open>
<summary><b>🎯 Dispositivo y hardware</b></summary>

- ✅ **Perfil de dispositivo**: marca, modelo, fabricante, huella, SDK y 16 campos Build avanzados (PRODUCT, DEVICE, BASE_OS, RADIO, SKU…). Los perfiles parciales conservan los valores reales que no indican.
- ✅ **Suplantación de CPU** (`cpu=<modelo>`): `/proc/cpuinfo` falso montado solo en el espacio privado de la app, con modelos como Snapdragon 8 Elite y 8 Elite Gen 5. También el modo **Block CPU** para apps que no deben verlo.
- ✅ **Propiedades COW**: editor de propiedades del sistema validado, privado para cada proceso.
- ⏳ GPU/Vulkan, frecuencia de pantalla, DPI por app y sensores.

</details>

<details open>
<summary><b>🧬 Identidad</b></summary>

- ✅ **Android ID** por app: derivado de la semilla del perfil o exacto (`aid=<16 hex>`).
- ✅ **Boot ID**: estable por app, nuevo en cada arranque o fijo.
- ✅ **GSF ID** (`gsf`): derivado o exacto.
- ✅ **ID de publicidad** (`gaid`): derivado o UUID fijo.
- ✅ **Widevine / DRM** (`drm`): nivel L1/L2/L3, deviceUniqueId y systemId de los objetos `MediaDrm` de la app. El servidor de licencias sigue viendo el nivel real.
- ⏳ IMEI/IMSI/ICCID, OAID, App Set ID, MAC Wi-Fi/Bluetooth, uptime falso y aislamiento por usuario Android.

</details>

<details open>
<summary><b>📡 Red, ubicación y región</b></summary>

- ✅ **SIM / operador**: país, operador (MCC/MNC) y nombre, con buscador de operadores por país y SIM virtual si no hay ninguna.
- ✅ **Ubicación**: país, ciudad (catálogo sin conexión) o punto en el mapa; cubre LocationManager con los permisos de la app.
- ✅ **Región**: idioma y zona horaria por app, vinculados al país elegido.
- ✅ **Torre de telefonía** (`cell=<lac>,<ci>[,<mcc>[,<mnc>]]`): solo la celda registrada.
- ⏳ Proxy por app, Google Fused Location certificado y ocultar VPN.

</details>

<details open>
<summary><b>🔒 Privacidad y app</b></summary>

- ✅ **Ocultar opciones de desarrollador y depuración USB** (`hidedev`).
- ✅ **Ocultar ubicación simulada** (`mock`).
- ✅ **Origen de instalación Play** (`playsrc`): la app se ve instalada desde Google Play. No supera PairIP.
- ⏳ FLAG_SECURE, WebView (canvas y User-Agent), parches de instalación/almacenamiento y micrófono simultáneo.

</details>

<details open>
<summary><b>🎛️ Ajustes de comodidad</b></summary>

- ✅ Etiquetas heredadas del original para **No molestar**, **brillo automático**, **pantalla encendida** y **detener logging** mientras la app está activa. Son ajustes temporales del sistema y no se han certificado en todas las ROM.

</details>

## 🕹️ Juegos y dispositivos incluidos

**29 perfiles de dispositivo** listos para usar: REDMAGIC 9 Pro y 11 Pro, Black Shark 4 y 5 Pro, ASUS ROG Phone 6D Ultimate y 8, Xiaomi 11T Pro, 13, 13 Pro y 14, OnePlus 8 Pro y 13, Samsung Galaxy Z Fold5 y Tab S9 Ultra, Sony Xperia 1 III, Lenovo Legion Y700, realme 15 Pro, Infinix GT 50 Pro, Huawei Mate 80 Pro Max, Google Pixel XL, 9, 9 Pro, 9 Pro XL, 9 Pro Fold, 10, 10 Pro, 10 Pro XL y 10 Pro Fold, además de **Este teléfono** y **Perfil aleatorio**.

**Catálogo de 75 paquetes** del original (sin activar hasta que tú lo decidas), entre ellos: Call of Duty: Mobile (Global, Garena, Corea, Vietnam), PUBG Mobile (Global, India, Corea, Vietnam), PUBG: New State, Free Fire y Free Fire MAX, Mobile Legends: Bang Bang (todas sus tiendas), Honor of Kings, Arena of Valor (12 regiones), League of Legends: Wild Rift, Delta Force, Arena Breakout, Fortnite, Farlight84, Blood Strike, Apex Legends Mobile, Wuthering Waves, Tower of Fantasy, Where Winds Meet, Monster Hunter Outlanders, Black Desert Mobile, Diablo Immortal, Brawl Stars, Clash of Clans, Squad Busters, EA Sports FC Mobile, Asphalt 8 y 9, Need for Speed: No Limits, CarX Highway Racing, Shadow Fight 2/3/Arena, Shadowgun Legends, TikTok y Netflix.

Las mejoras de FPS o gráficos dependen de cada juego y de su servidor; COPG Next no las garantiza.

## 🖥️ WebUI

- **Inicio**: estado del módulo, número de dispositivos y paquetes, y datos del sistema (Android, ABI, Zygisk, root, kernel).
- **Biblioteca**: dispositivos y paquetes con búsqueda, orden y filtros; iconos de los juegos incluidos sin conexión y foto del teléfono detectado en **Este teléfono** (más de 100 modelos de Samsung Galaxy, Xiaomi, Redmi, POCO, Huawei, Motorola, OnePlus, Pixel y gaming).
- **Acciones por app** (botón ⋮): editar perfil, **relanzar con el perfil**, **forzar detención**, **info de la app**, **borrar datos**, **desinstalar** y quitar de la lista. Borrar datos y desinstalar siempre piden confirmación.
- **Entorno de la app**: selectores con buscador y bandera para país, idioma y zona horaria; operadores y ciudades por país; mapa opcional.
- Copia de seguridad y restauración, sincronización con este repositorio sin perder tus perfiles, consola de depuración, temas claro/oscuro/AMOLED y 8 idiomas.

## 📦 Instalación

**Requisitos**: Android 10 o superior (las funciones de identificadores y entorno piden Android 12+), root con KernelSU, APatch o Magisk, Zygisk (ZygiskNext, ReZygisk o el de Magisk) y un gestor con WebUI.

1. Descarga el ZIP de la última [release](https://github.com/kevxngg/COPG-Next/releases).
2. Instálalo desde tu gestor de root y reinicia.
3. Abre el WebUI del módulo, elige una app en **Biblioteca → Añadir** y asígnale un dispositivo y las opciones que quieras.
4. Usa **⋮ → Relanzar con el perfil** para aplicarlo.

El identificador interno es `COPG`: sustituye al módulo original en lugar de instalarse junto a él. El instalador conserva tu configuración, tus CPU personalizados y la caché de fotos.

## ❓ Preguntas frecuentes

**¿Necesito reiniciar al cambiar un perfil?** No. Basta con volver a abrir la app (⋮ → Relanzar con el perfil).

**¿Es invisible para los anti-trampas?** No se promete. Las funciones de identificadores usan un runtime residente en la app elegida y el motor de hooks solo se carga en las apps con Widevine activado. No lo uses en juegos con anti-trampas estrictos si no aceptas el riesgo.

**¿Incluye las funciones PRO del original?** No. Next implementa su propio motor; lo pendiente está listado arriba y en la [comparación con el original](docs/UPSTREAM-COMPATIBILITY.md).

**¿Funciona en mi ROM?** Se prueba en ARM64 con Android 13, KernelSU y ZygiskNext. Otras combinaciones pueden funcionar, pero no están certificadas.

## 🛠️ Desarrollo y pruebas

[Guía de desarrollo](DEVELOPMENT.md) · [Procedencia del nativo](NATIVE-SOURCES.md) · [Diseño](DESIGN.md) · [Entorno por app](docs/APP-ENVIRONMENT.md) · [Comparación con el original](docs/UPSTREAM-COMPATIBILITY.md)

```powershell
node --test tests/*.test.cjs
```

El WebUI y estas pruebas no necesitan dependencias npm. Para compilar hacen falta el NDK de Android, CMake 3.28+, JDK 17 y el SDK 36; los comandos están en `NATIVE-SOURCES.md`. El workflow de GitHub compila y publica las releases.

Vista previa del WebUI en el navegador (sin hooks ni escritura en Android):

```powershell
$previewDir = Join-Path (Split-Path (Get-Location).Path -Parent) 'work/copg-next-preview'
New-Item -ItemType Directory -Force -Path $previewDir | Out-Null
Copy-Item webroot $previewDir -Recurse -Force
Copy-Item module/COPG.json,module/list.json $previewDir -Force
python -m http.server 8080 --bind 127.0.0.1 --directory $previewDir
```

Después abre http://127.0.0.1:8080/webroot/.

## 📜 Créditos y licencia

Trabajo original de **Alireza Parsi**. COPG Next lo mantiene **kevxngg**. Código bajo [Apache-2.0](LICENSE); el motor de hooks incluye LSPlant (LGPL-3.0), ShadowHook (MIT) y otras dependencias con sus avisos en [engine/NOTICE.md](engine/NOTICE.md) y [NOTICE.txt](NOTICE.txt). Las fotos de teléfonos y los iconos de apps pertenecen a sus propietarios ([fuentes](webroot/images/phones/SOURCES.md)).

La [documentación archivada del original](docs/UPSTREAM.md) describe otra versión y sus servicios; no son promesas de COPG Next.
