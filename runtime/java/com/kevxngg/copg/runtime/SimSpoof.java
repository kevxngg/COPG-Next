package com.kevxngg.copg.runtime;

import android.Manifest;
import android.app.AppOpsManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Parcel;
import android.os.Process;
import android.telephony.SubscriptionInfo;
import java.lang.reflect.*;
import java.util.*;
import org.json.JSONObject;

final class SimSpoof {
    final String operator,carrier,country;
    static final int VIRTUAL_ID=17232;
    final boolean virtual;
    final SubscriptionInfo virtualInfo;
    final BinderOverrides.Service phone,subscriptions;
    SimSpoof(JSONObject config) throws Throwable {
        operator=config.getString("operator");carrier=config.getString("carrier");country=config.getString("country");
        virtual=config.optBoolean("_virtual",false);
        phone=new BinderOverrides.Service("phone","com.android.internal.telephony.ITelephony");
        subscriptions=new BinderOverrides.Service("isub","com.android.internal.telephony.ISub");
        if(!phone.has("getNetworkCountryIsoForPhone"))throw new IllegalStateException("Unsupported telephony country contract");
        // Contract preflight before native properties change.
        Reflect.field(SubscriptionInfo.class,"mCountryIso");Reflect.field(SubscriptionInfo.class,"mCarrierName");
        Reflect.field(SubscriptionInfo.class,"mMcc");Reflect.field(SubscriptionInfo.class,"mMnc");
        Reflect.field(Reflect.type("android.telephony.TelephonyManager"),"sITelephony");
        Reflect.field(Reflect.type("android.telephony.TelephonyManager"),"sISub");
        SubscriptionInfo info=null;
        if(virtual){
            for(Constructor<?> ctor:SubscriptionInfo.class.getDeclaredConstructors()){
                Class<?>[] t=ctor.getParameterTypes();
                if(t.length==16&&t[0]==int.class&&t[1]==String.class&&t[3]==CharSequence.class){
                    ctor.setAccessible(true);info=(SubscriptionInfo)ctor.newInstance(VIRTUAL_ID,"",0,carrier,carrier,0,0,"",0,null,operator.substring(0,3),operator.substring(3),country,false,null,"");break;
                }
            }
            // Android 17 removed the public constructors: only the hidden SubscriptionInfo$Builder remains (14+).
            if(info==null)info=build(new Object[][]{{"setId",int.class,VIRTUAL_ID},{"setIccId",String.class,""},{"setSimSlotIndex",int.class,0},
                {"setDisplayName",CharSequence.class,carrier},{"setCarrierName",CharSequence.class,carrier},{"setNumber",String.class,""},
                {"setMcc",String.class,operator.substring(0,3)},{"setMnc",String.class,operator.substring(3)},{"setCountryIso",String.class,country},{"setCardString",String.class,""}});
            if(info==null)throw new IllegalStateException("Unsupported virtual subscription constructor");
        }
        virtualInfo=info;
    }
    static SubscriptionInfo build(Object[][] setters) throws Throwable {
        Class<?> type;try{type=Reflect.type("android.telephony.SubscriptionInfo$Builder");}catch(ClassNotFoundException e){return null;}
        Object b=type.getConstructor().newInstance();
        for(Object[] s:setters)Reflect.invoke(type.getMethod((String)s[0],(Class<?>)s[1]),b,s[2]);
        return (SubscriptionInfo)Reflect.invoke(type.getMethod("build"),b);
    }
    Object phoneCall(Object original,Method m,Object[] a) throws Throwable {
        Object real=Reflect.invoke(m,original,a); // Keep real slot validation and service security checks.
        if(virtual&&a.length>0&&a[0] instanceof Integer&&((Integer)a[0])==0){
            if(m.getName().equals("hasIccCardUsingSlotIndex"))return true;
            if(m.getName().equals("getNetworkCountryIsoForPhone"))return country;
        }
        if((m.getName().equals("getSimCountryIsoForPhone")||m.getName().equals("getNetworkCountryIsoForPhone"))&&real instanceof String&&!((String)real).isEmpty())return country;
        return real;
    }
    SubscriptionInfo copy(SubscriptionInfo real) throws Exception {
        Parcel p=Parcel.obtain();SubscriptionInfo result;
        try {real.writeToParcel(p,0);p.setDataPosition(0);result=SubscriptionInfo.CREATOR.createFromParcel(p);}finally{p.recycle();}
        set(result,"mCountryIso",country);set(result,"mCarrierName",carrier);set(result,"mDisplayName",carrier);
        // Android versions use String MCC/MNC fields; never lose leading zeros.
        set(result,"mMcc",operator.substring(0,3));set(result,"mMnc",operator.substring(3));
        return result;
    }
    void set(Object obj,String name,Object val) throws Exception {
        Field f=Reflect.field(obj.getClass(),name);
        if(f.getType()==int.class)f.setInt(obj,Integer.parseInt(String.valueOf(val)));else f.set(obj,val);
    }
    boolean metadataPermitted() {
        try {
            Context app=(Context)Reflect.invoke(Reflect.type("android.app.ActivityThread").getMethod("currentApplication"),null);
            if(app==null||app.checkSelfPermission(Manifest.permission.READ_PHONE_STATE)!=PackageManager.PERMISSION_GRANTED)return false;
            AppOpsManager ops=app.getSystemService(AppOpsManager.class);
            return ops!=null&&ops.noteOpNoThrow(AppOpsManager.OPSTR_READ_PHONE_STATE,Process.myUid(),app.getOpPackageName())==AppOpsManager.MODE_ALLOWED;
        }catch(Throwable ignored){return false;}
    }
    Object subscriptionCall(Object original,Method m,Object[] a) throws Throwable {
        if(virtual){
            switch(m.getName()){
                case "getDefaultSubId":case "getDefaultDataSubId":case "getDefaultVoiceSubId":case "getDefaultSmsSubId":case "getActiveDataSubscriptionId":return VIRTUAL_ID;
                case "getPhoneId":case "getSlotIndex":
                    if(a.length>0&&a[0] instanceof Integer&&(((Integer)a[0])==VIRTUAL_ID||((Integer)a[0])==Integer.MAX_VALUE))return 0;break;
                case "getSubId":
                    if(a.length>0&&a[0] instanceof Integer&&((Integer)a[0])==0)return m.getReturnType()==int[].class?new int[]{VIRTUAL_ID}:VIRTUAL_ID;break;
                case "getSimStateForSlotIndex":
                    if(a.length>0&&a[0] instanceof Integer&&((Integer)a[0])==0)return 10;break; // LOADED; TelephonyManager maps this to READY.
            }
        }
        Object real=Reflect.invoke(m,original,a);
        // With no real subscriptions the platform may return an empty result
        // rather than throw. That is not authorization to expose virtual data.
        if(virtual&&!metadataPermitted())return real;
        if(virtual){
            if(m.getName().equals("getActiveSubIdList"))return new int[]{VIRTUAL_ID};
            if(m.getName().equals("getActiveSubInfoCount"))return 1;
            if(m.getName().equals("isActiveSubId")&&a.length>0&&a[0] instanceof Integer&&((Integer)a[0])==VIRTUAL_ID)return true;
            if(m.getName().equals("getActiveSubscriptionInfo")&&a.length>0&&a[0] instanceof Integer&&((Integer)a[0])==VIRTUAL_ID)return copy(virtualInfo);
            if(m.getName().equals("getActiveSubscriptionInfoForSimSlotIndex")&&a.length>0&&a[0] instanceof Integer&&((Integer)a[0])==0)return copy(virtualInfo);
            if(m.getName().equals("getActiveSubscriptionInfoList"))return Collections.singletonList(copy(virtualInfo));
        }
        if(real instanceof SubscriptionInfo)return copy((SubscriptionInfo)real);
        if(real instanceof List){List<?> list=(List<?>)real;List<Object> out=new ArrayList<>(list.size());
            for(Object item:list)out.add(item instanceof SubscriptionInfo?copy((SubscriptionInfo)item):item);return out;}
        return real;
    }
    void install(Reflect.Changes changes) throws Throwable {
        Object p=phone.install(this::phoneCall,changes),s=subscriptions.install(this::subscriptionCall,changes);
        Class<?> tm=Reflect.type("android.telephony.TelephonyManager");
        changes.field(Reflect.field(tm,"sITelephony"),null,p);
        changes.field(Reflect.field(tm,"sISub"),null,s);
        if(virtual){
            // Disable only this process's inherited query caches, never global
            // cache-invalidation properties or the real subscription service.
            Class<?> sm=Reflect.type("android.telephony.SubscriptionManager");
            for(Field f:sm.getDeclaredFields())if(Modifier.isStatic(f.getModifiers())&&f.getType().getName().contains("Cache")){
                try{f.setAccessible(true);Object cache=f.get(null);if(cache!=null)Reflect.call(cache,"disableLocal",new Class<?>[0]);}catch(NoSuchMethodException ignored){}
            }
        }
    }
}
