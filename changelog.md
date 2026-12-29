# COPG Next
Fork of [COPG](https://github.com/AlirezaParsi/COPG) by AlirezaParsi. This file lists COPG Next releases only; the original COPG history before the fork is in [docs/UPSTREAM-CHANGELOG.md](docs/UPSTREAM-CHANGELOG.md).
- Issues: https://github.com/kevxngg/COPG-Next/issues
---
## v0.1.2
*A page for every device with its games first, clearer editors, real game resolution, and suggested devices for 13 games.*

### New
*   **Device page:** tap a device to see the games that use it. Each one says how its last spoof report went (*Checked today*, *It saw your real processor*…) and has an **Open** button that opens it with the profile.
*   **Add games** picks several apps at once and tells you which ones already use another device. They move with their own options and get the processor and GPU of the new device. You can undo it.
*   **Real and simulated:** compares your phone's model, processor, GPU and Android version with the device. If a device does not change something, it says so.
*   **New device editor** in five groups (identity, processor and GPU, Android, identifiers, advanced), each summed up in one line, with Save always in view. The processor is picked from a list, and its games follow the change. It warns when the Android version contradicts the fingerprint or the processor is not the one of that model, and fixes it with one tap.
*   **New app editor:** the app and the device it is **seen as** come first, with their pictures. The options are in groups that say what they have on (*Snapdragon 8 Gen 3 · Adreno 750*, *120 Hz*), and Save is always in view.
*   **Game resolution** (`scale=<percent>`), in *Screen and performance* of the app editor: High (85 %), Medium (70 %) or Low (50 %). Android really draws the game with fewer pixels and enlarges it to your screen, so the GPU works less and the picture is a bit less sharp. Turn it off to go back to the original; uninstalling the module does it too. Android 12 or newer (checked on Android 16).
*   **App cards** say in one line what the game sees. Installed games have an **Open** button (**Activate** if they are not on yet), and a card warns when the last spoof report found a problem.
*   **Library:** device cards show their processor and the icons of their games, and there is an **In use** filter. Edit, share and delete are now in the ⋮ menu.
*   **A device for 13 of the new games**, chosen to make their higher FPS and graphics options appear: Genshin Impact, Honkai: Star Rail, CarX Street and Standoff 2 (ROG Phone 8), Racing Master, Identity V, Once Human, Infinity Nikki and Duet Night Abyss (REDMAGIC 9 Pro), eFootball and NTE (OnePlus 15), Roblox (Galaxy S25 Ultra) and The Division Resurgence (Galaxy S24 Ultra). Each one also sets the matching CPU, GPU, system properties and a 120 Hz screen.
*   They are marked **To try**, because nobody has confirmed them yet. **Activate all** leaves them out: open the game's menu in the Library and tap Activate. Tell us which ones work.

### Fixes
*   The **CPU Spoof** type of app now lets you choose the CPU model: its selector was hidden.

## v0.1.1
*The CPU you pick now shows everywhere, fewer traces of the real phone, and a faster WebUI.*

### Faster
*   **WebUI:** the Library, the search and the app picker no longer freeze while long lists load. Rows, app names and icons now arrive in small steps.
*   **Opening apps:** apps that are not in your list no longer make COPG Next read its whole configuration, so it adds under 1 ms to their start on a Redmi Note 13 (it was 3 to 6 ms).

### New
*   **Choose the WebUI font** in Settings: Figtree (the new default), your phone's own font, an iPhone style (Inter) or a Pixel style (Google Sans Flex). They ship inside the module, so nothing is downloaded. Arabic, Persian, Thai and Chinese always use your phone's font.
*   **Home shows your phone's hardware:** real model, processor, GPU, RAM and screen, in the System list.
*   **17 more games in the catalog:** Genshin Impact, Honkai: Star Rail, Zenless Zone Zero, Infinity Nikki, NTE: Neverness to Everness, Arknights: Endfield, The Division Resurgence, Racing Master, Roblox, ANANTA, eFootball, CarX Street, Once Human, Duet Night Abyss, Persona 5: The Phantom X, Standoff 2 and Identity V. They start inactive and without a suggested device: open the game in the Library and pick the one you want.

### Fixes
*   **Real phone in partition properties:** with **COW Prop Spoof** on, Android's copies of the identity for each partition (`ro.product.vendor.model`, `ro.system.build.fingerprint` and similar) still named the real phone. They now follow the device you picked, and so do the build description and the maker's own name fields.
*   **Android version:** `RELEASE_OR_CODENAME`, `RELEASE_OR_PREVIEW_DISPLAY` and the full SDK number now match the version of the device you picked.
*   **Game icons:** High Energy Heroes, New State, Infinity Ops, Apex Legends Mobile, Epic Games Store and the Xiaomi edition of Mobile Legends had no picture.
*   **Hide developer options:** when USB was used only for debugging, apps could still read `adb` in the USB properties.
*   **Chip in system files** (`sysfs`): the list of real CPU speeds was still readable. Apps now get "permission denied" for it, as on phones that don't share it.
*   **CPU spoof:** the CPU you pick for an app now names the whole chip. Before, it only changed `/proc/cpuinfo`, so apps that ask Android for the chip (`Build.SOC_MODEL`, `ro.soc.model`, `ro.board.platform`) still saw the device profile's chip, or the phone's real one. Snapdragon and Tensor CPUs; Kirin, Xring and Dimensity CPUs keep the profile's chip.
*   **Spoof report:** with saved reports, the sheet grew taller than the screen and hid its title and close button. It now scrolls inside, and the buttons are always in view.

## v0.1.0
*A new look, a chip that matches everywhere the game reads it, and every device checked against real firmware.*

### New
*   **New logo:** COPG Next has its own mark, a chameleon that changes colour. It replaces the C in the name on the home screen, the opening animation and the banner, and it is the module icon.
*   **The chip now matches everywhere.** `ro.board.platform`, the property many games use to choose their graphics and FPS options, follows the chip of the device you pick when **COW Prop Spoof** is on. It is left alone on phones that need the real one to load their graphics driver.
*   **Chip in system files** (`sysfs`, in the editor under **Hardware**): some games read the chip from the phone's own files. This makes the GPU model, chip number, core type and top speed there match the CPU and GPU you chose, for that app only.
*   **Copy settings to another app**, from the ⋮ menu of a package. IMEI, MACs and other exact IDs are never copied.
*   The **spoof report** also checks the platform and the system files.
*   **Five more CPUs**, taken from real phones: Snapdragon 8 Gen 2, 8+ Gen 1, 8 Gen 1, 888 and 865. The devices with those chips now turn theirs on by themselves.
*   **Pixel 9 and Pixel 10** now get their own GPU, and the Pixel 10 its Tensor G5 CPU.

### Fixes
*   **Snapdragon 8 Elite and 8 Elite Gen 5:** their CPU profiles listed cores that no real phone has. They now come from real phones (6+2 cores, right identifiers and features).
*   **Device profiles checked against real firmware.** 16 of them had a wrong model, code name or fingerprint. For example, the Xiaomi 14 used the 14 Pro's model and the Legion Y700 (2023) used the 2022 tablet's. All the Pixel 9 and 10 now carry their full build data. If you never edited a profile, the WebUI offers you the corrected one.
*   **Kirin and Xring CPUs, and all the GPUs:** core lists corrected, and the OpenGL text is now complete like on a real phone.
*   **RAM:** native games read `/proc/meminfo`, which still showed the real memory. It now shows the RAM you chose, and the total looks like a real phone's instead of a round number.
*   **OnePlus 15:** its fingerprint is longer than a normal system property, so native code still read the phone's real one. Long properties are now written the way Android stores them.
*   **GPU:** the EGL version now reads like Android's own text.
*   **Installer:** the COPG Next title came out scrambled in managers that don't use a fixed-width font. The whole installer text now reads well with any font.
*   The search box in the Library had its focus frame cut on the left.

## v0.0.9
*Devices pick their own chip, RAM in one tap, and a spoof report that works with chatty games.*

### New
*   **Picking a device sets its chip:** the CPU and GPU switch to that phone's own chip when COPG has it, and turn off when it doesn't (for example ASUS ROG Phone 6D Ultimate or Infinix GT 50 Pro, which use MediaTek chips COPG doesn't ship). You can still change them afterwards. **Block CPU** is kept.
*   **RAM** is now chosen from 4, 6, 8, 12, 16, 24 or 32 GB buttons (12 GB by default).

### Fixes
*   **Device and CPU search** matches every word in any order, so `rog 6d` finds the ROG Phone 6D Ultimate. When nothing matches it says **No matches** instead of "No apps found".
*   The search box in the pickers no longer shows a second, square focus outline.
*   **Spoof report** said "COPG did not load in this app" for games that write a lot to the system log while starting (for example Delta Force): COPG's first lines were pushed out of the log before the report read them. The report now listens from before the app opens.
*   **Spoof report** counted COPG's normal start-up line as a Java error ("1 error") when RAM, HDR or other tweaks were on.
*   **Snapdragon 8 Elite Gen 5** CPU profile now uses the real kernel format of `/proc/cpuinfo`.
*   **Buttons stayed highlighted** after a tap (for example **Check again** looked greyed out); hover effects now only apply with a mouse.
*   The **CPU tag** on an app card was cut in the middle of a letter; it now shows the chip name without the maker, and the full name on long-press.
*   The **kernel version** in system info is no longer cut off.
*   Tapping the device that is already chosen no longer resets a CPU or GPU you picked by hand.

## v0.0.8
*No more battery drain in the background, 32-bit games, four new game tweaks, location for apps that use Google Play services, and a WebUI that never loses your config.*

### Fixes
*   **Battery drain:** the background controller checked the running apps several times a second, all the time, even with no game open. It now sleeps until the config changes or a game with comfort tweaks starts, and checks every two seconds only while one is open. It also only counts a game when the process really belongs to that app, so another process with the same name can't turn the tweaks on. When the controller stops, it restores your settings.
*   **Controller watchdog:** if the controller ever stops, it is started again (waiting longer each time if it keeps failing). Its log is rotated so it can't grow without limit.
*   **Never overwrite an unreadable config:** if the WebUI can't read `COPG.json`, it shows a warning and saves nothing, instead of saving an empty config over yours.
*   **Failed saves:** a save that fails now says why and puts everything back as it was. A save is written in one step, so a half-written config can't happen.
*   **Logs:** opening the log or running the spoof report no longer clears the phone's whole system log.
*   **Typing in the WebUI:** opening the keyboard no longer stutters, and the bottom bar hides while you type.
*   **CPU spoof:** the per-app mount is now private only for `/proc`, so other modules' mounts in the app are left alone.
*   **Spoofed properties** are kept read-only in the app's memory, and are applied again on Android 15–17 after the system reloads them.
*   **Android ID on Android 10 and 11** works again with newer system versions.

### New
*   **32-bit games:** the GPU and identifier engine now also ships for `armeabi-v7a`, on 64-bit and 32-bit phones.
*   **Four new tweaks**, in the editor under **Hardware**:
    *   **RAM** (`ram=<GB>`): the total memory and memory class the app reads (1–32 GB).
    *   **No thermal hints** (`nothermal`): the app always sees a cool thermal state and battery temperature. The phone's own thermal protection keeps working, but it may run hotter.
    *   **Game mode** (`gamemode`): Android's game mode reads as *performance*.
    *   **HDR** (`hdr`): the app sees an HDR10/HLG, wide-colour screen.
*   **Automatic backups:** every save keeps a copy of the previous config (the last 10) in a folder only root can read. They appear under **Backup & Sync → Import & restore** next to your manual exports.
*   **Undo:** after a save, **Undo** in the snackbar puts the previous config back.
*   **Relaunch now:** saving a profile for an app that is running offers to relaunch it so the change applies.
*   **New installer screen:** shows the phone, root manager and Zygisk, verifies every file against its checksum, and lists each check. NeoZygisk and Magisk's built-in Zygisk are now accepted.
*   **New opening animation** with solid 3D letters.

### Improved
*   **Location** also reaches apps that read it from Google Play services (fused location).
*   **Proxy and time zone** stay applied when the system changes them while the app is open.
*   **More believable GPU:** Vulkan also reports the driver ID and name of the spoofed GPU's vendor.
*   **Spoof report:** one line per feature, including each tweak, so it is clear what applied.
*   **Android 17:** identifiers and SIM spoofing follow the changes in Android 17.
*   **Faster WebUI:** languages load only when picked, lists don't redraw when nothing changed, and the city catalogs ship compressed (smaller module).

---
## v0.0.7
*Profiles apply again with the newest Zygisk Next, and the spoof report keeps its results.*

### Fixes
*   **Nothing applied with Zygisk Next 1.5.3:** the newest Zygisk Next no longer lets the process that starts apps read `/data/adb`, where COPG Next kept reading its configuration from. On those phones every app started untouched (device, CPU and GPU) and the log said *Not in config*. COPG Next now reads its configuration through the module folder that Zygisk hands to it, which works with every Zygisk Next and ReZygisk version.

### Improved
*   **Spoof report keeps its results:** the last five reports of each app are saved with their date. Opening the report again shows the latest one right away, even after closing the game or the WebUI, and **Saved reports** lets you open the earlier ones to compare.

---
## v0.0.6
*See what each app really gets with the new spoof report, a new opening animation, more colours to make it yours, CPU and GPU that follow the device profile, and a new 185 Hz gaming profile.*

### New
*   **Opening animation:** when COPG Next opens, solid 3D letters drop from above the camera, tumbling as they fall (**T, X, E, N**, then **G, P, O, C**), and land with a squash: each impact jolts the scene, a ripple opens across the floor and dust kicks up. The camera then straightens with a slow presentation zoom before Home slides in. It uses your theme and accent colour, lasts about two and a half seconds and a tap skips it.
*   **More accent colours:** **Settings → Accent** is now a colour grid with five new colours (cyan, rose, red, amber and lime) next to the existing ones, and a **Custom** slider to pick any colour. Every colour has a lighter version for the dark and AMOLED themes so text stays readable, and the change applies at once while the sheet stays open to compare.
*   **Spoof report:** **⋮ → Spoof report** on any configured app opens it for a few seconds and then shows, without changing anything, what COPG Next applied inside it and what the app sees: the device it is presented as, the CPU the app reads (next to the phone's real one), how many GPU reads answer with the spoofed GPU, and what the Java runtime turned on (screen Hz, IDs, region…). Each part says **Applied**, **Partly** or **Not applied**, and why. **Copy** puts the whole report and the COPG log on the clipboard, ready to send when asking for help.
*   **Conflict warnings:** the report also checks what can get in the way, and lists it first: an LSPosed/Vector module that has the app in its scope (COPG then turns off its Java side there, so things like the screen Hz don't apply), COPG Next disabled in the root manager, or no Zygisk at all in the app (Zygisk off, or the app in the DenyList or KernelSU's "umount modules").
*   **REDMI K100 Pro Max profile:** a 185 Hz gaming phone with the Snapdragon 8 Elite Gen 5 (`M098FE` / `songyuan`, board `canoe`, `QTI` / `SM8850`). Every value comes from its stock Android 16 firmware (`OS3.0.301.0.WGNCNXM`). It uses the Snapdragon 8 Elite Gen 5 CPU and the Adreno 840 GPU that COPG Next already ships. Phones on v0.0.5 get it, with its photo, as online content.

### Improved
*   **CPU and GPU follow the device profile:** picking a device for an app already turned on the CPU and GPU of its chip, but switching the app to another device kept the first one's, so the app could claim one phone and show another phone's chip. Now they follow the new device when they were the ones the previous device set; a CPU or GPU you picked by hand, and Block CPU, are kept. If the new device's chip has no spoofed CPU, the old one is turned off instead of left mismatched.

## v0.0.5
*Profiles now carry their chip, so games that set FPS options by chip see the spoofed one; the CPU spoof works with mount-hiding modules; and corrected or retired profiles reach phones online, with your say on each one.*

### New
*   **Corrected and retired profiles:** online content can now also fix a profile with a wrong value, or retire one. The list shows them under **Corrected profiles** (with the fields that change) and **Retired profiles**, each with a checkbox. A correction is only offered when the phone's profile is still exactly a version the repo published, so your own edits are never overwritten; a retired profile is only offered when you never edited it and no app is assigned to it. Untick anything you want to keep as it is and it won't be offered again.

### Fixes
*   **Profiles now carry their chip:** 28 device profiles now set `ro.soc.manufacturer` and `ro.soc.model` (for example `QTI` / `SM8650`, `Google` / `Tensor G4`). Before, only one did, so games that pick their graphics and FPS options by chip (Fortnite, for example) still saw the phone's real processor and could stay capped at 60 FPS. Phones that already have these profiles get them as **corrected profiles**. MediaTek profiles, the Pixel XL (Android 10) and the HUAWEI profile keep the phone's value.
*   **Galaxy Z Fold5 and Galaxy Tab S9 Ultra profiles:** the Fold5 used the Galaxy Z Fold3's codename (`q2q`) and mixed values from both phones, and the Tab S9 Ultra used a codename (`gts9ultra`) its firmware doesn't have. Both now come entirely from one stock firmware each: Fold5 `SM-F946B` / `q5q`, Tab S9 Ultra `SM-X916B` / `gts9u`, Android 14, with their real build, board and security patch.
*   **CPU spoof with mount-hiding modules:** with some modules that hide mounts (for example NoMount), the app was not allowed to read its own mount namespace, so the per-app CPU (and boot ID) was never set and games saw the real processor. COPG Next's root helper now reads it instead, and the CPU spoof works with those modules too.
*   **Library search bar:** while scrolling, cards no longer show through the gaps around the search bar and the brand filters.
*   **Settings → Check now** fits on one line on phone screens.

## v0.0.4
*Online content now reaches every phone, with or without curl; a Check now button; and four new flagship profiles.*

### New
*   **Four flagship profiles:** Galaxy S25 Ultra, Galaxy S24 Ultra, OnePlus 15 and ROG Phone 9 Pro. Every Build value of each one comes from a single public firmware dump of that phone, so the fingerprint matches the rest of the profile. They come with photos, and phones on v0.0.3 already received them as online content.
*   **Snapdragon 8 Gen 3 CPU:** a new CPU model with the real per-core layout of the SM8650 (Cortex-X4, A720, A520). The Galaxy S24 Ultra profile uses it.
*   **Check now:** **Settings → Check now** looks for new content right away, even with automatic checks off or right after an empty check, and opens the list when there is something new.
*   **Profiles pick their CPU and GPU from their chip:** a profile that carries its chip (`SOC_MODEL`) gets that chip's CPU and GPU even if the model isn't listed, so profiles that arrive online need no module update. Picking one of the new profiles turns on its CPU and GPU (unless you already chose them for that app).

### Fixes
*   **Downloads on phones without curl:** many phones have no `curl`. When the WebUI's own download failed there, new content could not be downloaded. The module now ships a small downloader (`runtime/fetch.dex`) that uses Android's built-in HTTPS client with the system's trusted certificates: https only, size-limited, and without temporary files in shared folders.
*   **New content right after it's published:** GitHub keeps files cached for 5 minutes, so a check made right after a publish got the old files and then waited 10 minutes. Every check now asks for fresh files.

## v0.0.3
*Online content updates, device profiles that bring their own CPU and GPU, and a fix for catalog games losing their recommended CPU.*

### New
*   **Online content updates:** when the WebUI opens with internet, it checks the COPG Next repo for new device profiles, catalog games, phone photos, CPU and GPU models. If there are any, Home shows **New content available**; **See what's new** lists each item by name (for example *GPUs: Adreno 840*, *Phone photos: POCO X8 Pro*), and after **Update** the same sheet shows what was added. Only the additions are downloaded; your profiles, tags and custom models stay as they are. Every downloaded value is checked first (photo size and format, cpuinfo shape, safe file names). You can turn the check off in **Settings → Check for new content**.
*   **Device profiles bring their CPU and GPU:** choosing a device profile turns on the CPU and GPU of its real chip when COPG Next ships them, unless you already set them for the app:
    *   CPU and GPU: REDMAGIC 11 Pro (Snapdragon 8 Elite Gen 5, Adreno 840), OnePlus 13 (Snapdragon 8 Elite, Adreno 830).
    *   GPU only: REDMAGIC 9 Pro, Xiaomi 14 and ROG Phone 8 (Adreno 750); Xiaomi 13, Xiaomi 13 Pro, Galaxy Z Fold 5 and Galaxy Tab S9 Ultra (Adreno 740); Black Shark 5 Pro and Legion Y700 (Adreno 730); Xiaomi 11T Pro and Xperia 1 III (Adreno 660); Black Shark 4 and OnePlus 8 Pro (Adreno 650).
    *   CPU only: HUAWEI Mate 80 Pro Max (Kirin 9030 Pro).

### Fixes
*   **Safer downloads:** content updates, phone photos and **Sync from GitHub** download only through channels that check the HTTPS certificate (the WebView, or curl limited to HTTPS). Before, if the WebView download failed they fell back to `busybox wget`, which skips the certificate check, so someone on the same network could serve fake profiles.
*   **Catalog games keep their recommended CPU:** opening a catalog game with **Edit profile** now starts with the same tags as **Activate** (for example `cpu=sd8elite`). Before, the CPU spoof was left off, so games that choose their FPS tier from the chip still saw the real one.

## v0.0.2
*GPU spoof fix: the chosen GPU now reaches apps that read it straight from the graphics driver.*

### Fixes
*   **GPU spoof:** some apps still saw the real GPU because they read it from the vendor graphics driver or through `eglGetProcAddress`, which skipped the spoof. Both paths now return the chosen GPU, and so does `libGLESv1_CM`.

### New
*   **GPU hook point list:** every known way an app reads the GPU (OpenGL ES, EGL and Vulkan) is hooked from one list. See [docs/GPU-HOOKS.md](docs/GPU-HOOKS.md).
*   **See where an app reads the GPU:** the engine logs which hook points it installed and the first read through each one (`adb logcat -s COPGEngine`).

## v0.0.1
*First main release of COPG Next: GPU spoof with driver versions, per-app display, telephony IDs, MAC, proxy and VPN hiding, plus fixes that make the Java hook engine work on HyperOS / Android 16.*

### New
*   **GPU spoof** (`gpu=<model>`): GPU name, vendor and IDs in OpenGL ES and Vulkan, and when the model has them, GL_VERSION, GLSL, EGL and the Vulkan API version.
*   **Display** (`refresh=<hz>`, `dpi=<n>`): refresh rate and density the app reads.
*   **IMEI, IMSI, ICCID** and **Wi-Fi / Bluetooth MAC** per app, with generators in the editor.
*   **Proxy per app** (`proxy=<host>-<port>`) and **Hide VPN** (`hidevpn`).
*   **Allow screenshots** (`allowss`): FLAG_SECURE is ignored in the app.
*   Root managers now offer COPG Next updates (`updateJson` in module.prop).

### Fixes
*   The Java hook engine never finished installing on HyperOS / Android 16 (`attachApplicationExt`): identifiers, Google IDs and Widevine now apply there too.
*   If LSPosed / Vector already hooks ART in an app, COPG's Java engine stays out instead of hanging the app at launch.

### WebUI
*   GPU model picker uses the same searchable sheet as the CPU one.
*   Colours follow the chosen accent everywhere; new **Graphite** accent with no tint.
*   Floating pill navigation bar; device sharing and import; bug report redacts fixed IDs.

## v0.4.0
*COPG Next: hook engine with Widevine spoof, cell tower and Play install source per app, per-app actions in the Library, modern country/language/time-zone pickers, bundled phone photos and game icons.*

### New
*   **Widevine / DRM spoof** (`drm`, `drm=L1|L2|L3`, `drmid=`, `drmsys=`) through an open-source hook engine (LSPlant + ShadowHook) that loads only in apps that use it.
*   **Cell tower** (`cell=<lac>,<ci>[,<mcc>[,<mnc>]]`) and **Play install source** (`playsrc`) per app.
*   **App actions**: a ⋮ button on each package opens Edit profile, Relaunch with profile, Force stop, App info, Clear data, Uninstall and Remove from list. Clear data and Uninstall always ask first.

### WebUI
*   Country, language and time-zone fields use a searchable sheet with flags instead of the plain system list (SIM, location and region).
*   Photos for 100+ phones (Samsung Galaxy, Xiaomi, Redmi, POCO, Huawei, Motorola, OnePlus, Pixel and gaming phones); "This phone" shows yours when it is in the list.
*   Icons for the preset games ship with the module and show instantly offline; missing icons download four at a time.
*   Tidier layout: System values on Home wrap instead of overlapping, the exact Android ID field has proper spacing and dividers, package cards no longer cut names.
*   New README with the full feature list and what is still pending.
