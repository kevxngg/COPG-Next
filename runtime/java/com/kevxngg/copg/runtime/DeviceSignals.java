package com.kevxngg.copg.runtime;

import android.content.pm.InstallSourceInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.SigningInfo;
import android.os.Parcel;
import android.os.Parcelable;
import android.telephony.CellIdentity;
import android.telephony.CellInfo;
import java.lang.reflect.*;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/**
 * Serving cell tower (cell=<lac>,<ci>[,<mcc>[,<mnc>]]) and Play install source (playsrc),
 * app-local and without an ART hook engine.
 * Cell: CellInfo/CellIdentity creators of this process rewrite only registered (serving) cells
 * as they are unparcelled, so getAllCellInfo, requestCellInfoUpdate, callbacks and
 * getCellLocation agree. Neighbour cells and the real network are untouched.
 * Install source: the app's IPackageManager reports com.android.vending for its own package only.
 */
final class DeviceSignals {
    static final String VENDING="com.android.vending";
    static final String[] CELL_TYPES={"Lte","Gsm","Wcdma","Tdscdma","Nr"};
    final String packageName;
    final boolean cell,playSource;
    final long lac,ci;
    final String mcc,mnc;

    DeviceSignals(String pkg,JSONObject c) throws Throwable {
        packageName=pkg;
        JSONObject cellConfig=c.optJSONObject("cell");
        cell=cellConfig!=null;playSource=c.optBoolean("play_source",false);
        if(!cell&&!playSource)throw new IllegalArgumentException("Empty device signal profile");
        lac=cell?cellConfig.getLong("lac"):0;ci=cell?cellConfig.getLong("ci"):0;
        mcc=cell?cellConfig.optString("mcc",""):"";mnc=cell?cellConfig.optString("mnc",""):"";
        if(cell&&(lac<0||lac>0xFFFFFFL||ci<0||ci>0xFFFFFFFFFL))throw new IllegalArgumentException("Cell values out of range");
        if(!mcc.isEmpty()&&!mcc.matches("[0-9]{3}"))throw new IllegalArgumentException("Invalid MCC");
        if(!mnc.isEmpty()&&(mcc.isEmpty()||!mnc.matches("[0-9]{2,3}")))throw new IllegalArgumentException("Invalid MNC");
    }

    void install(Reflect.Changes changes) throws Throwable {
        if(cell)installCell(changes);
        if(playSource)installPlaySource(changes);
    }

    // ---- Cell tower ----
    private void installCell(Reflect.Changes changes) throws Throwable {
        swap(CellInfo.class,true,changes);
        swap(CellIdentity.class,false,changes);
        // readParcelable resolves the concrete class's creator (e.g. NetworkRegistrationInfo).
        for(String type:CELL_TYPES){
            try{swap(Class.forName("android.telephony.CellInfo"+type),true,changes);}catch(ClassNotFoundException ignored){}
            try{swap(Class.forName("android.telephony.CellIdentity"+type),false,changes);}catch(ClassNotFoundException ignored){}
        }
    }
    @SuppressWarnings("unchecked")
    private void swap(Class<?> type,boolean info,Reflect.Changes changes) throws Throwable {
        Field f;try{f=Reflect.field(type,"CREATOR");}catch(NoSuchFieldException e){return;}
        if(f.getDeclaringClass()!=type)return;
        Parcelable.Creator<Object> original=(Parcelable.Creator<Object>)f.get(null);
        if(original instanceof CellCreator)return;
        CellCreator replacement=new CellCreator(original,info);
        changes.field(f,null,replacement);
        if(f.get(null)!=replacement)throw new IllegalStateException("Cell creator is read-only");
    }
    static final ThreadLocal<int[]> NESTED=ThreadLocal.withInitial(()->new int[1]);
    final class CellCreator implements Parcelable.Creator<Object> {
        final Parcelable.Creator<Object> original;final boolean info;
        CellCreator(Parcelable.Creator<Object> original,boolean info){this.original=original;this.info=info;}
        @Override public Object createFromParcel(Parcel source) {
            // A CellInfo body reads its identity through the identity creator: decide there by
            // registration, not per identity, so neighbour cells stay real.
            int[] depth=NESTED.get();
            if(info)depth[0]++;
            Object value;
            try{value=original.createFromParcel(source);}finally{if(info)depth[0]--;}
            try{
                if(info&&value instanceof CellInfo){CellInfo c=(CellInfo)value;if(c.isRegistered())rewrite(c.getCellIdentity());}
                else if(!info&&depth[0]==0&&value instanceof CellIdentity)rewrite((CellIdentity)value);
            }catch(Throwable e){RuntimeInit.error("cell rewrite",e);}
            return value;
        }
        @Override public Object[] newArray(int size){return original.newArray(size);}
    }
    /** Sets area code and cell id on the concrete identity; MCC/MNC only when configured. */
    void rewrite(CellIdentity id) throws Throwable {
        if(id==null)return;
        String name=id.getClass().getSimpleName();
        String area=name.equals("CellIdentityLte")||name.equals("CellIdentityNr")?"mTac":"mLac";
        String cid=name.equals("CellIdentityLte")?"mCi":name.equals("CellIdentityNr")?"mNci":"mCid";
        if(name.equals("CellIdentityCdma"))return;
        Field a=Reflect.field(id.getClass(),area),c=Reflect.field(id.getClass(),cid);
        if(a.getType()==int.class&&c.getType()==long.class){a.setInt(id,(int)lac);c.setLong(id,ci);}
        else if(a.getType()==int.class&&c.getType()==int.class&&ci<=Integer.MAX_VALUE){a.setInt(id,(int)lac);c.setInt(id,(int)ci);}
        else return;
        if(!mcc.isEmpty())Reflect.field(CellIdentity.class,"mMccStr").set(id,mcc);
        if(!mnc.isEmpty())Reflect.field(CellIdentity.class,"mMncStr").set(id,mnc);
        // Keep getGlobalCellId consistent with the new values when the platform has it.
        for(Class<?> k=id.getClass();k!=null&&k!=Object.class;k=k.getSuperclass())
            try{Method m=k.getDeclaredMethod("updateGlobalCellId");m.setAccessible(true);m.invoke(id);break;}catch(NoSuchMethodException ignored){}
    }

    // ---- Play install source ----
    private void installPlaySource(Reflect.Changes changes) throws Throwable {
        BinderOverrides.Service service=new BinderOverrides.Service("package","android.content.pm.IPackageManager");
        Object local=service.install(this::packageCall,changes);
        // ApplicationPackageManager instances created from here on use this interface.
        Field cached=Reflect.field(Reflect.type("android.app.ActivityThread"),"sPackageManager");
        changes.field(cached,null,local);
    }
    Object packageCall(Object original,Method m,Object[] a) throws Throwable {
        Object real=Reflect.invoke(m,original,a);
        boolean own=a.length>0&&packageName.equals(a[0]);
        if(!own)return real;
        if(m.getName().equals("getInstallerPackageName")&&m.getReturnType()==String.class)return VENDING;
        if(m.getName().equals("getInstallSourceInfo")&&real instanceof InstallSourceInfo){playStore((InstallSourceInfo)real,original);return real;}
        return real;
    }
    private void playStore(InstallSourceInfo info,Object pm) {
        set(info,"mInstallingPackageName",VENDING);set(info,"mInitiatingPackageName",VENDING);
        set(info,"mOriginatingPackageName",null);set(info,"mUpdateOwnerPackageName",VENDING);
        try{Reflect.field(InstallSourceInfo.class,"mPackageSource").setInt(info,android.content.pm.PackageInstaller.class.getField("PACKAGE_SOURCE_STORE").getInt(null));}catch(Throwable ignored){}
        try{
            Method get=null;
            for(Method m:pm.getClass().getMethods())if(m.getName().equals("getPackageInfo")&&m.getParameterTypes().length==3&&m.getParameterTypes()[0]==String.class)get=m;
            if(get!=null){
                Object flags=get.getParameterTypes()[1]==long.class?(Object)(long)PackageManager.GET_SIGNING_CERTIFICATES:(Object)PackageManager.GET_SIGNING_CERTIFICATES;
                PackageInfo vending=(PackageInfo)Reflect.invoke(get,pm,VENDING,flags,android.os.Process.myUid()/100000);
                SigningInfo signing=vending==null?null:vending.signingInfo;
                set(info,"mInitiatingPackageSigningInfo",signing);
            }
        }catch(Throwable e){RuntimeInit.error("play signing info",e);}
    }
    private static void set(Object o,String name,Object value){try{Reflect.field(o.getClass(),name).set(o,value);}catch(Throwable ignored){}}
}
