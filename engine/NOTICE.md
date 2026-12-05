# COPG Next hook engine: notices

The module ships two libraries in `engine/`. They are loaded only into an app process whose profile
asks for an engine feature (today: Widevine, `drm` tags). Every other app never maps them.

| File | Built from | License |
|---|---|---|
| `liblsplant.so` | LSPlant, unmodified, with DexBuilder and parallel-hashmap linked in | LGPL-3.0 (LSPlant, DexBuilder), Apache-2.0 (parallel-hashmap) |
| `libcopghook.so` | `engine/copg_hook.cpp` and `engine/xdl_prefix.c` (COPG Next, Apache-2.0) with ShadowHook and its bundled xDL, linux-syscall-support and BSD `queue.h`/`tree.h` linked in | Apache-2.0 / MIT / BSD-3-Clause / BSD |

Exact sources (GitHub tarballs, SHA-256 recorded in `engine/sources.json`):

- LSPlant: https://github.com/LSPosed/LSPlant/tree/d8b5d1dbb664abc606644036822e4bb64547edf6
- DexBuilder: https://github.com/LSPosed/DexBuilder/tree/ac7fb2230954ee311808bad469b0db501f31bfb8
- parallel-hashmap: https://github.com/greg7mdp/parallel-hashmap/tree/0cd57d29a959256ed66b2afdd1009928fc625d09
- ShadowHook v1.0.10: https://github.com/bytedance/android-inline-hook/tree/5ccd9152b447afc99a139fa58efc6368cd3b7476

COPG Next does not modify LSPlant, DexBuilder, parallel-hashmap or ShadowHook. `xdl_prefix.c` compiles
ShadowHook's unmodified `xdl.c` in the same translation unit and adds one function of its own.

## Using a modified LSPlant (LGPL-3.0, section 4)

`libcopghook.so` uses LSPlant only through the shared library `liblsplant.so` (soname `liblsplant.so`)
and its public header `lsplant.hpp`. To use a modified LSPlant:

1. `python tools/fetch-engine.py` downloads the pinned sources into `.build/engine-src`.
2. Change LSPlant there (or point `engine/CMakeLists.txt` at your own LSPlant tree).
3. `python tools/build-engine.py` builds `liblsplant.so` and `libcopghook.so` with the Android NDK.
4. Replace `/data/adb/modules/COPG/engine/liblsplant.so` (or the file in the module ZIP). Apps load the
   new copy the next time they start.

A replacement must keep the exported `lsplant::v2` API (`Init`, `Hook`, `UnHook`, `Deoptimize`) that
`libcopghook.so` calls.

## License texts

`engine/licenses/` holds the full texts: LGPL-3.0 (LSPlant, DexBuilder) with the GPL-3.0 it refers
to, Apache-2.0 (parallel-hashmap), MIT (ShadowHook, xDL), BSD-3-Clause (linux-syscall-support) and the
BSD notices of `queue.h` and `tree.h`. The same folder ships inside the module ZIP.
