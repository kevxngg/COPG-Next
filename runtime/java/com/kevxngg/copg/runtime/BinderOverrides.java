package com.kevxngg.copg.runtime;

import android.os.IBinder;
import java.lang.reflect.*;
import java.util.Map;

final class BinderOverrides {
    interface Call {Object invoke(Object original,Method method,Object[] args) throws Throwable;}
    @SuppressWarnings("unchecked")
    static final class Service {
        final String name;
        final Class<?> api;
        final IBinder binder;
        final Object original;
        final Map<String,IBinder> cache;
        Service(String name,String interfaceName) throws Throwable {
            this.name=name;api=Reflect.type(interfaceName);
            Class<?> sm=Reflect.type("android.os.ServiceManager");
            cache=(Map<String,IBinder>)Reflect.field(sm,"sCache").get(null);
            binder=(IBinder)Reflect.invoke(sm.getMethod("getService",String.class),null,name);
            if(binder==null||!interfaceName.equals(binder.getInterfaceDescriptor()))throw new IllegalStateException("Unsupported service "+name);
            original=Reflect.invoke(Reflect.type(interfaceName+"$Stub").getMethod("asInterface",IBinder.class),null,binder);
            if(original==null)throw new IllegalStateException("No interface "+name);
        }
        Object proxy(Call call) {
            return Proxy.newProxyInstance(BinderOverrides.class.getClassLoader(),new Class<?>[]{api},(self,m,args)->{
                Object[] a=args==null?new Object[0]:args;
                if(m.getName().equals("asBinder")&&a.length==0)return binder;
                if(m.getDeclaringClass()==Object.class){
                    if(m.getName().equals("equals"))return self==a[0];
                    if(m.getName().equals("hashCode"))return System.identityHashCode(self);
                    if(m.getName().equals("toString"))return "COPG local "+name;
                }
                return call.invoke(original,m,a);
            });
        }
        Object install(Call call,Reflect.Changes changes) {
            Object local=proxy(call);
            IBinder wrapper=(IBinder)Proxy.newProxyInstance(BinderOverrides.class.getClassLoader(),new Class<?>[]{IBinder.class},(self,m,args)->{
                if(m.getName().equals("queryLocalInterface")&&args!=null&&args.length==1&&api.getName().equals(args[0]))return local;
                return Reflect.invoke(m,binder,args==null?new Object[0]:args);
            });
            final IBinder previous;
            synchronized(cache){previous=cache.put(name,wrapper);}
            changes.add(()->{synchronized(cache){if(cache.get(name)==wrapper){if(previous==null)cache.remove(name);else cache.put(name,previous);}}});
            // Do not leave an inserted stale binder cache if the system service dies.
            try {binder.linkToDeath(()->{synchronized(cache){if(cache.get(name)==wrapper)cache.remove(name);}},0);}catch(Exception ignored){}
            return local;
        }
        boolean has(String method){for(Method m:api.getMethods())if(m.getName().equals(method))return true;return false;}
    }
    private BinderOverrides(){}
}
