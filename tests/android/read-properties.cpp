#include <jni.h>
#include <sys/system_properties.h>
static jstring property(JNIEnv* env,jstring key){const char* name=env->GetStringUTFChars(key,nullptr);const prop_info* info=__system_property_find(name);env->ReleaseStringUTFChars(key,name);if(!info)return env->NewStringUTF("");struct Result{JNIEnv* env;jstring value;};Result result{env,nullptr};__system_property_read_callback(info,[](void* cookie,const char*,const char* value,uint32_t){auto out=static_cast<Result*>(cookie);out->value=out->env->NewStringUTF(value);},&result);return result.value;}
static jboolean longProperty(JNIEnv* env,jstring key){const char* name=env->GetStringUTFChars(key,nullptr);const prop_info* info=__system_property_find(name);env->ReleaseStringUTFChars(key,name);return info&&(__system_property_serial(info)&(1u<<16));}
extern "C" JNIEXPORT jstring JNICALL Java_com_kevxngg_copgprobe_NativeReadings_property(JNIEnv* e,jclass,jstring k){return property(e,k);}
extern "C" JNIEXPORT jstring JNICALL Java_com_kevxngg_copgcontrol_NativeReadings_property(JNIEnv* e,jclass,jstring k){return property(e,k);}
extern "C" JNIEXPORT jboolean JNICALL Java_com_kevxngg_copgprobe_NativeReadings_isLongProperty(JNIEnv* e,jclass,jstring k){return longProperty(e,k);}
extern "C" JNIEXPORT jboolean JNICALL Java_com_kevxngg_copgcontrol_NativeReadings_isLongProperty(JNIEnv* e,jclass,jstring k){return longProperty(e,k);}
// GPU identity as an app sees it, once per read path of COPG Next's GPU hook point list (engine/copg_hook.cpp):
// glGetString through libGLESv2/v3/v1_CM, eglGetProcAddress, Java's GLES20 and the vendor driver itself;
// Vulkan properties exported and through vkGetInstanceProcAddr; plus the GPU-revealing properties and
// kernel files the hooks do not cover (reported only). Used to verify gpu=<key>; reads only, no network.
#include <EGL/egl.h>
#include <GLES2/gl2.h>
#include <dlfcn.h>
#include <elf.h>
#include <fcntl.h>
#include <link.h>
#include <unistd.h>
#include <cerrno>
#include <cstring>
#include <string>
#include <vulkan/vulkan.h>
static std::string jsonText(const char* s){std::string o="\"";for(const char* p=s?s:"";*p;p++){if(*p=='"'||*p=='\\'){o+='\\';o+=*p;}else if((unsigned char)*p>=0x20)o+=*p;}return o+"\"";}
using GetString=const GLubyte*(*)(GLenum);
static std::string glOne(GetString fn){if(!fn)return "null";return "{\"vendor\":"+jsonText((const char*)fn(GL_VENDOR))+",\"renderer\":"+jsonText((const char*)fn(GL_RENDERER))+",\"version\":"+jsonText((const char*)fn(GL_VERSION))+"}";}
static GetString libSym(const char* lib){void* h=dlopen(lib,RTLD_NOW|RTLD_LOCAL);return h?(GetString)dlsym(h,"glGetString"):nullptr;}
// The vendor driver is in the system's linker namespace, so dlopen is refused: find its glGetString in
// the already loaded image's dynamic symbol table instead.
struct DriverLookup{GetString fn=nullptr;std::string lib;};
static ElfW(Addr) rel(ElfW(Addr) base,ElfW(Addr) v){return v<base?base+v:v;}
static int driverVisit(dl_phdr_info* i,size_t,void* data){
 auto* out=static_cast<DriverLookup*>(data);const char* path=i->dlpi_name;if(!path||out->fn)return 0;
 const char* b=strrchr(path,'/');b=b?b+1:path;
 if(!((strstr(path,"/egl/")&&!strncmp(b,"libGLES",7))||!strncmp(b,"libGLESv2_",10)))return 0;
 const ElfW(Dyn)* dyn=nullptr;for(int k=0;k<i->dlpi_phnum;k++)if(i->dlpi_phdr[k].p_type==PT_DYNAMIC)dyn=(const ElfW(Dyn)*)(i->dlpi_addr+i->dlpi_phdr[k].p_vaddr);
 if(!dyn)return 0;const ElfW(Sym)* syms=nullptr;const char* strs=nullptr;const uint32_t* gnu=nullptr;const uint32_t* hash=nullptr;
 for(;dyn->d_tag!=DT_NULL;dyn++){ElfW(Addr) v=rel(i->dlpi_addr,dyn->d_un.d_ptr);
  if(dyn->d_tag==DT_SYMTAB)syms=(const ElfW(Sym)*)v;else if(dyn->d_tag==DT_STRTAB)strs=(const char*)v;else if(dyn->d_tag==DT_GNU_HASH)gnu=(const uint32_t*)v;else if(dyn->d_tag==DT_HASH)hash=(const uint32_t*)v;}
 if(!syms||!strs)return 0;uint32_t count=0;
 if(hash)count=hash[1];
 else if(gnu){uint32_t nb=gnu[0],off=gnu[1],bloom=gnu[2];const uint32_t* buckets=gnu+4+bloom*(sizeof(ElfW(Addr))/4);const uint32_t* chain=buckets+nb;
  for(uint32_t k=0;k<nb;k++)if(buckets[k]>count)count=buckets[k];
  if(count>=off){while(!(chain[count-off]&1))count++;count++;}}
 for(uint32_t k=0;k<count;k++)if(syms[k].st_value&&!strcmp(strs+syms[k].st_name,"glGetString")){out->fn=(GetString)(i->dlpi_addr+syms[k].st_value);out->lib=b;break;}
 return 0;
}
static DriverLookup driverGetString(){DriverLookup out;dl_iterate_phdr(driverVisit,&out);return out;}
static std::string javaGl(JNIEnv* env){
 jclass gles=env->FindClass("android/opengl/GLES20");jmethodID get=gles?env->GetStaticMethodID(gles,"glGetString","(I)Ljava/lang/String;"):nullptr;
 if(!get){env->ExceptionClear();return "null";}
 auto js=[&](int name){jstring v=(jstring)env->CallStaticObjectMethod(gles,get,name);if(env->ExceptionCheck()){env->ExceptionClear();return std::string("null");}if(!v)return std::string("null");const char* t=env->GetStringUTFChars(v,nullptr);std::string r=jsonText(t);env->ReleaseStringUTFChars(v,t);return r;};
 return "{\"vendor\":"+js(GL_VENDOR)+",\"renderer\":"+js(GL_RENDERER)+",\"version\":"+js(GL_VERSION)+"}";
}
static std::string glReadings(JNIEnv* env){
 EGLDisplay d=eglGetDisplay(EGL_DEFAULT_DISPLAY);if(d==EGL_NO_DISPLAY||!eglInitialize(d,nullptr,nullptr))return "{\"error\":\"egl\"}";
 const EGLint cfgAttr[]={EGL_RENDERABLE_TYPE,EGL_OPENGL_ES2_BIT,EGL_SURFACE_TYPE,EGL_PBUFFER_BIT,EGL_NONE};EGLConfig cfg;EGLint n=0;
 std::string out="{\"error\":\"config\"}";
 if(eglChooseConfig(d,cfgAttr,&cfg,1,&n)&&n>0){
  const EGLint ctxAttr[]={EGL_CONTEXT_CLIENT_VERSION,2,EGL_NONE},pb[]={EGL_WIDTH,1,EGL_HEIGHT,1,EGL_NONE};
  EGLContext c=eglCreateContext(d,cfg,EGL_NO_CONTEXT,ctxAttr);EGLSurface s=eglCreatePbufferSurface(d,cfg,pb);
  if(c!=EGL_NO_CONTEXT&&s!=EGL_NO_SURFACE&&eglMakeCurrent(d,s,s,c)){
   out="{\"vendor\":"+jsonText((const char*)glGetString(GL_VENDOR))+",\"renderer\":"+jsonText((const char*)glGetString(GL_RENDERER))+",\"version\":"+jsonText((const char*)glGetString(GL_VERSION))+",\"glsl\":"+jsonText((const char*)glGetString(GL_SHADING_LANGUAGE_VERSION))+",\"egl\":"+jsonText(eglQueryString(d,EGL_VERSION));
   out+=",\"paths\":{\"gles2\":"+glOne(libSym("libGLESv2.so"))+",\"gles3\":"+glOne(libSym("libGLESv3.so"))+",\"gles1\":"+glOne(libSym("libGLESv1_CM.so"));
   out+=",\"egl_get_proc\":"+glOne((GetString)eglGetProcAddress("glGetString"));
   DriverLookup drv=driverGetString();out+=",\"driver\":"+glOne(drv.fn)+",\"driver_lib\":"+jsonText(drv.lib.c_str());
   out+=",\"java_gles20\":"+javaGl(env)+"}}";
   eglMakeCurrent(d,EGL_NO_SURFACE,EGL_NO_SURFACE,EGL_NO_CONTEXT);
  }else out="{\"error\":\"context\"}";
  if(s!=EGL_NO_SURFACE)eglDestroySurface(d,s);if(c!=EGL_NO_CONTEXT)eglDestroyContext(d,c);
 }
 eglTerminate(d);return out;
}
static std::string vkOne(const VkPhysicalDeviceProperties& p){char ids[128];snprintf(ids,sizeof(ids),"\"vendor_id\":\"0x%x\",\"device_id\":\"0x%x\",\"api\":\"%u.%u.%u\"",p.vendorID,p.deviceID,p.apiVersion>>22,(p.apiVersion>>12)&0x3ff,p.apiVersion&0xfff);return "{\"name\":"+jsonText(p.deviceName)+","+ids+"}";}
static std::string vkProps2(PFN_vkGetPhysicalDeviceProperties2 fn,VkPhysicalDevice dev){VkPhysicalDeviceProperties2 p2{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_PROPERTIES_2};fn(dev,&p2);return vkOne(p2.properties);}
static std::string vkReadings(){
 void* lib=dlopen("libvulkan.so",RTLD_NOW|RTLD_LOCAL);if(!lib)return "{\"error\":\"no libvulkan\"}";
 auto gipa=(PFN_vkGetInstanceProcAddr)dlsym(lib,"vkGetInstanceProcAddr");auto create=(PFN_vkCreateInstance)dlsym(lib,"vkCreateInstance");
 auto exported=(PFN_vkGetPhysicalDeviceProperties)dlsym(lib,"vkGetPhysicalDeviceProperties");
 auto exported2=(PFN_vkGetPhysicalDeviceProperties2)dlsym(lib,"vkGetPhysicalDeviceProperties2");
 if(!gipa||!create)return "{\"error\":\"symbols\"}";
 VkApplicationInfo app{VK_STRUCTURE_TYPE_APPLICATION_INFO};app.apiVersion=VK_API_VERSION_1_1;
 VkInstanceCreateInfo ci{VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO};ci.pApplicationInfo=&app;VkInstance inst=VK_NULL_HANDLE;
 if(create(&ci,nullptr,&inst)!=VK_SUCCESS)return "{\"error\":\"instance\"}";
 auto destroy=(PFN_vkDestroyInstance)gipa(inst,"vkDestroyInstance");auto enumerate=(PFN_vkEnumeratePhysicalDevices)gipa(inst,"vkEnumeratePhysicalDevices");
 auto viaGipa=(PFN_vkGetPhysicalDeviceProperties)gipa(inst,"vkGetPhysicalDeviceProperties");auto viaGipa2=(PFN_vkGetPhysicalDeviceProperties2)gipa(inst,"vkGetPhysicalDeviceProperties2");
 auto viaGipa2Khr=(PFN_vkGetPhysicalDeviceProperties2)gipa(inst,"vkGetPhysicalDeviceProperties2KHR");
 auto gipaSelf=(PFN_vkGetInstanceProcAddr)gipa(inst,"vkGetInstanceProcAddr");
 auto viaSelf=gipaSelf?(PFN_vkGetPhysicalDeviceProperties)gipaSelf(inst,"vkGetPhysicalDeviceProperties"):nullptr;
 uint32_t count=1;VkPhysicalDevice dev=VK_NULL_HANDLE;std::string out="{\"error\":\"no device\"}";
 if(enumerate&&enumerate(inst,&count,&dev)>=0&&count&&dev){
  out="{";VkPhysicalDeviceProperties p{};
  if(exported){exported(dev,&p);out+="\"exported\":"+vkOne(p)+",";}
  if(exported2)out+="\"exported2\":"+vkProps2(exported2,dev)+",";
  if(viaGipa){p={};viaGipa(dev,&p);out+="\"gipa\":"+vkOne(p)+",";}
  if(viaSelf){p={};viaSelf(dev,&p);out+="\"gipa_self\":"+vkOne(p)+",";}
  if(viaGipa2)out+="\"gipa2\":"+vkProps2(viaGipa2,dev)+",";
  if(viaGipa2Khr)out+="\"gipa2khr\":"+vkProps2(viaGipa2Khr,dev)+",";
  if(out.back()=='{')out+="}";else out.back()='}';
 }
 if(destroy)destroy(inst,nullptr);return out;
}
// Not hooked by COPG: listed so a reading shows what else an app could see.
static std::string fileReading(const char* path){int fd=open(path,O_RDONLY|O_CLOEXEC);if(fd<0)return errno==ENOENT?"\"absent\"":"\"denied\"";char buf[128]{};ssize_t n=read(fd,buf,sizeof(buf)-1);close(fd);if(n<0)return "\"denied\"";buf[n>0?n:0]=0;return jsonText(buf);}
static std::string systemReadings(){
 const char* props[]={"ro.hardware.egl","ro.hardware.vulkan","ro.hardware.gralloc","ro.hardware.chipname","ro.board.platform","ro.product.board","ro.hardware","ro.soc.manufacturer","ro.soc.model","ro.vendor.qti.soc_model","ro.vendor.qti.soc_id","ro.mediatek.platform","ro.vendor.mediatek.platform","dalvik.vm.isa.arm64.variant","ro.opengles.version"};
 std::string out="{\"props\":{";for(const char* k:props){char v[PROP_VALUE_MAX]{};__system_property_get(k,v);out+=jsonText(k)+":"+jsonText(v)+",";}out.back()='}';
 const char* files[]={"/sys/class/misc/mali0/device/gpuinfo","/sys/class/kgsl/kgsl-3d0/gpu_model","/sys/kernel/gpu/gpu_model","/proc/gpuinfo","/sys/devices/soc0/soc_id","/sys/devices/soc0/machine","/sys/devices/soc0/family","/sys/devices/system/cpu/possible","/sys/devices/system/cpu/present","/sys/devices/system/cpu/online","/sys/devices/system/cpu/kernel_max","/sys/devices/system/cpu/cpu0/cpufreq/cpuinfo_max_freq","/sys/devices/system/cpu/cpu7/cpufreq/cpuinfo_max_freq","/sys/devices/system/cpu/cpu7/cpufreq/cpuinfo_min_freq","/sys/devices/system/cpu/cpu7/cpufreq/scaling_max_freq","/sys/devices/system/cpu/cpu7/cpufreq/scaling_cur_freq","/sys/devices/system/cpu/cpu7/cpufreq/scaling_available_frequencies","/sys/devices/system/cpu/cpu7/cpufreq/related_cpus","/sys/devices/system/cpu/cpu7/cpu_capacity","/sys/devices/system/cpu/cpu7/regs/identification/midr_el1","/sys/devices/system/cpu/cpu7/topology/core_siblings_list","/sys/devices/system/cpu/cpufreq/policy4/cpuinfo_max_freq"};
 out+=",\"files\":{";for(const char* f:files)out+=jsonText(f)+":"+fileReading(f)+",";out.back()='}';return out+"}";
}
static jstring gpu(JNIEnv* env){std::string s="{\"gl\":"+glReadings(env)+",\"vk\":"+vkReadings()+",\"system\":"+systemReadings()+"}";return env->NewStringUTF(s.c_str());}
extern "C" JNIEXPORT jstring JNICALL Java_com_kevxngg_copgprobe_NativeReadings_gpu(JNIEnv* e,jclass){return gpu(e);}
extern "C" JNIEXPORT jstring JNICALL Java_com_kevxngg_copgcontrol_NativeReadings_gpu(JNIEnv* e,jclass){return gpu(e);}
