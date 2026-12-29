/* ============================================================================
 *  COPG — device & CPU spoof module for Android
 *  Copyright (c) Alireza Parsi  ·  https://github.com/AlirezaParsi/COPG
 *  Telegram: https://t.me/COPG_module
 *
 *  Original work by Alireza Parsi. The stealth spoofing techniques here —
 *  notably the ANDROID_ID cache-forge (Settings$Secure.sNameValueCache +
 *  forged GenerationTracker) and the copy-on-write property spoof (per-process
 *  MAP_PRIVATE remap of /dev/__properties__ then DLCLOSE, zero memory
 *  residency) — were designed and implemented for this project.
 *
 *  ⚠ If you reuse, fork, or learn from this code in ANOTHER module (free OR
 *  paid), you MUST give clear, visible credit to Alireza Parsi and link back to
 *  the repository above. Copying it into a "personal"/paid module without
 *  attribution is not OK. Be decent — credit the author.
 * ========================================================================== */
#include <jni.h>
#include <algorithm>
#include <string>
#include <zygisk.hpp>
#include "json.hpp"
#include "profile_compat.hpp"
#include "cpu_namespace.hpp"
#include "environment_profile.hpp"
#include "environment_bridge.hpp"
#include "hook_engine.hpp"
#include "gpu_profile.hpp"
#include "launch_cache.hpp"
#include <fstream>
#include <unordered_map>
#include <dlfcn.h>
#include <sys/mman.h>
#include <unistd.h>
#include <android/log.h>
#include <mutex>
#include <functional>
#include <sys/stat.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <vector>
#include <unordered_set>
#include <fcntl.h>
#include <sstream>
#include <cstdio>
#include <cstring>
#include <cstdlib>
#include <cerrno>
#include <dirent.h>
#include <elf.h>
#include <thread>
#include <atomic>
#include <sys/system_properties.h>

using json = nlohmann::json;

#define LOG_TAG "COPGModule"

#define LOGV(...) __android_log_print(ANDROID_LOG_VERBOSE, LOG_TAG, __VA_ARGS__)
#define LOGD(...) __android_log_print(ANDROID_LOG_DEBUG, LOG_TAG, __VA_ARGS__)
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

#define CONFIG_LOG(...) LOGI("[CONFIG] " __VA_ARGS__)
#define SPOOF_LOG(...) LOGI("[SPOOF] " __VA_ARGS__)
#define COMPANION_LOG(...) LOGI("[COMPANION] " __VA_ARGS__)
#define PKG_LOG(...) LOGI("[PKG] " __VA_ARGS__)

#if defined(__aarch64__) || defined(__x86_64__)
    #define IS_64BIT 1
    #define IS_32BIT 0
#elif defined(__arm__) || defined(__i386__)
    #define IS_64BIT 0
    #define IS_32BIT 1
#else
    #error "Unsupported architecture"
#endif


// ─────────────────────────────────────────
// Device Info & Package Flags
// ─────────────────────────────────────────
struct DeviceInfo {
    bool has_device_profile = false;
    std::string brand;
    std::string device;
    std::string manufacturer;
    std::string model;
    std::string fingerprint;
    std::string product;
    std::string android_version;
    int sdk_int = 0;
    bool should_spoof_android_version = false;
    bool should_spoof_sdk_int = false;
    std::string serial;                       // Build.SERIAL spoof (optional, per device profile)
    bool should_spoof_serial = false;
    std::string android_id;                   // Settings.Secure ANDROID_ID spoof (optional, per device profile)
    bool should_spoof_android_id = false;
    std::unordered_map<std::string, std::string> prop_overrides;
    std::unordered_map<std::string, std::string> extra_build;
    std::string chip_platform;                // ro.board.platform of the profile's chip (empty = keep the real one)
};

struct PackageFlags {
    std::string android_id_exact;
    std::string cpu_model = "sd8elite";
    bool needs_android_id = false;
    bool needs_device_spoof = false;
    bool needs_cpu_mount = false;    // with_cpu
    bool needs_cpu_unmount = false;  // blocked
    bool needs_cow = false;          // cow → stealth COW prop spoof
    int boot_mode = 0;               // bootid / bootid=rnd / bootid=<uuid> (original tag format)
    std::string boot_id;
    bool hide_dev = false;           // hidedev → developer options/USB debugging read as off
    bool hide_mock = false;          // mock → delivered Location objects are not flagged as mock
    bool gsf = false, gaid = false;  // gsf[=<decimal>] / gaid[=<uuid>]; empty literal = derive per app
    std::string gsf_literal, gaid_literal;
    bool cell = false;               // cell=<lac>,<ci>[,<mcc>[,<mnc>]] serving cell (original format)
    long long cell_lac = 0, cell_ci = 0;
    std::string cell_mcc, cell_mnc;
    bool play_source = false;        // playsrc → own installer reads as com.android.vending
    bool drm = false;                // drm / drm=L1|L2|L3 / drmid=<hex> / drmsys=<int> → Widevine (hook engine)
    std::string drm_level = "L1", drm_id, drm_system;
    // Original-style device tweaks (engine): validated again by the runtime; empty means off.
    json tweaks = json::object();
    std::string gpu_model;           // gpu=<key> → GPU/manifest.json identity (hook engine)
    bool gpu_gl_only = false;        // novk → OpenGL ES only, Vulkan stays real (original tag)
    bool sysfs = false;              // sysfs → /sys names the chosen CPU and GPU too (original tag)
};

static DeviceInfo current_info;
static std::mutex info_mutex;
static jclass buildClass = nullptr;
static jclass versionClass = nullptr;
static jfieldID modelField = nullptr;
static jfieldID brandField = nullptr;
static jfieldID deviceField = nullptr;
static jfieldID manufacturerField = nullptr;
static jfieldID fingerprintField = nullptr;
static jfieldID productField = nullptr;
static jfieldID releaseField = nullptr;
static jfieldID sdkIntField = nullptr;
static jfieldID serialField = nullptr;

static const std::string config_path = "/data/adb/modules/COPG/COPG.json";

static std::unordered_set<std::string> cpu_blacklist;
static std::unordered_map<std::string, PackageFlags> cpu_only_packages;

struct JniString {
    JNIEnv* env;
    jstring jstr;
    const char* chars;
    JniString(JNIEnv* e, jstring s) : env(e), jstr(s), chars(nullptr) {
        if (jstr) chars = env->GetStringUTFChars(jstr, nullptr);
    }
    ~JniString() {
        if (jstr && chars) env->ReleaseStringUTFChars(jstr, chars);
    }
    const char* get() const { return chars; }
};

// Some SIM properties do not exist at all on a SIM-less phone. Creating a
// global property would affect other apps, so only this selected process gets
// a JNI getter fallback. Keep the native library mapped while this hook exists.
using EnvironmentPropertyGet=jstring(*)(JNIEnv*,jclass,jstring,jstring);
static EnvironmentPropertyGet environment_original_get=nullptr;
static std::unordered_map<std::string,std::pair<std::string,int>> environment_get_values;
static std::mutex environment_get_mutex;
static jclass environment_string_class=nullptr;
static jmethodID environment_string_ctor=nullptr;
static jstring environment_utf8=nullptr;
struct EnvironmentRuntimeProperty {std::string name,original,fake;int group;bool present;};
static std::vector<EnvironmentRuntimeProperty> environment_runtime_props;
static int environment_allowed_mask=0,environment_applied_mask=0;
static jstring environmentPropertyGet(JNIEnv* env,jclass cls,jstring key,jstring def) {
    JniString name(env,key);std::string value;bool found=false;
    if(name.get()){
        std::lock_guard<std::mutex> lock(environment_get_mutex);
        auto it=environment_get_values.find(name.get());if(it!=environment_get_values.end()){value=it->second.first;found=true;}
    }
    if(found){
        jbyteArray bytes=env->NewByteArray(value.size());if(!bytes)return nullptr;
        env->SetByteArrayRegion(bytes,0,value.size(),reinterpret_cast<const jbyte*>(value.data()));
        jstring result=static_cast<jstring>(env->NewObject(environment_string_class,environment_string_ctor,bytes,environment_utf8));
        env->DeleteLocalRef(bytes);return result;
    }
    return environment_original_get?environment_original_get(env,cls,key,def):def;
}

// ─────────────────────────────────────────
// Companion (runs as root)
// ─────────────────────────────────────────
static void companion(int fd) {
    timeval timeout{10,0};setsockopt(fd,SOL_SOCKET,SO_RCVTIMEO,&timeout,sizeof(timeout));
    const int result=copg::receiveCpuNamespace(fd);send(fd,&result,sizeof(result),MSG_NOSIGNAL);
    close(fd);
}

// ─────────────────────────────────────────
// Main Module
// ─────────────────────────────────────────
// ─────────────────────────────────────────
// ANDROID_ID spoof — STEALTH (synchronous, no thread, then DLCLOSE)
// ─────────────────────────────────────────
// ANDROID_ID is not a prop/Build field — Settings.Secure.getString reads it
// through an in-process cache: Settings$Secure.sNameValueCache, which holds
//   ArrayMap<String,String>              mValues
//   ArrayMap<String,GenerationTracker>   mGenerationTrackers   (per-key, A15)
// getStringForUser() returns mValues.get(name) WITHOUT any binder call iff a
// tracker exists for that name AND tracker.isGenerationChanged()==false.
// isGenerationChanged() = (mArray.get(mIndex) != mCurrentGeneration).
//
// So we forge the whole thing synchronously, no ContentResolver/ActivityThread
// needed: build a PRIVATE MemoryIntArray(1)=[0], a GenerationTracker(name,arr,
// 0,0,null) (→ isGenerationChanged() is permanently false because nothing else
// writes our array), then put the fake value + tracker into the cache. The app
// then reads the fake from its OWN heap with the provider never consulted.
// Because it's a one-shot value write (data lives in the ART heap, like a
// Build.* field), the module can DLCLOSE immediately — no resident thread, no
// mapped .so at anti-cheat scan time. Layout verified against an Android 15
// (AOSPA) framework.jar; falls back to the real value if any class/field/ctor
// doesn't resolve (older/newer ART). Value is per-device: COPG.json's
// PACKAGES_<KEY>_DEVICE.ANDROID_ID, applied to every app on that profile.
// Hidden-API checks also apply to JNI on Android 10-11: exempt the few classes this needs, then clear it again.
static bool setHiddenApiExemptions(JNIEnv* env, std::initializer_list<const char*> prefixes) {
    auto clr = [&]{ bool e = env->ExceptionCheck(); if (e) env->ExceptionClear(); return !e; };
    jclass vm = env->FindClass("dalvik/system/VMRuntime"); if (!clr() || !vm) return false;
    jmethodID get = env->GetStaticMethodID(vm, "getRuntime", "()Ldalvik/system/VMRuntime;");
    jmethodID set = env->GetMethodID(vm, "setHiddenApiExemptions", "([Ljava/lang/String;)V");
    if (!clr() || !get || !set) return false;
    jobject runtime = env->CallStaticObjectMethod(vm, get); if (!clr() || !runtime) return false;
    jclass str = env->FindClass("java/lang/String"); if (!clr() || !str) return false;
    jobjectArray array = env->NewObjectArray((jsize)prefixes.size(), str, nullptr); if (!clr() || !array) return false;
    jsize i = 0;
    for (const char* p : prefixes) { jstring v = env->NewStringUTF(p); env->SetObjectArrayElement(array, i++, v); env->DeleteLocalRef(v); }
    env->CallVoidMethod(runtime, set, array);
    return clr();
}

static void forgeAndroidId(JNIEnv* env, const char* fakeId) {
    if (!fakeId || !*fakeId) return;
    auto clr = [&]{ if (env->ExceptionCheck()) env->ExceptionClear(); };
    const bool exempted = setHiddenApiExemptions(env, {"Landroid/provider/Settings", "Landroid/util/MemoryIntArray"});
    struct Restore { JNIEnv* env; bool on; ~Restore() { if (on) setHiddenApiExemptions(env, {}); } } restore{env, exempted};

    jclass secCls = env->FindClass("android/provider/Settings$Secure");           clr();
    jclass nvcCls = env->FindClass("android/provider/Settings$NameValueCache");   clr();
    jclass gtCls  = env->FindClass("android/provider/Settings$GenerationTracker");clr();
    jclass miaCls = env->FindClass("android/util/MemoryIntArray");                clr();
    if (!secCls || !nvcCls || !gtCls || !miaCls) {
        LOGE("[AID] class resolve fail (sec=%p nvc=%p gt=%p mia=%p)", secCls, nvcCls, gtCls, miaCls);
        return;
    }

    // This path only runs on Android 10-11 (12+ uses the Java runtime). There mValues is a HashMap (10)
    // or ArrayMap (11) and the cache has ONE tracker, mGenerationTracker; 14+ keeps one per key.
    jfieldID cacheFld  = env->GetStaticFieldID(secCls, "sNameValueCache", "Landroid/provider/Settings$NameValueCache;"); clr();
    jfieldID valuesFld = env->GetFieldID(nvcCls, "mValues", "Landroid/util/ArrayMap;");                                  clr();
    if (!valuesFld) { valuesFld = env->GetFieldID(nvcCls, "mValues", "Ljava/util/HashMap;");                             clr(); }
    jfieldID tracksFld = env->GetFieldID(nvcCls, "mGenerationTrackers", "Landroid/util/ArrayMap;");                      clr();
    jfieldID singleFld = tracksFld ? nullptr : env->GetFieldID(nvcCls, "mGenerationTracker", "Landroid/provider/Settings$GenerationTracker;"); clr();
    if (!cacheFld || !valuesFld || (!tracksFld && !singleFld)) {
        LOGE("[AID] field resolve fail (cache=%p values=%p tracks=%p single=%p)", cacheFld, valuesFld, tracksFld, singleFld);
        return;
    }

    jobject cache = env->GetStaticObjectField(secCls, cacheFld); clr();
    if (!cache) { LOGE("[AID] sNameValueCache null"); return; }
    jobject values = env->GetObjectField(cache, valuesFld); clr();
    jobject tracks = tracksFld ? env->GetObjectField(cache, tracksFld) : nullptr; clr();
    if (!values || (tracksFld && !tracks)) { LOGE("[AID] maps null (values=%p tracks=%p)", values, tracks); return; }

    // Private MemoryIntArray(1), [0]=0 → our tracker's generation never changes.
    jmethodID miaCtor = env->GetMethodID(miaCls, "<init>", "(I)V"); clr();
    jmethodID miaSet  = env->GetMethodID(miaCls, "set", "(II)V");   clr();
    jobject mia = miaCtor ? env->NewObject(miaCls, miaCtor, (jint)1) : nullptr; clr();
    if (!mia) { LOGE("[AID] MemoryIntArray create fail"); return; }
    if (miaSet) { env->CallVoidMethod(mia, miaSet, (jint)0, (jint)0); clr(); }

    jstring key = env->NewStringUTF("android_id");

    // GenerationTracker(String name, MemoryIntArray arr, int index, int curGen, Consumer errorHandler) on 15+;
    // GenerationTracker(MemoryIntArray arr, int index, int curGen, Runnable errorHandler) up to 14.
    jobject tracker = nullptr;
    jmethodID gtCtor = env->GetMethodID(gtCls, "<init>",
        "(Ljava/lang/String;Landroid/util/MemoryIntArray;IILjava/util/function/Consumer;)V"); clr();
    if (gtCtor) { tracker = env->NewObject(gtCls, gtCtor, key, mia, (jint)0, (jint)0, (jobject)nullptr); clr(); }
    else {
        gtCtor = env->GetMethodID(gtCls, "<init>", "(Landroid/util/MemoryIntArray;IILjava/lang/Runnable;)V"); clr();
        if (gtCtor) { tracker = env->NewObject(gtCls, gtCtor, mia, (jint)0, (jint)0, (jobject)nullptr); clr(); }
    }
    if (!tracker) { LOGE("[AID] GenerationTracker create fail"); return; }

    // ArrayMap.put(Object,Object) via the Map interface signature.
    jclass amCls = env->GetObjectClass(values);
    jmethodID putMid = env->GetMethodID(amCls, "put", "(Ljava/lang/Object;Ljava/lang/Object;)Ljava/lang/Object;"); clr();
    env->DeleteLocalRef(amCls);
    if (!putMid) { LOGE("[AID] ArrayMap.put not found"); return; }

    jstring fakeStr = env->NewStringUTF(fakeId);
    jobject p1 = env->CallObjectMethod(values, putMid, key, fakeStr);  clr(); if (p1) env->DeleteLocalRef(p1);
    if (tracks) { jobject p2 = env->CallObjectMethod(tracks, putMid, key, tracker); clr(); if (p2) env->DeleteLocalRef(p2); }
    // Single shared tracker (10-11): values cached before this stay cached for this app; other keys still load.
    else { env->SetObjectField(cache, singleFld, tracker); clr(); }

    LOGI("[AID] forged android_id -> %s (synchronous, no thread)", fakeId);
}

// ─────────────────────────────────────────
// Prop spoof — STEALTH (COW remap + in-place overwrite, then DLCLOSE)
// ─────────────────────────────────────────
// Same model as ANDROID_ID: a one-shot DATA write, no resident hook. The bionic
// property area (/dev/__properties__/<ctx>) is MAP_SHARED read-only across all
// processes. We remap the page(s) holding the target prop_info as MAP_PRIVATE
// (copy-on-write), so the edit is PER-PROCESS (system + other apps untouched),
// overwrite the value inline, then DLCLOSE. Covers BOTH __system_property_get
// and __system_property_read_callback (same data). prop_info (short props):
//   atomic_uint32 serial; char value[PROP_VALUE_MAX]; char name[];
// Only EXISTING props; ro. values may be long (see longPropSlot). Layout is stable
// bionic; fails-safe (logs + keeps real value) if a prop is missing.
// cursor: next free byte for a long-prop slot, allocated downward from end. Tied to the range (not a
// function-local static) so it resets with the range on every app — no cross-app slot carry-over.
struct PrivPropRange { uintptr_t start, end, cursor; };
static std::vector<PrivPropRange> g_priv_prop_ranges;

static bool ensurePropAreaPrivate(const void* addr) {
    uintptr_t t = (uintptr_t)addr;
    for (auto& r : g_priv_prop_ranges) if (t >= r.start && t < r.end) return true; // already COW
    FILE* f = fopen("/proc/self/maps", "r");
    if (!f) return false;
    char line[512];
    bool ok = false;
    while (fgets(line, sizeof(line), f)) {
        unsigned long s, e; unsigned long long off; char perms[8]; char path[256];
        path[0] = 0;
        if (sscanf(line, "%lx-%lx %7s %llx %*x:%*x %*u %255[^\n]", &s, &e, perms, &off, path) < 4) continue;
        if (t < s || t >= e) continue;
        char* p = path; while (*p == ' ') p++;
        if (strncmp(p, "/dev/__properties__", 19) != 0) break;   // not a prop area
        int fd = open(p, O_RDONLY);
        if (fd >= 0) {
            void* r = mmap((void*)s, (size_t)(e - s), PROT_READ,
                           MAP_PRIVATE | MAP_FIXED, fd, (off_t)off);
            close(fd);
            if (r != MAP_FAILED) { g_priv_prop_ranges.push_back({s, e, e}); ok = true; }
        }
        break;
    }
    fclose(f);
    return ok;
}

// True when no graphics library of this phone is found through ro.board.platform (see platformSpoofSafe).
static bool platformIsFree() {
    char platform[PROP_VALUE_MAX]{};
    if (__system_property_get("ro.board.platform", platform) <= 0) return false;
    auto set = [](const char* name) { char v[PROP_VALUE_MAX]{}; return __system_property_get(name, v) > 0; };
    auto file = [&](const char* prefix) {
        for (const char* root : {"/vendor/lib64/", "/vendor/lib/", "/system/lib64/"})
            if (access((std::string(root) + prefix + platform + ".so").c_str(), F_OK) == 0) return true;
        return false;
    };
    copg::PlatformLoaders l{};
    l.egl_prop = set("ro.hardware.egl") || set("persist.graphics.egl");
    l.vulkan_prop = set("ro.hardware.vulkan");
    l.gralloc_prop = set("ro.hardware.gralloc");
    l.egl_file = file("egl/libGLES_") || file("egl/libEGL_");
    l.vulkan_file = file("hw/vulkan.");
    l.gralloc_file = file("hw/gralloc.");
    for (const char* dir : {"/vendor/lib64/hw", "/vendor/lib/hw"}) {
        DIR* d = opendir(dir); if (!d) continue;
        while (const dirent* e = readdir(d))
            if (!strncmp(e->d_name, "mapper.", 7) || !strncmp(e->d_name, "android.hardware.graphics.mapper@4", 34)) { l.modern_mapper = true; break; }
        closedir(d);
        if (l.modern_mapper) break;
    }
    return copg::platformSpoofSafe(l);
}

// Values of PROP_VALUE_MAX or more live outside prop_info on a real phone (long ro. properties): the entry
// keeps bionic's notice for old readers and an offset to the text. The text goes to the unused end of the
// same private area. Returns the text's address, or nullptr when there is no room.
static char* longPropSlot(const prop_info* pi, size_t size) {
    for (auto& range : g_priv_prop_ranges) {
        if ((uintptr_t)pi < range.start || (uintptr_t)pi >= range.end) continue;
        const uint32_t used = *(const uint32_t*)range.start;               // prop_area::bytes_used_, after a 128-byte header
        const uintptr_t slot = (range.cursor - size) & ~(uintptr_t)7;      // allocate downward from the range's cursor
        if (slot >= range.cursor || slot < range.start + 128 + used + 4096 || slot - (uintptr_t)pi > UINT32_MAX) return nullptr;
        range.cursor = slot;
        return (char*)slot;
    }
    return nullptr;
}

static void forgeProp(const char* name, const char* val) {
    const prop_info* cpi = __system_property_find(name);
    if (!cpi) { LOGW("[PROP] %s: not found, skip", name); return; }
    const size_t len = strlen(val);
    const bool wants_long = len >= PROP_VALUE_MAX;
    if (wants_long && (strncmp(name, "ro.", 3) != 0 || len > 255)) { LOGW("[PROP] %s: value len %zu >= %d (long prop), skip", name, len, PROP_VALUE_MAX); return; }
    if (!ensurePropAreaPrivate(cpi)) { LOGE("[PROP] %s: COW remap failed", name); return; }
    const long page = sysconf(_SC_PAGESIZE);
    auto access_for = [&](uintptr_t from, size_t size, int prot) {
        const uintptr_t first = from & ~(uintptr_t)(page - 1), last = (from + size + page - 1) & ~(uintptr_t)(page - 1);
        return mprotect((void*)first, last - first, prot) == 0;
    };
    char* text = nullptr;
    if (wants_long) {
        text = longPropSlot(cpi, len + 1);
        if (!text || !access_for((uintptr_t)text, len + 1, PROT_READ | PROT_WRITE)) { LOGW("[PROP] %s: value len %zu >= %d (long prop), skip", name, len, PROP_VALUE_MAX); return; }
        memcpy(text, val, len + 1);
        access_for((uintptr_t)text, len + 1, PROT_READ);
    }
    // The private copy stays read-only except during this write, like the shared original.
    if (!access_for((uintptr_t)cpi, sizeof(uint32_t) + PROP_VALUE_MAX, PROT_READ | PROT_WRITE)) { LOGE("[PROP] %s: mprotect failed errno=%d", name, errno); return; }
    volatile uint32_t* serial = (volatile uint32_t*)cpi;
    char* value = (char*)cpi + sizeof(uint32_t);
    static const char notice[] = "Must use __system_property_read_callback() to read";   // bionic's kLongLegacyError
    const char* inline_text = wants_long ? notice : val;
    const size_t inline_len = strlen(inline_text);
    const uint32_t old = *serial;
    *serial = old | 1;                                   // mark dirty (readers retry)
    __sync_synchronize();
    memcpy(value, inline_text, inline_len + 1);
    if (wants_long) { const uint32_t offset = (uint32_t)((uintptr_t)text - (uintptr_t)cpi); memcpy(value + 56, &offset, sizeof(offset)); }
    __sync_synchronize();
    // len + bumped counter, bit0=0; bit 16 is bionic's kLongFlag.
    *serial = ((uint32_t)inline_len << 24) | (wants_long ? 1u << 16 : 0u) | (((old & 0x0000FFFFu) + 2) & 0x0000FFFEu);
    __sync_synchronize();
    access_for((uintptr_t)cpi, sizeof(uint32_t) + PROP_VALUE_MAX, PROT_READ);
    std::string back;
    __system_property_read_callback(cpi, [](void* cookie, const char*, const char* v, uint32_t) { *(std::string*)cookie = v; }, &back);
    LOGI("[PROP] %s -> '%s' (read-back '%s')", name, val, back.c_str());
}

static void environmentApplyProperties(JNIEnv*,jclass,jint requested) {
    const int desired=requested&environment_allowed_mask&7;
    const int changed=desired^environment_applied_mask;
    for(const auto& p:environment_runtime_props)if(p.present&&(changed&p.group))forgeProp(p.name.c_str(),(desired&p.group)?p.fake.c_str():p.original.c_str());
    {std::lock_guard<std::mutex> lock(environment_get_mutex);
        for(const auto& p:environment_runtime_props)if(!p.present){
            if(desired&p.group)environment_get_values[p.name]={p.fake,p.group};
            else environment_get_values.erase(p.name);
        }
    }
    environment_applied_mask=desired;
}

class COPGModule : public zygisk::ModuleBase {
public:
    void onLoad(zygisk::Api* api, JNIEnv* env) override {
        this->api = api;
        this->env = env;
        LOGI("Module loaded");
    }

    void preAppSpecialize(zygisk::AppSpecializeArgs* args) override {
        if (!args || !args->app_data_dir) {
            api->setOption(zygisk::Option::DLCLOSE_MODULE_LIBRARY);
            return;
        }

        JniString data_dir(env, args->app_data_dir);
        const std::string actual_package=std::string(copg::appPackageFromDataDir(data_dir.get()?data_dir.get():"",args->uid));
        const char* package_name = actual_package.c_str();
        if (actual_package.empty()) {
            api->setOption(zygisk::Option::DLCLOSE_MODULE_LIBRARY);
            return;
        }

        PKG_LOG("Processing: %s", package_name);
        do_android_id = false;
        do_prop_cow   = false;
        do_environment = false;
        do_gpu = false;
        reapply_post = false;
        boot_requested = false;
        environment_props.clear();
        environment_mask = 0;
        keep_environment_native = false;

        // Every app process runs this once. Apps that COPG.json never names stop here, without parsing it.
        if (!loadConfigFor(actual_package)) {
            PKG_LOG("%s: Not in config, closing module", package_name);
            api->setOption(zygisk::Option::DLCLOSE_MODULE_LIBRARY);
            return;
        }

        PackageFlags flags;
        bool found_in_config = false;
        
        {
            std::lock_guard<std::mutex> lock(info_mutex);

            // The data directory identifies the app; a process name can be
            // customized by a different app and is not an authorization key.
            if (args->uid >= 10000 && args->app_data_dir) {
                JniString data(env, args->app_data_dir);
                if (data.get()) {
                    std::string dir=data.get();auto slash=dir.find_last_of('/');
                    std::string actual=dir.substr(slash==std::string::npos?0:slash+1);
                    auto selected=environment_packages.find(actual);
                    if (copg::validEnvironmentPackage(actual) && selected!=environment_packages.end()) {
                        char sdk[PROP_VALUE_MAX]{};__system_property_get("ro.build.version.sdk",sdk);
                        if(std::atoi(sdk)>=31) {
                            environment_package=actual;environment_profile=selected->second;
                            prepareEnvironmentProperties();
                            int module=api->getModuleDir();
                            if(module>=0){do_environment=environment_dex.read(module);close(module);}
                            if(!do_environment)LOGW("[ENV] Dex runtime unavailable; environment remains unchanged");
                            else {
                                int missing=0;for(const auto& p:environment_props)if(!p.present)missing|=p.group;
                                if(missing){keep_environment_native=installEnvironmentGetter();if(!keep_environment_native)environment_mask&=~missing;}
                            }
                        }
                    }
                }
            }

            if (const auto* entry = package_index.find(actual_package)) {
                found_in_config = true;
                flags = entry->flags;  // Copy flags
                current_info = devices[entry->device];
                flags.needs_device_spoof = current_info.has_device_profile;  // Empty profile keeps the real device.
            }

            // Check blacklist and cpu_only
            bool is_blacklisted = (cpu_blacklist.find(package_name) != cpu_blacklist.end());
            bool is_cpu_only = (cpu_only_packages.find(package_name) != cpu_only_packages.end());

            if (is_blacklisted) {
                found_in_config = true;
                flags.needs_cpu_unmount = true;
            }

            if (is_cpu_only && !found_in_config) {
                found_in_config = true;
                flags = cpu_only_packages.at(package_name);
            }
            if(do_environment)found_in_config=true;

            // ✅ If not found in config at all, close immediately
            if (!found_in_config) {
                PKG_LOG("%s: Not in config, closing module", package_name);
                api->setOption(zygisk::Option::DLCLOSE_MODULE_LIBRARY);
                return;
            }

            // Execute actions
            const bool chip_spoof = flags.needs_cpu_mount && useCpuChip(current_info, flags.cpu_model);
            if (flags.needs_device_spoof || chip_spoof) {
                ensureBuildClass();
                spoofDevice(current_info);
                // Android 15+: for apps in DeviceConfig appcompat_sysprop_override_pkgs the zygote reloads the
                // property areas and Build constants AFTER this hook, so apply again in post.
                reapply_post = access("/dev/__properties__/appcompat_override", F_OK) == 0;
                // ANDROID_ID is forged in postAppSpecialize (the MemoryIntArray
                // wants the app's uid / SELinux domain); just flag it here.

                // `cow` tag → stealth COW prop spoof. The device props are forged
                // (below, still in pre) into a per-process copy-on-write view of
                // the bionic property area, then the module DLCLOSEs — zero
                // residency, no foreign code in the app's memory for an anti-cheat.
                // A chosen CPU writes the chip's own properties the same way, even without the tag.
                if (flags.needs_cow || chip_spoof) {
                    do_prop_cow = true;
                    if (flags.needs_cow) prop_cow_map = current_info.prop_overrides;  // copy under lock
                    else for (const char* name : chipProps) {
                        const auto it = current_info.prop_overrides.find(name);
                        if (it != current_info.prop_overrides.end()) prop_cow_map[name] = it->second;
                    }
                    if (flags.needs_cow) copg::mirrorPartitionProperties(prop_cow_map, [](const char* name) { return __system_property_find(name) != nullptr; });
                    if (!current_info.chip_platform.empty()) {
                        if (platformIsFree()) prop_cow_map["ro.board.platform"] = current_info.chip_platform;
                        else LOGW("[PROP] ro.board.platform kept: this phone loads its graphics libraries by it");
                    }
                }
            }

            // Exact per-app ID is independent of a Build profile or a legacy seed.
            do_android_id=flags.needs_android_id&&(!flags.android_id_exact.empty()||current_info.should_spoof_android_id);
            if(do_android_id)current_info.android_id=flags.android_id_exact.empty()?copg::deriveAndroidId(current_info.android_id,package_name):flags.android_id_exact;
            if(flags.hide_dev)hideDeveloperProperties();
            const bool google_ids=flags.hide_mock||flags.gsf||flags.gaid||flags.cell||flags.play_source||flags.drm||!flags.tweaks.empty();
            if(do_android_id||flags.hide_dev||google_ids){
                char sdk[PROP_VALUE_MAX]{};__system_property_get("ro.build.version.sdk",sdk);
                if(std::atoi(sdk)>=31){
                    bool loaded=do_environment;
                    if(!loaded){int module=api->getModuleDir();if(module>=0){loaded=environment_dex.read(module);close(module);}}
                    if(loaded){
                        if(!environment_profile.is_object())environment_profile=json::object();
                        json identifier=json::object();
                        if(do_android_id)identifier["android_id"]=current_info.android_id;
                        if(flags.hide_dev)identifier["hide_developer"]=true;
                        if(flags.hide_mock)identifier["hide_mock"]=true;
                        if(flags.gsf)identifier["gsf"]=flags.gsf_literal;
                        if(flags.gaid)identifier["gaid"]=flags.gaid_literal;
                        if(flags.cell)identifier["cell"]={{"lac",flags.cell_lac},{"ci",flags.cell_ci},{"mcc",flags.cell_mcc},{"mnc",flags.cell_mnc}};
                        if(flags.play_source)identifier["play_source"]=true;
                        if(flags.drm){
                            // Engine feature: the libraries are read now and loaded only in this app's post stage.
                            int module=api->getModuleDir();bool engine=false;
                            if(module>=0){engine=hook_engine.read(module);close(module);}
                            if(engine){hook_engine.requestJava();identifier["drm"]={{"level",flags.drm_level},{"id",flags.drm_id},{"system",flags.drm_system}};}
                            else LOGW("[DRM] hook engine files unavailable");
                        }
                        if(!flags.tweaks.empty()){
                            int module=api->getModuleDir();bool engine=false;
                            if(module>=0){engine=hook_engine.read(module);close(module);}
                            if(engine){hook_engine.requestJava();identifier["tweaks"]=flags.tweaks;}
                            else LOGW("[TWEAK] hook engine files unavailable");
                        }
                        environment_profile["identifier"]=identifier;
                        environment_package=actual_package;environment_mask|=8;do_environment=true;do_android_id=false;
                    }else LOGW("[AID] compatible provider runtime unavailable");
                }else{
                    if(flags.hide_dev)LOGW("[DEV] settings hiding requires Android 12+; properties only");
                    if(google_ids)LOGW("[GID] mock/GSF/GAID/cell/playsrc/drm require Android 12+");
                }
            }

            // GPU identity: resolved now from the module dir, hooked in post by the engine (ShadowHook only).
            if(!flags.gpu_model.empty()){
                int module=api->getModuleDir();
                if(module>=0){
                    std::string manifest;
                    int fd=openat(module,"GPU/manifest.json",O_RDONLY|O_CLOEXEC);
                    if(fd>=0){char buf[4096];ssize_t n;while(manifest.size()<262144&&(n=::read(fd,buf,sizeof(buf)))>0)manifest.append(buf,n);close(fd);}
                    if(!copg::findGpuModel(manifest,flags.gpu_model,gpu_identity))LOGW("[GPU] model %s not in GPU/manifest.json",flags.gpu_model.c_str());
                    else if(!hook_engine.read(module))LOGW("[GPU] hook engine files unavailable");
                    else {do_gpu=true;gpu_options=flags.gpu_gl_only?1u:0u;}
                    close(module);
                }
            }

            // A fresh, unselected process inherits the real CPU; never unmount globally.
            // The same private-namespace worker also binds a per-app boot ID when requested.
            const std::string sysfs_gpu=flags.sysfs?gpu_identity.sysfs_model:std::string();
            const uint32_t ram=flags.tweaks.value("ram",0u);
            const bool sysfs=flags.sysfs&&(flags.needs_cpu_mount||!sysfs_gpu.empty());
            const uint32_t namespace_options=(flags.needs_cpu_mount?copg::nsCpu:0u)|(flags.boot_mode?copg::nsBoot:0u)|(sysfs?copg::nsSys:0u)|(ram?copg::nsMem:0u);
            boot_requested=flags.boot_mode!=0;
            if(namespace_options){
                LOGI("[CPU] private mount requested options=%u",namespace_options);
                // Some mount-hiding modules deny stat of our own namespace (errno 13): send 0 and
                // let the root companion read it from /proc/<pid>/ns/mnt while we wait for its reply.
                struct stat inherited{};
                if(stat("/proc/self/ns/mnt",&inherited)!=0){LOGW("[CPU] own namespace not readable errno=%d; companion resolves it",errno);inherited.st_ino=0;}
                {
                    int socket=api->connectCompanion();
                    if(socket>=0){
                        timeval timeout{3,0};setsockopt(socket,SOL_SOCKET,SO_RCVTIMEO,&timeout,sizeof(timeout));
                        setsockopt(socket,SOL_SOCKET,SO_SNDTIMEO,&timeout,sizeof(timeout));
                        int result=-1;cpu_state=copg::prepareCpuNamespace(socket,namespace_options,flags.cpu_model,flags.boot_mode,flags.boot_id,actual_package,inherited.st_ino,args->uid,result,sysfs_gpu,ram);
                        close(socket);LOGI("[CPU] private namespace queued=%d result=%d",cpu_state!=nullptr,result);
                    }else LOGW("[CPU] companion connection unavailable");
                }
            }
        }

        // Stealth COW prop spoof — runs HERE in preAppSpecialize. It doesn't need
        // the app uid (unlike ANDROID_ID's ashmem): it only edits /dev/__properties__
        // which is already mapped, and the pre stage's zygote SELinux domain has
        // broader access to the per-context prop files than the restricted app
        // domain. The COW pages persist through specialization + the unload.
        if (do_prop_cow) {
            for (auto& kv : prop_cow_map) forgeProp(kv.first.c_str(), kv.second.c_str());
            LOGI("[PROP] COW spoof done (%zu props)", prop_cow_map.size());
        }
        for(auto& p:environment_props)if(p.present){char value[PROP_VALUE_MAX]{};__system_property_get(p.name.c_str(),value);p.original=value;}

        // Stealth Mode: close now unless ANDROID_ID still needs postAppSpecialize.
        if (!do_android_id && !do_environment && !keep_environment_native && !cpu_state && !do_gpu && !reapply_post) {
            PKG_LOG("%s: No deferred work, closing module for stealth", package_name);
            api->setOption(zygisk::Option::DLCLOSE_MODULE_LIBRARY);
        }
    }

    void postAppSpecialize(const zygisk::AppSpecializeArgs* args) override {
        if (reapply_post) {
            g_priv_prop_ranges.clear();  // a reload maps the areas again: old private ranges are gone
            ensureBuildClass();
            spoofDevice(current_info);
            if (do_prop_cow) for (auto& kv : prop_cow_map) forgeProp(kv.first.c_str(), kv.second.c_str());
            LOGI("[PROP] re-applied after appcompat reload");
        }
        if(cpu_state){
            // libcutils caches "/dev/ashmem" + boot_id on first use. Resolve it with the real
            // boot ID before the per-app value is bound, or ashmem (and bindApplication) fails.
            if(boot_requested)primeAshmemPath();
            int phase=copg::cpuPrepare,sys_done=0,sys_total=0;
            int result=copg::finishCpuNamespace(cpu_state,&phase,&sys_done,&sys_total);cpu_state=nullptr;
            if(sys_total)LOGI("[SYS] %d of %d system files match the profile",sys_done,sys_total);
            LOGI("[CPU] private namespace result=%d phase=%s(%d)",result,copg::cpuPhaseName(phase),phase);
        }
        // ANDROID_ID is the only thing deferred to post (it needs the app uid for
        // its ashmem). Forge it, then unload: the fake lives in the ART heap, so
        // nothing of COPG stays mapped when the app's anti-cheat scans its memory.
        if (do_android_id) {
            forgeAndroidId(env, current_info.android_id.c_str());
            LOGI("[AID] done");
        }
        if(do_environment) {
            int ready=environment_dex.prepare(env,environment_package,environment_profile.dump(-1,' ',true),environment_mask);
            environment_runtime_props=environment_props;environment_allowed_mask=ready;
            if((ready&8)&&hook_engine.javaRequested()){
                int attached=hook_engine.attach(env,environment_dex.runtimeClass(env,"com.kevxngg.copg.runtime.HookEngine"));
                LOGI("[ENGINE] attach=%d",attached);
            }
            const bool registered=ready&&environment_dex.registerProperties(env,reinterpret_cast<void*>(environmentApplyProperties));
            if(registered)keep_environment_native=true;else ready=0;
            int scheduled=environment_dex.install(env,ready);
            LOGI("[ENV] requested=%d prepared=%d scheduled=%d",environment_mask,ready,scheduled);
        }
        if(do_gpu){
            // Strings are copied into libcopghook.so, so this module can still unload.
            hook_engine.gpuVersions(gpu_identity.gl_version.c_str(),gpu_identity.glsl_version.c_str(),gpu_identity.egl_version.c_str(),gpu_identity.vk_api,gpu_identity.vk_driver);
            int hooked=hook_engine.installGpu(gpu_identity.vendor.c_str(),gpu_identity.renderer.c_str(),gpu_identity.vk_vendor,gpu_identity.vk_device,gpu_options);
            LOGI("[GPU] %s hooked=%d",gpu_identity.renderer.c_str(),hooked);
        }
        if(!keep_environment_native)api->setOption(zygisk::Option::DLCLOSE_MODULE_LIBRARY);
    }

private:
    zygisk::Api* api;
    JNIEnv* env;
    copg::CpuSharedState* cpu_state=nullptr;
    bool do_android_id = false;
    bool boot_requested = false;   // boot ID bind pending: prime ashmem before it lands
    bool do_prop_cow = false;    // cow tag → stealth COW prop spoof
    bool do_environment = false;
    bool do_gpu = false;
    bool reapply_post = false;   // appcompat_override present: Build/props again in post
    copg::GpuIdentity gpu_identity;
    uint32_t gpu_options = 0;
    bool keep_environment_native = false;
    int environment_mask = 0;
    std::string environment_package;
    json environment_profile;
    std::unordered_map<std::string,json> environment_packages;
    copg::EnvironmentDex environment_dex;
    copg::HookEngineLoader hook_engine;
    using EnvironmentProp=EnvironmentRuntimeProperty;
    std::vector<EnvironmentProp> environment_props;
    bool prepareEnvironmentProp(const char* name,const std::string& value,int group,bool required=false) {
        const prop_info* pi=__system_property_find(name);
        if(!pi){if(required)environment_props.push_back({name,"",value,group,false});return true;}
        if(value.size()>=PROP_VALUE_MAX||!ensurePropAreaPrivate(pi))return false;
        char original[PROP_VALUE_MAX]{};__system_property_get(name,original);
        environment_props.push_back({name,original,value,group,true});return true;
    }
    bool installEnvironmentGetter() {
        jclass string=env->FindClass("java/lang/String");
        if(env->ExceptionCheck()){env->ExceptionClear();return false;}
        environment_string_class=(jclass)env->NewGlobalRef(string);
        environment_string_ctor=env->GetMethodID(string,"<init>","([BLjava/lang/String;)V");
        if(env->ExceptionCheck()){env->ExceptionClear();return false;}
        environment_utf8=(jstring)env->NewGlobalRef(env->NewStringUTF("UTF-8"));
        JNINativeMethod method={const_cast<char*>("native_get"),const_cast<char*>("(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;"),reinterpret_cast<void*>(environmentPropertyGet)};
        api->hookJniNativeMethods(env,"android/os/SystemProperties",&method,1);
        environment_original_get=reinterpret_cast<EnvironmentPropertyGet>(method.fnPtr);
        if(env->ExceptionCheck())env->ExceptionClear();
        return environment_original_get!=nullptr;
    }
    void prepareEnvironmentProperties() {
        if(environment_profile.contains("location"))environment_mask|=2;
        if(environment_profile.contains("sim")) {
            auto& sim=environment_profile["sim"];
            char simNumeric[PROP_VALUE_MAX]{},networkNumeric[PROP_VALUE_MAX]{};
            __system_property_get("gsm.sim.operator.numeric",simNumeric);
            __system_property_get("gsm.operator.numeric",networkNumeric);
            char states[PROP_VALUE_MAX]{};__system_property_get("gsm.sim.state",states);
            auto slots=copg::encodedSlots(states);
            bool virtualSim=sim.value("virtual_if_absent",true)&&!slots.empty()&&std::all_of(slots.begin(),slots.end(),[](const std::string& s){return s=="ABSENT";});
            sim["_virtual"]=virtualSim;
            std::string simActive=simNumeric,networkActive=networkNumeric;
            if(virtualSim){simActive="1";for(size_t i=1;i<slots.size();i++)simActive+=',';networkActive=simActive;}
            bool ok=true;
            const char* props[]={"gsm.sim.operator.numeric","gsm.sim.operator.alpha","gsm.sim.operator.iso-country","gsm.operator.numeric","gsm.operator.alpha","gsm.operator.iso-country"};
            for(int i=0;i<6;i++){
                char original[PROP_VALUE_MAX]{};__system_property_get(props[i],original);
                const char* field=i%3==0?"operator":i%3==1?"carrier":"country";
                const std::string& active=i<3?simActive:networkActive;
                std::string value=copg::replaceActiveSlots(original,active,sim[field].get<std::string>());
                ok=prepareEnvironmentProp(props[i],value,1,true)&&ok;
                // Vendor slot-suffixed properties, also covered by the MIT SIM
                // Country Spoofer module, are optional and remain process-local.
                auto activeSlots=copg::encodedSlots(active);
                for(size_t slot=0;slot<activeSlots.size();slot++)if(!activeSlots[slot].empty()){
                    std::string vendor=std::string(props[i])+"."+std::to_string(slot);
                    ok=prepareEnvironmentProp(vendor.c_str(),sim[field].get<std::string>(),1)&&ok;
                }
            }
            if(virtualSim){std::string state="LOADED";for(size_t i=1;i<slots.size();i++)state+=",ABSENT";ok=prepareEnvironmentProp("gsm.sim.state",state,1,true)&&ok;}
            if(ok)environment_mask|=1;
            else LOGW("[ENV] SIM property mapping unavailable; SIM stays off");
        }
        if(environment_profile.contains("region")){
            const auto& region=environment_profile["region"];
            bool ok=prepareEnvironmentProp("persist.sys.timezone",region["timezone"].get<std::string>(),4,true);
            ok=prepareEnvironmentProp("persist.sys.locale",region["locale"].get<std::string>(),4)&&ok;
            if(ok)environment_mask|=4;
            else LOGW("[ENV] region property mapping unavailable; region stays off");
        }
    }
    std::unordered_map<std::string, std::string> prop_cow_map;
    std::vector<DeviceInfo> devices;
    copg::PackageIndex<PackageFlags> package_index;  // package -> position in devices + its flags


    // ─────────────────────────────────────────
    // Package tag parsing - ✅ Supports multiple tags
    // ─────────────────────────────────────────
    std::pair<std::string, std::unordered_set<std::string>> parsePackageWithTags(const std::string& package_str) {
        std::string package_name = package_str;
        std::unordered_set<std::string> tags;
        
        // Trim whitespace
        package_name.erase(0, package_name.find_first_not_of(" \t"));
        package_name.erase(package_name.find_last_not_of(" \t") + 1);
        
        // Find first colon
        size_t first_colon = package_name.find(':');
        if (first_colon != std::string::npos && first_colon < package_name.length() - 1) {
            std::string original_name = package_name;
            package_name = original_name.substr(0, first_colon);
            
            // Parse all tags
            size_t start = first_colon + 1;
            while (start < original_name.length()) {
                size_t end = original_name.find(':', start);
                std::string tag;
                if (end == std::string::npos) {
                    tag = original_name.substr(start);
                    start = original_name.length();
                } else {
                    tag = original_name.substr(start, end - start);
                    start = end + 1;
                }
                
                // Trim tag
                tag.erase(0, tag.find_first_not_of(" \t"));
                tag.erase(tag.find_last_not_of(" \t") + 1);
                
                if (!tag.empty()) tags.insert(tag);
            }
        }
        return {package_name, tags};
    }

    // ✅ Parse multiple tags into PackageFlags
    PackageFlags getFlagsFromTags(const std::unordered_set<std::string>& tags) {
        PackageFlags flags;
        
        // Explicit block wins; unknown tags are preserved but have no native effect.
        bool cpu_enabled = tags.count("with_cpu") != 0;
        for (const auto& tag : tags) {
            if (tag.rfind("cpu=", 0) == 0) {
                flags.cpu_model = std::string(copg::cpuKeyOrDefault(tag.substr(4)));
                cpu_enabled = !flags.cpu_model.empty();
                break;
            }
        }
        flags.needs_cpu_mount = cpu_enabled && !tags.count("blocked");
        flags.needs_cpu_unmount = !flags.needs_cpu_mount;
        flags.needs_android_id = tags.count("aid") != 0;
        for(const auto& tag:tags)if(tag.rfind("aid=",0)==0){auto exact=tag.substr(4);flags.needs_android_id=copg::validExactAndroidId(exact);if(flags.needs_android_id){for(char& c:exact)if(c>='A'&&c<='F')c+=32;flags.android_id_exact=exact;}break;}
        if (tags.find("cow") != tags.end()) {
            flags.needs_cow = true;
        }
        if (tags.count("bootid")) flags.boot_mode = copg::bootStable;
        for (const auto& tag : tags) if (tag.rfind("bootid=", 0) == 0) {
            const std::string value = tag.substr(7);
            if (value == "rnd") { flags.boot_mode = copg::bootChurn; flags.boot_id.clear(); }
            else if (copg::validBootUuid(value)) { flags.boot_mode = copg::bootFixed; flags.boot_id = value; }
            break;
        }
        flags.hide_dev = tags.count("hidedev") != 0;
        flags.hide_mock = tags.count("mock") != 0;
        // Literal values fail closed: an invalid literal disables that identifier instead of deriving.
        flags.gsf = tags.count("gsf") != 0;
        for (const auto& tag : tags) if (tag.rfind("gsf=", 0) == 0) {
            const std::string v = tag.substr(4);
            bool ok = !v.empty() && v.size() <= 19 && v[0] != '0' && std::all_of(v.begin(), v.end(), [](char c){ return c >= '0' && c <= '9'; });
            if (ok && v.size() == 19 && v > "9223372036854775807") ok = false;
            flags.gsf = ok; flags.gsf_literal = ok ? v : std::string();
            if (!ok) LOGW("[GSF] invalid literal ignored");
            break;
        }
        flags.play_source = tags.count("playsrc") != 0;
        for (const auto& tag : tags) if (tag.rfind("cell=", 0) == 0) {
            std::vector<std::string> parts; std::string part;
            for (char ch : tag.substr(5)) { if (ch == ',') { parts.push_back(part); part.clear(); } else part += ch; }
            parts.push_back(part);
            auto digits = [](const std::string& v, size_t lo, size_t hi) {
                return v.size() >= lo && v.size() <= hi && std::all_of(v.begin(), v.end(), [](char c){ return c >= '0' && c <= '9'; });
            };
            bool ok = parts.size() >= 2 && parts.size() <= 4 && digits(parts[0], 1, 8) && digits(parts[1], 1, 11);
            if (ok) { flags.cell_lac = std::stoll(parts[0]); flags.cell_ci = std::stoll(parts[1]); ok = flags.cell_lac <= 0xFFFFFF && flags.cell_ci <= 0xFFFFFFFFFLL; }
            if (ok && parts.size() >= 3) ok = digits(parts[2], 3, 3);
            if (ok && parts.size() == 4) ok = digits(parts[3], 2, 3);
            flags.cell = ok;
            if (ok) { flags.cell_mcc = parts.size() >= 3 ? parts[2] : ""; flags.cell_mnc = parts.size() == 4 ? parts[3] : ""; }
            else LOGW("[CELL] invalid cell= value ignored");
            break;
        }
        flags.gaid = tags.count("gaid") != 0;
        for (const auto& tag : tags) if (tag.rfind("gaid=", 0) == 0) {
            std::string v = tag.substr(5);
            for (char& c : v) if (c >= 'A' && c <= 'F') c += 32;
            const bool ok = copg::validBootUuid(v);
            flags.gaid = ok; flags.gaid_literal = ok ? v : std::string();
            if (!ok) LOGW("[GAID] invalid literal ignored");
            break;
        }
        // Widevine, original tag format. Any drm tag enables it; an invalid value disables it (fail closed).
        bool drm_ok = true;
        for (const auto& tag : tags) {
            if (tag == "drm") flags.drm = true;
            else if (tag.rfind("drm=", 0) == 0) {
                flags.drm = true; flags.drm_level = tag.substr(4);
                for (char& c : flags.drm_level) if (c == 'l') c = 'L';
                if (flags.drm_level != "L1" && flags.drm_level != "L2" && flags.drm_level != "L3") drm_ok = false;
            } else if (tag.rfind("drmid=", 0) == 0) {
                flags.drm = true; flags.drm_id = tag.substr(6);
                for (char& c : flags.drm_id) if (c >= 'A' && c <= 'F') c += 32;
                if (flags.drm_id.empty() || flags.drm_id.size() % 2 || flags.drm_id.size() > 128 ||
                    !std::all_of(flags.drm_id.begin(), flags.drm_id.end(), [](char c){ return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'); })) drm_ok = false;
            } else if (tag.rfind("drmsys=", 0) == 0) {
                flags.drm = true; flags.drm_system = tag.substr(7);
                if (flags.drm_system.empty() || flags.drm_system.size() > 10 ||
                    !std::all_of(flags.drm_system.begin(), flags.drm_system.end(), [](char c){ return c >= '0' && c <= '9'; })) drm_ok = false;
            }
        }
        if (flags.drm && !drm_ok) { flags.drm = false; LOGW("[DRM] invalid drm value ignored"); }
        for (const auto& tag : tags) if (tag.rfind("gpu=", 0) == 0) {
            const std::string key = tag.substr(4);
            if (copg::validGpuKey(key)) flags.gpu_model = key; else LOGW("[GPU] invalid gpu= value ignored");
            break;
        }
        flags.gpu_gl_only = tags.count("novk") != 0;
        flags.sysfs = tags.count("sysfs") != 0;
        // refresh=<hz> dpi=<n> imei= imsi= iccid= wifimac=AA-BB-.. btmac=AA-BB-.. hidevpn proxy=<host>-<port> allowss
        // ram=<GB> nothermal gamemode hdr
        // (':' separates tags, so MACs and the proxy port use '-'; the runtime checks each value again).
        for (const auto& tag : tags) {
            auto value = [&](const char* key) -> std::string { size_t n = strlen(key); return tag.size() > n && tag.compare(0, n, key) == 0 ? tag.substr(n) : std::string(); };
            auto num = [](const std::string& v, long lo, long hi) { if (v.empty() || v.size() > 4 || !std::all_of(v.begin(), v.end(), ::isdigit)) return 0L; long n = atol(v.c_str()); return n >= lo && n <= hi ? n : 0L; };
            std::string v;
            if (!(v = value("refresh=")).empty()) { if (long n = num(v, 24, 240)) flags.tweaks["refresh"] = n; else LOGW("[TWEAK] invalid refresh"); }
            else if (!(v = value("dpi=")).empty()) { if (long n = num(v, 120, 800)) flags.tweaks["dpi"] = n; else LOGW("[TWEAK] invalid dpi"); }
            else if (!(v = value("imei=")).empty()) flags.tweaks["imei"] = v;
            else if (!(v = value("imsi=")).empty()) flags.tweaks["imsi"] = v;
            else if (!(v = value("iccid=")).empty()) flags.tweaks["iccid"] = v;
            else if (!(v = value("wifimac=")).empty()) { std::replace(v.begin(), v.end(), '-', ':'); flags.tweaks["wifi_mac"] = v; }
            else if (!(v = value("btmac=")).empty()) { std::replace(v.begin(), v.end(), '-', ':'); flags.tweaks["bt_mac"] = v; }
            else if (!(v = value("proxy=")).empty()) { size_t d = v.rfind('-'); if (d != std::string::npos) v[d] = ':'; flags.tweaks["proxy"] = v; }
            else if (!(v = value("ram=")).empty()) { if (long n = num(v, 1, 32)) flags.tweaks["ram"] = n; else LOGW("[TWEAK] invalid ram"); }
            else if (tag == "nothermal") flags.tweaks["thermal_off"] = true;
            else if (tag == "gamemode") flags.tweaks["game_mode"] = true;
            else if (tag == "hdr") flags.tweaks["hdr"] = true;
            else if (tag == "hidevpn") flags.tweaks["hide_vpn"] = true;
            else if (tag == "allowss") flags.tweaks["allow_screenshots"] = true;
        }

        return flags;
    }

    void hideDeveloperProperties() {
        for(const char* name:{"sys.usb.config","sys.usb.state","persist.sys.usb.config"}){
            char value[PROP_VALUE_MAX]{};if(__system_property_get(name,value)<=0)continue;
            const std::string next=copg::usbWithoutAdb(value);
            if(next!=value)forgeProp(name,next.c_str());
        }
        char adbd[PROP_VALUE_MAX]{};
        if(__system_property_get("init.svc.adbd",adbd)>0&&strcmp(adbd,"running")==0)forgeProp("init.svc.adbd","stopped");
        LOGI("[DEV] developer properties hidden");
    }

    static void primeAshmemPath() {
        using Create=int(*)(const char*,size_t);
        auto create=reinterpret_cast<Create>(dlsym(RTLD_DEFAULT,"ashmem_create_region"));
        if(!create){LOGW("[BOOT] ashmem_create_region unavailable");return;}
        int fd=create("copg-boot-prime",4096);
        if(fd>=0)close(fd);else LOGW("[BOOT] ashmem prime failed errno=%d",errno);
    }

    void ensureBuildClass() {
        if (buildClass) return;
        
        jclass localBuild = env->FindClass("android/os/Build");
        if (!localBuild) { env->ExceptionClear(); return; }

        buildClass = static_cast<jclass>(env->NewGlobalRef(localBuild));
        env->DeleteLocalRef(localBuild);
        if (!buildClass) return;

        modelField = env->GetStaticFieldID(buildClass, "MODEL", "Ljava/lang/String;");
        brandField = env->GetStaticFieldID(buildClass, "BRAND", "Ljava/lang/String;");
        deviceField = env->GetStaticFieldID(buildClass, "DEVICE", "Ljava/lang/String;");
        manufacturerField = env->GetStaticFieldID(buildClass, "MANUFACTURER", "Ljava/lang/String;");
        fingerprintField = env->GetStaticFieldID(buildClass, "FINGERPRINT", "Ljava/lang/String;");
        productField = env->GetStaticFieldID(buildClass, "PRODUCT", "Ljava/lang/String;");
        // SERIAL exists on all Androids (reads "unknown" on 8+); guard in case it throws.
        serialField = env->GetStaticFieldID(buildClass, "SERIAL", "Ljava/lang/String;");
        if (env->ExceptionCheck()) { env->ExceptionClear(); serialField = nullptr; }

        jclass localVersion = env->FindClass("android/os/Build$VERSION");
        if (localVersion) {
            versionClass = static_cast<jclass>(env->NewGlobalRef(localVersion));
            env->DeleteLocalRef(localVersion);
            if (versionClass) {
                releaseField = env->GetStaticFieldID(versionClass, "RELEASE", "Ljava/lang/String;");
                sdkIntField = env->GetStaticFieldID(versionClass, "SDK_INT", "I");
            }
        }

        if (env->ExceptionCheck()) {
            env->ExceptionClear();
            if (buildClass) env->DeleteGlobalRef(buildClass);
            if (versionClass) env->DeleteGlobalRef(versionClass);
            buildClass = versionClass = nullptr;
        }
    }

    // Reads COPG.json through the module dir fd Zygisk hands us (labelled system_file).
    // Newer Zygisk Next releases no longer let zygote search /data/adb, so opening the
    // absolute path fails with EACCES there and every app looked "not in config".
    // The absolute path stays as a fallback for loaders without getModuleDir().
    bool readConfigText(std::string& text) {
        int fd=-1;
        int module=api?api->getModuleDir():-1;
        if(module>=0){fd=openat(module,"COPG.json",O_RDONLY|O_CLOEXEC);close(module);}
        if(fd<0)fd=open(config_path.c_str(),O_RDONLY|O_CLOEXEC);
        if(fd<0){
            static bool warned=false;
            if(!warned){LOGE("[CONFIG] COPG.json not readable errno=%d",errno);warned=true;}
            return false;
        }
        struct stat st{};
        if(fstat(fd,&st)!=0||st.st_size>(4<<20)){close(fd);return false;}
        text.clear();text.reserve(static_cast<size_t>(st.st_size));
        char buf[8192];ssize_t n;
        while((n=::read(fd,buf,sizeof(buf)))>0)text.append(buf,static_cast<size_t>(n));
        close(fd);
        return n==0;
    }

    // False when the app has nothing to do: the config is unreadable or never names it.
    bool loadConfigFor(const std::string& package) {
        std::string text;
        if (!readConfigText(text) || !copg::mayMentionPackage(text, package)) return false;

        CONFIG_LOG("Loading config...");

        try {
            json config = json::parse(text);
            std::vector<DeviceInfo> new_devices;
            copg::PackageIndex<PackageFlags> new_package_index;
            std::unordered_map<std::string,json> new_environments;
            if(config.contains("app_environment")&&config["app_environment"].is_object()) {
                for(const auto& entry:config["app_environment"].items()) {
                    if(!copg::validEnvironmentPackage(entry.key()))continue;
                    auto profile=copg::normalizeEnvironment(entry.value());
                    if(!profile.empty())new_environments.emplace(entry.key(),std::move(profile));
                }
            }
            
            cpu_blacklist.clear();
            cpu_only_packages.clear();
            
            if (config.contains("cpu_spoof")) {
                auto cpu_spoof_config = config["cpu_spoof"];
                if (cpu_spoof_config.contains("blacklist")) {
                    for (const auto& pkg : cpu_spoof_config["blacklist"]) cpu_blacklist.insert(parsePackageWithTags(pkg.get<std::string>()).first);
                }
                if (cpu_spoof_config.contains("cpu_only_packages")) {
                    // entries may carry controller tweak tags (dnd/dab/kso/nolog) — strip them;
                    // we only need the clean package name for cpu-only matching.
                    for (const auto& pkg : cpu_spoof_config["cpu_only_packages"]) {
                        auto [name, tags] = parsePackageWithTags(pkg.get<std::string>());
                        auto flags = getFlagsFromTags(tags);
                        if (!tags.count("blocked") && !flags.cpu_model.empty()) {
                            flags.needs_cpu_mount = true;
                            flags.needs_cpu_unmount = false;
                        }
                        cpu_only_packages[name] = flags;
                    }
                }
            }

            int device_count = 0;
            for (auto& [key, value] : config.items()) {
                if (key.find("PACKAGES_") == 0 && key.rfind("_DEVICE") != key.size() - 7) {
                    if(!value.is_array())continue;
                    try {
                    std::string device_key = key + "_DEVICE";
                    if (!config.contains(device_key) || !config[device_key].is_object()) continue;
                    
                    auto device = config[device_key];
                    DeviceInfo info;
                    info.has_device_profile = !device.empty();
                    info.brand = device.value("BRAND", "");
                    info.device = device.value("DEVICE", "");
                    info.manufacturer = device.value("MANUFACTURER", "");
                    info.model = device.value("MODEL", "");
                    info.fingerprint = device.value("FINGERPRINT", "");
                    info.product = device.value("PRODUCT", "");
                    info.serial = device.value("SERIAL", "");
                    info.should_spoof_serial = !info.serial.empty();
                    info.android_id = device.value("ANDROID_ID", "");
                    info.should_spoof_android_id = !info.android_id.empty();

                    for (const auto& field : copg::extraBuildFields) {
                        const std::string extra = device.value(field.key, "");
                        if (!extra.empty()) {
                            info.extra_build[field.key] = extra;
                            info.prop_overrides[field.property] = extra;
                        }
                    }
                    if (!info.serial.empty()) info.prop_overrides["ro.serialno"] = info.serial;

                    // Sparse profiles keep every unspecified real Build/prop value.
                    const auto prop=[&](const char* key,const std::string& value){if(!value.empty()&&copg::validPropertyOverride(key,value))info.prop_overrides[key]=value;};
                    prop("ro.product.model",info.model);prop("ro.product.brand",info.brand);
                    prop("ro.product.manufacturer",info.manufacturer);prop("ro.product.device",info.device);
                    prop("ro.build.fingerprint",info.fingerprint);prop("ro.product.name",info.product);
                    
                    if (device.contains("PROPS") && device["PROPS"].is_object()) {
                        for (auto& [pk, pv] : device["PROPS"].items()) {
                            if(pv.is_string()&&copg::validPropertyOverride(pk,pv.get<std::string>())&&info.prop_overrides.size()<96)info.prop_overrides[pk] = pv.get<std::string>();
                        }
                    }

                    // A profile that sets the platform itself wins; otherwise it follows the profile's chip.
                    if (!info.prop_overrides.count("ro.board.platform"))
                        info.chip_platform = std::string(copg::chipPlatform(device.value("SOC_MODEL", "")));

                    if (device.contains("ANDROID_VERSION")) {
                        try {
                            if (device["ANDROID_VERSION"].is_string()) {
                                info.android_version = device["ANDROID_VERSION"].get<std::string>();
                                info.should_spoof_android_version = !info.android_version.empty();
                            } else if (device["ANDROID_VERSION"].is_number()) {
                                info.android_version = std::to_string(device["ANDROID_VERSION"].get<int>());
                                info.should_spoof_android_version = true;
                            }
                        } catch (...) { info.should_spoof_android_version = false; }
                    }

                    if (device.contains("SDK_INT")) {
                        try {
                            if (device["SDK_INT"].is_number()) {
                                info.sdk_int = device["SDK_INT"].get<int>();
                                info.should_spoof_sdk_int = true;
                            } else if (device["SDK_INT"].is_string()) {
                                std::string sdk_str = device["SDK_INT"].get<std::string>();
                                if (!sdk_str.empty()) {
                                    info.sdk_int = std::stoi(sdk_str);
                                    info.should_spoof_sdk_int = true;
                                }
                            }
                        } catch (...) { info.should_spoof_sdk_int = false; }
                    }

                    if (info.should_spoof_android_version)
                        info.prop_overrides["ro.build.version.release"] = info.android_version;
                    if (info.should_spoof_sdk_int)
                        info.prop_overrides["ro.build.version.sdk"] = std::to_string(info.sdk_int);

                    std::unordered_map<std::string, PackageFlags> package_settings;
                    if (value.is_array()) {
                        for (const auto& pkg_entry : value) {
                            if(!pkg_entry.is_string())continue;
                            std::string pkg_str = pkg_entry.get<std::string>();
                            auto [pkg_name, tags] = parsePackageWithTags(pkg_str);
                            package_settings[pkg_name] = getFlagsFromTags(tags);
                        }
                    }
                    
                    // Indexed only once the whole group parsed, so a malformed one is skipped entirely.
                    for (auto& [name, flags] : package_settings) new_package_index.add(name, new_devices.size(), std::move(flags));
                    new_devices.push_back(std::move(info));
                    device_count++;
                    }catch(const std::exception&){LOGW("Skipping malformed device definition");}
                }
            }

            {
                std::lock_guard<std::mutex> lock(info_mutex);
                devices = std::move(new_devices);
                package_index = std::move(new_package_index);
                environment_packages = std::move(new_environments);
            }

            CONFIG_LOG("Loaded: %d devices, %zu cpu_only, %zu blacklist", device_count, cpu_only_packages.size(), cpu_blacklist.size());
        } catch (const std::exception& e) {
            LOGE("Config error: %s", e.what());
            return false;
        }
        return true;
    }

    // Properties that name the chip; ro.board.platform is handled apart (graphics libraries may need the real one).
    static constexpr const char* chipProps[] = {"ro.soc.model", "ro.soc.manufacturer", "ro.product.board"};

    // The CPU chosen for the app names its whole chip, so Build and the properties agree with /proc/cpuinfo.
    // Returns false when the chip of that CPU is not known: the profile's stays.
    static bool useCpuChip(DeviceInfo& info, const std::string& cpu) {
        const auto* chip = copg::findCpuChip(cpu);
        if (!chip) return false;
        const auto field = [&](const char* key) { const auto it = info.extra_build.find(key); return it == info.extra_build.end() ? std::string() : it->second; };
        const std::string own = field("SOC_MODEL");
        // Many phones use the platform name as their board name: it would show the profile's chip, or the real one.
        bool board_is_platform = false;
        if (!field("BOARD").empty()) board_is_platform = field("BOARD") == copg::chipPlatform(own);
        else if (!info.prop_overrides.count("ro.product.board")) {
            char board[PROP_VALUE_MAX]{}, platform[PROP_VALUE_MAX]{};
            __system_property_get("ro.product.board", board);
            __system_property_get("ro.board.platform", platform);
            board_is_platform = board[0] && !strcmp(board, platform);
        }
        if (!copg::sameChip(own, chip->soc)) {
            info.extra_build["SOC_MODEL"] = info.prop_overrides["ro.soc.model"] = chip->soc;
            info.extra_build["SOC_MANUFACTURER"] = info.prop_overrides["ro.soc.manufacturer"] = chip->maker;
            info.prop_overrides.erase("ro.board.platform");
            info.chip_platform = copg::chipPlatform(chip->soc);
        }
        if (board_is_platform) info.extra_build["BOARD"] = info.prop_overrides["ro.product.board"] = copg::chipPlatform(chip->soc);
        LOGI("[CPU] chip identity: %s", info.extra_build["SOC_MODEL"].c_str());
        return true;
    }

    void spoofDevice(const DeviceInfo& info) {
        if (!buildClass) return;

        auto setStr = [&](jfieldID field, const std::string& value, jclass owner = nullptr) {
            if (!field || value.empty()) return;
            jstring js = env->NewStringUTF(value.c_str());
            if (!js || env->ExceptionCheck()) { env->ExceptionClear(); return; }
            env->SetStaticObjectField(owner ? owner : buildClass, field, js);
            env->DeleteLocalRef(js);
            if (env->ExceptionCheck()) env->ExceptionClear();
        };

        auto setInt = [&](jfieldID field, int value) {
            if (!field) return;
            env->SetStaticIntField(versionClass, field, value);
            if (env->ExceptionCheck()) env->ExceptionClear();
        };

        setStr(modelField, info.model);
        setStr(brandField, info.brand);
        setStr(deviceField, info.device);
        setStr(manufacturerField, info.manufacturer);
        setStr(fingerprintField, info.fingerprint);
        setStr(productField, info.product);
        
        // The same version under its other names; the newer fields do not exist on every Android.
        const auto versionField = [&](const char* name, const char* type) {
            jfieldID id = versionClass ? env->GetStaticFieldID(versionClass, name, type) : nullptr;
            if (env->ExceptionCheck()) { env->ExceptionClear(); id = nullptr; }
            return id;
        };
        if (info.should_spoof_android_version && versionClass && releaseField) {
            setStr(releaseField, info.android_version, versionClass);
            for (const char* name : {"RELEASE_OR_CODENAME", "RELEASE_OR_PREVIEW_DISPLAY"}) setStr(versionField(name, "Ljava/lang/String;"), info.android_version, versionClass);
        }
        if (info.should_spoof_sdk_int && versionClass && sdkIntField) {
            setInt(sdkIntField, info.sdk_int);
            setStr(versionField("SDK", "Ljava/lang/String;"), std::to_string(info.sdk_int), versionClass);
            setInt(versionField("SDK_INT_FULL", "I"), info.sdk_int * 100000);   // Android 16+: major * 100000 + minor
        }
        if (info.should_spoof_serial && serialField) setStr(serialField, info.serial);

        for (const auto& field : copg::extraBuildFields) {
            const auto it = info.extra_build.find(field.key);
            if (it == info.extra_build.end()) continue;
            jclass cls = field.version ? versionClass : buildClass;
            if (!cls) continue;
            jfieldID id = env->GetStaticFieldID(cls, field.key, "Ljava/lang/String;");
            if (env->ExceptionCheck()) { env->ExceptionClear(); continue; }
            setStr(id, it->second, cls);
        }

        if (info.has_device_profile) SPOOF_LOG("Device spoofed: %s (%s)%s", info.model.c_str(), info.brand.c_str(),
                  info.should_spoof_serial ? " +serial" : "");
    }
};

REGISTER_ZYGISK_MODULE(COPGModule)
REGISTER_ZYGISK_COMPANION(companion)
