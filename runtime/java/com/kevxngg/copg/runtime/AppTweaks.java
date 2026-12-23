package com.kevxngg.copg.runtime;

import android.app.ActivityManager;
import android.app.GameManager;
import android.bluetooth.BluetoothAdapter;
import android.content.Intent;
import android.content.res.Configuration;
import android.os.BatteryManager;
import android.os.Parcel;
import android.os.Parcelable;
import android.os.PowerManager;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiInfo;
import android.telephony.TelephonyManager;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.SurfaceView;
import android.view.Window;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.net.NetworkInterface;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.concurrent.Executor;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;

/**
 * Per-app device tweaks from the original's feature list, applied with the hook engine inside the
 * chosen app only. Every value is validated here (fail closed); an absent key leaves that API real.
 *   refresh  reported display refresh rate (Hz)       dpi      reported display density
 *   imei/imsi/iccid  telephony identifiers             wifi_mac/bt_mac  hardware addresses
 *   hide_vpn  VPN transport and tun/ppp interfaces hidden    proxy  host:port for this app
 *   allow_screenshots  FLAG_SECURE / SurfaceView.setSecure ignored
 *   ram  reported RAM (GiB)   thermal_off  no thermal throttling signals   game_mode  performance game mode
 *   hdr  HDR10/HLG + wide colour gamut display
 */
final class AppTweaks {
    private static final int FLAG_SECURE=0x2000, TRANSPORT_VPN=4, NOT_VPN=15;
    final float refresh; final int dpi;
    final String imei, imsi, iccid, wifiMac, btMac, proxyHost; final int proxyPort;
    final boolean hideVpn, allowScreenshots, thermalOff, gameMode, hdr;
    final int ram;
    private static final int GAME_MODE_PERFORMANCE=2, HDR_TYPE_HDR10=2, HDR_TYPE_HLG=3, MAX_BATTERY_TEMP=350;
    private final Map<Object,Object> thermalListeners=new HashMap<>();
    private volatile boolean proxyActive;
    static final String REDACTED_MAC="02:00:00:00:00:00";

    AppTweaks(JSONObject c) {
        refresh=(float)c.optDouble("refresh",0);
        if(refresh!=0&&(refresh<24||refresh>240))throw new IllegalArgumentException("Invalid refresh rate");
        dpi=c.optInt("dpi",0);
        if(dpi!=0&&(dpi<120||dpi>800))throw new IllegalArgumentException("Invalid DPI");
        imei=digits(c,"imei",14,17); imsi=digits(c,"imsi",6,15); iccid=digits(c,"iccid",18,22);
        wifiMac=mac(c,"wifi_mac"); btMac=mac(c,"bt_mac");
        hideVpn=c.optBoolean("hide_vpn"); allowScreenshots=c.optBoolean("allow_screenshots");
        ram=c.optInt("ram",0);
        if(ram!=0&&(ram<1||ram>32))throw new IllegalArgumentException("Invalid RAM size");
        thermalOff=c.optBoolean("thermal_off"); gameMode=c.optBoolean("game_mode"); hdr=c.optBoolean("hdr");
        String proxy=c.optString("proxy","");
        if(proxy.isEmpty()){proxyHost=null;proxyPort=0;}
        else{
            int colon=proxy.lastIndexOf(':');
            if(colon<1||!proxy.substring(0,colon).matches("[A-Za-z0-9.-]{1,253}"))throw new IllegalArgumentException("Invalid proxy host");
            proxyHost=proxy.substring(0,colon);proxyPort=Integer.parseInt(proxy.substring(colon+1));
            if(proxyPort<1||proxyPort>65535)throw new IllegalArgumentException("Invalid proxy port");
        }
    }

    boolean empty(){return refresh==0&&dpi==0&&imei==null&&imsi==null&&iccid==null&&wifiMac==null&&btMac==null&&!hideVpn&&!allowScreenshots&&proxyHost==null&&ram==0&&!thermalOff&&!gameMode&&!hdr;}

    /** One installer per enabled tweak, in a stable order. RuntimeInit runs each as its own group
     *  ("tweak.<name>"), so a hook that fails (e.g. WifiInfo in the Wi-Fi APEX) rolls back only that tweak. */
    Map<String,RuntimeInit.Installer> installers() {
        Map<String,RuntimeInit.Installer> out=new LinkedHashMap<>();
        if(refresh!=0)out.put("refresh",changes->{
            // Display.getRefreshRate is a synchronized block (not inlinable). Mode.getRefreshRate's boot callers are
            // DisplayInfo/Choreographer frame pacing, deliberately left compiled so the real vsync timing is kept.
            HookEngine.install(Display.class.getMethod("getRefreshRate"),constant(refresh),changes);
            Constructor<Display.Mode> mode=null;
            try{mode=Display.Mode.class.getDeclaredConstructor(int.class,int.class,int.class,float.class);mode.setAccessible(true);}
            catch(Throwable e){RuntimeInit.error("tweak.refresh mode constructor",e);}
            if(mode==null){HookEngine.install(Display.Mode.class.getMethod("getRefreshRate"),constant(refresh),changes);return;}
            // Modes enumerate consistently: the current/default mode carries the spoofed rate at the real
            // resolution, and the supported list contains it, while the other real modes keep their own rates.
            Constructor<Display.Mode> ctor=mode;
            // Each hook calls the others' backups (real values), never the hooked methods: no recursion.
            HookEngine.Hook[] h=new HookEngine.Hook[3];
            h[0]=new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                Display.Mode[] real=(Display.Mode[])original(a);
                if(real==null)return null;
                Display.Mode base;
                try{base=(Display.Mode)h[1].original(a);}catch(Throwable e){return real;}
                if(base==null)return real;
                Display.Mode spoof=spoofMode(ctor,base,real);
                for(Display.Mode m:real)if(m.equals(spoof))return real;
                Display.Mode[] out=Arrays.copyOf(real,real.length+1);out[real.length]=spoof;return out;}};
            for(int i=1;i<3;i++)h[i]=new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                Display.Mode real=(Display.Mode)original(a);
                if(real==null)return null;
                Display.Mode[] all;
                try{all=(Display.Mode[])h[0].original(a);}catch(Throwable e){return real;}
                return spoofMode(ctor,real,all);}};
            HookEngine.install(Display.class.getMethod("getSupportedModes"),h[0],changes);
            HookEngine.install(Display.class.getMethod("getMode"),h[1],changes);
            Method defaultMode=null;try{defaultMode=Display.class.getMethod("getDefaultMode");}catch(NoSuchMethodException ignored){}
            if(defaultMode!=null)HookEngine.install(defaultMode,h[2],changes);
        });
        if(dpi!=0)out.put("dpi",changes->{
            HookEngine.Hook metrics=new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                Object r=original(a);
                if(a.length>1&&a[1] instanceof DisplayMetrics){DisplayMetrics m=(DisplayMetrics)a[1];m.densityDpi=dpi;m.density=dpi/160f;m.scaledDensity=m.density;m.xdpi=dpi;m.ydpi=dpi;}
                return r;}};
            HookEngine.install(Display.class.getMethod("getMetrics",DisplayMetrics.class),metrics,changes);
            HookEngine.install(Display.class.getMethod("getRealMetrics",DisplayMetrics.class),metrics,changes);
        });
        if(imei!=null)out.put("imei",changes->{
            for(String name:new String[]{"getImei","getDeviceId"}){
                HookEngine.install(TelephonyManager.class.getMethod(name),constant(imei),changes);
                HookEngine.install(TelephonyManager.class.getMethod(name,int.class),constant(imei),changes);
            }
        });
        if(imsi!=null)out.put("imsi",changes->HookEngine.install(TelephonyManager.class.getMethod("getSubscriberId"),constant(imsi),changes));
        if(iccid!=null)out.put("iccid",changes->HookEngine.install(TelephonyManager.class.getMethod("getSimSerialNumber"),constant(iccid),changes));
        if(wifiMac!=null)out.put("wifi_mac",changes->{
            // Mirror the platform: since API 23 WifiInfo hands apps without LOCAL_MAC_ADDRESS the redacted
            // 02:00:00:00:00:00, and since API 30 NetworkInterface.getHardwareAddress returns null for apps (netlink
            // RTM_GETLINK is denied by SELinux; older targetSdk only sees the randomized MAC). A real-looking MAC
            // where the platform gives none is itself an anomaly, so the spoof replaces only a real address the
            // platform actually exposed (privileged/LOCAL_MAC_ADDRESS apps, legacy targets, leaky ROMs).
            HookEngine.install(WifiInfo.class.getMethod("getMacAddress"),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                Object r=original(a);
                return r instanceof String&&!REDACTED_MAC.equalsIgnoreCase((String)r)&&((String)r).matches("([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}")?wifiMac:r;}},changes);
            HookEngine.install(NetworkInterface.class.getMethod("getHardwareAddress"),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                Object r=original(a);
                if(!(r instanceof byte[])||((byte[])r).length!=6)return r;
                String n=((NetworkInterface)a[0]).getName();
                return n!=null&&n.startsWith("wlan")?macBytes(wifiMac):r;}},changes);
        });
        if(btMac!=null)out.put("bt_mac",changes->HookEngine.install(BluetoothAdapter.class.getMethod("getAddress"),constant(btMac),changes));
        if(proxyHost!=null)out.put("proxy",changes->{
            applyProxy0();
            changes.add(()->{proxyActive=false;for(String scheme:new String[]{"http","https"}){System.clearProperty(scheme+".proxyHost");System.clearProperty(scheme+".proxyPort");}});
            proxyActive=true;
            // A system proxy change or bindProcessToNetwork rewrites the properties: re-apply right after it.
            // Without the hook RuntimeInit.afterBind falls back to a PROXY_CHANGE receiver.
            try{SystemResets.hookProxy(this,changes);}catch(Throwable e){RuntimeInit.error("tweak.proxy reset hook",e);}
        });
        if(hideVpn)out.put("hide_vpn",changes->{
            HookEngine.install(NetworkCapabilities.class.getMethod("hasTransport",int.class),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                return (Integer)a[1]==TRANSPORT_VPN?Boolean.FALSE:original(a);}},changes);
            HookEngine.install(NetworkCapabilities.class.getMethod("hasCapability",int.class),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                return (Integer)a[1]==NOT_VPN?Boolean.TRUE:original(a);}},changes);
            HookEngine.install(NetworkInterface.class.getMethod("getNetworkInterfaces"),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                @SuppressWarnings("unchecked") Enumeration<NetworkInterface> all=(Enumeration<NetworkInterface>)original(a);
                if(all==null)return null;
                List<NetworkInterface> keep=new ArrayList<>();
                for(NetworkInterface i:Collections.list(all)){String n=i.getName();if(n==null||!(n.startsWith("tun")||n.startsWith("ppp")||n.startsWith("ipsec")))keep.add(i);}
                return Collections.enumeration(keep);}},changes);
            // Tiny bit-test getters: framework helpers that test VPN-ness may have them inlined.
            HookEngine.deoptimize("android.net.NetworkCapabilities","satisfiedByTransportTypes","satisfiedByNetCapabilities","satisfiedByNetworkCapabilities");
        });
        if(allowScreenshots)out.put("allow_screenshots",changes->{
            HookEngine.install(Window.class.getMethod("setFlags",int.class,int.class),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                a[1]=(Integer)a[1]&~FLAG_SECURE;a[2]=(Integer)a[2]&~FLAG_SECURE;return original(a);}},changes);
            HookEngine.install(SurfaceView.class.getMethod("setSecure",boolean.class),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                a[1]=Boolean.FALSE;return original(a);}},changes);
            // getWindow().addFlags(FLAG_SECURE) is the usual entry: addFlags/clearFlags are one-line setFlags wrappers.
            HookEngine.deoptimize("android.view.Window","addFlags","clearFlags");
        });
        if(ram!=0)out.put("ram",changes->{
            // Same as ramTotalKb() in cpu_namespace.hpp: a real phone never shows the full amount.
            long total=(long)ram*1024*1024*94/100*1024;
            HookEngine.install(ActivityManager.class.getMethod("getMemoryInfo",ActivityManager.MemoryInfo.class),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                Object r=original(a);
                ActivityManager.MemoryInfo m=(ActivityManager.MemoryInfo)a[1];
                if(m!=null&&m.totalMem>0){
                    double k=(double)total/m.totalMem;
                    m.availMem=Math.min(total,(long)(m.availMem*k));m.threshold=(long)(m.threshold*k);m.totalMem=total;
                    try{Field f=ActivityManager.MemoryInfo.class.getField("advertisedMem");if(f.getLong(m)>0)f.setLong(m,ram*1000000000L);}catch(NoSuchFieldException ignored){}
                }
                return r;}},changes);
            // dalvik.vm.heapgrowthlimit / heapsize as typically shipped for that RAM tier.
            int memoryClass=ram<=1?128:ram<=2?192:ram<=8?256:384, large=ram<=1?256:512;
            HookEngine.install(ActivityManager.class.getMethod("getMemoryClass"),constant(memoryClass),changes);
            HookEngine.install(ActivityManager.class.getMethod("getLargeMemoryClass"),constant(large),changes);
            if(ram>=4)HookEngine.install(ActivityManager.class.getMethod("isLowRamDevice"),constant(Boolean.FALSE),changes);
        });
        if(thermalOff)out.put("thermal",changes->{
            HookEngine.install(PowerManager.class.getMethod("getCurrentThermalStatus"),constant(PowerManager.THERMAL_STATUS_NONE),changes);
            HookEngine.install(PowerManager.class.getMethod("getThermalHeadroom",int.class),constant(0.3f),changes);
            // Listeners only ever hear NONE; the platform keys registrations by listener, so remove maps back.
            HookEngine.install(PowerManager.class.getMethod("addThermalStatusListener",Executor.class,PowerManager.OnThermalStatusChangedListener.class),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                PowerManager.OnThermalStatusChangedListener app=(PowerManager.OnThermalStatusChangedListener)a[2];
                if(app!=null)synchronized(thermalListeners){
                    Object w=thermalListeners.get(app);
                    if(w==null){w=(PowerManager.OnThermalStatusChangedListener)status->app.onThermalStatusChanged(PowerManager.THERMAL_STATUS_NONE);thermalListeners.put(app,w);}
                    a[2]=w;
                }
                try{return original(a);}catch(Throwable e){synchronized(thermalListeners){if(app!=null)thermalListeners.remove(app);}throw e;}}},changes);
            HookEngine.install(PowerManager.class.getMethod("removeThermalStatusListener",PowerManager.OnThermalStatusChangedListener.class),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                synchronized(thermalListeners){Object w=thermalListeners.remove(a[1]);if(w!=null)a[1]=w;}
                return original(a);}},changes);
            HookEngine.deoptimize("android.os.PowerManager","addThermalStatusListener");
            // Battery temperature: every Intent this app unparcels (sticky registerReceiver result and receiver
            // delivery) passes Intent.CREATOR; only ACTION_BATTERY_CHANGED is touched.
            try{
                Field creator=Reflect.field(Intent.class,"CREATOR");
                @SuppressWarnings("unchecked") Parcelable.Creator<Intent> original=(Parcelable.Creator<Intent>)creator.get(null);
                if(!(original instanceof BatteryIntents)){
                    BatteryIntents replacement=new BatteryIntents(original);
                    changes.field(creator,null,replacement);
                    if(creator.get(null)!=replacement)throw new IllegalStateException("Intent creator is read-only");
                    LocationSpoof.Creator.forgetCachedCreator(Intent.class);
                }
            }catch(Throwable e){RuntimeInit.error("tweak.thermal battery temperature",e);}
        });
        if(gameMode)out.put("game_mode",changes->HookEngine.install(GameManager.class.getMethod("getGameMode"),constant(GAME_MODE_PERFORMANCE),changes));
        if(hdr)out.put("hdr",changes->{
            Constructor<Display.HdrCapabilities> caps=Display.HdrCapabilities.class.getDeclaredConstructor(int[].class,float.class,float.class,float.class);
            caps.setAccessible(true);
            HookEngine.install(Display.class.getMethod("isHdr"),constant(Boolean.TRUE),changes);
            HookEngine.install(Display.class.getMethod("isWideColorGamut"),constant(Boolean.TRUE),changes);
            HookEngine.install(Display.class.getMethod("getHdrCapabilities"),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                // Real luminance when the panel reports it, else a typical 1000-nit OLED.
                Display.HdrCapabilities real=(Display.HdrCapabilities)original(a);
                float max=real!=null&&real.getDesiredMaxLuminance()>0?real.getDesiredMaxLuminance():1000f;
                float avg=real!=null&&real.getDesiredMaxAverageLuminance()>0?real.getDesiredMaxAverageLuminance():500f;
                float min=real!=null&&real.getDesiredMinLuminance()>0?real.getDesiredMinLuminance():0.0005f;
                return caps.newInstance(new int[]{HDR_TYPE_HDR10,HDR_TYPE_HLG},max,avg,min);}},changes);
            HookEngine.install(Configuration.class.getMethod("isScreenHdr"),constant(Boolean.TRUE),changes);
            HookEngine.install(Configuration.class.getMethod("isScreenWideColorGamut"),constant(Boolean.TRUE),changes);
        });
        return out;
    }

    /** The real mode at the spoofed rate if the panel has one, else a mode with a fresh ID at the real resolution. */
    private Display.Mode spoofMode(Constructor<Display.Mode> ctor,Display.Mode base,Display.Mode[] all) throws Exception {
        int id=0;
        if(all!=null)for(Display.Mode m:all){
            if(m.getPhysicalWidth()==base.getPhysicalWidth()&&m.getPhysicalHeight()==base.getPhysicalHeight()&&Math.abs(m.getRefreshRate()-refresh)<0.5f)return m;
            id=Math.max(id,m.getModeId());
        }
        return ctor.newInstance(Math.max(id,base.getModeId())+1,base.getPhysicalWidth(),base.getPhysicalHeight(),refresh);
    }

    /** Caps the battery temperature extra of ACTION_BATTERY_CHANGED at 35.0 °C (thermal_off). */
    static final class BatteryIntents implements Parcelable.Creator<Intent> {
        final Parcelable.Creator<Intent> original;
        BatteryIntents(Parcelable.Creator<Intent> original){this.original=original;}
        @Override public Intent createFromParcel(Parcel source) {
            Intent i=original.createFromParcel(source);
            try{if(i!=null&&Intent.ACTION_BATTERY_CHANGED.equals(i.getAction())&&i.getIntExtra(BatteryManager.EXTRA_TEMPERATURE,Integer.MIN_VALUE)>MAX_BATTERY_TEMP)
                i.putExtra(BatteryManager.EXTRA_TEMPERATURE,MAX_BATTERY_TEMP);}catch(Throwable e){RuntimeInit.error("battery intent",e);}
            return i;
        }
        @Override public Intent[] newArray(int size){return original.newArray(size);}
    }

    /** Plain Java system properties: HttpURLConnection and OkHttp's default ProxySelector read them.
     *  handleBindApplication and every system proxy reset rewrite them, so they are applied again after those. */
    void applyProxy(){if(proxyActive)applyProxy0();}
    boolean proxyActive(){return proxyActive;}
    private void applyProxy0(){
        String port=String.valueOf(proxyPort);
        for(String scheme:new String[]{"http","https"}){System.setProperty(scheme+".proxyHost",proxyHost);System.setProperty(scheme+".proxyPort",port);}
    }

    private static HookEngine.Hook constant(Object value){return new HookEngine.Hook(){@Override Object replace(Object[] a){return value;}};}
    private static String digits(JSONObject c,String key,int min,int max){
        String v=c.optString(key,"");
        if(v.isEmpty())return null;
        if(!v.matches("[0-9]{"+min+","+max+"}"))throw new IllegalArgumentException("Invalid "+key);
        return v;
    }
    private static String mac(JSONObject c,String key){
        String v=c.optString(key,"").toUpperCase(java.util.Locale.ROOT);
        if(v.isEmpty())return null;
        if(!v.matches("([0-9A-F]{2}:){5}[0-9A-F]{2}"))throw new IllegalArgumentException("Invalid "+key);
        return v;
    }
    private static byte[] macBytes(String mac){String[] p=mac.split(":");byte[] b=new byte[6];for(int i=0;i<6;i++)b[i]=(byte)Integer.parseInt(p[i],16);return b;}
}
