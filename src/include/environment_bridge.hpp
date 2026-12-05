#pragma once
#include <jni.h>
#include <fcntl.h>
#include <unistd.h>
#include <sys/stat.h>
#include <cerrno>
#include <vector>
#include <string>
#include <android/log.h>
#include "profile_compat.hpp"

namespace copg {
class EnvironmentDex {
    std::vector<jbyte> bytes;
    jclass runtime=nullptr;
    bool clean(JNIEnv* env,const char* stage="runtime call") {
        if(!env->ExceptionCheck())return true;
        env->ExceptionClear();__android_log_print(ANDROID_LOG_WARN,"COPGEnvironment","JNI bridge failed: %s",stage);return false;
    }
    jclass type(JNIEnv* env,const char* name){jclass c=env->FindClass(name);return clean(env,name)?c:nullptr;}
    jmethodID method(JNIEnv* env,jclass c,const char* name,const char* signature,bool stat=false){
        if(!c)return nullptr;jmethodID m=stat?env->GetStaticMethodID(c,name,signature):env->GetMethodID(c,name,signature);return clean(env,name)?m:nullptr;
    }
public:
    bool read(int moduleFd) {
        int fd=openat(moduleFd,"runtime/classes.dex",O_RDONLY|O_CLOEXEC);
        if(fd<0)return false;
        struct stat st{};
        if(fstat(fd,&st)||st.st_size<1||st.st_size>2*1024*1024){close(fd);return false;}
        bytes.resize(st.st_size);size_t done=0;
        while(done<bytes.size()){
            ssize_t n=::read(fd,bytes.data()+done,bytes.size()-done);
            if(n<0&&errno==EINTR)continue;
            if(n<=0){close(fd);bytes.clear();return false;}done+=n;
        }
        close(fd);return true;
    }
    int prepare(JNIEnv* env,const std::string& package,const std::string& profile,int allowed) {
        if(bytes.empty()||env->PushLocalFrame(48)<0)return 0;
        int mask=0;
        do {
            jclass vm=type(env,"dalvik/system/VMRuntime");
            jmethodID get=method(env,vm,"getRuntime","()Ldalvik/system/VMRuntime;",true);
            jmethodID exempt=method(env,vm,"setHiddenApiExemptions","([Ljava/lang/String;)V");
            if(!get||!exempt)break;
            jobject instance=env->CallStaticObjectMethod(vm,get);
            if(!clean(env)||!instance)break;
            jclass string=type(env,"java/lang/String");if(!string)break;
            jobjectArray prefixes=env->NewObjectArray(3,string,nullptr);
            if(!clean(env)||!prefixes)break;
            const char* names[]={"Landroid/","Lcom/android/internal/","Ldalvik/system/"};
            for(int i=0;i<3;i++)env->SetObjectArrayElement(prefixes,i,env->NewStringUTF(names[i]));
            env->CallVoidMethod(instance,exempt,prefixes);
            if(!clean(env))break;
            jclass buffer=type(env,"java/nio/ByteBuffer");
            jclass loader=type(env,"java/lang/ClassLoader");
            jclass memory=type(env,"dalvik/system/InMemoryDexClassLoader");
            auto wrap=method(env,buffer,"wrap","([B)Ljava/nio/ByteBuffer;",true);
            auto system=method(env,loader,"getSystemClassLoader","()Ljava/lang/ClassLoader;",true);
            auto ctor=method(env,memory,"<init>","(Ljava/nio/ByteBuffer;Ljava/lang/ClassLoader;)V");
            auto load=method(env,loader,"loadClass","(Ljava/lang/String;)Ljava/lang/Class;");
            if(!wrap||!system||!ctor||!load)break;
            jbyteArray array=env->NewByteArray(bytes.size());
            if(!clean(env)||!array)break;
            env->SetByteArrayRegion(array,0,bytes.size(),bytes.data());
            if(!clean(env))break;
            jobject managedBuffer=env->CallStaticObjectMethod(buffer,wrap,array);
            if(!clean(env)||!managedBuffer)break;
            jobject parent=env->CallStaticObjectMethod(loader,system);
            if(!clean(env))break;
            jobject dex=env->NewObject(memory,ctor,managedBuffer,parent);
            if(!clean(env)||!dex)break;
            jobject klass=env->CallObjectMethod(dex,load,env->NewStringUTF("com.kevxngg.copg.runtime.RuntimeInit"));
            if(!clean(env)||!klass)break;
            runtime=(jclass)env->NewGlobalRef(klass);
            if(!clean(env)||!runtime)break;
            auto prepare=method(env,runtime,"prepare","(Ljava/lang/String;Ljava/lang/String;I)I",true);
            if(!prepare)break;
            mask=env->CallStaticIntMethod(runtime,prepare,env->NewStringUTF(package.c_str()),env->NewStringUTF(profile.c_str()),allowed);
            if(!clean(env))mask=0;
        }while(false);
        env->PopLocalFrame(nullptr);bytes.clear();return runtimeReadyMask(mask,allowed);
    }
    bool registerProperties(JNIEnv* env,void* callback) {
        if(!runtime)return false;
        JNINativeMethod native={const_cast<char*>("setPropertyMask"),const_cast<char*>("(I)V"),callback};
        int result=env->RegisterNatives(runtime,&native,1);return clean(env,"setPropertyMask")&&result==0;
    }
    // Another class of the runtime DEX (same class loader as RuntimeInit). Call between prepare and install.
    jclass runtimeClass(JNIEnv* env,const char* name) {
        if(!runtime)return nullptr;
        jclass cls=env->GetObjectClass(runtime);
        auto getLoader=method(env,cls,"getClassLoader","()Ljava/lang/ClassLoader;");
        jclass loaderType=type(env,"java/lang/ClassLoader");
        auto load=method(env,loaderType,"loadClass","(Ljava/lang/String;)Ljava/lang/Class;");
        if(!getLoader||!load)return nullptr;
        jobject loader=env->CallObjectMethod(runtime,getLoader);
        if(!clean(env,"getClassLoader")||!loader)return nullptr;
        jstring className=env->NewStringUTF(name);
        jobject found=env->CallObjectMethod(loader,load,className);
        return clean(env,name)?(jclass)found:nullptr;
    }
    int install(JNIEnv* env,int desired) {
        int mask=0;
        if(runtime){auto method=env->GetStaticMethodID(runtime,"install","(I)I");
            if(clean(env)&&method){mask=env->CallStaticIntMethod(runtime,method,desired);if(!clean(env))mask=0;}
            env->DeleteGlobalRef(runtime);runtime=nullptr;
        }
        return mask;
    }
};
}
