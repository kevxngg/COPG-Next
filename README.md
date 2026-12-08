<div align="center">

<img src="module/banner.png" width="560" alt="COPG Next" />

# COPG Next

**Per-app device, CPU, GPU, identifier and region profiles for rooted Android.**
Everything is configured from a WebUI inside your root manager.

[![Release](https://img.shields.io/github/v/release/kevxngg/COPG-Next?style=for-the-badge&color=1b6b5a&label=release)](https://github.com/kevxngg/COPG-Next/releases/latest)
[![Zygisk](https://img.shields.io/badge/Zygisk-Next%20%7C%20ReZygisk-34d399?style=for-the-badge)](#requirements)
[![Android](https://img.shields.io/badge/Android-10%2B-3ddc84?style=for-the-badge&logo=android&logoColor=white)](#requirements)
[![License](https://img.shields.io/badge/license-Apache--2.0-a78bfa?style=for-the-badge)](LICENSE)

[How it works](#how-it-works) · [Requirements](#requirements) · [Install](#install) · [Features](#features) · [WebUI](#webui) · [FAQ](#faq) · [Credits](#credits-and-license)

</div>

> [!NOTE]
> **COPG Next is a fork of [COPG](https://github.com/AlirezaParsi/COPG), the original module by Alireza Parsi.**
> The idea, the config format, the game catalog and much of the WebUI come from his work. COPG Next rewrites the native engine as open source (Apache-2.0) and adds new features. It does not include, copy or unlock the original's closed binaries or PRO features. For the official module, see [Alireza Parsi's repository](https://github.com/AlirezaParsi/COPG).

## What it does

When you open an app from your list, COPG Next makes it believe it runs on a different phone: model, CPU, GPU, identifiers, SIM, location and region. The rest of the system and every other app keep seeing your real phone.

- **Per app.** Each game gets its own device and its own options.
- **No reboot.** A change applies the next time the app starts.
- **Off by default.** A fresh install touches no app until you add it.

## How it works

```mermaid
flowchart TD
    A([You open an app]) --> B{Listed in COPG.json?}
    B -- No --> C([Starts untouched])
    B -- Yes --> D[Profile applied inside<br/>this app's process only]
    D --> E[Native layer<br/>props · cpuinfo · GPU · SIM · region]
    D --> F[Java hook engine<br/>IDs · DRM · display · network]
    E --> G([App sees the spoofed device])
    F --> G
```

1. **Zygote** is the Android process every app is forked from. **Zygisk** (Zygisk Next or ReZygisk) lets a module run code at the moment zygote creates a new app.
2. COPG Next loads there. If the app is listed in `COPG.json`, it applies that app's profile **only inside that process**, before the app runs any of its own code.
3. System properties are changed through private per-process copies (copy-on-write), and the fake `/proc/cpuinfo` is mounted only in the app's mount namespace.
4. GPU strings are rewritten in the app's OpenGL ES and Vulkan calls. Identifiers, DRM, display, network and screenshot options go through a hook engine (LSPlant + ShadowHook) that is loaded **only** into apps that use them.
5. Nothing is written to system partitions and no system service is patched. Remove an app from the list and it starts clean on its next launch.

## Requirements

| | You need |
|---|---|
| **Android** | 10 or newer. Identifiers and region need Android 12+. |
| **Architecture** | ARM64 (`arm64-v8a`). The GPU and identifier engine is 64-bit only. |
| **Root** | KernelSU, APatch or Magisk. Only one of them installed. |
| **Zygisk** | [Zygisk Next](https://github.com/Dr-TSNG/ZygiskNext) or [ReZygisk](https://github.com/PerformanC/ReZygisk). On Magisk, the built-in Zygisk must be **off**. |
| **WebUI** | A manager with WebUI support: KernelSU, APatch, or [KsuWebUI](https://github.com/5ec1cff/KsuWebUIStandalone) / [MMRL](https://github.com/MMRLApp/MMRL) on Magisk. |

## Install

1. Download the ZIP from the [latest release](https://github.com/kevxngg/COPG-Next/releases/latest).
2. Flash it from your root manager (not from recovery).
3. Reboot.
4. Open the module's WebUI, go to **Library → Packages → Add**, pick the app and assign it a device.
5. Tap **⋮ → Relaunch with profile** to apply it.

The installer checks your setup and **stops with a clear message** if something is missing: recovery mode, Android older than 10, more than one root solution, Zygisk Next / ReZygisk not active (or Magisk's built-in Zygisk still on). It also detects the CPU architecture to install the right controller.

**Updates** show up in your root manager (KernelSU, APatch or Magisk) like any other module update, so you don't need to download the ZIP by hand.

The module ID is `COPG`, so it **replaces the original COPG** instead of installing next to it. Updating keeps your config, your custom CPUs and the photo cache.

## Features

| Status | Meaning |
|:---:|---|
| ✅ | Available and verified on a real phone |
| 🧪 | Implemented, not yet verified on a real phone |
| ⏳ | Planned. The editor keeps the tag when you import profiles from the original |
| ❌ | Won't be done (reason given) |

### Device and hardware

| | Feature | Tag | Notes |
|:---:|---|---|---|
| ✅ | Device profile | — | Brand, model, manufacturer, fingerprint, SDK and 16 advanced Build fields. Partial profiles keep your real values for fields they don't set. |
| ✅ | CPU | `cpu=<model>` | Fake `/proc/cpuinfo` for the app only (e.g. Snapdragon 8 Elite, 8 Elite Gen 5). Also **Lock CPU** mode. |
| ✅ | GPU | `gpu=<model>` | GPU name, vendor and IDs in OpenGL ES and Vulkan. Adreno 650–840 and Immortalis G720 / G925. When the model has driver versions, `GL_VERSION`, GLSL, EGL and the Vulkan API version change too. Covers every known read path, including the vendor driver itself ([list](docs/GPU-HOOKS.md)). `novk` limits it to OpenGL. |
| ✅ | System properties | — | Property editor, private to each process (copy-on-write). |
| ✅ | Display | `refresh=<hz>` `dpi=<n>` | Refresh rate and density the app reads. |
| ⏳ | Sensors | — | |

> The GPU spoof changes what the app *reads*. Your real GPU, its extensions and its performance stay the same.

### Identity

| | Feature | Tag | Notes |
|:---:|---|---|---|
| ✅ | Android ID | `aid=<16 hex>` | Derived from the profile, or an exact value. |
| ✅ | Boot ID | — | Stable per app, new on each boot, or fixed. |
| ✅ | GSF ID and advertising ID | — | Derived or fixed. |
| ✅ | Widevine / DRM | `drm` | L1/L2/L3 level, deviceUniqueId and systemId. License servers still see the real level. |
| ✅ | IMEI, IMSI, ICCID | `imei=` `imsi=` `iccid=` | With generators in the editor (valid Luhn IMEI). |
| ✅ | Wi‑Fi and Bluetooth MAC | `wifimac=` `btmac=` | Locally administered random MACs from the editor. |
| ⏳ | OAID | — | |
| ❌ | Fake uptime | — | Moving the boot clock breaks the app's internal timers. |

### Network, location and region

| | Feature | Tag | Notes |
|:---:|---|---|---|
| ✅ | SIM / carrier | — | Country, carrier (MCC/MNC) and name, with a virtual SIM if you have none. |
| ✅ | Location | — | Country, city (offline) or a point on the map. |
| ✅ | Region | — | Language and time zone per app, linked to the country. |
| ✅ | Cell tower | `cell=<lac>,<ci>` | Registered cell only. |
| ✅ | Per-app proxy | `proxy=<host>-<port>` | Used by HttpURLConnection and OkHttp. Apps with their own network stack ignore it. |
| ✅ | Hide VPN | `hidevpn` | The app sees no VPN transport and no tun/ppp interfaces. Traffic still goes through the VPN. |

### Privacy and app behavior

| | Feature | Tag | Notes |
|:---:|---|---|---|
| ✅ | Hide developer options and USB debugging | `hidedev` | |
| ✅ | Hide mock location | `mock` | |
| ✅ | Play Store install source | `playsrc` | Does not get past PairIP. |
| ✅ | Do Not Disturb, auto-brightness, keep screen on, stop logging while playing | original tags | |
| 🧪 | Allow screenshots | `allowss` | FLAG_SECURE is ignored inside the app. |
| ⏳ | WebView canvas fingerprint | — | The User-Agent already follows the spoofed model. |
| ❌ | Concurrent microphone | — | The system decides this, not the app. |

## Included games and devices

**29 device profiles**: REDMAGIC 9 Pro and 11 Pro, Black Shark 4 and 5 Pro, ASUS ROG Phone 6D Ultimate and 8, Xiaomi 11T Pro, 13, 13 Pro and 14, OnePlus 8 Pro and 13, Samsung Galaxy Z Fold5 and Tab S9 Ultra, Sony Xperia 1 III, Lenovo Legion Y700, realme 15 Pro, Infinix GT 50 Pro, Huawei Mate 80 Pro Max and the Google Pixel 9 and 10 lineup, plus **This phone** and **Random profile**.

**75-game catalog** from the original, all off until you enable them: Call of Duty: Mobile, PUBG Mobile and New State, Free Fire, Mobile Legends, Honor of Kings, Arena of Valor, Wild Rift, Delta Force, Arena Breakout, Fortnite, Wuthering Waves, Brawl Stars, EA Sports FC Mobile and many more.

Extra FPS or graphics options depend on each game and its servers. COPG Next does not guarantee them.

## WebUI

- **Home**: module, Zygisk, root and kernel status, and profile count.
- **Library**: devices and packages with search, brand filters and sorting. **Share** a device as a JSON file and **import** it on another phone (serials and Android ID are left out).
- **Per-app actions** (⋮): edit, relaunch with profile, force stop, clear data or uninstall. Destructive actions always ask first.
- **Settings**: light, dark or AMOLED theme, accent color (including a neutral Graphite), 8 languages, integration status (Zygisk, root, engine), backup and a one-tap **bug report** that redacts fixed IDs.

## FAQ

**Do I need to reboot after changing a profile?**
No. Close and reopen the app, or use ⋮ → Relaunch with profile. A reboot is only needed after installing or updating the module.

**Is it undetectable by anti-cheats?**
No promise. The hook engine only loads into apps that use GPU, identifier, DRM or network options.

**Does it work alongside LSPosed or Vector?**
GPU spoofing and everything that doesn't need Java hooks, yes. If LSPosed/Vector already hooks ART in the same app, COPG's Java engine steps aside so the app doesn't hang: DRM, display, IMEI/MAC, proxy, Hide VPN and screenshots won't apply in that app. Remove the app from your Xposed modules' scope if you need them. Games with strict anti-cheats are at your own risk.

**I enabled GPU spoofing but the game still shows my real GPU.**
Some games save the GPU the first time they run. Clear the game's data (or just its device-info cache) after turning the spoof on. To see where a game reads the GPU, run `adb logcat -s COPGEngine` while it starts; see the [GPU hook point list](docs/GPU-HOOKS.md).

**I enabled GPU spoofing and the game crashes or looks wrong.**
The game may be enabling features of the other GPU that your driver lacks. Turn the option off or try another model.

**Does it include the original's PRO features?**
No. COPG Next has its own engine. What's still missing is marked above and in the [comparison with the original](docs/UPSTREAM-COMPATIBILITY.md).

**Will it work on my ROM?**
It's tested on ARM64 with Android 13 and 16, KernelSU and Zygisk Next. Other setups may work but aren't certified.

## Building from source

Releases are built by GitHub Actions. To build or work on it yourself, see the [development guide](DEVELOPMENT.md) and [native sources](NATIVE-SOURCES.md) (Android NDK, CMake 3.28+, JDK 17 and SDK 36). The WebUI and its tests need no npm packages:

```sh
node --test tests/*.test.cjs
```

## Credits and license

- **[Alireza Parsi](https://github.com/AlirezaParsi)**: author of COPG, the original module this project comes from.
- **[kevxngg](https://github.com/kevxngg)**: COPG Next maintainer, open engine and new features.

Code is licensed under [Apache-2.0](LICENSE). The hook engine bundles LSPlant (LGPL-3.0, as a separate library), ShadowHook (MIT) and xDL (MIT); full notices are in [engine/NOTICE.md](engine/NOTICE.md) and [NOTICE.txt](NOTICE.txt). Phone photos and app icons belong to their owners ([sources](webroot/images/phones/SOURCES.md)).

The [archived documentation of the original](docs/UPSTREAM.md) describes a different version and its services; it is not a promise of COPG Next.

Bugs and ideas: [open an issue](https://github.com/kevxngg/COPG-Next/issues).
