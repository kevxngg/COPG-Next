package com.kevxngg.copgprobe;
public final class ProbeApp extends android.app.Application {public void onCreate(){super.onCreate();Readings.app=Readings.get(this);}}
