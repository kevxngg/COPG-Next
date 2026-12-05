#include <jni.h>
#include <sys/system_properties.h>
static jstring property(JNIEnv* env,jstring key){const char* name=env->GetStringUTFChars(key,nullptr);const prop_info* info=__system_property_find(name);env->ReleaseStringUTFChars(key,name);if(!info)return env->NewStringUTF("");struct Result{JNIEnv* env;jstring value;};Result result{env,nullptr};__system_property_read_callback(info,[](void* cookie,const char*,const char* value,uint32_t){auto out=static_cast<Result*>(cookie);out->value=out->env->NewStringUTF(value);},&result);return result.value;}
static jboolean longProperty(JNIEnv* env,jstring key){const char* name=env->GetStringUTFChars(key,nullptr);const prop_info* info=__system_property_find(name);env->ReleaseStringUTFChars(key,name);return info&&(__system_property_serial(info)&(1u<<16));}
extern "C" JNIEXPORT jstring JNICALL Java_com_kevxngg_copgprobe_NativeReadings_property(JNIEnv* e,jclass,jstring k){return property(e,k);}
extern "C" JNIEXPORT jstring JNICALL Java_com_kevxngg_copgcontrol_NativeReadings_property(JNIEnv* e,jclass,jstring k){return property(e,k);}
extern "C" JNIEXPORT jboolean JNICALL Java_com_kevxngg_copgprobe_NativeReadings_isLongProperty(JNIEnv* e,jclass,jstring k){return longProperty(e,k);}
extern "C" JNIEXPORT jboolean JNICALL Java_com_kevxngg_copgcontrol_NativeReadings_isLongProperty(JNIEnv* e,jclass,jstring k){return longProperty(e,k);}
