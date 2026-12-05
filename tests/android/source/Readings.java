package com.kevxngg.copgprobe;
import android.app.*;
import android.content.*;
import android.content.res.*;
import android.location.*;
import android.os.*;
import android.provider.Settings;
import android.telephony.*;
import org.json.*;
import java.io.*;
import java.util.*;
import java.time.ZoneId;

final class Readings {
 static JSONObject app,provider,attach;
 interface Value {Object get() throws Exception;}
 static void put(JSONObject j,String key,Value value){try{Object v=value.get();j.put(key,v==null?JSONObject.NULL:v);}catch(Exception e){try{j.put(key,"ERROR:"+e.getClass().getSimpleName());}catch(Exception ignored){}}}
 static JSONObject location(Location l)throws Exception {
  if(l==null)return null;JSONObject j=new JSONObject();j.put("latitude",l.getLatitude());j.put("longitude",l.getLongitude());j.put("accuracy",l.getAccuracy());j.put("has_altitude",l.hasAltitude());if(l.hasAltitude())j.put("altitude",l.getAltitude());j.put("time",l.getTime());j.put("elapsed",l.getElapsedRealtimeNanos());j.put("provider",l.getProvider());return j;
 }
 static JSONObject get(Context c) {
  JSONObject j=new JSONObject();
  put(j,"process",Application::getProcessName);put(j,"model",()->Build.MODEL);put(j,"brand",()->Build.BRAND);put(j,"android_id",()->Settings.Secure.getString(c.getContentResolver(),Settings.Secure.ANDROID_ID));
  put(j,"locale",()->Locale.getDefault().toLanguageTag());put(j,"locale_display",()->Locale.getDefault(Locale.Category.DISPLAY).toLanguageTag());put(j,"locale_format",()->Locale.getDefault(Locale.Category.FORMAT).toLanguageTag());put(j,"locale_list",()->LocaleList.getDefault().toLanguageTags());
  put(j,"resources",()->c.getResources().getConfiguration().getLocales().toLanguageTags());put(j,"system_resources",()->Resources.getSystem().getConfiguration().getLocales().toLanguageTags());put(j,"timezone",()->TimeZone.getDefault().getID());put(j,"zone_id",()->ZoneId.systemDefault().getId());
  if(Build.VERSION.SDK_INT>=33){put(j,"locale_manager_system",()->c.getSystemService(LocaleManager.class).getSystemLocales().toLanguageTags());put(j,"locale_manager_app",()->c.getSystemService(LocaleManager.class).getApplicationLocales().toLanguageTags());}
  put(j,"model",()->Build.MODEL);put(j,"product",()->Build.PRODUCT);put(j,"device",()->Build.DEVICE);
  put(j,"base_os",()->Build.VERSION.BASE_OS);put(j,"sku",()->Build.SKU);put(j,"odm_sku",()->Build.ODM_SKU);put(j,"radio",()->Build.RADIO);
  put(j,"android_id",()->Settings.Secure.getString(c.getContentResolver(),Settings.Secure.ANDROID_ID));
  put(j,"prop_board",()->NativeReadings.property("ro.product.board"));
  put(j,"prop_model",()->NativeReadings.property("ro.product.model"));
  put(j,"prop_fingerprint",()->NativeReadings.property("ro.build.fingerprint"));put(j,"fingerprint_long",()->NativeReadings.isLongProperty("ro.build.fingerprint"));
  put(j,"android_id_call",()->{Bundle result=c.getContentResolver().call(android.net.Uri.parse("content://settings"),"GET_secure","android_id",null);return result==null?null:result.getString("value");});
  put(j,"accessibility_enabled",()->Settings.Secure.getInt(c.getContentResolver(),"accessibility_enabled",0));
  put(j,"long_property_probe",()->{for(String key:new String[]{"ro.build.fingerprint","ro.system.build.fingerprint","ro.vendor.build.fingerprint","ro.product.build.fingerprint","ro.odm.build.fingerprint","ro.bootimage.build.fingerprint","ro.build.description"})if(NativeReadings.isLongProperty(key)){JSONObject found=new JSONObject();found.put("key",key);found.put("value",NativeReadings.property(key));return found;}return JSONObject.NULL;});
  TelephonyManager t=c.getSystemService(TelephonyManager.class);
  put(j,"sim_operator",t::getSimOperator);put(j,"sim_name",t::getSimOperatorName);put(j,"sim_country",t::getSimCountryIso);put(j,"sim_state",t::getSimState);put(j,"has_icc",t::hasIccCard);put(j,"network_operator",t::getNetworkOperator);put(j,"network_name",t::getNetworkOperatorName);put(j,"network_country",t::getNetworkCountryIso);
  put(j,"modem_count",t::getActiveModemCount);put(j,"slot_states",()->{JSONArray states=new JSONArray();for(int slot=0;slot<t.getActiveModemCount();slot++)states.put(t.getSimState(slot));return states;});
  put(j,"default_sub",SubscriptionManager::getDefaultSubscriptionId);put(j,"default_data_sub",SubscriptionManager::getDefaultDataSubscriptionId);
  put(j,"subscriptions",()->{JSONArray a=new JSONArray();List<SubscriptionInfo> list=c.getSystemService(SubscriptionManager.class).getActiveSubscriptionInfoList();if(list!=null)for(SubscriptionInfo s:list){JSONObject x=new JSONObject();x.put("id",s.getSubscriptionId());x.put("slot",s.getSimSlotIndex());x.put("carrier",s.getCarrierName());x.put("country",s.getCountryIso());x.put("mcc",s.getMccString());x.put("mnc",s.getMncString());TelephonyManager st=t.createForSubscriptionId(s.getSubscriptionId());x.put("operator",st.getSimOperator());x.put("iso",st.getSimCountryIso());a.put(x);}return a;});
  put(j,"boot_id",()->{try(BufferedReader r=new BufferedReader(new FileReader("/proc/sys/kernel/random/boot_id"))){return r.readLine();}});
  put(j,"adb_enabled",()->Settings.Global.getString(c.getContentResolver(),Settings.Global.ADB_ENABLED));
  put(j,"adb_wifi_enabled",()->Settings.Global.getString(c.getContentResolver(),"adb_wifi_enabled"));
  put(j,"dev_settings",()->Settings.Global.getString(c.getContentResolver(),Settings.Global.DEVELOPMENT_SETTINGS_ENABLED));
  put(j,"adb_secure_alias",()->Settings.Secure.getInt(c.getContentResolver(),Settings.Secure.ADB_ENABLED,-1));
  put(j,"airplane_mode",()->Settings.Global.getString(c.getContentResolver(),Settings.Global.AIRPLANE_MODE_ON));
  put(j,"usb_state",()->NativeReadings.property("sys.usb.state"));put(j,"usb_config",()->NativeReadings.property("sys.usb.config"));
  put(j,"persist_usb_config",()->NativeReadings.property("persist.sys.usb.config"));put(j,"adbd_state",()->NativeReadings.property("init.svc.adbd"));
  put(j,"cpuinfo",()->{StringBuilder b=new StringBuilder();try(BufferedReader r=new BufferedReader(new FileReader("/proc/cpuinfo"))){String line;while((line=r.readLine())!=null)b.append(line).append('\n');}return b.toString();});
  return j;
 }
 static void write(Context c,String file,JSONObject j){try(FileOutputStream f=c.openFileOutput(file,Context.MODE_PRIVATE)){f.write(j.toString(2).getBytes("UTF-8"));}catch(Exception e){android.util.Log.e("COPGProbe","write",e);}}
}
