package com.kevxngg.copg.runtime;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.ProxyInfo;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import java.lang.reflect.Method;
import java.util.TimeZone;

/**
 * Process-wide settings the system resets behind the app. A timezone change runs
 * ApplicationThread.updateTimeZone, i.e. TimeZone.setDefault(null); a proxy change (and bindProcessToNetwork)
 * runs android.net.Proxy.setHttpProxyConfiguration, which rewrites the http(s).proxy* properties.
 * With the hook engine both are caught at the reset itself. Without it (region alone does not load the
 * engine) a receiver for the matching broadcast re-applies; the system's per-process reset is a oneway
 * binder call that may land before or after that broadcast, so it re-applies again shortly after.
 */
final class SystemResets {
    private static final long[] AGAIN={250,1500};
    static volatile boolean zoneHooked,proxyHooked;
    private static boolean watching;

    static void hookTimeZone(RegionSpoof region,Reflect.Changes changes) throws Throwable {
        HookEngine.install(TimeZone.class.getMethod("setDefault",TimeZone.class),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
            // null means "back to the system zone"; an explicit zone set by the app itself is kept.
            if(a[0]==null&&RuntimeInit.activeRegion()==region)a[0]=region.zone;
            return original(a);}},changes);
        zoneHooked=true;changes.add(()->zoneHooked=false);
        HookEngine.deoptimize("android.app.ActivityThread$ApplicationThread","updateTimeZone");
    }

    static void hookProxy(AppTweaks tweaks,Reflect.Changes changes) throws Throwable {
        Method target=null;
        Class<?> proxy=Reflect.type("android.net.Proxy");
        for(String name:new String[]{"setHttpProxyConfiguration","setHttpProxySystemProperty"})
            try{target=proxy.getMethod(name,ProxyInfo.class);break;}catch(NoSuchMethodException ignored){}
        if(target==null)target=Reflect.type("android.app.ActivityThread").getMethod("updateHttpProxy",Context.class);
        HookEngine.install(target,new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
            Object r=original(a);tweaks.applyProxy();return r;}},changes);
        proxyHooked=true;changes.add(()->proxyHooked=false);
        HookEngine.deoptimize("android.app.ActivityThread","updateHttpProxy");
        HookEngine.deoptimize("android.app.ActivityThread$ApplicationThread","updateHttpProxy");
        HookEngine.deoptimize("android.net.ConnectivityManager","bindProcessToNetwork","setProcessDefaultNetwork");
    }

    /** Fallback after bindApplication for whatever the engine did not cover. */
    static synchronized void watch(Context app,AppTweaks tweaks,RegionSpoof region) {
        if(watching||app==null)return;
        boolean zone=region!=null&&!zoneHooked,proxy=tweaks!=null&&tweaks.proxyActive()&&!proxyHooked;
        if(!zone&&!proxy)return;
        IntentFilter filter=new IntentFilter();
        if(zone)filter.addAction(Intent.ACTION_TIMEZONE_CHANGED);
        if(proxy)filter.addAction("android.intent.action.PROXY_CHANGE");
        Handler main=new Handler(Looper.getMainLooper());
        Runnable apply=()->{
            try{RegionSpoof r=RuntimeInit.activeRegion();if(zone&&r!=null)TimeZone.setDefault(r.zone);if(proxy)tweaks.applyProxy();}
            catch(Throwable e){RuntimeInit.error("reset reapply",e);}
        };
        BroadcastReceiver receiver=new BroadcastReceiver(){@Override public void onReceive(Context c,Intent i){
            apply.run();for(long d:AGAIN)main.postDelayed(apply,d);}};
        // Both broadcasts come from the system uid, which a not-exported receiver still gets.
        app.registerReceiver(receiver,filter,null,main,Build.VERSION.SDK_INT>=33?Context.RECEIVER_NOT_EXPORTED:0);
        watching=true;
        Log.i("COPGEnvironment","reset watch:"+(zone?" timezone":"")+(proxy?" proxy":"")+" (broadcast fallback)");
    }

    private SystemResets(){}
}
