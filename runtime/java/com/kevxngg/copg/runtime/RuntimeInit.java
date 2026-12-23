package com.kevxngg.copg.runtime;

import android.util.Log;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;

/** Loaded only in an exact, opted-in app process, before ActivityThread.main. */
public final class RuntimeInit {
    private static SimSpoof sim;
    private static LocationSpoof location;
    private static RegionSpoof region;
    private static IdentifierSpoof identifier;
    private static GoogleIds google;
    private static DeviceSignals signals;
    private static WidevineSpoof widevine;
    private static AppTweaks tweaks;
    private static AppBootstrap bootstrap;
    private static int requested;
    private static volatile int installed;
    private static boolean finished;
    private static final List<String> groups=new ArrayList<>();
    private static native void setPropertyMask(int mask);
    static void error(String stage,Throwable error){Log.w("COPGEnvironment",stage+": "+error.getClass().getSimpleName()+": "+error.getMessage());}
    public static int prepare(String pkg,String text,int allowed) {
        int mask=0;
        try {
            JSONObject profile=new JSONObject(text);
            bootstrap=new AppBootstrap();
            // Constructors do contract/argument preflight, not framework mutations.
            if((allowed&1)!=0)try{sim=new SimSpoof(profile.getJSONObject("sim"));mask|=1;}catch(Throwable e){error("SIM preflight",e);}
            if((allowed&2)!=0)try{location=new LocationSpoof(pkg,profile.getJSONObject("location"));mask|=2;}catch(Throwable e){error("location preflight",e);}
            if((allowed&4)!=0)try{region=new RegionSpoof(pkg,profile.getJSONObject("region"));mask|=4;}catch(Throwable e){error("region preflight",e);}
            if((allowed&8)!=0){
                JSONObject ids=profile.optJSONObject("identifier");
                // Settings-backed keys and Google identifiers are independent; either enables the group.
                if(ids!=null&&(ids.has("android_id")||ids.optBoolean("hide_developer")||ids.optBoolean("hide_mock")))
                    try{identifier=new IdentifierSpoof(ids);mask|=8;}catch(Throwable e){error("identifier preflight",e);}
                if(ids!=null&&(ids.has("gsf")||ids.has("gaid")||ids.optBoolean("hide_mock")))
                    try{google=new GoogleIds(pkg,ids);mask|=8;}catch(Throwable e){error("google preflight",e);}
                if(ids!=null&&(ids.has("cell")||ids.optBoolean("play_source")))
                    try{signals=new DeviceSignals(pkg,ids);mask|=8;}catch(Throwable e){error("signals preflight",e);}
                // Engine features: native attaches HookEngine between prepare and install.
                if(ids!=null&&ids.has("drm"))
                    try{widevine=new WidevineSpoof(pkg,ids.getJSONObject("drm"));mask|=8;}catch(Throwable e){error("widevine preflight",e);}
                if(ids!=null&&ids.has("tweaks"))
                    try{AppTweaks t=new AppTweaks(ids.getJSONObject("tweaks"));if(!t.empty()){tweaks=t;mask|=8;}}catch(Throwable e){error("tweaks preflight",e);}
            }
        }catch(Throwable e){error("runtime profile",e);return 0;}
        return mask;
    }
    interface Installer {void run(Reflect.Changes changes) throws Throwable;}
    static boolean group(String name,Installer installer) {
        Reflect.Changes changes=new Reflect.Changes();
        try{installer.run(changes);Log.i("COPGEnvironment",name+" installed");synchronized(groups){groups.add(name);}return true;}
        catch(Throwable e){changes.rollback();error(name+" install",e);return false;}
    }
    public static int install(int ready) {
        requested=ready;
        if(ready==0||bootstrap==null)return 0;
        return group("bootstrap",bootstrap::install)?ready:0;
    }
    /** After bindApplication ran: settings it rewrites (the HTTP proxy properties) go back on. */
    static void afterBind(){
        AppTweaks t=tweaks;if(t!=null)try{t.applyProxy();}catch(Throwable e){error("tweaks proxy",e);}
        try{SystemResets.watch(LocationSpoof.application(),t,activeRegion());}catch(Throwable e){error("reset watch",e);}
    }
    static void finishInstall() {
        if(finished)return;finished=true;
        int mask=0;
        if((requested&1)!=0&&sim!=null){setPropertyMask(mask|1);if(group("SIM",sim::install))mask|=1;else setPropertyMask(mask);}
        if((requested&2)!=0&&location!=null){setPropertyMask(mask|2);if(group("location",location::install))mask|=2;else setPropertyMask(mask);}
        if((requested&4)!=0&&region!=null){setPropertyMask(mask|4);if(group("region",region::install))mask|=4;else setPropertyMask(mask);}
        if((requested&8)!=0){
            if(identifier!=null&&!group("identifier",identifier::install))identifier=null;
            if(google!=null&&!group("google",google::install))google=null;
            if(signals!=null&&!group("signals",signals::install))signals=null;
            if(widevine!=null&&!group("widevine",widevine::install))widevine=null;
            if(tweaks!=null){
                // One group per tweak: a failing hook rolls back only its own tweak.
                boolean any=false;
                for(Map.Entry<String,Installer> e:tweaks.installers().entrySet())any|=group("tweak."+e.getKey(),e.getValue());
                if(!any)tweaks=null;
            }
            if(identifier!=null||google!=null||signals!=null||widevine!=null||tweaks!=null)mask|=8;
        }
        installed=mask;setPropertyMask(mask);
        String names;synchronized(groups){names=String.join(",",groups);}
        Log.i("COPGEnvironment","status mask="+mask+" groups="+names);
    }
    static RegionSpoof activeRegion(){return (installed&4)!=0?region:null;}
    static IdentifierSpoof activeIdentifier(){return (installed&8)!=0?identifier:null;}
    static GoogleIds activeGoogle(){return (installed&8)!=0?google:null;}
    private RuntimeInit(){}
}
