package com.kevxngg.copgprobe;
import android.app.Activity;import android.os.Bundle;
public final class RemoteActivity extends Activity {public void onCreate(Bundle b){super.onCreate(b);Readings.write(this,"remote.json",Readings.get(this));finish();}}
