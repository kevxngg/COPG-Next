package com.kevxngg.copgprobe;
final class NativeReadings {
 static {System.loadLibrary("copgdiag");}
 static native String property(String key);
 static native boolean isLongProperty(String key);
 static native String gpu();
}
