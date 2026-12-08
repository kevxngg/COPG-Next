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
| `ro.board.platform`, `ro.hardware`, `ro.soc.*` | ⚠️ | These reveal the chip, not the GPU. Set them per device in the profile's `PROPS` with the `cow` tag if a game needs them. |
| `/sys/class/misc/mali0/device/gpuinfo`, `/sys/class/kgsl/kgsl-3d0/gpu_model` | ⚠️ | Apps get "permission denied" on Android 10+ (checked on HyperOS / Android 16), so there is nothing to hide. |
| Values a game cached before the profile existed | ⚠️ | Some SDKs save the GPU on first launch (for example NetEase UniSDK in `shared_prefs/unisdk_deviceinfo_devicedata_file.xml`). Clear that file or the app's data after turning the spoof on. |

## Finding where a game reads the GPU

On every launch with `gpu=<model>`, the engine logs which rows it hooked, and logs each row the first time the app reads the GPU through it:

```text
COPGEngine: gpu: hook points: libGLESv2 glGetString=hooked, ..., libGLES_mali.so=hooked, libEGL eglGetProcAddress=hooked
COPGEngine: gpu: identity read via GL driver glGetString
```

Read it with:

```sh
adb logcat -s COPGEngine
```

If a game shows the real GPU and none of these lines appear for it, the game reads it somewhere new. To support that path: add a row to `enum Point`, write its hooker, add a reading for it in `tests/android/read-properties.cpp`, verify it with the diagnostic app, and add it to the table above.

## Verifying

`python tools/build-diagnostics.py` builds two diagnostic apps. Give one of them `gpu=<model>` and leave the other one without a profile, then open both with `--ez gpu true`. Each app's `files/probe.json` has a `gpu` entry with one reading per path (`gl.paths`, `vk`) and the uncovered values (`system.props`, `system.files`). Every path in the profiled app should show the chosen model, and every path in the other app should show the real GPU.
