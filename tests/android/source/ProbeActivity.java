package com.kevxngg.copgprobe;
import android.app.*;import android.content.*;import android.location.*;import android.os.*;import android.widget.*;import org.json.*;import java.util.*;
public final class ProbeActivity extends Activity {
 JSONObject data;final Handler h=new Handler(Looper.getMainLooper());boolean started;int generation;
 protected void attachBaseContext(Context c){super.attachBaseContext(c);Readings.attach=Readings.get(this);}
 public void onCreate(Bundle b){super.onCreate(b);generation=b==null?0:b.getInt("generation",0);TextView text=new TextView(this);text.setText("COPG Next: diagnóstico local\nSolo lecturas de APIs Android; sin red.");text.setPadding(32,60,32,32);setContentView(text);}
 protected void onSaveInstanceState(Bundle b){b.putInt("generation",generation+1);super.onSaveInstanceState(b);}
 protected void onResume(){super.onResume();if(started)return;started=true;
  if(getIntent().getBooleanExtra("configchange",false)&&generation==0){int night=getResources().getConfiguration().uiMode&android.content.res.Configuration.UI_MODE_NIGHT_MASK;getSystemService(UiModeManager.class).setApplicationNightMode(night==android.content.res.Configuration.UI_MODE_NIGHT_YES?UiModeManager.MODE_NIGHT_NO:UiModeManager.MODE_NIGHT_YES);return;}
  if(getIntent().getBooleanExtra("recreate",false)&&generation==0){h.postDelayed(this::recreate,250);return;}
  h.postDelayed(()->{try{
   data=new JSONObject();data.put("phase",getIntent().getStringExtra("phase"));data.put("generation",generation);data.put("application",Readings.app);data.put("provider",Readings.provider);data.put("attach",Readings.attach);data.put("activity",Readings.get(this));data.put("application_current",Readings.get(getApplication()));
   if(getIntent().getBooleanExtra("tweaks",false))Readings.put(data,"tweaks",()->Readings.tweaks(this));
   if(getIntent().getBooleanExtra("gpu",false))Readings.put(data,"gpu",()->new JSONObject(NativeReadings.gpu()));
   if(getIntent().getBooleanExtra("ids",false)){Readings.put(data,"gaid",()->Readings.gaid(this));Readings.put(data,"mock_test",()->Readings.mock(this));Readings.put(data,"cell_update",()->Readings.cellUpdate(this));}
   LocationManager lm=getSystemService(LocationManager.class);Readings.put(data,"gps_enabled",()->lm.isProviderEnabled("gps"));Readings.put(data,"location_enabled",lm::isLocationEnabled);Readings.put(data,"last_gps",()->Readings.location(lm.getLastKnownLocation("gps")));Readings.put(data,"last_network",()->Readings.location(lm.getLastKnownLocation("network")));
   
   if(getIntent().getBooleanExtra("background",false)){moveTaskToBack(true);h.postDelayed(()->{try{Readings.put(data,"last_gps_background",()->Readings.location(lm.getLastKnownLocation("gps")));exercise(lm);}catch(Exception e){Readings.put(data,"background_error",e::toString);finishResult();}},12000);}else if(getIntent().getBooleanExtra("exercise",false))exercise(lm);else finishResult();
  }catch(Exception e){try{data.put("error",e.toString());}catch(Exception ignored){}finishResult();}},200);
 }
 void exercise(LocationManager lm)throws Exception {
  JSONArray updates=new JSONArray(),limited=new JSONArray(),duration=new JSONArray(),replacement=new JSONArray();data.put("updates",updates);data.put("limited_updates",limited);data.put("duration_updates",duration);data.put("replacement_updates",replacement);data.put("cancelled_callbacks",0);data.put("removed_immediately_callbacks",0);
  CancellationSignal current=new CancellationSignal(),cancel=new CancellationSignal();
  try{lm.getCurrentLocation("gps",current,getMainExecutor(),loc->{Readings.put(data,"current",()->Readings.location(loc));});}catch(Exception e){data.put("current_error",e.getClass().getSimpleName());}
  try{lm.getCurrentLocation("gps",cancel,getMainExecutor(),loc->{try{data.put("cancelled_callbacks",data.optInt("cancelled_callbacks")+1);}catch(Exception ignored){}});cancel.cancel();}catch(Exception e){data.put("cancel_error",e.getClass().getSimpleName());}
  LocationListener listener=new LocationListener(){public void onLocationChanged(Location loc){try{updates.put(Readings.location(loc));Readings.write(ProbeActivity.this,"progress.json",data);if(updates.length()==3){lm.removeUpdates(this);data.put("count_at_remove",updates.length());}}catch(Exception e){Readings.put(data,"listener_error",e::toString);}}};
  LocationListener bounded=loc->{try{limited.put(Readings.location(loc));}catch(Exception ignored){}};
  LocationListener timed=loc->{try{duration.put(Readings.location(loc));}catch(Exception ignored){}};
  LocationListener replaced=loc->{try{replacement.put(Readings.location(loc));}catch(Exception ignored){}};
  LocationListener immediate=loc->{try{data.put("removed_immediately_callbacks",data.optInt("removed_immediately_callbacks")+1);}catch(Exception ignored){}};
  try{lm.requestLocationUpdates("gps",1000L,0f,getMainExecutor(),listener);}catch(Exception e){data.put("updates_error",e.getClass().getSimpleName());}
  try{lm.requestLocationUpdates("gps",new LocationRequest.Builder(1000L).setMaxUpdates(2).setDurationMillis(10000L).build(),getMainExecutor(),bounded);}catch(Exception e){data.put("limited_error",e.getClass().getSimpleName());}
  try{lm.requestLocationUpdates("gps",new LocationRequest.Builder(1000L).setDurationMillis(1600L).build(),getMainExecutor(),timed);}catch(Exception e){data.put("duration_error",e.getClass().getSimpleName());}
  try{lm.requestLocationUpdates("gps",1000L,0f,getMainExecutor(),replaced);lm.requestLocationUpdates("gps",2000L,0f,getMainExecutor(),replaced);}catch(Exception e){data.put("replacement_error",e.getClass().getSimpleName());}
  try{lm.requestLocationUpdates("gps",1000L,0f,getMainExecutor(),immediate);lm.removeUpdates(immediate);}catch(Exception e){data.put("immediate_error",e.getClass().getSimpleName());}
  h.postDelayed(()->{try{lm.removeUpdates(listener);lm.removeUpdates(bounded);lm.removeUpdates(timed);lm.removeUpdates(replaced);lm.removeUpdates(immediate);current.cancel();cancel.cancel();data.put("final_update_count",updates.length());}catch(Exception e){Readings.put(data,"cleanup_error",e::toString);}finishResult();},6500);
 }
 void finishResult(){if(data==null)data=new JSONObject();Readings.write(this,"probe.json",data);TextView t=new TextView(this);t.setText("Diagnóstico terminado.\n"+getIntent().getStringExtra("phase"));t.setPadding(32,60,32,32);setContentView(t);}
}
