#include <jni.h>
#include <sys/system_properties.h>
static jstring property(JNIEnv* env,jstring key){const char* name=env->GetStringUTFChars(key,nullptr);const prop_info* info=__system_property_find(name);env->ReleaseStringUTFChars(key,name);if(!info)return env->NewStringUTF("");struct Result{JNIEnv* env;jstring value;};Result result{env,nullptr};__system_property_read_callback(info,[](void* cookie,const char*,const char* value,uint32_t){auto out=static_cast<Result*>(cookie);out->value=out->env->NewStringUTF(value);},&result);return result.value;}
static jboolean longProperty(JNIEnv* env,jstring key){const char* name=env->GetStringUTFChars(key,nullptr);const prop_info* info=__system_property_find(name);env->ReleaseStringUTFChars(key,name);return info&&(__system_property_serial(info)&(1u<<16));}
extern "C" JNIEXPORT jstring JNICALL Java_com_kevxngg_copgprobe_NativeReadings_property(JNIEnv* e,jclass,jstring k){return property(e,k);}
extern "C" JNIEXPORT jstring JNICALL Java_com_kevxngg_copgcontrol_NativeReadings_property(JNIEnv* e,jclass,jstring k){return property(e,k);}
extern "C" JNIEXPORT jboolean JNICALL Java_com_kevxngg_copgprobe_NativeReadings_isLongProperty(JNIEnv* e,jclass,jstring k){return longProperty(e,k);}
extern "C" JNIEXPORT jboolean JNICALL Java_com_kevxngg_copgcontrol_NativeReadings_isLongProperty(JNIEnv* e,jclass,jstring k){return longProperty(e,k);}
// GPU identity as an app sees it: OpenGL ES glGetString on a pbuffer context, and Vulkan properties read
// three ways (exported vkGetPhysicalDeviceProperties, and vkGetPhysicalDeviceProperties[2] obtained
// through vkGetInstanceProcAddr). Used to verify COPG Next's gpu=<key> spoof; reads only, no network.
#include <EGL/egl.h>
#include <GLES2/gl2.h>
#include <dlfcn.h>
#include <string>
#include <vulkan/vulkan.h>
static std::string jsonText(const char* s){std::string o="\"";for(const char* p=s?s:"";*p;p++){if(*p=='"'||*p=='\\'){o+='\\';o+=*p;}else if((unsigned char)*p>=0x20)o+=*p;}return o+"\"";}
static std::string glReadings(){
 EGLDisplay d=eglGetDisplay(EGL_DEFAULT_DISPLAY);if(d==EGL_NO_DISPLAY||!eglInitialize(d,nullptr,nullptr))return "{\"error\":\"egl\"}";
 const EGLint cfgAttr[]={EGL_RENDERABLE_TYPE,EGL_OPENGL_ES2_BIT,EGL_SURFACE_TYPE,EGL_PBUFFER_BIT,EGL_NONE};EGLConfig cfg;EGLint n=0;
 std::string out="{\"error\":\"config\"}";
 if(eglChooseConfig(d,cfgAttr,&cfg,1,&n)&&n>0){
  const EGLint ctxAttr[]={EGL_CONTEXT_CLIENT_VERSION,2,EGL_NONE},pb[]={EGL_WIDTH,1,EGL_HEIGHT,1,EGL_NONE};
  EGLContext c=eglCreateContext(d,cfg,EGL_NO_CONTEXT,ctxAttr);EGLSurface s=eglCreatePbufferSurface(d,cfg,pb);
  if(c!=EGL_NO_CONTEXT&&s!=EGL_NO_SURFACE&&eglMakeCurrent(d,s,s,c)){
   out="{\"vendor\":"+jsonText((const char*)glGetString(GL_VENDOR))+",\"renderer\":"+jsonText((const char*)glGetString(GL_RENDERER))+",\"version\":"+jsonText((const char*)glGetString(GL_VERSION))+",\"glsl\":"+jsonText((const char*)glGetString(GL_SHADING_LANGUAGE_VERSION))+",\"egl\":"+jsonText(eglQueryString(d,EGL_VERSION))+"}";
   eglMakeCurrent(d,EGL_NO_SURFACE,EGL_NO_SURFACE,EGL_NO_CONTEXT);
  }else out="{\"error\":\"context\"}";
  if(s!=EGL_NO_SURFACE)eglDestroySurface(d,s);if(c!=EGL_NO_CONTEXT)eglDestroyContext(d,c);
 }
 eglTerminate(d);return out;
}
static std::string vkOne(const VkPhysicalDeviceProperties& p){char ids[128];snprintf(ids,sizeof(ids),"\"vendor_id\":\"0x%x\",\"device_id\":\"0x%x\",\"api\":\"%u.%u.%u\"",p.vendorID,p.deviceID,p.apiVersion>>22,(p.apiVersion>>12)&0x3ff,p.apiVersion&0xfff);return "{\"name\":"+jsonText(p.deviceName)+","+ids+"}";}
static std::string vkReadings(){
 void* lib=dlopen("libvulkan.so",RTLD_NOW|RTLD_LOCAL);if(!lib)return "{\"error\":\"no libvulkan\"}";
 auto gipa=(PFN_vkGetInstanceProcAddr)dlsym(lib,"vkGetInstanceProcAddr");auto create=(PFN_vkCreateInstance)dlsym(lib,"vkCreateInstance");
 auto exported=(PFN_vkGetPhysicalDeviceProperties)dlsym(lib,"vkGetPhysicalDeviceProperties");
 if(!gipa||!create)return "{\"error\":\"symbols\"}";
 VkApplicationInfo app{VK_STRUCTURE_TYPE_APPLICATION_INFO};app.apiVersion=VK_API_VERSION_1_1;
 VkInstanceCreateInfo ci{VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO};ci.pApplicationInfo=&app;VkInstance inst=VK_NULL_HANDLE;
 if(create(&ci,nullptr,&inst)!=VK_SUCCESS)return "{\"error\":\"instance\"}";
 auto destroy=(PFN_vkDestroyInstance)gipa(inst,"vkDestroyInstance");auto enumerate=(PFN_vkEnumeratePhysicalDevices)gipa(inst,"vkEnumeratePhysicalDevices");
 auto viaGipa=(PFN_vkGetPhysicalDeviceProperties)gipa(inst,"vkGetPhysicalDeviceProperties");auto viaGipa2=(PFN_vkGetPhysicalDeviceProperties2)gipa(inst,"vkGetPhysicalDeviceProperties2");
 auto gipaSelf=(PFN_vkGetInstanceProcAddr)gipa(inst,"vkGetInstanceProcAddr");
 auto viaSelf=gipaSelf?(PFN_vkGetPhysicalDeviceProperties)gipaSelf(inst,"vkGetPhysicalDeviceProperties"):nullptr;
 uint32_t count=1;VkPhysicalDevice dev=VK_NULL_HANDLE;std::string out="{\"error\":\"no device\"}";
 if(enumerate&&enumerate(inst,&count,&dev)>=0&&count&&dev){
  out="{";VkPhysicalDeviceProperties p{};
  if(exported){exported(dev,&p);out+="\"exported\":"+vkOne(p)+",";}
  if(viaGipa){p={};viaGipa(dev,&p);out+="\"gipa\":"+vkOne(p)+",";}
  if(viaSelf){p={};viaSelf(dev,&p);out+="\"gipa_self\":"+vkOne(p)+",";}
  if(viaGipa2){VkPhysicalDeviceProperties2 p2{VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_PROPERTIES_2};viaGipa2(dev,&p2);out+="\"gipa2\":"+vkOne(p2.properties)+",";}
  if(out.back()=='{')out+="}";else out.back()='}';
 }
 if(destroy)destroy(inst,nullptr);return out;
}
static jstring gpu(JNIEnv* env){std::string s="{\"gl\":"+glReadings()+",\"vk\":"+vkReadings()+"}";return env->NewStringUTF(s.c_str());}
extern "C" JNIEXPORT jstring JNICALL Java_com_kevxngg_copgprobe_NativeReadings_gpu(JNIEnv* e,jclass){return gpu(e);}
extern "C" JNIEXPORT jstring JNICALL Java_com_kevxngg_copgcontrol_NativeReadings_gpu(JNIEnv* e,jclass){return gpu(e);}
