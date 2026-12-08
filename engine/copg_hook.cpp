// COPG hook engine bridge (Apache-2.0). Connects LSPlant (Java method hooks, LGPL-3.0, separate liblsplant.so)
// to ShadowHook (inline hooks, MIT) and resolves libart.so symbols with xDL (MIT).
// Loaded only into app processes whose COPG profile asks for an engine feature; see src/include/hook_engine.hpp.
#include <jni.h>
#include <android/log.h>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <fcntl.h>
#include <unistd.h>
#include <mutex>
#include <string>
#include <string_view>
#include <unordered_map>
#include <lsplant.hpp>
#include <shadowhook.h>
#include <xdl.h>

extern "C" void* copg_xdl_dsym_prefix(void* handle, const char* prefix);  // xdl_prefix.c

#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, "COPGEngine", __VA_ARGS__)

namespace {
std::mutex g_stub_lock;
std::unordered_map<void*, void*> g_stubs;  // target -> ShadowHook stub (needed to unhook)
void* g_art = nullptr;

void* InlineHook(void* target, void* hooker) {
    void* original = nullptr;
    void* stub = shadowhook_hook_func_addr(target, hooker, &original);
    if (!stub) {
        LOGW("inline hook failed: %d", shadowhook_get_errno());
        return nullptr;
    }
    std::lock_guard<std::mutex> lock(g_stub_lock);
    g_stubs[target] = stub;
    return original;
}

bool InlineUnhook(void* target) {
    void* stub = nullptr;
    {
        std::lock_guard<std::mutex> lock(g_stub_lock);
        auto it = g_stubs.find(target);
        if (it == g_stubs.end()) return false;
        stub = it->second;
        g_stubs.erase(it);
    }
    return shadowhook_unhook(stub) == 0;
}

void* ResolveArt(std::string_view name) {
    std::string symbol(name);
    void* address = xdl_sym(g_art, symbol.c_str(), nullptr);  // .dynsym
    if (!address) address = xdl_dsym(g_art, symbol.c_str(), nullptr);  // .symtab / .gnu_debugdata
    return address;
}

void* ResolveArtPrefix(std::string_view prefix) {
    std::string symbol(prefix);
    return copg_xdl_dsym_prefix(g_art, symbol.c_str());
}

bool Clean(JNIEnv* env) {
    if (!env->ExceptionCheck()) return true;
    env->ExceptionClear();
    return false;
}

// LSPlant reads hidden fields of java.lang.reflect and dalvik.system through JNI. The exemption list
// replaces the previous one, so it repeats the prefixes COPG's runtime already needs.
bool ExemptHiddenApis(JNIEnv* env) {
    jclass vm = env->FindClass("dalvik/system/VMRuntime");
    if (!Clean(env) || !vm) return false;
    jmethodID get = env->GetStaticMethodID(vm, "getRuntime", "()Ldalvik/system/VMRuntime;");
    jmethodID exempt = env->GetMethodID(vm, "setHiddenApiExemptions", "([Ljava/lang/String;)V");
    if (!Clean(env) || !get || !exempt) return false;
    jobject runtime = env->CallStaticObjectMethod(vm, get);
    if (!Clean(env) || !runtime) return false;
    jclass string = env->FindClass("java/lang/String");
    if (!Clean(env) || !string) return false;
    const char* prefixes[] = {"Landroid/", "Lcom/android/internal/", "Ldalvik/system/", "Ljava/lang/"};
    jobjectArray array = env->NewObjectArray(4, string, nullptr);
    if (!Clean(env) || !array) return false;
    for (int i = 0; i < 4; i++) env->SetObjectArrayElement(array, i, env->NewStringUTF(prefixes[i]));
    env->CallVoidMethod(runtime, exempt, array);
    return Clean(env);
}

jobject JNICALL Hook(JNIEnv* env, jclass, jobject target, jobject hooker, jobject callback) {
    if (!target || !hooker || !callback) return nullptr;
    jobject backup = lsplant::Hook(env, target, hooker, callback);
    return Clean(env) ? backup : nullptr;
}

jboolean JNICALL Unhook(JNIEnv* env, jclass, jobject target) {
    if (!target) return JNI_FALSE;
    bool done = lsplant::UnHook(env, target);
    return Clean(env) && done ? JNI_TRUE : JNI_FALSE;
}

jboolean JNICALL Deoptimize(JNIEnv* env, jclass, jobject method) {
    if (!method) return JNI_FALSE;
    bool done = lsplant::Deoptimize(env, method);
    return Clean(env) && done ? JNI_TRUE : JNI_FALSE;
}

// Another ART hooking framework (LSPosed/Vector, both on LSPlant) may already run in this app.
// Hooking ClassLinker::RegisterNative a second time leaves its jump looping, which hangs the app
// in zygote specialization. If the function's first bytes in memory differ from libart.so on disk,
// someone patched it: stay out (no Java hooks for this app) instead of hanging it.
bool PatchedInMemory(const void* address) {
    FILE* maps = fopen("/proc/self/maps", "re");
    if (!maps) return false;
    char line[512], path[256];
    uintptr_t at = reinterpret_cast<uintptr_t>(address);
    bool patched = false;
    while (fgets(line, sizeof line, maps)) {
        unsigned long start = 0, end = 0, offset = 0;
        path[0] = 0;
        if (sscanf(line, "%lx-%lx %*s %lx %*s %*s %255s", &start, &end, &offset, path) < 3) continue;
        if (at < start || at + 16 > end || path[0] != '/') continue;
        int fd = open(path, O_RDONLY | O_CLOEXEC);
        unsigned char disk[16];
        if (fd >= 0 && pread(fd, disk, sizeof disk, static_cast<off_t>(offset + (at - start))) == sizeof disk)
            patched = memcmp(disk, address, sizeof disk) != 0;
        if (fd >= 0) close(fd);
        break;
    }
    fclose(maps);
    return patched;
}

bool ArtHookedByOther() {
    for (const char* name : {"_ZN3art11ClassLinker14RegisterNativeEPNS_6ThreadEPNS_9ArtMethodEPKv",
                             "_ZN3art9ArtMethod14RegisterNativeEPKvb", "_ZN3art9ArtMethod14RegisterNativeEPKv"}) {
        void* address = ResolveArt(name);
        if (address && PatchedInMemory(address)) return true;
    }
    return false;
}

int Attach(JNIEnv* env, jclass engine) {
    if (!engine) return -1;
    if (!ExemptHiddenApis(env)) return -2;
    int sh = shadowhook_init(SHADOWHOOK_MODE_UNIQUE, false);
    if (sh != 0) {
        LOGW("shadowhook init failed: %d", sh);
        return -3;
    }
    g_art = xdl_open("libart.so", XDL_DEFAULT);
    if (!g_art) return -4;
    if (ArtHookedByOther()) {
        LOGW("ART already hooked by another framework (LSPosed/Vector?); Java hooks skipped for this app");
        return -7;
    }
    lsplant::InitInfo info{};
    info.inline_hooker = InlineHook;
    info.inline_unhooker = InlineUnhook;
    info.art_symbol_resolver = ResolveArt;
    info.art_symbol_prefix_resolver = ResolveArtPrefix;
    if (!lsplant::Init(env, info)) {
        Clean(env);
        return -5;
    }
    JNINativeMethod natives[] = {
        {const_cast<char*>("hook"),
         const_cast<char*>("(Ljava/lang/reflect/Member;Ljava/lang/Object;Ljava/lang/reflect/Method;)Ljava/lang/reflect/Method;"),
         reinterpret_cast<void*>(Hook)},
        {const_cast<char*>("unhook"), const_cast<char*>("(Ljava/lang/reflect/Member;)Z"), reinterpret_cast<void*>(Unhook)},
        {const_cast<char*>("deoptimize"), const_cast<char*>("(Ljava/lang/reflect/Member;)Z"), reinterpret_cast<void*>(Deoptimize)},
    };
    if (env->RegisterNatives(engine, natives, 3) != 0 || !Clean(env)) return -6;
    return 0;
}
}  // namespace

// ─── GPU identity (gpu=<key>) ───
// OpenGL ES: glGetString(GL_VENDOR / GL_RENDERER) in libGLESv2/libGLESv3 (Java's GLES20.glGetString and
// Unity/Unreal read it here). Vulkan: vkGetPhysicalDeviceProperties[2|2KHR] (deviceName, vendorID,
// deviceID), both as exported from libvulkan.so and as returned by vkGetInstanceProcAddr, which on
// Android hands out the loader's internal trampolines. The real driver, extensions and limits are
// untouched: only the identity strings/IDs change.
namespace gpu {
constexpr unsigned kGlVendor = 0x1F00, kGlRenderer = 0x1F01, kGlVersion = 0x1F02, kGlslVersion = 0x8B8C;
constexpr int kEglVersion = 0x3054;
char vendor[64], renderer[128], vk_name[256], gl_version[128], glsl_version[64], egl_version[64];
uint32_t vk_vendor = 0, vk_device = 0, vk_api = 0, vk_driver = 0;
bool vk_ids = false;

using GetString = const unsigned char* (*)(unsigned);
GetString gl_v2 = nullptr, gl_v3 = nullptr;
const unsigned char* Pick(unsigned name, GetString next) {
    if (name == kGlVendor && vendor[0]) return reinterpret_cast<const unsigned char*>(vendor);
    if (name == kGlRenderer && renderer[0]) return reinterpret_cast<const unsigned char*>(renderer);
    if (name == kGlVersion && gl_version[0]) return reinterpret_cast<const unsigned char*>(gl_version);
    if (name == kGlslVersion && glsl_version[0]) return reinterpret_cast<const unsigned char*>(glsl_version);
    return next ? next(name) : nullptr;
}
const unsigned char* GlV2(unsigned name) { return Pick(name, gl_v2); }
const unsigned char* GlV3(unsigned name) { return Pick(name, gl_v3); }
using EglQuery = const char* (*)(void*, int);
EglQuery egl_query = nullptr;
const char* EglQueryHook(void* display, int name) {
    if (name == kEglVersion && egl_version[0]) return egl_version;
    return egl_query ? egl_query(display, name) : nullptr;
}

// Minimal Vulkan ABI (no SDK headers needed): VkPhysicalDeviceProperties starts with
// apiVersion, driverVersion, vendorID, deviceID, deviceType, deviceName[256].
struct VkProps { uint32_t api, driver, vendor_id, device_id, type; char name[256]; };
struct VkProps2 { int32_t s_type; void* next; VkProps props; };
using Props = void (*)(void*, VkProps*);
using Props2 = void (*)(void*, VkProps2*);
using Proc = void (*)();
using Gipa = Proc (*)(void*, const char*);
Props vk_props = nullptr, vk_props_gipa = nullptr;
Props2 vk_props2 = nullptr, vk_props2khr = nullptr, vk_props2_gipa = nullptr, vk_props2khr_gipa = nullptr;
Gipa vk_gipa = nullptr;

void Patch(VkProps* p) {
    if (!p) return;
    if (renderer[0]) { size_t n = strnlen(vk_name, sizeof(vk_name) - 1); memcpy(p->name, vk_name, n); p->name[n] = 0; }
    if (vk_ids) { p->vendor_id = vk_vendor; if (vk_device) p->device_id = vk_device; }
    if (vk_api) p->api = vk_api;
    if (vk_driver) p->driver = vk_driver;
}
void PropsHook(void* dev, VkProps* p) { if (vk_props) vk_props(dev, p); Patch(p); }
void PropsGipa(void* dev, VkProps* p) { if (vk_props_gipa) vk_props_gipa(dev, p); Patch(p); }
void Props2Hook(void* dev, VkProps2* p) { if (vk_props2) vk_props2(dev, p); if (p) Patch(&p->props); }
void Props2KhrHook(void* dev, VkProps2* p) { if (vk_props2khr) vk_props2khr(dev, p); if (p) Patch(&p->props); }
void Props2Gipa(void* dev, VkProps2* p) { if (vk_props2_gipa) vk_props2_gipa(dev, p); if (p) Patch(&p->props); }
void Props2KhrGipa(void* dev, VkProps2* p) { if (vk_props2khr_gipa) vk_props2khr_gipa(dev, p); if (p) Patch(&p->props); }

template <typename F> void Remember(F& slot, Proc found) { if (!slot) slot = reinterpret_cast<F>(found); }
Proc GipaHook(void* instance, const char* name) {
    Proc found = vk_gipa ? vk_gipa(instance, name) : nullptr;
    if (!found || !name) return found;
    // The loader hands out its internal GetInstanceProcAddr here; keep later lookups going through us.
    if (!strcmp(name, "vkGetInstanceProcAddr")) return reinterpret_cast<Proc>(GipaHook);
    if (!strcmp(name, "vkGetPhysicalDeviceProperties")) { Remember(vk_props_gipa, found); return reinterpret_cast<Proc>(PropsGipa); }
    if (!strcmp(name, "vkGetPhysicalDeviceProperties2")) { Remember(vk_props2_gipa, found); return reinterpret_cast<Proc>(Props2Gipa); }
    if (!strcmp(name, "vkGetPhysicalDeviceProperties2KHR")) { Remember(vk_props2khr_gipa, found); return reinterpret_cast<Proc>(Props2KhrGipa); }
    return found;
}

int hooked = 0;

// ── Branch protection (ARMv8.5 BTI / ARMv8.3 PAC) ──
// Android system libraries are built with -mbranch-protection=standard: an exported function starts with
// a landing pad, `bti c` (hint #34) or `paciasp` (hint #25). On BTI hardware an indirect call (PLT,
// dlsym/GetProcAddress pointers) must land on it, so overwriting the first instruction would SIGILL.
// We therefore keep the landing pad and hook the next instruction:
//   bti c   → hook at +4; the hooker and the original trampoline need nothing else.
//   paciasp → hook at +4; LR is already signed there, so the hooker is entered through a shim that runs
//             `autiasp` first, and the original is called through a shim that runs `paciasp` (the trampoline
//             starts after the pad, and the function's epilogue authenticates LR before returning).
//   pacibsp or anything unexpected after a pad → not hooked.
constexpr uint32_t kBtiC = 0xd503245f, kBtiJc = 0xd50324df, kPaciasp = 0xd503233f, kPacibsp = 0xd503237f;
constexpr int kSlots = 7;
}  // namespace gpu
// slot[2*i] = C hooker, slot[2*i+1] = ShadowHook trampoline (original after the pad).
extern "C" { __attribute__((visibility("hidden"), used)) void* copg_gpu_slots[2 * gpu::kSlots] = {}; }
#define COPG_PAC_SHIMS(N)                                                                                  \
    __asm__(".text\n.balign 4\n.hidden copg_pac_enter_" #N "\n.globl copg_pac_enter_" #N "\n"            \
            ".type copg_pac_enter_" #N ",%function\ncopg_pac_enter_" #N ":\n"                             \
            "  hint #34\n  hint #29\n  adrp x16, copg_gpu_slots\n  add x16, x16, :lo12:copg_gpu_slots\n"  \
            "  ldr x16, [x16, #(16*" #N ")]\n  br x16\n"                                                    \
            ".hidden copg_pac_orig_" #N "\n.globl copg_pac_orig_" #N "\n"                                  \
            ".type copg_pac_orig_" #N ",%function\ncopg_pac_orig_" #N ":\n"                               \
            "  hint #34\n  hint #25\n  adrp x16, copg_gpu_slots\n  add x16, x16, :lo12:copg_gpu_slots\n"  \
            "  ldr x16, [x16, #(16*" #N "+8)]\n  br x16\n");                                                \
    extern "C" void copg_pac_enter_##N();                                                                  \
    extern "C" void copg_pac_orig_##N();
COPG_PAC_SHIMS(0) COPG_PAC_SHIMS(1) COPG_PAC_SHIMS(2) COPG_PAC_SHIMS(3) COPG_PAC_SHIMS(4) COPG_PAC_SHIMS(5) COPG_PAC_SHIMS(6)
namespace gpu {
void* const kEnter[kSlots] = {reinterpret_cast<void*>(copg_pac_enter_0), reinterpret_cast<void*>(copg_pac_enter_1),
                              reinterpret_cast<void*>(copg_pac_enter_2), reinterpret_cast<void*>(copg_pac_enter_3),
                              reinterpret_cast<void*>(copg_pac_enter_4), reinterpret_cast<void*>(copg_pac_enter_5),
                              reinterpret_cast<void*>(copg_pac_enter_6)};
void* const kOrig[kSlots] = {reinterpret_cast<void*>(copg_pac_orig_0), reinterpret_cast<void*>(copg_pac_orig_1),
                             reinterpret_cast<void*>(copg_pac_orig_2), reinterpret_cast<void*>(copg_pac_orig_3),
                             reinterpret_cast<void*>(copg_pac_orig_4), reinterpret_cast<void*>(copg_pac_orig_5),
                             reinterpret_cast<void*>(copg_pac_orig_6)};

// Hooks `sym` of `lib` (loaded now if needed; these are public NDK libraries). `orig` receives the
// callable original. Each call site uses its own slot index for the PAC shims.
template <typename F> void HookSym(int slot, const char* lib, const char* sym, void* hooker, F& orig) {
    static_assert(sizeof(F) == sizeof(void*));
    void* handle = xdl_open(lib, XDL_TRY_FORCE_LOAD);
    if (!handle) { LOGW("gpu: %s not available", lib); return; }
    auto* target = static_cast<uint32_t*>(xdl_sym(handle, sym, nullptr));
    xdl_close(handle);
    if (!target) { LOGW("gpu: %s!%s not found", lib, sym); return; }
    const uint32_t first = target[0];
    void* at = target;
    void* entry = hooker;
    bool pac = false;
    if (first == kBtiC || first == kBtiJc) at = target + 1;
    else if (first == kPaciasp) { at = target + 1; entry = kEnter[slot]; pac = true; }
    else if (first == kPacibsp) { LOGW("gpu: %s!%s uses B-key PAC, not hooked", lib, sym); return; }
    // ShadowHook stores the trampoline through `orig_addr` before it patches the target, so the hooker can
    // never run with an empty original. PAC path: the hooker reads `orig`, which points at the shim.
    void** orig_addr = reinterpret_cast<void**>(&orig);
    if (pac) { copg_gpu_slots[2 * slot] = hooker; orig = reinterpret_cast<F>(kOrig[slot]); orig_addr = &copg_gpu_slots[2 * slot + 1]; }
    void* stub = shadowhook_hook_func_addr(at, entry, orig_addr);
    if (!stub) {
        if (pac) orig = nullptr;
        LOGW("gpu: %s!%s not hooked: %d", lib, sym, shadowhook_get_errno());
        return;
    }
    hooked++;
}
void Copy(char* dst, size_t cap, const char* src) {
    size_t n = src ? strnlen(src, cap - 1) : 0;
    for (size_t i = 0; i < n; i++) if (static_cast<unsigned char>(src[i]) < 0x20) n = i;  // no control chars
    memcpy(dst, src ? src : "", n); dst[n] = 0;
}
}  // namespace gpu

// Installs the GPU identity hooks in this process. Strings are copied; nullptr/"" keeps the real value.
// vkDeviceId 0 keeps the real deviceID. Returns the number of functions hooked (0 = nothing applied),
// or a negative code when ShadowHook is unavailable.
// options bit 0 (kGpuGlOnly, tag `novk`): leave Vulkan untouched.
extern "C" __attribute__((visibility("default"))) int copg_gpu_install(const char* vendor, const char* renderer,
                                                                        uint32_t vkVendorId, uint32_t vkDeviceId,
                                                                        uint32_t options) {
    static std::once_flag once;
    static int result = -1;
    std::call_once(once, [&] {
        int sh = shadowhook_init(SHADOWHOOK_MODE_UNIQUE, false);
        if (sh != 0) { LOGW("gpu: shadowhook init failed: %d", sh); result = -3; return; }
        gpu::Copy(gpu::vendor, sizeof(gpu::vendor), vendor);
        gpu::Copy(gpu::renderer, sizeof(gpu::renderer), renderer);
        gpu::Copy(gpu::vk_name, sizeof(gpu::vk_name), renderer);
        gpu::vk_vendor = vkVendorId; gpu::vk_device = vkDeviceId; gpu::vk_ids = vkVendorId != 0;
        if (!gpu::vendor[0] && !gpu::renderer[0] && !gpu::vk_ids) { result = 0; return; }
        if (gpu::egl_version[0]) gpu::HookSym(6, "libEGL.so", "eglQueryString", reinterpret_cast<void*>(gpu::EglQueryHook), gpu::egl_query);
        gpu::HookSym(0, "libGLESv2.so", "glGetString", reinterpret_cast<void*>(gpu::GlV2), gpu::gl_v2);
        // libGLESv3.so is a separate file on most ROMs; when it is the same object the second hook fails harmlessly.
        gpu::HookSym(1, "libGLESv3.so", "glGetString", reinterpret_cast<void*>(gpu::GlV3), gpu::gl_v3);
        if (!(options & 1u)) {
            gpu::HookSym(2, "libvulkan.so", "vkGetPhysicalDeviceProperties", reinterpret_cast<void*>(gpu::PropsHook), gpu::vk_props);
            gpu::HookSym(3, "libvulkan.so", "vkGetPhysicalDeviceProperties2", reinterpret_cast<void*>(gpu::Props2Hook), gpu::vk_props2);
            gpu::HookSym(4, "libvulkan.so", "vkGetPhysicalDeviceProperties2KHR", reinterpret_cast<void*>(gpu::Props2KhrHook), gpu::vk_props2khr);
            gpu::HookSym(5, "libvulkan.so", "vkGetInstanceProcAddr", reinterpret_cast<void*>(gpu::GipaHook), gpu::vk_gipa);
        }
        result = gpu::hooked;
    });
    return result;
}

// Optional driver strings/versions for the GPU spoof; call before copg_gpu_install. Empty/0 keeps the real value.
extern "C" __attribute__((visibility("default"))) void copg_gpu_versions(const char* glVersion, const char* glslVersion,
                                                                          const char* eglVersion, uint32_t vkApi,
                                                                          uint32_t vkDriver) {
    gpu::Copy(gpu::gl_version, sizeof(gpu::gl_version), glVersion);
    gpu::Copy(gpu::glsl_version, sizeof(gpu::glsl_version), glslVersion);
    gpu::Copy(gpu::egl_version, sizeof(gpu::egl_version), eglVersion);
    gpu::vk_api = vkApi; gpu::vk_driver = vkDriver;
}

// Called once per process, after the COPG runtime class loader exists and before RuntimeInit.install.
// Returns 0 when HookEngine's natives are ready; a negative stage code otherwise (the engine stays off).
extern "C" __attribute__((visibility("default"))) int copg_hook_attach(JNIEnv* env, jclass engine) {
    static std::once_flag once;
    static int result = -1;
    std::call_once(once, [&] { result = Attach(env, engine); });
    if (result != 0) LOGW("hook engine unavailable: stage %d", result);
    return result;
}
