// COPG hook engine bridge (Apache-2.0). Connects LSPlant (Java method hooks, LGPL-3.0, separate liblsplant.so)
// to ShadowHook (inline hooks, MIT) and resolves libart.so symbols with xDL (MIT).
// Loaded only into app processes whose COPG profile asks for an engine feature; see src/include/hook_engine.hpp.
#include <jni.h>
#include <android/log.h>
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

// Called once per process, after the COPG runtime class loader exists and before RuntimeInit.install.
// Returns 0 when HookEngine's natives are ready; a negative stage code otherwise (the engine stays off).
extern "C" __attribute__((visibility("default"))) int copg_hook_attach(JNIEnv* env, jclass engine) {
    static std::once_flag once;
    static int result = -1;
    std::call_once(once, [&] { result = Attach(env, engine); });
    if (result != 0) LOGW("hook engine unavailable: stage %d", result);
    return result;
}
