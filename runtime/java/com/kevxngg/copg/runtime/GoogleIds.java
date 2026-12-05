package com.kevxngg.copg.runtime;

import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ProviderInfo;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.location.Location;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.IBinder;
import android.os.IInterface;
import android.os.Parcel;
import android.os.Parcelable;
import android.os.RemoteException;
import java.lang.reflect.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Map;
import java.util.WeakHashMap;
import org.json.JSONObject;

/**
 * App-local Google identifiers and mock-location hiding without an ART hook engine.
 * GSF ID: the gservices provider's android_id row. GAID: the adid service binder handed to
 * the app through IServiceConnection. Mock: the process-wide Location.CREATOR.
 * Derived values hash the real value with the package, so they are stable per device and app.
 * Independent implementation of the public adid wire contract (getId is transaction 1).
 */
final class GoogleIds {
    static final String GSERVICES="com.google.android.gsf.gservices",GSF_KEY="android_id";
    static final String ADID_ACTION="com.google.android.gms.ads.identifier.service.START";
    static final String ADID_DESCRIPTOR="com.google.android.gms.ads.identifier.internal.IAdvertisingIdService";
    static final String CONNECTION="android.app.IServiceConnection";
    static final String ZERO_GAID="00000000-0000-0000-0000-000000000000";
    final String packageName,gsfLiteral,gaidLiteral;
    final boolean gsf,gaid,hideMock;
    final Class<?> providerInterface,connectionInterface;
    final Field holderInfo,holderProvider;
    final Method query;
    final Map<IBinder,Object> relays=new WeakHashMap<>();

    GoogleIds(String pkg,JSONObject c) throws Throwable {
        packageName=pkg;
        gsf=c.has("gsf");gsfLiteral=gsf?c.getString("gsf"):"";
        gaid=c.has("gaid");gaidLiteral=gaid?c.getString("gaid"):"";
        hideMock=c.optBoolean("hide_mock",false);
        if(!gsf&&!gaid&&!hideMock)throw new IllegalArgumentException("Empty Google identifier profile");
        if(!gsfLiteral.isEmpty()&&!validGsf(gsfLiteral))throw new IllegalArgumentException("Invalid GSF ID");
        if(!gaidLiteral.isEmpty()&&!validGaid(gaidLiteral))throw new IllegalArgumentException("Invalid advertising ID");
        providerInterface=Reflect.type("android.content.IContentProvider");
        connectionInterface=Reflect.type(CONNECTION);
        Class<?> holder=Reflect.type("android.app.ContentProviderHolder");
        holderInfo=Reflect.field(holder,"info");holderProvider=Reflect.field(holder,"provider");
        Method found=null;
        for(Method m:providerInterface.getMethods())if(m.getName().equals("query")&&m.getReturnType()==Cursor.class&&index(m.getParameterTypes(),Uri.class)>=0)found=m;
        if(gsf&&found==null)throw new IllegalStateException("Unsupported provider query contract");
        query=found;
        if(gaid){
            Method connected=null;
            for(Method m:connectionInterface.getMethods())if(m.getName().equals("connected"))connected=m;
            Class<?>[] p=connected==null?null:connected.getParameterTypes();
            if(p==null||p.length<2||p[0]!=ComponentName.class||p[1]!=IBinder.class)throw new IllegalStateException("Unsupported service connection contract");
        }
    }

    static boolean validGsf(String v){if(!v.matches("[1-9][0-9]{0,18}"))return false;try{Long.parseLong(v);return true;}catch(NumberFormatException e){return false;}}
    static boolean validGaid(String v){return v.matches("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");}
    static int index(Class<?>[] types,Class<?> type){for(int i=0;i<types.length;i++)if(types[i]==type)return i;return -1;}
    static byte[] digest(String text) {
        try{return MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));}
        catch(Exception e){throw new IllegalStateException(e);}
    }
    /** Positive decimal 64-bit ID derived from the real GSF ID and this package. */
    static String deriveGsf(String real,String pkg) {
        byte[] h=digest("copg-gsf:"+real+":"+pkg);long v=0;for(int i=0;i<8;i++)v=(v<<8)|(h[i]&0xff);
        v&=Long.MAX_VALUE;return Long.toString(v==0?1:v);
    }
    /** RFC 4122 v4-shaped UUID derived from the real GAID and this package. */
    static String deriveGaid(String real,String pkg) {
        byte[] h=digest("copg-gaid:"+real+":"+pkg);h[6]=(byte)((h[6]&0x0f)|0x40);h[8]=(byte)((h[8]&0x3f)|0x80);
        StringBuilder b=new StringBuilder();
        for(int i=0;i<16;i++){if(i==4||i==6||i==8||i==10)b.append('-');b.append(String.format("%02x",h[i]&0xff));}
        return b.toString();
    }
    String gsfFor(String real){return gsfLiteral.isEmpty()?deriveGsf(real,packageName):gsfLiteral;}
    String gaidFor(String real) {
        if(!gaidLiteral.isEmpty())return gaidLiteral.toLowerCase();
        // An opted-out device reports zeros; a derived ID must not re-enable tracking.
        if(real==null||ZERO_GAID.equals(real))return real;
        return deriveGaid(real,packageName);
    }

    // ---- Mock location ----
    void install(Reflect.Changes changes) throws Throwable {
        if(!hideMock)return;
        Field creator=Reflect.field(Location.class,"CREATOR");
        @SuppressWarnings("unchecked") Parcelable.Creator<Location> original=(Parcelable.Creator<Location>)creator.get(null);
        if(original instanceof MockClearing)return;
        Method setMock=Location.class.getMethod("setMock",boolean.class);
        MockClearing replacement=new MockClearing(original,setMock);
        changes.field(creator,null,replacement);
        if(creator.get(null)!=replacement)throw new IllegalStateException("Location creator is read-only");
    }
    static final class MockClearing implements Parcelable.Creator<Location> {
        final Parcelable.Creator<Location> original;final Method setMock;
        MockClearing(Parcelable.Creator<Location> original,Method setMock){this.original=original;this.setMock=setMock;}
        @Override public Location createFromParcel(Parcel source) {
            Location l=original.createFromParcel(source);
            if(l!=null)try{
                if(l.isMock())setMock.invoke(l,false);
                Bundle extras=l.getExtras();if(extras!=null&&extras.containsKey("mockLocation"))extras.remove("mockLocation");
            }catch(Throwable e){RuntimeInit.error("mock clear",e);}
            return l;
        }
        @Override public Location[] newArray(int size){return original.newArray(size);}
    }

    // ---- GSF ID ----
    void wrapHolder(Object holder,Reflect.Changes changes) throws Throwable {
        if(!gsf||holder==null)return;
        Object info=holderInfo.get(holder);
        if(!(info instanceof ProviderInfo)||!GSERVICES.equals(((ProviderInfo)info).authority))return;
        Object original=holderProvider.get(holder);
        if(original==null||!providerInterface.isInstance(original))return;
        if(Proxy.isProxyClass(original.getClass())&&Proxy.getInvocationHandler(original) instanceof Gservices)return;
        changes.field(holderProvider,holder,Proxy.newProxyInstance(GoogleIds.class.getClassLoader(),new Class<?>[]{providerInterface},new Gservices(original)));
    }
    final class Gservices implements InvocationHandler {
        final Object original;
        Gservices(Object original){this.original=original;}
        @Override public Object invoke(Object self,Method m,Object[] args) throws Throwable {
            Object[] a=args==null?new Object[0]:args;
            if(m.getDeclaringClass()==Object.class){
                if(m.getName().equals("equals"))return self==a[0];
                if(m.getName().equals("hashCode"))return System.identityHashCode(self);
                if(m.getName().equals("toString"))return "COPG local gservices provider";
            }
            Object real=Reflect.invoke(m,original,a);
            if(!m.equals(query)||!(real instanceof Cursor))return real;
            return rewrite((Cursor)real);
        }
    }
    /** Copies the (key,value) rows and replaces only a present android_id value. */
    Cursor rewrite(Cursor real) {
        String[] columns=real.getColumnNames();
        if(columns.length<2)return real;
        boolean found=false;
        try{
            for(real.moveToPosition(-1);real.moveToNext();)if(GSF_KEY.equals(real.getString(0))&&!real.isNull(1)){found=true;break;}
            if(!found){real.moveToPosition(-1);return real;}
            MatrixCursor out=new MatrixCursor(columns,real.getCount());
            for(real.moveToPosition(-1);real.moveToNext();){
                Object[] row=new Object[columns.length];
                for(int i=0;i<columns.length;i++)row[i]=real.isNull(i)?null:real.getString(i);
                if(GSF_KEY.equals(row[0])&&row[1]!=null)row[1]=gsfFor((String)row[1]);
                out.addRow(row);
            }
            real.close();
            return out;
        }catch(RuntimeException e){RuntimeInit.error("gservices rewrite",e);real.moveToPosition(-1);return real;}
    }

    // ---- GAID ----
    /** IActivityManager bind and unbind arguments: only adid bindings get a relay. */
    void relayBind(Object[] a) {
        if(!gaid)return;
        int intent=-1,connection=-1;
        for(int i=0;i<a.length;i++){if(a[i] instanceof Intent)intent=i;else if(connectionInterface.isInstance(a[i]))connection=i;}
        if(intent<0||connection<0||!ADID_ACTION.equals(((Intent)a[intent]).getAction()))return;
        a[connection]=relay(a[connection]);
    }
    void relayUnbind(Object[] a) {
        if(!gaid)return;
        for(int i=0;i<a.length;i++)if(connectionInterface.isInstance(a[i])){
            Object relay;synchronized(relays){relay=relays.get(((IInterface)a[i]).asBinder());}
            if(relay!=null)a[i]=relay;
        }
    }
    Object relay(Object connection) {
        IBinder target=((IInterface)connection).asBinder();
        synchronized(relays){
            Object existing=relays.get(target);if(existing!=null)return existing;
            ConnectionRelay binder=new ConnectionRelay(target);
            Object proxy=Proxy.newProxyInstance(GoogleIds.class.getClassLoader(),new Class<?>[]{connectionInterface},(self,m,args)->{
                if(m.getName().equals("asBinder"))return binder;
                if(m.getDeclaringClass()==Object.class){
                    if(m.getName().equals("equals"))return self==args[0];
                    if(m.getName().equals("hashCode"))return System.identityHashCode(self);
                    return "COPG adid connection relay";
                }
                return Reflect.invoke(m,connection,args==null?new Object[0]:args);
            });
            relays.put(target,proxy);return proxy;
        }
    }
    /** Receives connected() from the system and swaps only the adid service binder. */
    final class ConnectionRelay extends Binder {
        final IBinder target;
        ConnectionRelay(IBinder target){this.target=target;attachInterface(null,CONNECTION);}
        @Override protected boolean onTransact(int code,Parcel data,Parcel reply,int flags) throws RemoteException {
            if(code<FIRST_CALL_TRANSACTION||code>LAST_CALL_TRANSACTION)return super.onTransact(code,data,reply,flags);
            if(code==FIRST_CALL_TRANSACTION){
                Parcel out=null;
                try{out=rewriteConnected(data);}catch(Throwable e){RuntimeInit.error("adid connection",e);}
                if(out!=null)try{return target.transact(code,out,reply,flags);}finally{out.recycle();}
            }
            data.setDataPosition(0);
            return target.transact(code,data,reply,flags);
        }
    }
    Parcel rewriteConnected(Parcel data) throws RemoteException {
        data.setDataPosition(0);
        data.enforceInterface(CONNECTION);
        ComponentName name=data.readInt()!=0?ComponentName.CREATOR.createFromParcel(data):null;
        IBinder service=data.readStrongBinder();
        int rest=data.dataPosition();
        if(name==null||service==null||!"com.google.android.gms".equals(name.getPackageName()))return null;
        if(!ADID_DESCRIPTOR.equals(service.getInterfaceDescriptor()))return null;
        Parcel out=Parcel.obtain();
        out.writeInterfaceToken(CONNECTION);
        out.writeInt(1);name.writeToParcel(out,0);
        out.writeStrongBinder(new AdidBinder(service));
        out.appendFrom(data,rest,data.dataSize()-rest);
        out.setDataPosition(0);
        return out;
    }
    /** Local stand-in for the adid service: forwards every call and rewrites getId (code 1). */
    final class AdidBinder extends Binder {
        final IBinder remote;
        AdidBinder(IBinder remote){this.remote=remote;attachInterface(null,ADID_DESCRIPTOR);}
        @Override protected boolean onTransact(int code,Parcel data,Parcel reply,int flags) throws RemoteException {
            if(code<FIRST_CALL_TRANSACTION||code>LAST_CALL_TRANSACTION)return super.onTransact(code,data,reply,flags);
            boolean handled=remote.transact(code,data,reply,flags);
            if(handled&&code==FIRST_CALL_TRANSACTION&&reply!=null&&(flags&FLAG_ONEWAY)==0)try{
                int start=reply.dataPosition();
                reply.setDataPosition(0);
                try{reply.readException();}catch(Exception failed){reply.setDataPosition(start);return handled;}
                String value=gaidFor(reply.readString());
                // Replace the whole reply; writeNoException() would also flush this thread's StrictMode state.
                reply.setDataSize(0);reply.setDataPosition(0);reply.writeInt(0);reply.writeString(value);reply.setDataPosition(0);
            }catch(Throwable e){RuntimeInit.error("adid reply",e);}
            return handled;
        }
    }
}
