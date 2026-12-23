package com.kevxngg.copg.runtime;

import android.app.*;
import android.content.*;
import android.content.res.*;
import android.os.*;
import java.lang.reflect.*;
import java.util.*;
import org.json.JSONObject;

final class RegionSpoof {
    final String packageName;
    final Locale locale;
    final LocaleList locales;
    final TimeZone zone,originalZone;
    final Locale originalLocale,originalDisplay,originalFormat;
    final LocaleList originalLocales;
    final Method setLocaleList;
    final BinderOverrides.Service localeService;
    Application registeredApplication;
    final Map<Class<?>,List<Field>> configFields=new HashMap<>();

    RegionSpoof(String pkg,JSONObject config) throws Throwable {
        packageName=pkg;locale=Locale.forLanguageTag(config.getString("locale"));
        if(locale.getLanguage().isEmpty())throw new IllegalArgumentException("Invalid language tag");
        String id=config.getString("timezone");
        if(!Arrays.asList(TimeZone.getAvailableIDs()).contains(id))throw new IllegalArgumentException("Unknown timezone");
        zone=TimeZone.getTimeZone(id);locales=new LocaleList(locale);
        originalZone=TimeZone.getDefault();originalLocale=Locale.getDefault();originalDisplay=Locale.getDefault(Locale.Category.DISPLAY);originalFormat=Locale.getDefault(Locale.Category.FORMAT);originalLocales=LocaleList.getDefault();
        setLocaleList=LocaleList.class.getMethod("setDefault",LocaleList.class);
        Reflect.field(Reflect.type("android.app.ActivityThread$AppBindData"),"config");
        localeService=Build.VERSION.SDK_INT>=33?new BinderOverrides.Service("locale","android.app.ILocaleManager"):null;
    }
    void defaults() throws Throwable {
        Reflect.invoke(setLocaleList,null,locales);
        Locale.setDefault(locale);Locale.setDefault(Locale.Category.DISPLAY,locale);Locale.setDefault(Locale.Category.FORMAT,locale);TimeZone.setDefault(zone);
    }
    void configuration(Configuration cfg){cfg.setLocales(locales);cfg.setLayoutDirection(locale);}
    void resources(Context context) {
        if(context==null)return;
        Resources r=context.getResources();
        if(!r.getConfiguration().getLocales().equals(locales)){
            Configuration copy=new Configuration(r.getConfiguration());configuration(copy);r.updateConfiguration(copy,r.getDisplayMetrics());
        }
    }
    boolean configObject(Class<?> c) {
        String name=c.getName();return name.startsWith("android.app.servertransaction.")||name.equals("android.app.ActivityThread$AppBindData")||name.equals("android.util.MergedConfiguration");
    }
    void patch(Object object,int depth) throws Exception {
        if(object==null||depth>5)return;
        if(object instanceof Configuration){configuration((Configuration)object);return;}
        if(object instanceof List){int n=0;for(Object o:(List<?>)object){if(++n>256)break;patch(o,depth+1);}return;}
        Class<?> cls=object.getClass();if(!configObject(cls))return;
        List<Field> fields=configFields.get(cls);
        if(fields==null){fields=new ArrayList<>();for(Class<?> t=cls;t!=null&&configObject(t);t=t.getSuperclass())for(Field f:t.getDeclaredFields()){
            if(Modifier.isStatic(f.getModifiers()))continue;
            Class<?> type=f.getType();if(Configuration.class.isAssignableFrom(type)||List.class.isAssignableFrom(type)||configObject(type)){f.setAccessible(true);fields.add(f);}
        }configFields.put(cls,fields);}
        for(Field f:fields)patch(f.get(object),depth+1);
    }
    void afterMessage() {
        try {
            defaults();Application app=(Application)Reflect.invoke(Reflect.type("android.app.ActivityThread").getMethod("currentApplication"),null);
            if(app!=null){resources(app);if(registeredApplication!=app){
                app.registerActivityLifecycleCallbacks(new Application.ActivityLifecycleCallbacks(){
                    public void onActivityPreCreated(Activity a,Bundle b){resources(a);}
                    public void onActivityCreated(Activity a,Bundle b){resources(a);}
                    public void onActivityResumed(Activity a){resources(a);}
                    public void onActivityStarted(Activity a){}
                    public void onActivityPaused(Activity a){}
                    public void onActivityStopped(Activity a){}
                    public void onActivitySaveInstanceState(Activity a,Bundle b){}
                    public void onActivityDestroyed(Activity a){}
                });registeredApplication=app;
            }}
        }catch(Throwable e){RuntimeInit.error("region resources",e);}
    }
    void beforeMessage(Object payload) {
        try{patch(payload,0);defaults();}catch(Throwable e){RuntimeInit.error("region configuration",e);}
    }
    void install(Reflect.Changes changes) throws Throwable {
        if(localeService!=null)localeService.install((original,m,a)->{
            if(m.getName().equals("getSystemLocales"))return locales;
            if(m.getName().equals("getApplicationLocales")&&a.length>0&&packageName.equals(a[0]))return locales;
            return Reflect.invoke(m,original,a);
        },changes);
        changes.add(()->{Reflect.invoke(setLocaleList,null,originalLocales);Locale.setDefault(originalLocale);Locale.setDefault(Locale.Category.DISPLAY,originalDisplay);Locale.setDefault(Locale.Category.FORMAT,originalFormat);TimeZone.setDefault(originalZone);});
        defaults();
        // A system timezone change resets the default zone; keep ours (receiver fallback without the engine).
        if(HookEngine.ready)try{SystemResets.hookTimeZone(this,changes);}catch(Throwable e){RuntimeInit.error("region timezone hook",e);}
    }
}
