package com.kevxngg.copgprobe;
import android.app.Service;import android.content.Intent;import android.os.IBinder;
public final class RemoteService extends Service {
 public int onStartCommand(Intent i,int f,int id){Readings.write(this,"remote.json",Readings.get(this));stopSelf();return START_NOT_STICKY;}
 public IBinder onBind(Intent i){return null;}
}
