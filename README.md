<div align="center">

<img src="module/banner.png" width="560" alt="COPG Next banner" />

# 🎮 COPG Next — Open-Source Per-App Device Spoofing

**Give every game and app its own phone: device, CPU, GPU, identifiers, SIM and region.<br/>
Open-source engine · Per-app only · No reboot · Managed from a WebUI.**

<br>

[![Release](https://img.shields.io/github/v/release/kevxngg/COPG-Next?style=for-the-badge&color=818cf8&label=version)](https://github.com/kevxngg/COPG-Next/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/kevxngg/COPG-Next/total?style=for-the-badge&color=f59e0b)](https://github.com/kevxngg/COPG-Next/releases)
[![Zygisk](https://img.shields.io/badge/Zygisk-Next%20%7C%20ReZygisk%20%7C%20NeoZygisk%20%7C%20Magisk-34d399?style=for-the-badge)](#-requirements)
[![Android](https://img.shields.io/badge/Android-10%2B-3ddc84?style=for-the-badge&logo=android&logoColor=white)](#-requirements)
[![License](https://img.shields.io/badge/license-Apache--2.0-a78bfa?style=for-the-badge)](LICENSE)

<a href="#-install"><img src="https://img.shields.io/badge/⬇_Install-818cf8?style=for-the-badge" alt="Install" /></a>
<a href="#-features"><img src="https://img.shields.io/badge/🧰_Features-1f2937?style=for-the-badge" alt="Features" /></a>
<a href="#-webui"><img src="https://img.shields.io/badge/🖥_WebUI-1f2937?style=for-the-badge" alt="WebUI" /></a>
<a href="https://kevxngg.github.io/copg-next-site/webui/"><img src="https://img.shields.io/badge/📖_Guide-1f2937?style=for-the-badge" alt="WebUI guide" /></a>
<a href="#-faq"><img src="https://img.shields.io/badge/❓_FAQ-1f2937?style=for-the-badge" alt="FAQ" /></a>
<a href="https://github.com/kevxngg/COPG-Next/issues"><img src="https://img.shields.io/badge/🐞_Report_a_bug-1f2937?style=for-the-badge" alt="Issues" /></a>
<a href="https://t.me/copgnext"><img src="https://img.shields.io/badge/Join_on_Telegram-1f2937?style=for-the-badge&logo=telegram&logoColor=white" alt="Join on Telegram" /></a>

</div>

> [!NOTE]
> **COPG Next is a fork of [COPG](https://github.com/AlirezaParsi/COPG), the original module by Alireza Parsi.**
> The idea, the config format, the game catalog and much of the WebUI come from his work. COPG Next rewrites the native engine as open source (Apache-2.0) and adds new features. It does not include, copy or unlock the original's closed binaries or PRO features. For the official module, see [Alireza Parsi's repository](https://github.com/AlirezaParsi/COPG).

> [!TIP]
> **Want every original feature?** We recommend the original COPG with an official **COPG PRO** license from **[vendors.copg.my](https://vendors.copg.my)**. It unlocks the full original feature set (the license works with the original module, not with COPG Next) and directly supports Alireza Parsi, the developer who created COPG. 💜

---

## 📰 Latest release — v0.1.2

*A page for every device with its games first, clearer editors, and real game resolution.*

| Type | What changed |
|---|---|
| 📱 **New** | **Device page:** tap a device to see its games, open them, add several at once and compare your real phone with the simulated one. |
| ✏️ **New** | **New device and app editors:** options in groups that say what they have on, with Save always in view. |
| 🖥️ **New** | **Game resolution:** Android really draws the game at 85, 70 or 50 % of your screen, so the GPU works less. Android 12 or newer. |
| 🎮 **New** | **A suggested device for 13 of the new games**, to make their higher FPS and graphics options appear. They are marked *To try*: tell us which ones work. |
| 🗂️ **Improved** | **Library cards** show the processor, the games and what each app sees, with an **Open** button. |
| 🧠 **Fix** | The **CPU Spoof** type of app lets you choose the CPU model again. |

<details>
<summary><b>v0.1.1</b></summary>

<br>

| Type | What changed |
|---|---|
| 🧠 **Fix** | **CPU spoof:** the CPU you pick now names the whole chip, not only `/proc/cpuinfo`. |
| 🕵️ **Fix** | **Fewer traces of the real phone:** the copies Android keeps per partition, the other names of the Android version, the USB debugging state and the list of real CPU speeds. |
| ⚡ **Improved** | **Faster WebUI:** the Library, the search and the app picker no longer freeze while long lists load. |
| 🚀 **Improved** | **Faster app starts:** apps that are not in your list no longer load the whole configuration. |
| 🔤 **New** | **Choose the WebUI font:** Figtree, your phone's own, an iPhone style or a Pixel style. |
| 📱 **New** | **Home shows your phone's hardware:** model, processor, GPU, RAM and screen. |

</details>

<details>
<summary><b>v0.1.0</b></summary>

<br>

| Type | What changed |
|---|---|
| 🦎 **New** | **New logo:** a chameleon that changes colour, on the module icon, the banner, the opening animation and the home screen. |
| 🧬 **New** | **One chip everywhere:** `ro.board.platform` follows the device you pick, and the optional `sysfs` switch makes the phone's own system files (GPU model, chip number, core type, top speed) match too, for that app only. |
| 🧠 **New** | **More real chips:** CPUs for Snapdragon 865, 888, 8 Gen 1, 8+ Gen 1, 8 Gen 2 and Tensor G5, and GPUs for Pixel 9 and Pixel 10. |
| 📋 **New** | **Copy settings to another app** from the ⋮ menu. IMEI, MACs and other exact IDs are never copied. |
| 🔬 **Fix** | **Real data:** 16 device profiles, 9 CPU profiles and the OpenGL version texts were corrected from real phones. If you never edited a profile, the WebUI offers you the corrected one. |
| 💾 **Fix** | **RAM** is now also changed in `/proc/meminfo`, where native games read it. |
| 📦 **Improved** | The **installer** text reads well in every manager, and the **spoof report** also checks the platform and the system files. |

</details>

<details>
<summary><b>v0.0.9</b></summary>

<br>

| Type | What changed |
|---|---|
| 📱 **New** | **Picking a device sets its chip:** the CPU and GPU switch to that phone's own, or turn off when COPG Next doesn't ship them. |
| 💾 **New** | **RAM** is chosen from 4, 6, 8, 12, 16, 24 or 32 GB buttons. |
| 🔎 **Fix** | The **spoof report** no longer misses COPG's lines in games that write a lot to the system log. |

</details>

<details>
<summary><b>v0.0.8</b></summary>

<br>

| Type | What changed |
|---|---|
| 🔋 **Fix** | **Battery drain:** the background controller polled the system several times a second, even with no game open. It now sleeps until the config changes or a tagged game starts, and only counts a game when the process really belongs to that app. A watchdog restarts it if it ever stops. |
| 🧩 **New** | **32-bit games:** the GPU and identifier engine now also ships for `armeabi-v7a`. |
| 🎛️ **New** | **4 tweaks:** `ram=<GB>` (memory the app sees), `nothermal` (no thermal throttling warnings), `gamemode` (Android game mode set to performance) and `hdr` (HDR display). |
| 📍 **Improved** | **Location** now also reaches apps that use Google Play services (fused location). Proxy and time zone stay applied when the system changes them. |
| 🎨 **Improved** | **More believable GPU:** Vulkan also reports the driver of the spoofed GPU vendor. |
| 💾 **New** | **Safer WebUI:** automatic config backups (last 10, root-only), **Undo** after a save, rollback and a clear error if a save fails, a config that can't be read is never overwritten, **Relaunch now** after editing a running app, and a richer spoof report. Typing no longer stutters. |
| 📦 **Improved** | **Installer:** its own screen with device, root and Zygisk info and a file check; accepts NeoZygisk and Magisk's built-in Zygisk. New 3D opening animation. |

</details>

<details>
<summary><b>v0.0.7</b></summary>

<br>

| Type | What changed |
|---|---|
| 🐞 **Fix** | **No profile applied with Zygisk Next 1.5.3.** The configuration is now read through the module folder Zygisk provides, which works with every Zygisk Next and ReZygisk version. |
| 🔎 **Improved** | **Spoof report history:** the last five reports of each app are saved with their date. |

</details>

<details>
<summary><b>v0.0.6</b></summary>

<br>

| Type | What changed |
|---|---|
| 🐞 **Fix** | CPU and GPU now follow the device when you switch an app to another device; values picked by hand and **Block CPU** are kept. |
| 🔎 **New** | **Spoof report** (**⋮ → Spoof report**) with **Applied / Partly / Not applied** per part, and **conflict warnings** (LSPosed/Vector scope, module disabled, no Zygisk in the app). |
| 📱 **New** | **REDMI K100 Pro Max** profile (185 Hz, Snapdragon 8 Elite Gen 5 + Adreno 840). |
| 🎨 **Improved** | 3D opening animation (can be turned off), 13 accent colours plus a custom colour slider. |

</details>

> **Known issue:** if a game shows the wrong refresh rate or real IDs, run the spoof report first. The most common cause is another LSPosed/Vector module that has the game in its scope; remove the game from that module's scope and relaunch it. If the report says the app is *not in the saved configuration* and you are on v0.0.6 or older with Zygisk Next 1.5.3, update to v0.0.7.

Full history: [changelog.md](changelog.md).

---

## ✨ Why COPG Next?

When you open an app from your list, COPG Next makes it believe it runs on a different phone. Games that keep high-FPS modes, HD graphics or premium tiers for specific flagships can see one of those flagships instead. The rest of the system and every other app keep seeing your real phone.

<table>
<tr>
<td width="50%" valign="top">

**🔓 Fully open source**<br/>
The native engine, the Java hook engine and the WebUI are all in this repo under Apache-2.0. No closed binaries.

**🎯 Per app, nothing else**<br/>
Each app gets its own device and options. Nothing is written to system partitions and no system service is patched.

</td>
<td width="50%" valign="top">

**⚡ No reboot**<br/>
A change applies the next time the app starts. Use **⋮ → Relaunch with profile** to apply it right away.

**🧩 Driver-level GPU spoof**<br/>
OpenGL ES, Vulkan, EGL and the vendor driver itself, with a [list of every read path](docs/GPU-HOOKS.md) and a log that shows which one each app used.

**🆕 New content without updating**<br/>
New device profiles, games, phone photos, CPUs and GPUs arrive from this repo. The WebUI lists each one by name before you add it.

</td>
</tr>
</table>

---

## ⚙️ How it works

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

<details>
<summary><b>Step by step</b></summary>

<br>

1. **Zygote** is the Android process every app is forked from. **Zygisk** (Zygisk Next or ReZygisk) lets a module run code at the moment zygote creates a new app.
2. COPG Next loads there. If the app is listed in `COPG.json`, it applies that app's profile **only inside that process**, before the app runs any of its own code.
3. System properties are changed through private per-process copies (copy-on-write), and the fake `/proc/cpuinfo` is mounted only in the app's mount namespace.
4. GPU strings are rewritten in the app's OpenGL ES and Vulkan calls. Identifiers, DRM, display, network and screenshot options go through a hook engine (LSPlant + ShadowHook) that is loaded **only** into apps that use them.
5. Remove an app from the list and it starts clean on its next launch.

</details>

---

## 🧰 Features

> **Legend** — ✅ available and verified on a real phone · 🧪 implemented, not yet verified on a real phone · ⏳ planned (the editor keeps the tag when you import profiles from the original) · ❌ won't be done (reason given)

<details open>
<summary><b>🎯 Device &amp; hardware</b></summary>

<br>

| | Feature | Tag | Notes |
|:---:|---|---|---|
| ✅ | **Device profile** | — | Brand, model, manufacturer, fingerprint, SDK and 16 advanced Build fields. Partial profiles keep your real values for fields they don't set. Picking a device in the editor also turns on its real chip's CPU and GPU when COPG Next ships them (e.g. REDMAGIC 11 Pro → Snapdragon 8 Elite Gen 5 + Adreno 840), and switching to another device switches them too, unless you picked them by hand. |
| ✅ | **CPU** | `cpu=<model>` | Fake `/proc/cpuinfo` for the app only, taken from real phones: Snapdragon 865 to 8 Elite Gen 5, Tensor G5, Dimensity, Kirin and Xring. Also **Block CPU** mode. |
| ✅ | **GPU** | `gpu=<model>` | GPU name, vendor and IDs in OpenGL ES and Vulkan. Adreno 650–840, Immortalis G720 / G925, Mali-G715 (Pixel 9) and PowerVR DXT (Pixel 10). When the model has driver versions, `GL_VERSION`, GLSL, EGL and the Vulkan API version change too. Covers every known read path, including the vendor driver ([list](docs/GPU-HOOKS.md)). `novk` limits it to OpenGL. |
| ✅ | **Chip in system files** | `sysfs` | GPU model, chip number, core type and top speed in `/sys`, matching the chosen CPU and GPU. Private to the app. |
| ✅ | **System properties** | — | Property editor, private to each process (copy-on-write). `ro.board.platform` follows the profile's chip on its own, unless the phone needs the real one to load its graphics driver. |
| ✅ | **Display** | `refresh=<hz>` `dpi=<n>` | Refresh rate and density the app reads. |
| ✅ | **Game resolution** | `scale=<30–90>` | Android really draws the game at that percentage of your screen (steps of 5) and enlarges it: a bit less sharp, less work for the GPU. Uses Android's own per-app switch, so it needs Android 12 or newer. Checked on Android 16; the same code is in Android 12 to 17. |
| ⏳ | Sensors | — | |

> The GPU spoof changes what the app *reads*. Your real GPU, its extensions and its performance stay the same.

</details>

<details>
<summary><b>🧬 Identity</b></summary>

<br>

| | Feature | Tag | Notes |
|:---:|---|---|---|
| ✅ | **Android ID** | `aid=<16 hex>` | Derived from the profile, or an exact value. |
| ✅ | **Boot ID** | — | Stable per app, new on each boot, or fixed. |
| ✅ | **GSF ID and advertising ID** | — | Derived or fixed. |
| ✅ | **Widevine / DRM** | `drm` | L1/L2/L3 level, deviceUniqueId and systemId. License servers still see the real level. |
| ✅ | **IMEI, IMSI, ICCID** | `imei=` `imsi=` `iccid=` | With generators in the editor (valid Luhn IMEI). |
| ✅ | **Wi‑Fi and Bluetooth MAC** | `wifimac=` `btmac=` | Locally administered random MACs from the editor. |
| ⏳ | OAID | — | |
| ❌ | Fake uptime | — | Moving the boot clock breaks the app's internal timers. |

</details>

<details>
<summary><b>📡 Network, location &amp; region</b></summary>

<br>

| | Feature | Tag | Notes |
|:---:|---|---|---|
| ✅ | **SIM / carrier** | — | Country, carrier (MCC/MNC) and name, with a virtual SIM if you have none. |
| ✅ | **Location** | — | Country, city (offline) or a point on the map. Also applies to locations from Google Play services (fused location). |
| ✅ | **Region** | — | Language and time zone per app, linked to the country. |
| ✅ | **Cell tower** | `cell=<lac>,<ci>` | Registered cell only. |
| ✅ | **Per-app proxy** | `proxy=<host>-<port>` | Used by HttpURLConnection and OkHttp. Apps with their own network stack ignore it. |
| ✅ | **Hide VPN** | `hidevpn` | The app sees no VPN transport and no tun/ppp interfaces. Traffic still goes through the VPN. |

</details>

<details>
<summary><b>🔒 Privacy &amp; app behavior</b></summary>

<br>

| | Feature | Tag | Notes |
|:---:|---|---|---|
| ✅ | **Hide developer options and USB debugging** | `hidedev` | |
| ✅ | **Hide mock location** | `mock` | |
| ✅ | **Play Store install source** | `playsrc` | Does not get past PairIP. |
| 🧪 | Allow screenshots | `allowss` | FLAG_SECURE is ignored inside the app. |
| ⏳ | WebView canvas fingerprint | — | The User-Agent already follows the spoofed model. |
| ❌ | Concurrent microphone | — | The system decides this, not the app. |

</details>

<details>
<summary><b>🎛️ Comfort tweaks</b></summary>

<br>

| | Feature | Tag | Notes |
|:---:|---|---|---|
| ✅ | **Do Not Disturb, auto-brightness, keep screen on, stop logging** while a tagged game is open | original tags | Restored when you leave the game. The controller sleeps while no tagged game is open. |
| ✅ | **RAM** | `ram=<GB>` | Total memory (1–32 GB) and memory class the app reads, in Android's API and in `/proc/meminfo`. Games that pick quality presets by RAM see the new value. |
| ✅ | **No thermal throttling hints** | `nothermal` | The app always sees a cool thermal state and battery temperature. The phone's real thermal protection stays on; it may run hotter. |
| ✅ | **Game mode** | `gamemode` | Android's game mode reads as *performance*. |
| ✅ | **HDR display** | `hdr` | The app sees an HDR10/HLG, wide-colour screen. |

</details>

---

## 🎮 Included games &amp; devices

<div align="center">

| 📱 **34 device profiles** | 🕹️ **92-game catalog** |
|---|---|
| REDMAGIC 9 Pro and 11 Pro · REDMI K100 Pro Max · Black Shark 4 and 5 Pro · ROG Phone 6D Ultimate, 8 and 9 Pro · Xiaomi 11T Pro, 13, 13 Pro and 14 · OnePlus 8 Pro, 13 and 15 · Galaxy S25 Ultra, S24 Ultra, Z Fold5 and Tab S9 Ultra · Xperia 1 III · Legion Y700 · realme 15 Pro · Infinix GT 50 Pro · Mate 80 Pro Max · Pixel 9 and 10 lineup · **This phone** · **Random profile** | Call of Duty: Mobile · PUBG Mobile · Free Fire · Mobile Legends · Honor of Kings · Arena of Valor · Wild Rift · Delta Force · Arena Breakout · Fortnite · Brawl Stars · EA Sports FC Mobile · _and many more_. All off until you enable them. |

</div>

New devices and games are added to this repo over time; the WebUI offers them on its own (see [Online content updates](#-online-content-updates)), so you don't have to wait for a module update.

> Extra FPS or graphics options depend on each game and its servers. COPG Next does not guarantee them.

---

## 🖼️ Screenshots

<div align="center">
<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/screenshots/home.jpg" alt="Home: Status &amp; versions" />
      <br><sub><b>Home</b> · Status &amp; versions</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/devices.jpg" alt="Library: Devices" />
      <br><sub><b>Library</b> · Devices</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/hardware.jpg" alt="Hardware: CPU, GPU &amp; RAM" />
      <br><sub><b>Hardware</b> · CPU, GPU &amp; RAM</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/report.jpg" alt="Spoof report: What the app really sees" />
      <br><sub><b>Spoof report</b> · What the app really sees</sub>
    </td>
  </tr>
</table>
</div>

### 📖 [WebUI guide — every option explained](https://kevxngg.github.io/copg-next-site/webui/)

What each option is for and how it works, in plain words and with more screenshots. The page opens in your browser's language (12 available).

| Section | What you'll find |
|---|---|
| [Start here](https://kevxngg.github.io/copg-next-site/webui/#start) | Choosing a device profile, and the Device, CPU Spoof and Block CPU Spoof types |
| [Hardware](https://kevxngg.github.io/copg-next-site/webui/#hardware) | CPU, GPU, chip in system files, display, HDR, RAM, thermal, game mode |
| [Identifiers](https://kevxngg.github.io/copg-next-site/webui/#ids) | Android ID, Boot ID, GSF, advertising ID, Widevine, IMEI / IMSI / ICCID, MAC |
| [SIM, place & network](https://kevxngg.github.io/copg-next-site/webui/#network) | Carrier, location, language and time zone, cell tower, proxy, VPN |
| [System & app](https://kevxngg.github.io/copg-next-site/webui/#system) | COW Prop Spoof, developer options, mock location, install source, screenshots |
| [While you play](https://kevxngg.github.io/copg-next-site/webui/#comfort) | Do Not Disturb, brightness, screen on, logging |
| [The ⋮ menu](https://kevxngg.github.io/copg-next-site/webui/#actions) | Edit, copy settings, relaunch, force stop, clear data, remove |
| [Spoof report](https://kevxngg.github.io/copg-next-site/webui/#report) | How to read it and compare runs |
| [Devices](https://kevxngg.github.io/copg-next-site/webui/#devices) | Add, edit, share, import and receive new ones |
| [Settings](https://kevxngg.github.io/copg-next-site/webui/#settings) | Theme, animation, language, new content, backup, bug report |

---

## 📦 Install

### 📋 Requirements

| | You need |
|---|---|
| **Android** | 10 to 17. Identifiers and region need Android 12+. |
| **Architecture** | ARM64 (`arm64-v8a`) or 32-bit ARM (`armeabi-v7a`). 32-bit games are supported on both. |
| **Root** | ![KernelSU](https://img.shields.io/badge/KernelSU-7D4698?style=flat) ![APatch](https://img.shields.io/badge/APatch-4285F4?style=flat) ![Magisk](https://img.shields.io/badge/Magisk-00B39B?style=flat) — only one of them installed. |
| **Zygisk** | [Zygisk Next](https://github.com/Dr-TSNG/ZygiskNext), [ReZygisk](https://github.com/PerformanC/ReZygisk), [NeoZygisk](https://github.com/JingMatrix/NeoZygisk) or Magisk's built-in Zygisk. |
| **WebUI** | KernelSU or APatch manager, or [KsuWebUI](https://github.com/5ec1cff/KsuWebUIStandalone) / [MMRL](https://github.com/MMRLApp/MMRL) on Magisk. |

### 🚀 Steps

1. Download the ZIP from the [latest release](https://github.com/kevxngg/COPG-Next/releases/latest).
2. Flash it from your root manager → **Modules → Install from storage** (not from recovery).
3. **Reboot.**
4. Open the module's WebUI, go to **Library → Packages → Add**, pick the app and assign it a device. If that device's chip ships with COPG Next, its CPU and GPU turn on by themselves.
5. Tap **⋮ → Relaunch with profile** to apply it.

<details>
<summary><b>What the installer checks</b></summary>

<br>

The installer shows the phone (model, Android, architecture), the root manager and the Zygisk in use, then a checklist: every file is verified against its checksum, the engine and controller for your architecture are installed and the others removed, and your config is kept. It **stops with a clear message** if something is wrong: recovery mode, Android older than 10, more than one root solution, no Zygisk active, or a damaged download.

</details>

> 🔄 **Updates** show up in your root manager like any other module update. The module ID is `COPG`, so it **replaces the original COPG** instead of installing next to it, and updating keeps your config, your custom CPUs and the photo cache.

---

## 🖥️ WebUI

A no-reboot control panel built into the module. On **KernelSU** and **APatch** it opens straight from the manager. Every option is explained in the [WebUI guide](https://kevxngg.github.io/copg-next-site/webui/).

- 🏠 **Home** — module, Zygisk, root and kernel status, profile count, and a **New content available** card when the repo has something new.
- 📋 **Library** — devices and packages with search, brand filters and sorting. **Share** a device as a JSON file and **import** it on another phone (serials and Android ID are left out).
- ⋮ **Per-app actions** — spoof report, edit, copy settings to another app, relaunch with profile, force stop, clear data or uninstall. Destructive actions always ask first.
- 🔎 **Spoof report** — opens the app for a few seconds and shows what it really sees (device, CPU, GPU, system files, Java runtime), what isn't applied and why, and modules that get in the way, such as an LSPosed/Vector module scoping the same app.
- 🎨 **Settings** — light, dark or AMOLED theme, 13 accent colours (including a neutral Graphite) plus a **Custom** colour slider, opening animation on/off, 8 languages, **Check for new content** and **Check now**, integration status (Zygisk, root, engine), backup and a one-tap **bug report** that redacts fixed IDs.
- 💾 **Safe saves** — every save is checked and written in one step; if it fails you see why and nothing is lost. The last 10 configs are backed up automatically to a root-only folder, a save can be undone from the snackbar, and editing an app that is running offers **Relaunch now**.

### 🆕 Online content updates

When the WebUI opens with internet, it compares your phone with this repo (at most every 10 minutes) and looks for new **device profiles**, **catalog games**, **phone photos**, **CPU models** and **GPU models**.

1. Home shows **New content available** with a short count. **Not now** hides it until something else is new.
2. **See what's new** lists every item by name, grouped by type.
3. **Update** downloads only those items and then shows what was added.

Your profiles, assigned apps, tags and custom models are never changed without asking. When the repo **corrects** a profile (a wrong value fixed) or **retires** one, the list shows it with a checkbox: a corrected profile is only offered if yours is still exactly a version the repo published, and a retired one only if you never edited it and no app is assigned to it. Untick anything you want to keep as it is and it won't be offered again. Every file is checked before it's saved (JSON shape, webp photo size, cpuinfo format, safe file names), and downloads only use connections that verify the HTTPS certificate. It works on every phone, with or without `curl`: if the WebUI can't download a file itself, COPG Next uses its own small downloader with Android's HTTPS client and the system's trusted certificates. **Settings → Check now** looks right away; **Settings → Check for new content** turns the automatic check off.

<details>
<summary><b>⚙️ Advanced — edit profiles by hand</b></summary>

<br>

The WebUI is the recommended way, but you can also edit `/data/adb/modules/COPG/COPG.json` directly:

```json
{
  "PACKAGES_REDMAGIC_11_PRO": [
    "com.example.game:cpu=sd8elite_g5:gpu=adreno840"
  ],
  "PACKAGES_REDMAGIC_11_PRO_DEVICE": {
    "BRAND": "REDMAGIC",
    "MODEL": "NX809J",
    "FINGERPRINT": "REDMAGIC/NX809J-UN/NX809J:16/..."
  }
}
```

Package **tags** are colon suffixes; each one is listed in the [features](#-features) tables above.

</details>

---

## ❓ FAQ

<details>
<summary><b>🔁 Do I need to reboot after changing a profile?</b></summary>
<br>
No. Close and reopen the app, or use ⋮ → Relaunch with profile. A reboot is only needed after installing or updating the module.
</details>

<details>
<summary><b>🛡️ Is it undetectable by anti-cheats?</b></summary>
<br>
No promise. The hook engine only loads into apps that use GPU, identifier, DRM or network options. Games with strict anti-cheats are at your own risk.
</details>

<details>
<summary><b>🧩 Does it work alongside LSPosed or Vector?</b></summary>
<br>
GPU spoofing and everything that doesn't need Java hooks, yes. If LSPosed/Vector already hooks ART in the same app, COPG's Java engine steps aside so the app doesn't hang: DRM, display, IMEI/MAC, proxy, Hide VPN and screenshots won't apply in that app. Remove the app from your Xposed modules' scope if you need them.
</details>

<details>
<summary><b>🎨 I enabled GPU spoofing but the game still shows my real GPU.</b></summary>
<br>
Some games save the GPU the first time they run. Clear the game's data (or just its device-info cache) after turning the spoof on. To see where a game reads the GPU, run <code>adb logcat -s COPGEngine</code> while it starts; see the <a href="docs/GPU-HOOKS.md">GPU hook point list</a>.
</details>

<details>
<summary><b>💥 I enabled GPU spoofing and the game crashes or looks wrong.</b></summary>
<br>
The game may be enabling features of the other GPU that your driver lacks. Turn the option off or try another model.
</details>

<details>
<summary><b>💎 Does it include the original's PRO features?</b></summary>
<br>
No. COPG Next has its own engine. What's still missing is marked above and in the <a href="docs/UPSTREAM-COMPATIBILITY.md">comparison with the original</a>. If you want the original PRO features, get the official <b>COPG PRO</b> license at <a href="https://vendors.copg.my">vendors.copg.my</a>; it also supports the original developer.
</details>

<details>
<summary><b>🆕 How do I get new devices and games?</b></summary>
<br>
Open the WebUI with internet (or tap <b>Settings → Check now</b>). If this repo has new profiles, games, photos, CPUs or GPUs, Home shows <b>New content available</b>; tap <b>See what's new</b>, then <b>Update</b>. Bigger changes to the engine still come as module updates in your root manager.
</details>

<details>
<summary><b>📱 Will it work on my ROM?</b></summary>
<br>
It's tested on ARM64 with Android 13 and 16 (most recently a Redmi Note 13 on Android 16 with KernelSU 3.3 and Zygisk Next 1.5.3, playing Fortnite). Other setups, including 32-bit phones and Android 17, may work but aren't certified.
</details>

---

## 🛠️ Building from source

Releases are built by GitHub Actions. To build or work on it yourself, see the [development guide](DEVELOPMENT.md) and [native sources](NATIVE-SOURCES.md) (Android NDK, CMake 3.28+, JDK 17 and SDK 36). The WebUI and its tests need no npm packages:

```sh
node --test tests/*.test.cjs
```

---

## 🙏 Credits &amp; license

| | |
|---|---|
| **[Alireza Parsi](https://github.com/AlirezaParsi)** | Author of COPG, the original module this project comes from. Support him with a [COPG PRO license](https://vendors.copg.my). |
| **[kevxngg](https://github.com/kevxngg)** | COPG Next maintainer, open engine and new features. |

Code is licensed under [Apache-2.0](LICENSE). The hook engine bundles LSPlant (LGPL-3.0, as a separate library), ShadowHook (MIT) and xDL (MIT); full notices are in [engine/NOTICE.md](engine/NOTICE.md) and [NOTICE.txt](NOTICE.txt). Phone photos and app icons belong to their owners ([sources](webroot/images/phones/SOURCES.md)).

The [archived documentation of the original](docs/UPSTREAM.md) ([中文](docs/UPSTREAM.zh.md)) and its [changelog before the fork](docs/UPSTREAM-CHANGELOG.md) describe a different version and its services; they are not a promise of COPG Next.

---

## 📈 Star history

<div align="center">

[![Star History Chart](https://api.star-history.com/svg?repos=kevxngg/COPG-Next&type=Date)](https://star-history.com/#kevxngg/COPG-Next&Date)

</div>

---

<div align="center">

**If COPG Next helped your games or apps, drop a ⭐ — it really helps!**

[🐞 Report a bug](https://github.com/kevxngg/COPG-Next/issues) · [📦 Releases](https://github.com/kevxngg/COPG-Next/releases) · [📝 Changelog](changelog.md)

</div>
