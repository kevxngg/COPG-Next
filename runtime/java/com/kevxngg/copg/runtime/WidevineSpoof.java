package com.kevxngg.copg.runtime;

import android.media.MediaDrm;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Collections;
import java.util.Map;
import java.util.UUID;
import java.util.WeakHashMap;
import org.json.JSONObject;

/**
 * Widevine identity per app (original tags: drm / drm=L1|L2|L3, drmid=<hex>, drmsys=<int>).
 * Needs the hook engine: MediaDrm property getters are native methods, so no proxy can reach them.
 * Only MediaDrm objects this app creates for the Widevine UUID change; the real CDM, its keys,
 * playback and other DRM schemes are untouched. Unset values are derived per device and app.
 */
final class WidevineSpoof {
    static final UUID WIDEVINE=new UUID(0xEDEF8BA979D64ACEL,0xA3C827DCD51D21EDL);
    final String packageName,level,systemId;
    final byte[] deviceId;
    private final Map<Object,Boolean> widevine=Collections.synchronizedMap(new WeakHashMap<>());

    WidevineSpoof(String pkg,JSONObject c) throws Throwable {
        packageName=pkg;
        level=c.optString("level","L1");
        if(!level.matches("L[123]"))throw new IllegalArgumentException("Invalid Widevine level");
        String id=c.optString("id","");
        if(!id.isEmpty()&&(!id.matches("([0-9a-f]{2}){1,64}")))throw new IllegalArgumentException("Invalid Widevine device ID");
        deviceId=id.isEmpty()?null:hex(id);
        String sys=c.optString("system","");
        if(!sys.isEmpty()&&!sys.matches("[0-9]{1,10}"))throw new IllegalArgumentException("Invalid Widevine system ID");
        systemId=sys.isEmpty()?null:String.valueOf(Long.parseLong(sys));
    }

    void install(Reflect.Changes changes) throws Throwable {
        HookEngine.install(MediaDrm.class.getConstructor(UUID.class),new HookEngine.Hook(){
            @Override Object replace(Object[] a) throws Throwable {
                Object result=original(a);
                if(WIDEVINE.equals(a[1]))widevine.put(a[0],Boolean.TRUE);
                return result;
            }
        },changes);
        HookEngine.install(MediaDrm.class.getMethod("getPropertyString",String.class),new HookEngine.Hook(){
            @Override Object replace(Object[] a) throws Throwable {
                if(!widevine.containsKey(a[0]))return original(a);
                if("securityLevel".equals(a[1]))return level;
                if("systemId".equals(a[1]))return systemId!=null?systemId:deriveSystemId((String)original(a));
                return original(a);
            }
        },changes);
        HookEngine.install(MediaDrm.class.getMethod("getPropertyByteArray",String.class),new HookEngine.Hook(){
            @Override Object replace(Object[] a) throws Throwable {
                if(!widevine.containsKey(a[0])||!"deviceUniqueId".equals(a[1]))return original(a);
                return deviceId!=null?deviceId.clone():deriveDeviceId((byte[])original(a));
            }
        },changes);
    }

    private byte[] deriveDeviceId(byte[] real) throws Exception {
        MessageDigest d=MessageDigest.getInstance("SHA-256");
        d.update("copg-widevine-id\0".getBytes(StandardCharsets.UTF_8));
        if(real!=null)d.update(real);
        d.update(packageName.getBytes(StandardCharsets.UTF_8));
        return d.digest();
    }
    private String deriveSystemId(String real) throws Exception {
        MessageDigest d=MessageDigest.getInstance("SHA-256");
        d.update(("copg-widevine-system\0"+real+"\0"+packageName).getBytes(StandardCharsets.UTF_8));
        byte[] h=d.digest();
        long v=((h[0]&0xffL)<<24)|((h[1]&0xffL)<<16)|((h[2]&0xffL)<<8)|(h[3]&0xffL);
        return String.valueOf(v%90000+10000);
    }
    private static byte[] hex(String s){
        byte[] out=new byte[s.length()/2];
        for(int i=0;i<out.length;i++)out[i]=(byte)Integer.parseInt(s.substring(2*i,2*i+2),16);
        return out;
    }
}
