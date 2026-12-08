package com.kevxngg.copg.runtime;

import android.bluetooth.BluetoothAdapter;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiInfo;
import android.telephony.TelephonyManager;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.SurfaceView;
import android.view.Window;
import java.net.NetworkInterface;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import org.json.JSONObject;

/**
 * Per-app device tweaks from the original's feature list, applied with the hook engine inside the
 * chosen app only. Every value is validated here (fail closed); an absent key leaves that API real.
 *   refresh  reported display refresh rate (Hz)       dpi      reported display density
 *   imei/imsi/iccid  telephony identifiers             wifi_mac/bt_mac  hardware addresses
 *   hide_vpn  VPN transport and tun/ppp interfaces hidden    proxy  host:port for this app
 *   allow_screenshots  FLAG_SECURE / SurfaceView.setSecure ignored
 */
final class AppTweaks {
    private static final int FLAG_SECURE=0x2000, TRANSPORT_VPN=4, NOT_VPN=15;
    final float refresh; final int dpi;
    final String imei, imsi, iccid, wifiMac, btMac, proxyHost; final int proxyPort;
    final boolean hideVpn, allowScreenshots;

    AppTweaks(JSONObject c) {
        refresh=(float)c.optDouble("refresh",0);
        if(refresh!=0&&(refresh<24||refresh>240))throw new IllegalArgumentException("Invalid refresh rate");
        dpi=c.optInt("dpi",0);
        if(dpi!=0&&(dpi<120||dpi>800))throw new IllegalArgumentException("Invalid DPI");
        imei=digits(c,"imei",14,17); imsi=digits(c,"imsi",6,15); iccid=digits(c,"iccid",18,22);
        wifiMac=mac(c,"wifi_mac"); btMac=mac(c,"bt_mac");
        hideVpn=c.optBoolean("hide_vpn"); allowScreenshots=c.optBoolean("allow_screenshots");
        String proxy=c.optString("proxy","");
        if(proxy.isEmpty()){proxyHost=null;proxyPort=0;}
        else{
            int colon=proxy.lastIndexOf(':');
            if(colon<1||!proxy.substring(0,colon).matches("[A-Za-z0-9.-]{1,253}"))throw new IllegalArgumentException("Invalid proxy host");
            proxyHost=proxy.substring(0,colon);proxyPort=Integer.parseInt(proxy.substring(colon+1));
            if(proxyPort<1||proxyPort>65535)throw new IllegalArgumentException("Invalid proxy port");
        }
    }

    boolean empty(){return refresh==0&&dpi==0&&imei==null&&imsi==null&&iccid==null&&wifiMac==null&&btMac==null&&!hideVpn&&!allowScreenshots&&proxyHost==null;}

    void install(Reflect.Changes changes) throws Throwable {
        if(refresh!=0){
            HookEngine.install(Display.class.getMethod("getRefreshRate"),constant(refresh),changes);
            HookEngine.install(Display.Mode.class.getMethod("getRefreshRate"),constant(refresh),changes);
        }
        if(dpi!=0){
            HookEngine.Hook metrics=new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                Object r=original(a);
                if(a.length>1&&a[1] instanceof DisplayMetrics){DisplayMetrics m=(DisplayMetrics)a[1];m.densityDpi=dpi;m.density=dpi/160f;m.scaledDensity=m.density;m.xdpi=dpi;m.ydpi=dpi;}
                return r;}};
            HookEngine.install(Display.class.getMethod("getMetrics",DisplayMetrics.class),metrics,changes);
            HookEngine.install(Display.class.getMethod("getRealMetrics",DisplayMetrics.class),metrics,changes);
        }
        if(imei!=null){
            for(String name:new String[]{"getImei","getDeviceId"}){
                HookEngine.install(TelephonyManager.class.getMethod(name),constant(imei),changes);
                HookEngine.install(TelephonyManager.class.getMethod(name,int.class),constant(imei),changes);
            }
        }
        if(imsi!=null)HookEngine.install(TelephonyManager.class.getMethod("getSubscriberId"),constant(imsi),changes);
        if(iccid!=null)HookEngine.install(TelephonyManager.class.getMethod("getSimSerialNumber"),constant(iccid),changes);
        if(wifiMac!=null){
            HookEngine.install(WifiInfo.class.getMethod("getMacAddress"),constant(wifiMac),changes);
            HookEngine.install(NetworkInterface.class.getMethod("getHardwareAddress"),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                Object r=original(a);
                String n=((NetworkInterface)a[0]).getName();
                return n!=null&&n.startsWith("wlan")?macBytes(wifiMac):r;}},changes);
        }
        if(btMac!=null)HookEngine.install(BluetoothAdapter.class.getMethod("getAddress"),constant(btMac),changes);
        if(hideVpn){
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
        }
        if(allowScreenshots){
            HookEngine.install(Window.class.getMethod("setFlags",int.class,int.class),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                a[1]=(Integer)a[1]&~FLAG_SECURE;a[2]=(Integer)a[2]&~FLAG_SECURE;return original(a);}},changes);
            HookEngine.install(SurfaceView.class.getMethod("setSecure",boolean.class),new HookEngine.Hook(){@Override Object replace(Object[] a) throws Throwable{
                a[1]=Boolean.FALSE;return original(a);}},changes);
        }
        if(proxyHost!=null){
            applyProxy();
            changes.add(()->{for(String scheme:new String[]{"http","https"}){System.clearProperty(scheme+".proxyHost");System.clearProperty(scheme+".proxyPort");}});
        }
    }

    /** Plain Java system properties: HttpURLConnection and OkHttp's default ProxySelector read them.
     *  handleBindApplication rewrites them from the system proxy, so RuntimeInit applies them again after it. */
    void applyProxy(){
        if(proxyHost==null)return;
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
