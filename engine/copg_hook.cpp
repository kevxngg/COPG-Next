// COPG hook engine bridge (Apache-2.0). Connects LSPlant (Java method hooks, LGPL-3.0, separate liblsplant.so)
// to ShadowHook (inline hooks, MIT) and resolves libart.so symbols with xDL (MIT).
// Loaded only into app processes whose COPG profile asks for an engine feature; see src/include/hook_engine.hpp.
#include <jni.h>
#include <link.h>
#include <android/log.h>
#include <atomic>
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
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, "COPGEngine", __VA_ARGS__)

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
// Every way an app can read the GPU identity is a row of `kPoints` below (the hook point list). Each row
// is hooked when present; the install logs which rows were hooked, and the first time the app reads the
// identity through a row, that row is logged once ("gpu: identity read via ..."). To support a game that
// reads the GPU somewhere new, add a row here, its hooker, and a reading for it in the diagnostic probe.
// The real driver, extensions and limits are untouched: only the identity strings/IDs change.
namespace gpu {
void Copy(char* dst, size_t cap, const char* src);
constexpr unsigned kGlVendor = 0x1F00, kGlRenderer = 0x1F01, kGlVersion = 0x1F02, kGlslVersion = 0x8B8C;
constexpr int kEglVersion = 0x3054;
char vendor[64], renderer[128], vk_name[256], gl_version[128], glsl_version[64], egl_version[64];
uint32_t vk_vendor = 0, vk_device = 0, vk_api = 0, vk_driver = 0;
bool vk_ids = false;

// Hook points. Rows up to kSlots-1 are inline hooks (their index is also their PAC shim slot); the rest
// are pointers handed out by a hooked lookup (eglGetProcAddress / vkGetInstanceProcAddr).
enum Point {
    kGles2, kGles3, kVkProps, kVkProps2, kVkProps2Khr, kVkGipa, kEglQuery, kGles1, kGlDriver0, kGlDriver1, kEglGpa,
    kGlViaGpa, kVkPropsViaGipa, kVkProps2ViaGipa, kVkProps2KhrViaGipa, kPoints
};
constexpr int kSlots = kGlViaGpa;
const char* const kPointName[kPoints] = {
    "libGLESv2 glGetString", "libGLESv3 glGetString", "libvulkan vkGetPhysicalDeviceProperties",
    "libvulkan vkGetPhysicalDeviceProperties2", "libvulkan vkGetPhysicalDeviceProperties2KHR",
    "libvulkan vkGetInstanceProcAddr", "libEGL eglQueryString", "libGLESv1_CM glGetString",
    "GL driver glGetString", "GL driver (2nd) glGetString", "libEGL eglGetProcAddress",
    "glGetString from eglGetProcAddress", "vkGetPhysicalDeviceProperties from vkGetInstanceProcAddr",
    "vkGetPhysicalDeviceProperties2 from vkGetInstanceProcAddr", "vkGetPhysicalDeviceProperties2KHR from vkGetInstanceProcAddr"};
enum State : int8_t { kNotTried = 0, kHooked = 1, kAbsent = 2, kFailed = 3 };
State state[kPoints] = {};
std::atomic<bool> seen[kPoints];
char driver_name[2][64];
void Seen(Point p) {
    if (!seen[p].exchange(true, std::memory_order_relaxed)) LOGI("gpu: identity read via %s", kPointName[p]);
}

using GetString = const unsigned char* (*)(unsigned);
GetString gl_orig[kPoints] = {};
const unsigned char* Pick(Point p, unsigned name) {
    const char* fake = name == kGlVendor ? vendor : name == kGlRenderer ? renderer
                     : name == kGlVersion ? gl_version : name == kGlslVersion ? glsl_version : nullptr;
    if (fake) Seen(p);
    if (fake && fake[0]) return reinterpret_cast<const unsigned char*>(fake);
    return gl_orig[p] ? gl_orig[p](name) : nullptr;
}
const unsigned char* Gl2(unsigned n) { return Pick(kGles2, n); }
const unsigned char* Gl3(unsigned n) { return Pick(kGles3, n); }
const unsigned char* Gl1(unsigned n) { return Pick(kGles1, n); }
const unsigned char* GlDrv0(unsigned n) { return Pick(kGlDriver0, n); }
const unsigned char* GlDrv1(unsigned n) { return Pick(kGlDriver1, n); }
const unsigned char* GlGpa(unsigned n) { return Pick(kGlViaGpa, n); }

using EglQuery = const char* (*)(void*, int);
EglQuery egl_query = nullptr;
const char* EglQueryHook(void* display, int name) {
    if (name == kEglVersion) { Seen(kEglQuery); if (egl_version[0]) return egl_version; }
    return egl_query ? egl_query(display, name) : nullptr;
}
// eglGetProcAddress("glGetString") hands out a pointer the app calls directly; give it ours.
using EglGpa = void* (*)(const char*);
EglGpa egl_gpa = nullptr;
void* EglGpaHook(const char* name) {
    void* found = egl_gpa ? egl_gpa(name) : nullptr;
    if (found && name && !strcmp(name, "glGetString")) {
        if (!gl_orig[kGlViaGpa]) gl_orig[kGlViaGpa] = reinterpret_cast<GetString>(found);
        return reinterpret_cast<void*>(GlGpa);
    }
    return found;
}

// Minimal Vulkan ABI (no SDK headers needed): VkPhysicalDeviceProperties starts with
// apiVersion, driverVersion, vendorID, deviceID, deviceType, deviceName[256].
struct VkProps { uint32_t api, driver, vendor_id, device_id, type; char name[256]; };
struct VkProps2 { int32_t s_type; void* next; VkProps props; };
using Props = void (*)(void*, VkProps*);
using Props2 = void (*)(void*, VkProps2*);
using Proc = void (*)();
using Gipa = Proc (*)(void*, const char*);
Props vk_props[kPoints] = {};
Props2 vk_props2[kPoints] = {};
Gipa vk_gipa = nullptr;

void Patch(Point p, VkProps* v) {
    if (!v) return;
    Seen(p);
    if (renderer[0]) { size_t n = strnlen(vk_name, sizeof(vk_name) - 1); memcpy(v->name, vk_name, n); v->name[n] = 0; }
    if (vk_ids) { v->vendor_id = vk_vendor; if (vk_device) v->device_id = vk_device; }
    if (vk_api) v->api = vk_api;
    if (vk_driver) v->driver = vk_driver;
}
// vkGetPhysicalDeviceProperties2 also reports the driver in its pNext chain (VkPhysicalDeviceDriverProperties and
// VkPhysicalDeviceVulkan12Properties share this prefix). A Mali phone posing as an Adreno must not answer "ARM".
// Only a fake vendor with a known driver identity is rewritten; same-vendor spoofs keep the real driver.
struct VkDriverPrefix { int32_t s_type; void* next; uint32_t driver_id; char name[256]; char info[256]; };
constexpr int32_t kVkDriverProps = 1000196000, kVkVulkan12Props = 52;
void PatchDriver(void* chain, uint32_t real_vendor) {
    if (!vk_ids || vk_vendor == real_vendor) return;
    const char* name = nullptr;
    uint32_t id = 0;
    if (vk_vendor == 0x5143) { id = 8; name = "Qualcomm Technologies Inc. Adreno Vulkan Driver"; }  // QUALCOMM_PROPRIETARY
    else if (vk_vendor == 0x13B5) { id = 9; }                                                      // ARM_PROPRIETARY
    else if (vk_vendor == 0x144D) { id = 21; }                                                     // SAMSUNG_PROPRIETARY
    else if (vk_vendor == 0x1010) { id = 7; }                                                      // IMAGINATION_PROPRIETARY
    if (!id) return;
    for (int guard = 0; chain && guard < 64; guard++) {
        auto* d = static_cast<VkDriverPrefix*>(chain);
        if (d->s_type == kVkDriverProps || d->s_type == kVkVulkan12Props) {
            d->driver_id = id;
            if (name) { Copy(d->name, sizeof d->name, name); }
            // The real driverInfo names the real driver build ("v1.r44p1..." on Mali); keep only the fake GL build tag.
            const char* tag = strstr(gl_version, "V@");
            Copy(d->info, sizeof d->info, tag ? tag : "");
        }
        chain = d->next;
    }
}
template <Point P> void PropsAt(void* dev, VkProps* v) { if (vk_props[P]) vk_props[P](dev, v); Patch(P, v); }
template <Point P> void Props2At(void* dev, VkProps2* v) {
    if (vk_props2[P]) vk_props2[P](dev, v);
    if (!v) return;
    const uint32_t real_vendor = v->props.vendor_id;
    Patch(P, &v->props);
    PatchDriver(v->next, real_vendor);
}

template <typename F> void Remember(F& slot, Proc found) { if (!slot) slot = reinterpret_cast<F>(found); }
Proc GipaHook(void* instance, const char* name) {
    Proc found = vk_gipa ? vk_gipa(instance, name) : nullptr;
    if (!found || !name) return found;
    // The loader hands out its internal GetInstanceProcAddr here; keep later lookups going through us.
    if (!strcmp(name, "vkGetInstanceProcAddr")) return reinterpret_cast<Proc>(GipaHook);
    if (!strcmp(name, "vkGetPhysicalDeviceProperties")) { Remember(vk_props[kVkPropsViaGipa], found); return reinterpret_cast<Proc>(PropsAt<kVkPropsViaGipa>); }
    if (!strcmp(name, "vkGetPhysicalDeviceProperties2")) { Remember(vk_props2[kVkProps2ViaGipa], found); return reinterpret_cast<Proc>(Props2At<kVkProps2ViaGipa>); }
    if (!strcmp(name, "vkGetPhysicalDeviceProperties2KHR")) { Remember(vk_props2[kVkProps2KhrViaGipa], found); return reinterpret_cast<Proc>(Props2At<kVkProps2KhrViaGipa>); }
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
#if defined(__aarch64__)
constexpr uint32_t kBtiC = 0xd503245f, kBtiJc = 0xd50324df, kPaciasp = 0xd503233f, kPacibsp = 0xd503237f;
#endif
}  // namespace gpu
#if defined(__aarch64__)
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
COPG_PAC_SHIMS(0) COPG_PAC_SHIMS(1) COPG_PAC_SHIMS(2) COPG_PAC_SHIMS(3) COPG_PAC_SHIMS(4) COPG_PAC_SHIMS(5)
COPG_PAC_SHIMS(6) COPG_PAC_SHIMS(7) COPG_PAC_SHIMS(8) COPG_PAC_SHIMS(9) COPG_PAC_SHIMS(10)
namespace gpu {
static_assert(kSlots == 11, "one COPG_PAC_SHIMS(N) per inline hook point");
#define COPG_SHIM_ROW(F) reinterpret_cast<void*>(F##0), reinterpret_cast<void*>(F##1), reinterpret_cast<void*>(F##2), \
    reinterpret_cast<void*>(F##3), reinterpret_cast<void*>(F##4), reinterpret_cast<void*>(F##5), reinterpret_cast<void*>(F##6), \
    reinterpret_cast<void*>(F##7), reinterpret_cast<void*>(F##8), reinterpret_cast<void*>(F##9), reinterpret_cast<void*>(F##10)
void* const kEnter[kSlots] = {COPG_SHIM_ROW(copg_pac_enter_)};
void* const kOrig[kSlots] = {COPG_SHIM_ROW(copg_pac_orig_)};
#undef COPG_SHIM_ROW
}  // namespace gpu
#endif
namespace gpu {

// Hooks `sym` of `lib` at point `p` (also its PAC shim slot). `force` loads a public NDK library if it is
// not loaded yet; vendor drivers are only hooked when the process already has them (never force-loaded).
// `orig` receives the callable original.
template <typename F> void HookSym(Point p, const char* lib, const char* sym, void* hooker, F& orig, bool force = true) {
    static_assert(sizeof(F) == sizeof(void*));
    void* handle = xdl_open(lib, force ? XDL_TRY_FORCE_LOAD : XDL_DEFAULT);
    if (!handle) { state[p] = kAbsent; return; }
    auto* target = static_cast<uint32_t*>(xdl_sym(handle, sym, nullptr));
    xdl_close(handle);
    if (!target) { state[p] = kAbsent; return; }
    void* at = target;
    void* entry = hooker;
    bool pac = false;
    // ShadowHook stores the trampoline through `orig_addr` before it patches the target, so the hooker can
    // never run with an empty original. PAC path: the hooker reads `orig`, which points at the shim.
    void** orig_addr = reinterpret_cast<void**>(&orig);
#if defined(__aarch64__)
    const uint32_t first = target[0];
    if (first == kBtiC || first == kBtiJc) at = target + 1;
    else if (first == kPaciasp) { at = target + 1; entry = kEnter[p]; pac = true; }
    else if (first == kPacibsp) { LOGW("gpu: %s!%s uses B-key PAC, not hooked", lib, sym); state[p] = kFailed; return; }
    if (pac) { copg_gpu_slots[2 * p] = hooker; orig = reinterpret_cast<F>(kOrig[p]); orig_addr = &copg_gpu_slots[2 * p + 1]; }
#endif  // arm32 (Thumb/ARM): ShadowHook handles the instruction set from the symbol address itself.
    void* stub = shadowhook_hook_func_addr(at, entry, orig_addr);
    if (!stub) {
        if (pac) orig = nullptr;
        LOGW("gpu: %s!%s not hooked: %d", lib, sym, shadowhook_get_errno());
        state[p] = kFailed;
        return;
    }
    state[p] = kHooked;
    hooked++;
}

// The vendor GL driver (e.g. /vendor/lib64/egl/libGLES_mali.so, libGLESv2_adreno.so) is normally loaded
// by zygote's driver preload. Apps that dlopen it, or get pointers from it, skip libGLESv2's entry point.
int DriverPaths(char out[2][256]) {
    struct Ctx { char (*out)[256]; int n; } ctx{out, 0};
    dl_iterate_phdr([](dl_phdr_info* info, size_t, void* data) {
        auto* c = static_cast<Ctx*>(data);
        const char* path = info->dlpi_name;
        if (!path || c->n >= 2) return 0;
        const char* base = strrchr(path, '/');
        base = base ? base + 1 : path;
        const bool driver = (strstr(path, "/egl/") && !strncmp(base, "libGLES", 7)) || !strncmp(base, "libGLESv2_", 10);
        if (!driver) return 0;
        for (int i = 0; i < c->n; i++) if (!strcmp(c->out[i], path)) return 0;
        snprintf(c->out[c->n], 256, "%s", path);
        c->n++;
        return 0;
    }, &ctx);
    return ctx.n;
}

void Copy(char* dst, size_t cap, const char* src) {
    size_t n = src ? strnlen(src, cap - 1) : 0;
    for (size_t i = 0; i < n; i++) if (static_cast<unsigned char>(src[i]) < 0x20) n = i;  // no control chars
    memcpy(dst, src ? src : "", n); dst[n] = 0;
}

void LogInstall() {
    char line[768]; size_t len = 0;
    for (int p = 0; p < kSlots && len < sizeof(line); p++) {
        if (state[p] == kNotTried) continue;
        const char* s = state[p] == kHooked ? "hooked" : state[p] == kAbsent ? "absent" : "failed";
        const char* name = p == kGlDriver0 && driver_name[0][0] ? driver_name[0] : p == kGlDriver1 && driver_name[1][0] ? driver_name[1] : kPointName[p];
        len += snprintf(line + len, sizeof(line) - len, "%s%s=%s", len ? ", " : "", name, s);
    }
    LOGI("gpu: hook points: %s", line);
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
        using namespace gpu;
        Copy(gpu::vendor, sizeof(gpu::vendor), vendor);
        Copy(gpu::renderer, sizeof(gpu::renderer), renderer);
        Copy(vk_name, sizeof(vk_name), renderer);
        vk_vendor = vkVendorId; vk_device = vkDeviceId; vk_ids = vkVendorId != 0;
        if (!gpu::vendor[0] && !gpu::renderer[0] && !vk_ids) { result = 0; return; }
        // OpenGL ES: the NDK entry points, then the vendor driver behind them.
        HookSym(kGles2, "libGLESv2.so", "glGetString", reinterpret_cast<void*>(Gl2), gl_orig[kGles2]);
        // libGLESv3.so is a separate file on most ROMs; when it is the same object the second hook fails harmlessly.
        HookSym(kGles3, "libGLESv3.so", "glGetString", reinterpret_cast<void*>(Gl3), gl_orig[kGles3]);
        HookSym(kGles1, "libGLESv1_CM.so", "glGetString", reinterpret_cast<void*>(Gl1), gl_orig[kGles1], false);
        char drivers[2][256];
        const int n = DriverPaths(drivers);
        void* const drv_hook[2] = {reinterpret_cast<void*>(GlDrv0), reinterpret_cast<void*>(GlDrv1)};
        for (int i = 0; i < n; i++) {
            const char* base = strrchr(drivers[i], '/');
            Copy(driver_name[i], sizeof(driver_name[i]), base ? base + 1 : drivers[i]);
            const Point p = i ? kGlDriver1 : kGlDriver0;
            HookSym(p, drivers[i], "glGetString", drv_hook[i], gl_orig[p], false);
        }
        HookSym(kEglGpa, "libEGL.so", "eglGetProcAddress", reinterpret_cast<void*>(EglGpaHook), egl_gpa);
        if (egl_version[0]) HookSym(kEglQuery, "libEGL.so", "eglQueryString", reinterpret_cast<void*>(EglQueryHook), egl_query);
        if (!(options & 1u)) {
            HookSym(kVkProps, "libvulkan.so", "vkGetPhysicalDeviceProperties", reinterpret_cast<void*>(PropsAt<kVkProps>), vk_props[kVkProps]);
            HookSym(kVkProps2, "libvulkan.so", "vkGetPhysicalDeviceProperties2", reinterpret_cast<void*>(Props2At<kVkProps2>), vk_props2[kVkProps2]);
            HookSym(kVkProps2Khr, "libvulkan.so", "vkGetPhysicalDeviceProperties2KHR", reinterpret_cast<void*>(Props2At<kVkProps2Khr>), vk_props2[kVkProps2Khr]);
            HookSym(kVkGipa, "libvulkan.so", "vkGetInstanceProcAddr", reinterpret_cast<void*>(GipaHook), vk_gipa);
        }
        LogInstall();
        result = hooked;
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
