# GPU hook point list

`gpu=<model>` changes the GPU identity an app reads. Apps and games read it in different places, so the engine keeps a list of every known read path ([`engine/copg_hook.cpp`](../engine/copg_hook.cpp), `enum Point`). Each row is hooked when it exists on the phone, and every read is answered with the chosen model.

## Status

✅ hooked and verified with the diagnostic app · ➖ not present on the test phone · ⚠️ not hooked (reason given)

| Read path | Status | Notes |
|---|:---:|---|
| `glGetString` in `libGLESv2.so` | ✅ | Most native games (Unity, Unreal, custom engines). |
| `glGetString` in `libGLESv3.so` | ✅ | |
| `glGetString` in `libGLESv1_CM.so` | ✅ | Old GLES 1 apps. |
| `glGetString` in the vendor driver (`/vendor/lib64/egl/libGLES_*.so`, `libGLESv2_*.so`) | ✅ | Catches apps that take the pointer straight from the driver. Only hooked if zygote already loaded the driver. |
| `glGetString` from `eglGetProcAddress` | ✅ | The returned pointer is ours. |
| Java `android.opengl.GLES20.glGetString` | ✅ | Goes through `libGLESv2`. |
| `eglQueryString(EGL_VERSION)` | ✅ | Only when the model has an `egl_version`. |
| `vkGetPhysicalDeviceProperties` (exported) | ✅ | |
| `vkGetPhysicalDeviceProperties2` (exported) | ✅ | |
| `vkGetPhysicalDeviceProperties2KHR` (exported) | ➖ | Not exported by Android's loader; covered through `vkGetInstanceProcAddr`. |
| `vkGetPhysicalDeviceProperties[2][KHR]` from `vkGetInstanceProcAddr` | ✅ | Also when the app asks `vkGetInstanceProcAddr` for itself. |
| `ro.hardware.egl`, `ro.hardware.vulkan` | ⚠️ | The system uses them to load the GPU driver. Faking them in the app can break OpenGL/Vulkan, so they stay real. |
| `ro.board.platform`, `ro.hardware`, `ro.soc.*` | ✅ | They reveal the chip. The `cow` tag sets them from the profile. `ro.board.platform` stays real on phones that load a graphics library through it (`platformSpoofSafe` in `profile_compat.hpp`). |
| `/sys/class/kgsl/kgsl-3d0/gpu_model` | ✅ | Readable by apps on some phones (seen on a Redmi Note 13, Android 16). The `sysfs` tag shows the chosen model there. |
| `/sys/class/misc/mali0/device/gpuinfo` | ⚠️ | Not covered. Absent on Adreno phones. |
| Values a game cached before the profile existed | ⚠️ | Some app SDKs save the GPU in their own files on first launch. Clear the app's data (or that cache file) after turning the spoof on. |

## Finding where a game reads the GPU

On every launch with `gpu=<model>`, the engine logs which rows it hooked, and logs each row the first time the app reads the GPU through it:

```text
COPGEngine: gpu: hook points: libGLESv2 glGetString=hooked, ..., libGLES_<vendor>.so=hooked, libEGL eglGetProcAddress=hooked
COPGEngine: gpu: identity read via GL driver glGetString
```

Read it with:

```sh
adb logcat -s COPGEngine
```

If a game shows the real GPU and none of these lines appear for it, the game reads it somewhere new. To support that path: add a row to `enum Point`, write its hooker, add a reading for it in `tests/android/read-properties.cpp`, verify it with the diagnostic app, and add it to the table above.

## Verifying

`python tools/build-diagnostics.py` builds two diagnostic apps. Give one of them `gpu=<model>` and leave the other one without a profile, then open both with `--ez gpu true`. Each app's `files/probe.json` has a `gpu` entry with one reading per path (`gl.paths`, `vk`) and the uncovered values (`system.props`, `system.files`). Every path in the profiled app should show the chosen model, and every path in the other app should show the real GPU.
