package com.kevxngg.copg.runtime;
import android.app.ContentProviderHolder; import android.content.*; import android.os.*; import android.provider.Settings; import org.json.JSONObject; import java.lang.reflect.*;
public final class IdentifierFixture {
 static void check(boolean ok,String why){if(!ok)throw new AssertionError(why);}
 public static final class Provider implements IContentProvider {
  final Bundle real=new Bundle(); final IBinder binder=new IBinder(){}; int calls;
  Provider(){real.putString("value","platform-id");real.put("_generation_index",17);real.put("_generation",42);real.put("_track_generation",new Object());}
  public Bundle call(AttributionSource s,String authority,String method,String arg,Bundle extras){calls++;if("deny".equals(arg))throw new SecurityException("denied");return real;}
  public Bundle call(String pkg,String method,String arg,Bundle extras){calls++;return real;}
  public IBinder asBinder(){return binder;} public String getType(){return "pass-through";}
 }
 public static void main(String[] args)throws Throwable{
  Class<?> type;try{type=Class.forName("com.kevxngg.copg.runtime.IdentifierSpoof");}catch(ClassNotFoundException e){throw new AssertionError("Android ID interception is not implemented");}
  Constructor<?> ctor=type.getDeclaredConstructor(JSONObject.class);ctor.setAccessible(true);Object spoof=ctor.newInstance(new JSONObject("0123456789abcdef"));
  Method install=type.getDeclaredMethod("install",Reflect.Changes.class);install.setAccessible(true);Method wrap=type.getDeclaredMethod("wrapHolder",Object.class,Reflect.Changes.class);wrap.setAccessible(true);
  Provider provider=new Provider();Settings.NameValueCache cache=Settings.Secure.sNameValueCache;cache.mProviderHolder.mContentProvider=provider;cache.mValues.put("android_id","cached-platform-id");cache.mValues.put("unrelated","keep");Object tracker=cache.mGenerationTracker;
  Reflect.Changes changes=new Reflect.Changes();Reflect.invoke(install,spoof,changes);IContentProvider proxy=cache.mProviderHolder.mContentProvider;
  check(proxy!=provider,"already acquired provider must wrap");check(!cache.mValues.containsKey("android_id"),"only cached ID must be evicted");check("keep".equals(cache.mValues.get("unrelated")),"other settings cache must survive");check(cache.mGenerationTracker==tracker,"generation tracker must survive");
  Bundle result=proxy.call(new AttributionSource(),"settings","GET_secure","android_id",null);
  check("0123456789abcdef".equals(result.getString("value")),"exact secure ID read must replace value");check(result!=provider.real,"must copy provider response");check("platform-id".equals(provider.real.getString("value")),"must preserve original response");check(Integer.valueOf(17).equals(result.get("_generation_index"))&&Integer.valueOf(42).equals(result.get("_generation"))&&result.get("_track_generation")==provider.real.get("_track_generation"),"must preserve all generation metadata");
  check(proxy.call(new AttributionSource(),"settings","GET_secure","unrelated",null)==provider.real,"other secure setting must pass through");check(proxy.call(new AttributionSource(),"settings","GET_system","android_id",null)==provider.real,"other settings table must pass through");check(proxy.call(new AttributionSource(),"other","GET_secure","android_id",null)==provider.real,"other authority must pass through");
  check("0123456789abcdef".equals(proxy.call("pkg","GET_secure","android_id",null).getString("value")),"Android13 legacy overload must replace exact key");check(proxy.asBinder()==provider.binder&&"pass-through".equals(proxy.getType()),"binder and other provider methods must pass through");
  try{proxy.call(new AttributionSource(),"settings","GET_secure","deny",null);throw new AssertionError("provider exception must survive");}catch(SecurityException expected){}
  provider.real.putString("value",null);check(proxy.call(new AttributionSource(),"settings","GET_secure","android_id",null)==provider.real,"unavailable platform ID must remain unavailable");provider.real.putString("value","platform-id");
  ContentProviderHolder holder=new ContentProviderHolder();holder.info.authority="other";holder.provider=provider;Reflect.invoke(wrap,spoof,holder,changes);check(holder.provider==provider,"other provider holder must remain intact");holder.info.authority="settings";Reflect.invoke(wrap,spoof,holder,changes);check(holder.provider!=provider,"newly acquired settings provider must wrap");IContentProvider once=holder.provider;Reflect.invoke(wrap,spoof,holder,changes);check(holder.provider==once,"wrapping must be idempotent");
  changes.rollback();check(cache.mProviderHolder.mContentProvider==provider&&holder.provider==provider,"rollback must restore provider fields");check("cached-platform-id".equals(cache.mValues.get("android_id"))&&"keep".equals(cache.mValues.get("unrelated")),"rollback must restore only ID cache entry");
  try{ctor.newInstance(new JSONObject("invalid"));throw new AssertionError("malformed ID must fail preflight");}catch(InvocationTargetException expected){check(expected.getCause() instanceof IllegalArgumentException,"malformed ID error");}
  check(provider.calls==7,"real provider must be called for every read");
  java.util.Map<String,String> originalMap=cache.mValues;
  java.util.Map<String,String> failingMap=new java.util.HashMap<String,String>(){public String remove(Object k){throw new IllegalStateException("cache remove failure");}};failingMap.put("android_id","before-failed-install");
  Field valuesField=cache.getClass().getDeclaredField("mValues");valuesField.setAccessible(true);valuesField.set(cache,failingMap);
  Reflect.Changes failed=new Reflect.Changes();try{Reflect.invoke(install,spoof,failed);throw new AssertionError("forced install must fail");}catch(IllegalStateException expected){failed.rollback();}
  check(cache.mProviderHolder.mContentProvider==provider,"failed install must restore previously wrapped field");check("before-failed-install".equals(failingMap.get("android_id")),"failed install must restore cache entry");valuesField.set(cache,originalMap);
  cache.mProviderHolder.mContentProvider=null;cache.mValues.remove("android_id");Reflect.Changes empty=new Reflect.Changes();Reflect.invoke(install,spoof,empty);check(cache.mProviderHolder.mContentProvider==null,"missing provider must remain lazy");empty.rollback();check(!cache.mValues.containsKey("android_id"),"rollback must preserve absent cache entry");
  // Developer options: Global adb/dev keys and Secure mock_location read as 0; Android ID untouched.
  try{ctor.newInstance(new JSONObject(null,false));throw new AssertionError("empty identifier profile must fail preflight");}catch(InvocationTargetException expected){check(expected.getCause() instanceof IllegalArgumentException,"empty profile error");}
  Object dev=ctor.newInstance(new JSONObject(null,true));
  Provider secureProvider=new Provider(),globalProvider=new Provider();Settings.NameValueCache global=Settings.Global.sNameValueCache;
  cache.mProviderHolder.mContentProvider=secureProvider;global.mProviderHolder.mContentProvider=globalProvider;
  global.mValues.put("adb_enabled","1");global.mValues.put("airplane_mode_on","0");cache.mValues.put("mock_location","1");cache.mValues.put("android_id","cached-platform-id");
  Reflect.Changes devChanges=new Reflect.Changes();Reflect.invoke(install,dev,devChanges);
  IContentProvider gp=global.mProviderHolder.mContentProvider,sp=cache.mProviderHolder.mContentProvider;
  check(gp!=globalProvider&&sp!=secureProvider,"both settings tables must wrap");
  check(!global.mValues.containsKey("adb_enabled")&&"0".equals(global.mValues.get("airplane_mode_on")),"only developer keys evicted from global cache");
  check(!cache.mValues.containsKey("mock_location")&&"cached-platform-id".equals(cache.mValues.get("android_id")),"secure cache keeps Android ID without an ID profile");
  for(String key:new String[]{"adb_enabled","adb_wifi_enabled","development_settings_enabled"})check("0".equals(gp.call(new AttributionSource(),"settings","GET_global",key,null).getString("value")),key+" must read 0");
  check("0".equals(gp.call("pkg","GET_global","adb_enabled",null).getString("value")),"legacy overload must hide adb");
  check(gp.call(new AttributionSource(),"settings","GET_global","airplane_mode_on",null)==globalProvider.real,"other global keys pass through");
  check("0".equals(sp.call(new AttributionSource(),"settings","GET_secure","mock_location",null).getString("value")),"mock_location must read 0");
  check(sp.call(new AttributionSource(),"settings","GET_secure","android_id",null)==secureProvider.real,"Android ID passes through without an ID profile");
  check(gp.call(new AttributionSource(),"settings","GET_secure","adb_enabled",null)==globalProvider.real,"key must match its table");
  globalProvider.real.putString("value",null);check(gp.call(new AttributionSource(),"settings","GET_global","adb_enabled",null)==globalProvider.real,"unset developer key stays unset");globalProvider.real.putString("value","platform-id");
  devChanges.rollback();
  check(global.mProviderHolder.mContentProvider==globalProvider&&cache.mProviderHolder.mContentProvider==secureProvider,"rollback restores both providers");
  check("1".equals(global.mValues.get("adb_enabled"))&&"1".equals(cache.mValues.get("mock_location")),"rollback restores developer cache entries");
  System.out.println("PASS IdentifierFixture: exact calls, metadata, pass-through, null values, exceptions, cache and holder rollback, failed install, lazy provider and developer-option hiding");
 }
}