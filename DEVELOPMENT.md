# COPG Next: development guide

Repository: https://github.com/kevxngg/COPG-Next · Main branch: `JSON` · Forked from [AlirezaParsi/COPG](https://github.com/AlirezaParsi/COPG).

## What's in the repo

COPG Next is a Zygisk module for rooted Android. It gives each listed app its own device, CPU, GPU, identifiers, SIM, location and region, while the rest of the system keeps seeing the real phone. The WebUI edits profiles and tags stored as JSON; the native module and the Java runtime apply them inside each app's process.

## Layout

| Path | Purpose |
| --- | --- |
| `src/` | Zygisk module (C++): profile parsing, Build/prop spoofing, CPU namespace, GPU entry points, runtime loader. |
| `src/include/` | Headers: profiles, CPU/GPU/environment contracts. |
| `engine/` | Hook engine bridge (`libcopghook.so`) on top of LSPlant + ShadowHook, pinned in `engine/sources.json`. |
| `runtime/java/com/kevxngg/copg/runtime/` | Java runtime loaded into apps that need it: SIM, location, region, identifiers, Google IDs, Widevine, display/telephony/MAC/proxy/VPN/screenshot tweaks. |
| `webroot/` | WebUI (plain HTML, CSS and JavaScript, no build step). `js/copg-data.js` is the data model and the `ksu.exec` bridge; `js/lang/` holds the translations. |
| `module/` | Installer scripts, `COPG.json` (devices and packages), `list.json` (app names), `CPU/` and `GPU/` manifests. |
| `tests/` | Node tests (`*.test.cjs`), C++ contract tests and on-device helpers (`tests/android`). |
| `tools/` | Build, packaging and catalog scripts. |
| `.github/workflows/` | `checks.yml` (CI on every push) and `json.yml` (release build). |

## Local WebUI preview (no phone)

Requires Python 3 and a browser. From the repo root, in PowerShell:

```powershell
$previewDir = Join-Path (Split-Path (Get-Location).Path -Parent) 'work/copg-next-preview'
New-Item -ItemType Directory -Force -Path $previewDir | Out-Null
Copy-Item -Path webroot -Destination $previewDir -Recurse -Force
Copy-Item -Path module/COPG.json,module/list.json -Destination $previewDir -Force
python -m http.server 8080 --bind 127.0.0.1 --directory $previewDir
```

Open http://127.0.0.1:8080/webroot/ and stop the server with Ctrl+C. The folder is a copy, so copy again after each edit.

`copg-data.js` loads `../COPG.json` and `../list.json`, so serve the parent folder, not `webroot/` alone. Without `ksu.exec` the WebUI runs in preview mode: changes last for the session only, nothing is written to Android, and system info shows no real data.

## Tests

```sh
node --test tests/*.test.cjs
```

CI (`checks.yml`) also runs:

- `node --check` on every WebUI script.
- The C++ contract tests: `native-profile-tests.cpp`, `cpu-namespace-tests.cpp`, `gpu-profile-tests.cpp` and `launch-cache-tests.cpp`.
- `python3 tools/test-identifier-runtime.py` (Android ID provider fixture).
- A build of the hook engine with NDK r29, checking that `libcopghook.so` only exports `copg_gpu_install`, `copg_gpu_versions` and `copg_hook_attach`.

The preview and the tests don't run hooks or check root behavior. Test on a phone before saying a system-level change works.

## Building

Releases are built by GitHub Actions (`json.yml`, run by hand): JDK 17, Android SDK 36, build-tools 36.0.0, NDK r29, CMake and Ninja. It builds the module for arm64-v8a, armeabi-v7a and x86_64, the Java runtime and the arm64 hook engine, packages the ZIP, creates the release and updates `update.json` on the `JSON` branch so root managers offer the update.

To build pieces locally:

```sh
python tools/fetch-engine.py            # download pinned LSPlant / ShadowHook sources (SHA-256 checked)
python tools/build-engine.py --ndk <ndk> --out .build/engine
python runtime/build.py --sdk <sdk> --jdk <jdk17> --output build/runtime
python tools/package-module.py --native-dir <libs> --runtime-dex build/runtime/classes.dex \
  --strip-tool <llvm-strip> --engine-dir .build/engine --output COPG-Next.zip \
  --version 0.0.1 --version-code 41
```

The Zygisk module itself is built with CMake from `src/` (see [NATIVE-SOURCES.md](NATIVE-SOURCES.md) for provenance and commands). `build.sh` is the original Termux build script for on-device builds.

## Making changes

1. Branch from `JSON`, e.g. `git switch -c feat/my-change`.
2. UI: edit `webroot/` and update both `lang/en.js` and `lang/es.js` when text changes. Profiles: edit `module/COPG.json`, `module/list.json` and the manifests. After changing or removing a device profile, run `python tools/build-profile-history.py` (add `--retire PACKAGES_<NAME>_DEVICE` for a profile you deleted) and commit `module/profile-history.json` too: phones use it to offer the correction or the removal.
3. Check the flow in the preview and run the tests.
4. Test on a phone anything that touches the native module, the runtime or the engine.
5. Review `git diff`, commit, and open a pull request against `JSON`.

## Releasing

Run the `json` workflow on `JSON` with `upload_to_release=true`, `custom_version` (e.g. `0.0.2`) and a `custom_version_code` higher than the last one. The workflow names the release `COPG Next v<version>`, uploads `COPG-Next-v<version>.zip` and commits the new `update.json`. Add the release notes to `changelog.md` first; the workflow copies that version's section.

## Name and compatibility

The visible name is **COPG Next**, but the module ID stays `COPG`: paths (`/data/adb/modules/COPG`), the JavaScript `COPG` object, JSON names and ZIP layout are kept so existing configs keep working. That means COPG Next replaces the original module instead of installing next to it.

The code is Apache-2.0 with attribution to the original author. Don't copy GPL/AGPL code into the repo, and don't copy, decrypt or unlock the original's closed binaries or PRO features.

## Device photos

`device-photo-cache.js` identifies the model from the property snapshot the WebUI already read. `device-art.js` uses bundled photos first and only queries the network when the "This device" avatar scrolls into view. A local Google Play index (53,722 records in 64 files, loaded one shard at a time) maps model codes to marketing names; regenerate it with `python tools/build-device-models.py --source <supported_devices.csv> --snapshot-date YYYY-MM-DD`.

The lookup sends only brand and model to the Wikipedia and Wikimedia Commons APIs, requires a model match and a freely licensed photo with author and license, and never sends identifiers, apps or location. Downloads are validated (raster up to 256 KiB that decodes) and cached in `webroot/device-cache`, which the installer keeps on update. Failures are retried after an hour, models without a photo after seven days.

## Per-app environment runtime

`runtime/build.py` produces `classes.dex` (min API 31) from `runtime/java`. `src/include/environment_profile.hpp` validates packages and values; `environment_bridge.hpp` loads the runtime in memory and hands off the deferred install to native code. System services are not modified.

Install is deferred until `BIND_APPLICATION`, because framework service caches must exist first. `AppBootstrap` matches any `attachApplication*` call (HyperOS uses `attachApplicationExt`). Private properties are committed per group and restored if a group fails. The runtime is never loaded into apps without a profile.

## Hook engine (`engine/`)

`tools/fetch-engine.py` downloads LSPlant, DexBuilder, parallel-hashmap and ShadowHook at the commits in `engine/sources.json` and checks each tarball's SHA-256 (`--record` only when pinning a new commit). `tools/build-engine.py` builds `liblsplant.so` and `libcopghook.so` for arm64-v8a. Only apps that use an engine feature load them. `HookEngine` (Java) exposes `install(member, Hook, changes)`, and each group is rolled back if one of its hooks fails. `HookEngine.Hook` must stay public: the class LSPlant generates lives in another DEX.

If another framework (LSPosed, Vector) has already patched ART's `RegisterNative` in the app, `copg_hook_attach` returns `-7` and Java hooks are skipped for that app instead of hanging it.

`tests/environment.test.cjs` covers validation, persistence, rename collisions and the time-zone cache. `tests/environment-native-tests.cpp` can be built for ARM64 and run without root on Android. On-device checks read public APIs from the app's main and secondary processes against a control app without a profile; internal runtime flags are never used as proof that something works.
