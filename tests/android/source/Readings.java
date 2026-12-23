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
 static JSONObject tweaks(android.app.Activity a) {
  JSONObject j=new JSONObject();
  android.view.Display d=a.getWindowManager().getDefaultDisplay();
  put(j,"refresh",()->d.getRefreshRate());put(j,"mode_refresh",()->d.getMode().getRefreshRate());
  put(j,"dpi",()->{android.util.DisplayMetrics m=new android.util.DisplayMetrics();d.getRealMetrics(m);return m.densityDpi;});
  android.telephony.TelephonyManager t=a.getSystemService(android.telephony.TelephonyManager.class);
  put(j,"imei",()->t.getImei());put(j,"imsi",()->t.getSubscriberId());put(j,"iccid",()->t.getSimSerialNumber());
  put(j,"wifi_mac",()->{for(java.net.NetworkInterface i:java.util.Collections.list(java.net.NetworkInterface.getNetworkInterfaces()))if(i.getName().startsWith("wlan")&&i.getHardwareAddress()!=null){byte[] b=i.getHardwareAddress();StringBuilder s2=new StringBuilder();for(byte x:b)s2.append(String.format("%02X:",x));return s2.substring(0,s2.length()-1);}return null;});
  put(j,"bt_mac",()->android.bluetooth.BluetoothAdapter.getDefaultAdapter().getAddress());
  put(j,"vpn_transport",()->{android.net.ConnectivityManager cm=a.getSystemService(android.net.ConnectivityManager.class);android.net.NetworkCapabilities nc=cm.getNetworkCapabilities(cm.getActiveNetwork());return nc==null?null:nc.hasTransport(android.net.NetworkCapabilities.TRANSPORT_VPN);});
  put(j,"ram_total",()->{ActivityManager.MemoryInfo m=new ActivityManager.MemoryInfo();a.getSystemService(ActivityManager.class).getMemoryInfo(m);return m.totalMem;});
  put(j,"ram_advertised",()->{ActivityManager.MemoryInfo m=new ActivityManager.MemoryInfo();a.getSystemService(ActivityManager.class).getMemoryInfo(m);return Build.VERSION.SDK_INT>=34?m.advertisedMem:0;});
  put(j,"memory_class",()->a.getSystemService(ActivityManager.class).getMemoryClass());
  put(j,"meminfo",()->{try(BufferedReader r=new BufferedReader(new FileReader("/proc/meminfo"))){return r.readLine();}});
  put(j,"thermal_status",()->a.getSystemService(PowerManager.class).getCurrentThermalStatus());
  put(j,"thermal_headroom",()->(double)a.getSystemService(PowerManager.class).getThermalHeadroom(0));
  put(j,"battery_temp",()->{Intent i=a.registerReceiver(null,new IntentFilter(Intent.ACTION_BATTERY_CHANGED));return i==null?null:i.getIntExtra(BatteryManager.EXTRA_TEMPERATURE,-1);});
  if(Build.VERSION.SDK_INT>=31)put(j,"game_mode",()->a.getSystemService(android.app.GameManager.class).getGameMode());
  put(j,"hdr_types",()->{android.view.Display.HdrCapabilities h=d.getHdrCapabilities();return h==null?null:new JSONArray(h.getSupportedHdrTypes());});
  put(j,"wide_color",()->d.isWideColorGamut());put(j,"hdr_display",()->d.isHdr());
  put(j,"proxy",()->System.getProperty("http.proxyHost")+":"+System.getProperty("http.proxyPort"));
  return j;
 }
 static JSONObject get(Context c) {
  JSONObject j=new JSONObject();
  put(j,"process",Application::getProcessName);put(j,"model",()->Build.MODEL);put(j,"brand",()->Build.BRAND);put(j,"android_id",()->Settings.Secure.getString(c.getContentResolver(),Settings.Secure.ANDROID_ID));
  put(j,"locale",()->Locale.getDefault().toLanguageTag());put(j,"locale_display",()->Locale.getDefault(Locale.Category.DISPLAY).toLanguageTag());put(j,"locale_format",()->Locale.getDefault(Locale.Category.FORMAT).toLanguageTag());put(j,"locale_list",()->LocaleList.getDefault().toLanguageTags());
  put(j,"resources",()->c.getResources().getConfiguration().getLocales().toLanguageTags());put(j,"system_resources",()->Resources.getSystem().getConfiguration().getLocales().toLanguageTags());put(j,"timezone",()->TimeZone.getDefault().getID());put(j,"zone_id",()->ZoneId.systemDefault().getId());
  if(Build.VERSION.SDK_INT>=33){put(j,"locale_manager_system",()->c.getSystemService(LocaleManager.class).getSystemLocales().toLanguageTags());put(j,"locale_manager_app",()->c.getSystemService(LocaleManager.class).getApplicationLocales().toLanguageTags());}
  put(j,"model",()->Build.MODEL);put(j,"product",()->Build.PRODUCT);put(j,"device",()->Build.DEVICE);
  put(j,"board",()->Build.BOARD);put(j,"hardware",()->Build.HARDWARE);put(j,"manufacturer",()->Build.MANUFACTURER);put(j,"fingerprint",()->Build.FINGERPRINT);put(j,"build_id",()->Build.ID);put(j,"display",()->Build.DISPLAY);put(j,"incremental",()->Build.VERSION.INCREMENTAL);put(j,"security_patch",()->Build.VERSION.SECURITY_PATCH);if(Build.VERSION.SDK_INT>=31){put(j,"soc_model",()->Build.SOC_MODEL);put(j,"soc_manufacturer",()->Build.SOC_MANUFACTURER);}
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
  put(j,"cells",()->Readings.cells(t.getAllCellInfo()));
  put(j,"cell_location",()->{CellLocation l=t.getCellLocation();if(!(l instanceof android.telephony.gsm.GsmCellLocation))return l==null?null:l.getClass().getSimpleName();android.telephony.gsm.GsmCellLocation g=(android.telephony.gsm.GsmCellLocation)l;JSONObject x=new JSONObject();x.put("lac",g.getLac());x.put("cid",g.getCid());return x;});
  put(j,"installer",()->c.getPackageManager().getInstallerPackageName(c.getPackageName()));
  put(j,"install_source",()->{android.content.pm.InstallSourceInfo i=c.getPackageManager().getInstallSourceInfo(c.getPackageName());JSONObject x=new JSONObject();x.put("installing",i.getInstallingPackageName());x.put("initiating",i.getInitiatingPackageName());x.put("originating",i.getOriginatingPackageName());x.put("source",i.getPackageSource());x.put("signed",i.getInitiatingPackageSigningInfo()!=null);return x;});
  put(j,"other_installer",()->c.getPackageManager().getInstallerPackageName("com.google.android.gms"));
  put(j,"widevine",()->drm(new java.util.UUID(0xEDEF8BA979D64ACEL,0xA3C827DCD51D21EDL)));
  put(j,"clearkey",()->drm(new java.util.UUID(0xE2719D58A985B3C9L,0x781AB030AF78D30EL)));
  put(j,"gsf_id",()->Readings.gsf(c));put(j,"mock_location_setting",()->Settings.Secure.getString(c.getContentResolver(),"mock_location"));
  put(j,"cpuinfo",()->{StringBuilder b=new StringBuilder();try(BufferedReader r=new BufferedReader(new FileReader("/proc/cpuinfo"))){String line;while((line=r.readLine())!=null)b.append(line).append('\n');}return b.toString();});
  return j;
 }
 static String gsf(Context c){android.database.Cursor q=c.getContentResolver().query(android.net.Uri.parse("content://com.google.android.gsf.gservices"),null,null,new String[]{"android_id"},null);if(q==null)return null;try{return q.moveToFirst()&&q.getColumnCount()>1?q.getString(1):null;}finally{q.close();}}
 /** Same wire protocol as the Play services client: bind the adid service and call getId (code 1). */
 static JSONObject gaid(Context c)throws Exception {
  JSONObject j=new JSONObject();Intent i=new Intent("com.google.android.gms.ads.identifier.service.START").setPackage("com.google.android.gms");
  java.util.concurrent.ExecutorService ex=java.util.concurrent.Executors.newSingleThreadExecutor();java.util.concurrent.CountDownLatch done=new java.util.concurrent.CountDownLatch(1);
  ServiceConnection conn=new ServiceConnection(){public void onServiceConnected(ComponentName n,IBinder b){Parcel d=Parcel.obtain(),r=Parcel.obtain();try{j.put("binder",b.getClass().getName());d.writeInterfaceToken("com.google.android.gms.ads.identifier.internal.IAdvertisingIdService");b.transact(1,d,r,0);r.readException();j.put("id",r.readString());}catch(Exception e){try{j.put("error",e.toString());}catch(Exception ignored){}}finally{d.recycle();r.recycle();done.countDown();}}public void onServiceDisconnected(ComponentName n){}};
  if(!c.bindService(i,Context.BIND_AUTO_CREATE,ex,conn)){j.put("error","bind failed");return j;}
  try{j.put("connected",done.await(6,java.util.concurrent.TimeUnit.SECONDS));}finally{c.unbindService(conn);ex.shutdown();}
  return j;
 }
 /** Own test provider only: one fix, read back, provider removed. Needs the mock-location app-op. */
 static JSONObject mock(Context c)throws Exception {
  JSONObject j=new JSONObject();LocationManager lm=c.getSystemService(LocationManager.class);String p="copg_test";
  try{lm.removeTestProvider(p);}catch(Exception ignored){}
  lm.addTestProvider(p,false,false,false,false,true,true,true,1,1);
  try{lm.setTestProviderEnabled(p,true);Location l=new Location(p);l.setLatitude(1.5);l.setLongitude(2.5);l.setAccuracy(5f);l.setTime(System.currentTimeMillis());l.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos());
   lm.setTestProviderLocation(p,l);Location got=lm.getLastKnownLocation(p);j.put("received",got!=null);if(got!=null){j.put("is_mock",got.isMock());j.put("latitude",got.getLatitude());}
  }finally{lm.removeTestProvider(p);}
  return j;
 }
 static JSONArray cells(List<CellInfo> list)throws Exception {
  JSONArray out=new JSONArray();if(list==null)return out;
  for(CellInfo c:list){JSONObject x=new JSONObject();x.put("type",c.getClass().getSimpleName());x.put("registered",c.isRegistered());CellIdentity id=c.getCellIdentity();
   if(id instanceof CellIdentityLte){CellIdentityLte l=(CellIdentityLte)id;x.put("area",l.getTac());x.put("cid",l.getCi());x.put("mcc",l.getMccString());x.put("mnc",l.getMncString());x.put("pci",l.getPci());}
   else if(id instanceof CellIdentityNr){CellIdentityNr n=(CellIdentityNr)id;x.put("area",n.getTac());x.put("cid",n.getNci());x.put("mcc",n.getMccString());x.put("mnc",n.getMncString());x.put("pci",n.getPci());}
   else if(id instanceof CellIdentityWcdma){CellIdentityWcdma w=(CellIdentityWcdma)id;x.put("area",w.getLac());x.put("cid",w.getCid());x.put("mcc",w.getMccString());x.put("mnc",w.getMncString());}
   else if(id instanceof CellIdentityGsm){CellIdentityGsm g=(CellIdentityGsm)id;x.put("area",g.getLac());x.put("cid",g.getCid());x.put("mcc",g.getMccString());x.put("mnc",g.getMncString());}
   out.put(x);}
  return out;
 }
 static JSONArray cellUpdate(Context c)throws Exception {
  TelephonyManager t=c.getSystemService(TelephonyManager.class);java.util.concurrent.ExecutorService ex=java.util.concurrent.Executors.newSingleThreadExecutor();
  java.util.concurrent.CountDownLatch done=new java.util.concurrent.CountDownLatch(1);JSONArray[] out={null};
  t.requestCellInfoUpdate(ex,new TelephonyManager.CellInfoCallback(){public void onCellInfo(List<CellInfo> list){try{out[0]=cells(list);}catch(Exception ignored){}done.countDown();}});
  try{done.await(8,java.util.concurrent.TimeUnit.SECONDS);}finally{ex.shutdown();}
  return out[0];
 }
 // MediaDrm identity as an app sees it: each property is read separately so one failure does not hide the others.
 static JSONObject drm(java.util.UUID scheme)throws Exception {
  JSONObject x=new JSONObject();android.media.MediaDrm d;
  try{d=new android.media.MediaDrm(scheme);}catch(Exception e){x.put("error",e.getClass().getSimpleName());return x;}
  try{
   for(String k:new String[]{"securityLevel","systemId","vendor","version"})try{x.put(k,d.getPropertyString(k));}catch(Exception e){x.put(k,"ERROR:"+e.getClass().getSimpleName());}
   try{byte[] id=d.getPropertyByteArray("deviceUniqueId");StringBuilder h=new StringBuilder();for(byte b:id)h.append(String.format("%02x",b&0xff));x.put("deviceUniqueId",h.toString());}catch(Exception e){x.put("deviceUniqueId","ERROR:"+e.getClass().getSimpleName());}
  }finally{d.close();}
  return x;
 }
 static void write(Context c,String file,JSONObject j){try(FileOutputStream f=c.openFileOutput(file,Context.MODE_PRIVATE)){f.write(j.toString(2).getBytes("UTF-8"));}catch(Exception e){android.util.Log.e("COPGProbe","write",e);}}
}
