package com.kevxngg.copg.runtime;

import android.os.Handler;
import java.lang.reflect.*;

/** Wait until bindApplication has populated ServiceManager's initial cache. */
final class AppBootstrap {
    final Object singleton,original;
    final Field instance,threadHandler,callback;
    final Class<?> activityInterface;
    final Method currentThread;
    Handler hooked;
    AppBootstrap() throws Throwable {
        singleton=Reflect.field(Reflect.type("android.app.ActivityManager"),"IActivityManagerSingleton").get(null);
        original=Reflect.call(singleton,"get",new Class<?>[0]);
        instance=Reflect.field(singleton.getClass(),"mInstance");
        activityInterface=Reflect.type("android.app.IActivityManager");
        Class<?> thread=Reflect.type("android.app.ActivityThread");
        currentThread=thread.getMethod("currentActivityThread");threadHandler=Reflect.field(thread,"mH");callback=Reflect.field(Handler.class,"mCallback");
    }
    void attach() throws Throwable {
        Object thread=Reflect.invoke(currentThread,null);
        if(thread==null)throw new IllegalStateException("No app thread during attach");
        Handler h=(Handler)threadHandler.get(thread);if(h==hooked)return;
        Handler.Callback prior=(Handler.Callback)callback.get(h);
        Handler.Callback wrapped=message->{
            if(message.what==110)RuntimeInit.finishInstall();
            RegionSpoof region=RuntimeInit.activeRegion();
            boolean config=region!=null&&(message.what==110||message.what==118||message.what==159);
            if(config)region.beforeMessage(message.obj);
            boolean consumed=prior!=null&&prior.handleMessage(message);
            if(!consumed)h.handleMessage(message);
            if(config)region.afterMessage();
            if(message.what==110)RuntimeInit.afterBind();
            return true;
        };
        callback.set(h,wrapped);hooked=h;
    }
    void install(Reflect.Changes changes) throws Throwable {
        Object proxy=Proxy.newProxyInstance(AppBootstrap.class.getClassLoader(),new Class<?>[]{activityInterface},(self,m,args)->{
            // AOSP calls attachApplication; some vendor builds (HyperOS on Android 16) call attachApplicationExt.
            if(m.getName().startsWith("attachApplication"))attach();
            Object[] a=args==null?new Object[0]:args;
            GoogleIds google=RuntimeInit.activeGoogle();
            if(google!=null){
                String name=m.getName();
                try{
                    if(name.equals("bindService")||name.equals("bindIsolatedService")||name.equals("bindServiceInstance"))google.relayBind(a);
                    else if(name.equals("unbindService"))google.relayUnbind(a);
                }catch(Throwable e){RuntimeInit.error("adid bind",e);}
            }
            Object result=Reflect.invoke(m,original,a);
            if(google!=null&&m.getName().equals("getContentProvider")){
                Reflect.Changes providerChanges=new Reflect.Changes();
                try{google.wrapHolder(result,providerChanges);}
                catch(Throwable e){providerChanges.rollback();RuntimeInit.error("gservices provider",e);}
            }
            IdentifierSpoof identifier=RuntimeInit.activeIdentifier();
            if(identifier!=null&&m.getName().equals("getContentProvider")){
                Reflect.Changes providerChanges=new Reflect.Changes();
                try{identifier.wrapHolder(result,providerChanges);}
                catch(Throwable e){providerChanges.rollback();RuntimeInit.error("identifier provider",e);}
            }
            return result;
        });
        changes.field(instance,singleton,proxy);
    }
}
