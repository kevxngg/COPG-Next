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
#include <vector>

namespace copg {
class HookEngineLoader {
    std::vector<unsigned char> lsplant, bridge;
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
        void* handle=android_dlopen_ext(soname,RTLD_NOW|RTLD_LOCAL,&info);
        if(!handle)__android_log_print(ANDROID_LOG_WARN,"COPGEngine","load %s: %s",soname,dlerror());
        close(fd);bytes.clear();bytes.shrink_to_fit();return handle;
    }
public:
    bool read(int moduleFd){
#if !defined(__aarch64__)
        (void)moduleFd;return false;  // the engine is built for arm64-v8a only
#endif
        if(slurp(moduleFd,"engine/liblsplant.so",lsplant)&&slurp(moduleFd,"engine/libcopghook.so",bridge))return true;
        lsplant.clear();bridge.clear();return false;
    }
    bool requested() const {return !bridge.empty();}
    // engine is com.kevxngg.copg.runtime.HookEngine from the runtime class loader. Returns 0 when ready.
    int attach(JNIEnv* env,jclass engine){
        if(!requested()||!engine)return -10;
        // liblsplant.so first: libcopghook.so's DT_NEEDED resolves to it by soname.
        if(!load(lsplant,"liblsplant.so")){bridge.clear();return -11;}
        void* handle=load(bridge,"libcopghook.so");
        if(!handle)return -12;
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
