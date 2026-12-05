package com.kevxngg.copg.runtime;

import java.lang.reflect.Member;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.Arrays;

/**
 * Java method hooks through COPG's native hook engine (LSPlant on ShadowHook, engine/ in the repo).
 * The engine is loaded only into app processes whose profile asks for an engine feature; then the
 * native side registers these methods and sets {@link #ready}. Without it every install fails closed.
 */
public final class HookEngine {
    static volatile boolean ready;
    private static native Method hook(Member target,Object hooker,Method callback);
    private static native boolean unhook(Member target);
    private static native boolean deoptimize(Member method);

    /** Replacement for one method. args[0] is {@code this} for instance methods and constructors.
     *  Public: LSPlant's generated hooker class (another dex) calls {@link #callback}. */
    public abstract static class Hook {
        private Method backup;
        private boolean isStatic;
        abstract Object replace(Object[] args) throws Throwable;
        public final Object callback(Object[] args) throws Throwable {return replace(args);}
        final Object original(Object[] args) throws Throwable {
            if(isStatic)return Reflect.invoke(backup,null,args);
            return Reflect.invoke(backup,args[0],Arrays.copyOfRange(args,1,args.length));
        }
    }

    static void install(Member target,Hook hook,Reflect.Changes changes) throws Throwable {
        if(!ready)throw new IllegalStateException("hook engine unavailable");
        Method callback=Hook.class.getDeclaredMethod("callback",Object[].class);
        Method backup=hook(target,hook,callback);
        if(backup==null)throw new IllegalStateException("hook failed: "+target);
        backup.setAccessible(true);
        hook.backup=backup;hook.isStatic=Modifier.isStatic(target.getModifiers());
        changes.add(()->unhook(target));
    }

    private HookEngine(){}
}
