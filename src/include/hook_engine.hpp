#pragma once
// Loads COPG's hook engine (engine/liblsplant.so + engine/libcopghook.so from the module dir) into
// one app process, only when that app's profile asks for an engine feature. Files are read in
// preAppSpecialize (no fd is kept across specialization) and loaded from memfds in postAppSpecialize.
#include <jni.h>
#include <android/dlext.h>
#include <android/log.h>
#include <dlfcn.h>
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <unistd.h>
#include <cerrno>
#include <cstdint>
#include <string>
#include <vector>

namespace copg {
class HookEngineLoader {
    std::vector<unsigned char> lsplant, bridge;
    void* handle=nullptr;   // libcopghook.so once loaded
    bool java=false;        // an LSPlant (Java hook) feature asked for the engine
    static bool slurp(int dir,const char* path,std::vector<unsigned char>& out){
        int fd=openat(dir,path,O_RDONLY|O_CLOEXEC);
        if(fd<0)return false;
        struct stat st{};
        if(fstat(fd,&st)||st.st_size<1||st.st_size>4*1024*1024){close(fd);return false;}
        out.resize(st.st_size);size_t done=0;
        while(done<out.size()){
            ssize_t n=::read(fd,out.data()+done,out.size()-done);
            if(n<0&&errno==EINTR)continue;
            if(n<=0){close(fd);out.clear();return false;}done+=n;
        }
        close(fd);return true;
    }
    static void* load(std::vector<unsigned char>& bytes,const char* soname){
        int fd=(int)syscall(__NR_memfd_create,"jit-cache",MFD_CLOEXEC);
        if(fd<0)return nullptr;
        size_t done=0;
        while(done<bytes.size()){
            ssize_t n=::write(fd,bytes.data()+done,bytes.size()-done);
            if(n<0&&errno==EINTR)continue;
            if(n<=0){close(fd);return nullptr;}done+=n;
        }
        android_dlextinfo info{};info.flags=ANDROID_DLEXT_USE_LIBRARY_FD;info.library_fd=fd;
        void* h=android_dlopen_ext(soname,RTLD_NOW|RTLD_LOCAL,&info);
        if(!h)__android_log_print(ANDROID_LOG_WARN,"COPGEngine","load %s: %s",soname,dlerror());
        close(fd);bytes.clear();bytes.shrink_to_fit();return h;
    }
public:
    // engine/<abi>/ (arm64-v8a, armeabi-v7a); the flat engine/ layout of 0.0.7 and older is arm64 only.
    bool read(int moduleFd){
#if defined(__aarch64__)
        static const char* const dirs[]={"engine/arm64-v8a/","engine/"};
#elif defined(__arm__)
        static const char* const dirs[]={"engine/armeabi-v7a/"};
#else
        // x86/x86_64: device & prop spoofing still work (zygisk lib), but the hook engine
        // (GPU / DRM / tweaks, ShadowHook-based) is arm-only. Say so once, instead of the
        // callers' misleading "hook engine files unavailable".
        (void)moduleFd;
        static bool warned=false;
        if(!warned){__android_log_print(ANDROID_LOG_WARN,"COPGEngine","hook engine (GPU/DRM/tweaks) is arm-only; unavailable on this ABI");warned=true;}
        return false;
#endif
#if defined(__aarch64__)||defined(__arm__)
        if(requested())return true;
        for(const char* dir:dirs){
            std::string a=std::string(dir)+"liblsplant.so",b=std::string(dir)+"libcopghook.so";
            if(slurp(moduleFd,a.c_str(),lsplant)&&slurp(moduleFd,b.c_str(),bridge))return true;
            lsplant.clear();bridge.clear();
        }
        return false;
#endif
    }
    bool requested() const {return handle||!bridge.empty();}
    void requestJava(){java=true;}
    bool javaRequested() const {return java&&requested();}
    // Loads liblsplant.so + libcopghook.so once (post stage) and returns libcopghook's handle.
    void* open(){
        if(handle||bridge.empty())return handle;
        // liblsplant.so first: libcopghook.so's DT_NEEDED resolves to it by soname.
        if(!load(lsplant,"liblsplant.so")){bridge.clear();return nullptr;}
        handle=load(bridge,"libcopghook.so");
        return handle;
    }
    // GPU identity hooks (ShadowHook only; LSPlant is mapped but not initialised). >0 = functions hooked.
    // Optional; an older engine without the symbol just keeps the real driver strings.
    void gpuVersions(const char* gl,const char* glsl,const char* egl,uint32_t vkApi,uint32_t vkDriver){
        void* h=open();if(!h)return;
        using Set=void(*)(const char*,const char*,const char*,uint32_t,uint32_t);
        if(auto fn=reinterpret_cast<Set>(dlsym(h,"copg_gpu_versions")))fn(gl,glsl,egl,vkApi,vkDriver);
    }
    int installGpu(const char* vendor,const char* renderer,uint32_t vkVendor,uint32_t vkDevice,uint32_t options){
        void* h=open();if(!h)return -12;
        using Install=int(*)(const char*,const char*,uint32_t,uint32_t,uint32_t);
        auto fn=reinterpret_cast<Install>(dlsym(h,"copg_gpu_install"));
        if(!fn)return -13;
        return fn(vendor,renderer,vkVendor,vkDevice,options);
    }
    // engine is com.kevxngg.copg.runtime.HookEngine from the runtime class loader. Returns 0 when ready.
    int attach(JNIEnv* env,jclass engine){
        if(!requested()||!engine)return -10;
        if(!open())return -12;
        using Attach=int(*)(JNIEnv*,jclass);
        auto attachFn=reinterpret_cast<Attach>(dlsym(handle,"copg_hook_attach"));
        if(!attachFn)return -13;
        int result=attachFn(env,engine);
        if(result!=0)return result;
        jfieldID ready=env->GetStaticFieldID(engine,"ready","Z");
        if(env->ExceptionCheck()||!ready){env->ExceptionClear();return -14;}
        env->SetStaticBooleanField(engine,ready,JNI_TRUE);
        return 0;
    }
};
}
