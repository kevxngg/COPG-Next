package com.kevxngg.copg.runtime;

import java.lang.reflect.*;
import java.util.*;

final class Reflect {
    static Class<?> type(String name) throws Exception { return Class.forName(name); }
    static Field field(Class<?> cls,String name) throws Exception {
        for(Class<?> c=cls;c!=null;c=c.getSuperclass())try{Field f=c.getDeclaredField(name);f.setAccessible(true);return f;}catch(NoSuchFieldException ignored){}
        throw new NoSuchFieldException(name);
    }
    static Object get(Object obj,String name) throws Exception {return field(obj.getClass(),name).get(obj);}
    static Object invoke(Method method,Object target,Object... args) throws Throwable {
        try {return method.invoke(target,args);}catch(InvocationTargetException e){throw e.getCause();}
    }
    static Object call(Object target,String name,Class<?>[] types,Object... args) throws Throwable {
        return invoke(target.getClass().getMethod(name,types),target,args);
    }
    interface Undo {void run() throws Throwable;}
    static final class Changes {
        private final List<Undo> undo=new ArrayList<>();
        void add(Undo action){undo.add(action);}
        void field(Field f,Object owner,Object value) throws Exception {
            Object original=f.get(owner);f.set(owner,value);add(()->{if(f.get(owner)==value)f.set(owner,original);});
        }
        void rollback(){for(int i=undo.size()-1;i>=0;i--)try{undo.get(i).run();}catch(Throwable ignored){}undo.clear();}
    }
    private Reflect(){}
}
