package com.kevxngg.copg.runtime;

import android.content.pm.ProviderInfo;
import android.os.Bundle;
import java.lang.reflect.*;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.json.JSONObject;

/** App-local Settings provider proxy. Never changes the provider or its generation table. */
final class IdentifierSpoof {
    private static final String AUTHORITY="settings",KEY="android_id";
    // Developer-option reads reported as off when hide_developer is enabled.
    static final Set<String> DEV_GLOBAL=new HashSet<>(Arrays.asList("adb_enabled","adb_wifi_enabled","development_settings_enabled"));
    static final Set<String> DEV_SECURE=new HashSet<>(Arrays.asList("mock_location"));
    private final String androidId;
    private final boolean hideDeveloper,hideMock;
    private final Class<?> providerInterface;
    private final Method call,legacyCall;
    private final Field holderInfo,holderProvider,secureCache,globalCache,cacheProvider,cacheValues,providerLock,providerValue;

    IdentifierSpoof(JSONObject config) throws Throwable {
        androidId=config.has("android_id")?config.getString("android_id"):null;
        hideDeveloper=config.optBoolean("hide_developer",false);
        hideMock=config.optBoolean("hide_mock",false);
        if(androidId==null&&!hideDeveloper&&!hideMock)throw new IllegalArgumentException("Empty identifier profile");
        if(androidId!=null&&!androidId.matches("[0-9a-fA-F]{16}"))throw new IllegalArgumentException("Invalid Android ID format");
        providerInterface=Reflect.type("android.content.IContentProvider");
        call=providerInterface.getMethod("call",Reflect.type("android.content.AttributionSource"),String.class,String.class,String.class,Bundle.class);
        if(call.getReturnType()!=Bundle.class)throw new IllegalStateException("Unsupported provider call contract");
        Method legacy=null;
        try{legacy=providerInterface.getMethod("call",String.class,String.class,String.class,Bundle.class);}catch(NoSuchMethodException ignored){}
        legacyCall=legacy;
        Class<?> holder=Reflect.type("android.app.ContentProviderHolder");
        holderInfo=Reflect.field(holder,"info");holderProvider=Reflect.field(holder,"provider");
        secureCache=Reflect.field(Reflect.type("android.provider.Settings$Secure"),"sNameValueCache");
        globalCache=hideDeveloper?Reflect.field(Reflect.type("android.provider.Settings$Global"),"sNameValueCache"):null;
        Class<?> cache=Reflect.type("android.provider.Settings$NameValueCache");
        cacheProvider=Reflect.field(cache,"mProviderHolder");cacheValues=Reflect.field(cache,"mValues");
        Class<?> providerHolder=Reflect.type("android.provider.Settings$ContentProviderHolder");
        providerLock=Reflect.field(providerHolder,"mLock");providerValue=Reflect.field(providerHolder,"mContentProvider");
    }

    private final class ProviderProxy implements InvocationHandler {
        final Object original;
        ProviderProxy(Object original){this.original=original;}
        public Object invoke(Object self,Method method,Object[] args) throws Throwable {
            Object[] a=args==null?new Object[0]:args;
            if(method.getDeclaringClass()==Object.class){
                if(method.getName().equals("equals"))return self==a[0];
                if(method.getName().equals("hashCode"))return System.identityHashCode(self);
                if(method.getName().equals("toString"))return "COPG local settings provider";
            }
            // Preserve platform permission checks, exceptions, Binder identity and null responses.
            Object real=Reflect.invoke(method,original,a);
            String verb=null,name=null;
            if(method.equals(call)&&AUTHORITY.equals(a[1])){verb=(String)a[2];name=(String)a[3];}
            else if(legacyCall!=null&&method.equals(legacyCall)){verb=(String)a[1];name=(String)a[2];}
            String value=replacement(verb,name);
            if(value==null||!(real instanceof Bundle))return real;
            Bundle response=(Bundle)real;
            if(response.getString("value")==null)return real;
            Bundle result=new Bundle(response);
            result.putString("value",value);
            return result;
        }
        IdentifierSpoof owner(){return IdentifierSpoof.this;}
    }

    /** Exact key match only; every other read passes through untouched. */
    String replacement(String verb,String name) {
        if(verb==null||name==null)return null;
        if(androidId!=null&&"GET_secure".equals(verb)&&KEY.equals(name))return androidId;
        if(hideDeveloper&&"GET_global".equals(verb)&&DEV_GLOBAL.contains(name))return "0";
        if((hideDeveloper||hideMock)&&"GET_secure".equals(verb)&&DEV_SECURE.contains(name))return "0";
        return null;
    }

    private Object wrap(Object original) {
        if(original==null)return null;
        if(!providerInterface.isInstance(original))throw new IllegalArgumentException("Unexpected settings provider interface");
        if(Proxy.isProxyClass(original.getClass())){
            InvocationHandler handler=Proxy.getInvocationHandler(original);
            if(handler instanceof ProviderProxy&&((ProviderProxy)handler).owner()==this)return original;
        }
        return Proxy.newProxyInstance(IdentifierSpoof.class.getClassLoader(),new Class<?>[]{providerInterface},new ProviderProxy(original));
    }

    /** Called on IActivityManager.getContentProvider's real result, including later acquisitions. */
    void wrapHolder(Object holder,Reflect.Changes changes) throws Throwable {
        if(holder==null)return;
        Object info=holderInfo.get(holder);
        if(!(info instanceof ProviderInfo)||!AUTHORITY.equals(((ProviderInfo)info).authority))return;
        Object original=holderProvider.get(holder),wrapped=wrap(original);
        if(wrapped!=original)changes.field(holderProvider,holder,wrapped);
    }

    @SuppressWarnings("unchecked")
    void install(Reflect.Changes changes) throws Throwable {
        Set<String> secureKeys=new HashSet<>();
        if(androidId!=null)secureKeys.add(KEY);
        if(hideDeveloper||hideMock)secureKeys.addAll(DEV_SECURE);
        installCache(secureCache.get(null),secureKeys,changes);
        if(hideDeveloper)installCache(globalCache.get(null),DEV_GLOBAL,changes);
    }

    @SuppressWarnings("unchecked")
    private void installCache(Object cache,Set<String> keys,Reflect.Changes changes) throws Throwable {
        if(cache==null)throw new IllegalStateException("Missing settings cache");
        Object holder=cacheProvider.get(cache),lock=providerLock.get(holder);
        if(lock==null)throw new IllegalStateException("Missing settings provider lock");
        synchronized(lock){
            Object original=providerValue.get(holder),wrapped=wrap(original);
            if(wrapped!=original)changes.field(providerValue,holder,wrapped);
        }
        // Android 13 uses a table-wide mGenerationTracker. Keep it live and evict only these keys.
        // Android 17 keys mValues by Settings$GenerationTracker$Key(mName, mDeviceId): evict every device's entry.
        synchronized(cache){
            Object values=cacheValues.get(cache);
            if(!(values instanceof Map))throw new IllegalStateException("Unsupported settings cache");
            Map<Object,Object> map=(Map<Object,Object>)values;
            Map<Object,Object> removed=new HashMap<>();
            for(Object k:new ArrayList<>(map.keySet()))if(keys.contains(keyName(k)))removed.put(k,map.get(k));
            // Rollback: drop whatever got cached for these names meanwhile, then restore the originals.
            changes.add(()->{synchronized(cache){evict(map,keys);map.putAll(removed);}});
            evict(map,keys);
        }
    }
    private static void evict(Map<Object,Object> map,Set<String> keys){for(Object k:new ArrayList<>(map.keySet()))if(keys.contains(keyName(k)))map.remove(k);}
    private static String keyName(Object key) {
        if(key instanceof String||key==null)return (String)key;
        try{Object n=Reflect.field(key.getClass(),"mName").get(key);return n instanceof String?(String)n:null;}catch(Exception e){return null;}
    }
}
