package com.kevxngg.copg.runtime;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.location.*;
import android.os.*;
import android.os.Process;
import java.lang.reflect.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

final class LocationSpoof {
    final String packageName;
    final double latitude,longitude,altitude;
    final float accuracy;
    final long interval;
    final BinderOverrides.Service service;
    final Method lastMethod,listenerChanged,currentChanged;
    final Object lastRequest;
    final Class<?> cancelInterface;
    final Map<Object,Registration> registrations=new HashMap<>();
    Handler handler;

    LocationSpoof(String pkg,JSONObject c) throws Throwable {
        packageName=pkg;latitude=c.getDouble("latitude");longitude=c.getDouble("longitude");altitude=c.getDouble("altitude");accuracy=(float)c.getDouble("accuracy");interval=c.getLong("interval_ms");
        service=new BinderOverrides.Service("location","android.location.ILocationManager");
        Class<?> request=Reflect.type("android.location.LastLocationRequest");
        Object builder=Reflect.type("android.location.LastLocationRequest$Builder").getConstructor().newInstance();
        lastRequest=Reflect.call(builder,"build",new Class<?>[0]);
        lastMethod=service.api.getMethod("getLastLocation",String.class,request,String.class,String.class);
        listenerChanged=Reflect.type("android.location.ILocationListener").getMethod("onLocationChanged",List.class,Reflect.type("android.os.IRemoteCallback"));
        currentChanged=Reflect.type("android.location.ILocationCallback").getMethod("onLocation",Location.class);
        cancelInterface=Reflect.type("android.os.ICancellationSignal");
        if(!service.has("getCurrentLocation")||!service.has("registerLocationListener")||!service.has("unregisterLocationListener"))throw new IllegalStateException("Unsupported location service contract");
    }
    Handler scheduler(){if(handler==null)handler=new Handler(Looper.getMainLooper());return handler;}
    static Context application() {
        try{return (Context)Reflect.invoke(Reflect.type("android.app.ActivityThread").getMethod("currentApplication"),null);}catch(Throwable e){return null;}
    }
    boolean opAllowed(Context c,String permission,String op) {
        if(c.checkSelfPermission(permission)!=PackageManager.PERMISSION_GRANTED)return false;
        AppOpsManager ops=c.getSystemService(AppOpsManager.class);
        if(ops==null)return false;
        // Resolve while-in-use eligibility in the framework, including FGS type.
        return ops.noteOpNoThrow(op,Process.myUid(),packageName)==AppOpsManager.MODE_ALLOWED;
    }
    int precision() {
        Context c=application();if(c==null)return 0;
        if(opAllowed(c,Manifest.permission.ACCESS_FINE_LOCATION,AppOpsManager.OPSTR_FINE_LOCATION))return 2;
        return opAllowed(c,Manifest.permission.ACCESS_COARSE_LOCATION,AppOpsManager.OPSTR_COARSE_LOCATION)?1:0;
    }
    boolean providerEnabled(String provider) throws Throwable {
        int user=Process.myUid()/100000;
        boolean location=(Boolean)Reflect.invoke(service.api.getMethod("isLocationEnabledForUser",int.class),service.original,user);
        return location&&(Boolean)Reflect.invoke(service.api.getMethod("isProviderEnabledForUser",String.class,int.class),service.original,provider,user);
    }
    void validate(String provider,String pkg,String attribution) throws Throwable {
        if(!packageName.equals(pkg))throw new SecurityException("COPG environment is restricted to its selected package");
        // The actual service enforces permissions, provider/attribution validity
        // and app-ops without registering a real stream or changing any provider.
        Reflect.invoke(lastMethod,service.original,provider,lastRequest,pkg,attribution);
    }
    Location fix(String provider,int level) {
        Location out=new Location(provider);
        out.setTime(System.currentTimeMillis());out.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos());
        if(level==2){out.setLatitude(latitude);out.setLongitude(longitude);out.setAltitude(altitude);out.setAccuracy(accuracy);}
        else {out.setLatitude(Math.rint(latitude*100)/100);out.setLongitude(Math.rint(longitude*100)/100);out.setAccuracy(Math.max(2000f,accuracy));}
        return out;
    }
    /** Same fix as {@link #fix} on a Location the app received from elsewhere (Play services fused results,
     *  intents, bundles). Its time and elapsed-realtime stay as delivered. The source already enforced the
     *  location permission; without fine permission the coarse shape of {@link #fix} is mirrored. */
    @SuppressWarnings("deprecation")
    void rewrite(Location l) {
        Context c=application();
        if(c==null||c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED){
            l.setLatitude(latitude);l.setLongitude(longitude);l.setAltitude(altitude);l.setAccuracy(accuracy);
        }else{
            l.setLatitude(Math.rint(latitude*100)/100);l.setLongitude(Math.rint(longitude*100)/100);l.removeAltitude();l.setAccuracy(Math.max(2000f,accuracy));
        }
    }
    Object listenerKey(Object listener){return ((IInterface)listener).asBinder();}
    void remove(Object key){synchronized(registrations){Registration old=registrations.remove(key);if(old!=null){old.cancelled=true;if(handler!=null)handler.removeCallbacks(old);}}}

    final class Registration implements Runnable {
        final Object key,listener;
        final PendingIntent pending;
        final String provider;
        final long period,expires;
        final int maximum;
        final float distance;
        int sent=0;volatile boolean cancelled;
        Registration(Object key,Object listener,PendingIntent pending,String provider,LocationRequest request) {
            this.key=key;this.listener=listener;this.pending=pending;this.provider=provider;
            period=Math.max(interval,Math.max(request.getIntervalMillis(),request.getMinUpdateIntervalMillis()));
            long now=SystemClock.elapsedRealtime(),duration=request.getDurationMillis();expires=duration>=Long.MAX_VALUE-now?Long.MAX_VALUE:now+duration;
            maximum=request.getMaxUpdates();distance=request.getMinUpdateDistanceMeters();
        }
        @Override public void run() {
            synchronized(registrations){if(cancelled||registrations.get(key)!=this)return;}
            if(SystemClock.elapsedRealtime()>=expires||sent>=maximum){remove(key);return;}
            try {
                int level=precision();
                if(level>0&&providerEnabled(provider)&&(sent==0||distance==0)) {
                    Location location=fix(provider,level);
                    if(listener!=null)Reflect.invoke(listenerChanged,listener,Collections.singletonList(location),null);
                    else pending.send(application(),0,new Intent().putExtra(LocationManager.KEY_LOCATION_CHANGED,location));
                    sent++;
                }
            }catch(PendingIntent.CanceledException e){remove(key);return;}
            catch(Throwable e){RuntimeInit.error("location delivery",e);remove(key);return;}
            if(sent>=maximum){remove(key);return;}
            long remaining=expires-SystemClock.elapsedRealtime();
            if(remaining<=0){remove(key);return;}
            scheduler().postDelayed(this,Math.min(period,remaining));
        }
    }
    Object single(Object[] a) throws Throwable {
        String provider=(String)a[0],pkg=(String)a[3],attribution=(String)a[4];
        validate(provider,pkg,attribution);
        Object callback=a[2];LocationRequest request=(LocationRequest)a[1];
        AtomicBoolean cancelled=new AtomicBoolean();IBinder token=new Binder();
        Object cancellation=Proxy.newProxyInstance(LocationSpoof.class.getClassLoader(),new Class<?>[]{cancelInterface},(self,m,args)->{
            if(m.getName().equals("cancel")){cancelled.set(true);return null;}
            if(m.getName().equals("asBinder"))return token;
            if(m.getName().equals("toString"))return "COPG local cancellation";
            if(m.getName().equals("hashCode"))return System.identityHashCode(self);
            if(m.getName().equals("equals"))return self==args[0];
            return null;
        });
        long deadline=SystemClock.elapsedRealtime()+Math.min(request.getDurationMillis(),Long.MAX_VALUE-SystemClock.elapsedRealtime());
        scheduler().postDelayed(()->{
            if(cancelled.get())return;
            try {int level=precision();Location location=level>0&&providerEnabled(provider)&&SystemClock.elapsedRealtime()<deadline?fix(provider,level):null;
                if(!cancelled.get())Reflect.invoke(currentChanged,callback,location);
            }catch(Throwable e){RuntimeInit.error("current location delivery",e);}
        },50);
        return cancellation;
    }
    Object call(Object original,Method m,Object[] a) throws Throwable {
        switch(m.getName()) {
            case "getLastLocation": {
                if(a.length!=4||m.getReturnType()!=Location.class)break;
                Object real=Reflect.invoke(m,original,a);String provider=(String)a[0];
                if(!packageName.equals(a[2]))return real;
                int level=precision();return level>0&&providerEnabled(provider)?fix(provider,level):real;
            }
            case "getCurrentLocation":
                if(a.length==6&&cancelInterface.isAssignableFrom(m.getReturnType()))return single(a);
                break;
            case "registerLocationListener":
            case "registerLocationPendingIntent": {
                if(a.length<5||!(a[0] instanceof String)||!(a[1] instanceof LocationRequest))break;
                boolean pending=m.getName().equals("registerLocationPendingIntent");
                if(pending){PendingIntent intent=(PendingIntent)a[2];if(intent.getCreatorUid()!=Process.myUid()||intent.isImmutable())break;}
                String provider=(String)a[0];validate(provider,(String)a[3],(String)a[4]);
                Object key=pending?a[2]:listenerKey(a[2]);remove(key);
                Registration r=new Registration(key,pending?null:a[2],pending?(PendingIntent)a[2]:null,provider,(LocationRequest)a[1]);
                synchronized(registrations){registrations.put(key,r);}
                scheduler().post(r);return null;
            }
            case "unregisterLocationListener":
            case "unregisterLocationPendingIntent": {
                if(a.length!=1)break;Object key=a[0] instanceof PendingIntent?a[0]:listenerKey(a[0]);
                synchronized(registrations){if(registrations.containsKey(key)){remove(key);return null;}}
                break;
            }
            case "requestListenerFlush": {
                if(a.length!=3)break;Object key=listenerKey(a[1]);
                synchronized(registrations){if(registrations.containsKey(key)){
                    Method flush=Reflect.type("android.location.ILocationListener").getMethod("onFlushComplete",int.class);
                    scheduler().post(()->{try{Reflect.invoke(flush,a[1],a[2]);}catch(Throwable e){RuntimeInit.error("location flush",e);}});return null;
                }}break;
            }
        }
        return Reflect.invoke(m,original,a);
    }
    void install(Reflect.Changes changes) {
        service.install(this::call,changes);
        // ILocationManager covers the framework API; fused providers (Play services) parcel their own results.
        try{Creator.enable(this,false,changes);}catch(Throwable e){RuntimeInit.error("location creator",e);}
    }

    /**
     * The process-wide Location.CREATOR, shared by the location environment and mock hiding (GoogleIds):
     * every Location unparcelled in this app (ILocationManager, Play services fused LocationResult, intents,
     * bundles) passes here once. Each feature switches itself on; time fields are never touched.
     */
    static final class Creator implements Parcelable.Creator<Location> {
        static volatile LocationSpoof spoof;
        static volatile boolean hideMock;
        final Parcelable.Creator<Location> original;
        volatile Method setMock;
        Creator(Parcelable.Creator<Location> original){this.original=original;}
        @SuppressWarnings("unchecked")
        static void enable(LocationSpoof s,boolean mock,Reflect.Changes changes) throws Throwable {
            Field field=Reflect.field(Location.class,"CREATOR");
            Creator active;
            synchronized(Creator.class){
                Object current=field.get(null);
                if(current instanceof Creator)active=(Creator)current;
                else{
                    active=new Creator((Parcelable.Creator<Location>)current);
                    changes.field(field,null,active);
                    if(field.get(null)!=active)throw new IllegalStateException("Location creator is read-only");
                    forgetCachedCreator(Location.class);
                }
            }
            if(mock&&active.setMock==null)active.setMock=Location.class.getMethod("setMock",boolean.class);
            if(s!=null){spoof=s;changes.add(()->{if(spoof==s)spoof=null;});}
            if(mock){hideMock=true;changes.add(()->hideMock=false);}
        }
        /** Parcel caches creators per class loader; drop an entry resolved before a CREATOR swap. */
        static void forgetCachedCreator(Class<?> type) {
            for(String name:new String[]{"sPairedCreators","mCreators"})try{
                Object all=Reflect.field(Parcel.class,name).get(null);
                if(!(all instanceof Map))continue;
                synchronized(all){for(Object perLoader:((Map<?,?>)all).values())if(perLoader instanceof Map)((Map<?,?>)perLoader).remove(type.getName());}
            }catch(Throwable ignored){}
        }
        @Override public Location createFromParcel(Parcel source) {
            Location l=original.createFromParcel(source);
            if(l!=null)try{
                LocationSpoof s=spoof;if(s!=null)s.rewrite(l);
                Method m=setMock;
                if(hideMock&&m!=null){
                    if(l.isMock())m.invoke(l,false);
                    Bundle extras=l.getExtras();if(extras!=null&&extras.containsKey("mockLocation"))extras.remove("mockLocation");
                }
            }catch(Throwable e){RuntimeInit.error("location creator",e);}
            return l;
        }
        @Override public Location[] newArray(int size){return original.newArray(size);}
    }
}
