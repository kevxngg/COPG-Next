package com.kevxngg.copgprobe;
import android.app.Activity;import android.os.Bundle;
/** Deliberately uses another package's process name to test authorization identity. */
public final class AlternateActivity extends Activity {public void onCreate(Bundle b){super.onCreate(b);Readings.write(this,"remote.json",Readings.get(this));finish();}}
