package com.kevxngg.copg.runtime;

import android.content.pm.ProviderInfo;
import android.os.Bundle;
import java.lang.reflect.*;
import java.util.Map;
import org.json.JSONObject;

/** App-local Settings provider proxy. Never changes the provider or its generation table. */
final class IdentifierSpoof {
    private static final String AUTHORITY="settings",KEY="android_id";
    private final String androidId;
    private final Class<?> providerInterface;
    private final Method call,legacyCall;
    private final Field holderInfo,holderProvider,secureCache,cacheProvider,cacheValues,providerLock,providerValue;

    IdentifierSpoof(JSONObject config) throws Throwable {
        androidId=config.getString("android_id");
        if(!androidId.matches("[0-9a-fA-F]{16}"))throw new IllegalArgumentException("Invalid Android ID format");
        providerInterface=Reflect.type("android.content.IContentProvider");
        call=providerInterface.getMethod("call",Reflect.type("android.content.AttributionSource"),String.class,String.class,String.class,Bundle.class);
        if(call.getReturnType()!=Bundle.class)throw new IllegalStateException("Unsupported provider call contract");
        Method legacy=null;
        try{legacy=providerInterface.getMethod("call",String.class,String.class,String.class,Bundle.class);}catch(NoSuchMethodException ignored){}
        legacyCall=legacy;
        Class<?> holder=Reflect.type("android.app.ContentProviderHolder");
        holderInfo=Reflect.field(holder,"info");holderProvider=Reflect.field(holder,"provider");
        secureCache=Reflect.field(Reflect.type("android.provider.Settings$Secure"),"sNameValueCache");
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
            boolean exact=method.equals(call)&&AUTHORITY.equals(a[1])&&"GET_secure".equals(a[2])&&KEY.equals(a[3]);
            if(!exact&&legacyCall!=null&&method.equals(legacyCall))exact="GET_secure".equals(a[1])&&KEY.equals(a[2]);
            if(!exact||!(real instanceof Bundle))return real;
            Bundle response=(Bundle)real;
            if(response.getString("value")==null)return real;
            Bundle result=new Bundle(response);
            result.putString("value",androidId);
            return result;
        }
        IdentifierSpoof owner(){return IdentifierSpoof.this;}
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
        Object cache=secureCache.get(null);
        if(cache==null)throw new IllegalStateException("Missing secure settings cache");
        Object holder=cacheProvider.get(cache),lock=providerLock.get(holder);
        if(lock==null)throw new IllegalStateException("Missing settings provider lock");
        synchronized(lock){
            Object original=providerValue.get(holder),wrapped=wrap(original);
            if(wrapped!=original)changes.field(providerValue,holder,wrapped);
        }
        // Android 13 uses a table-wide mGenerationTracker. Keep it live and evict only this key.
        synchronized(cache){
            Object values=cacheValues.get(cache);
            if(!(values instanceof Map))throw new IllegalStateException("Unsupported secure settings cache");
            Map<String,String> map=(Map<String,String>)values;
            boolean existed=map.containsKey(KEY);String previous=map.get(KEY);
            changes.add(()->{synchronized(cache){if(existed)map.put(KEY,previous);else map.remove(KEY);}});
            map.remove(KEY);
        }
    }
}
