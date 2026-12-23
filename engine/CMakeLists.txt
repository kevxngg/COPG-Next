# COPG hook engine: liblsplant.so (LGPL-3.0, unmodified, replaceable) + libcopghook.so (Apache-2.0 bridge
# with ShadowHook/xDL compiled in, both MIT). Sources come from tools/fetch-engine.py at pinned commits.
# Configure with the NDK toolchain, ANDROID_ABI=arm64-v8a or armeabi-v7a, ANDROID_STL=c++_static, -DCOPG_ENGINE_SRC=<.build/engine-src>.
cmake_minimum_required(VERSION 3.28)  # LSPlant uses C++20 named modules
project(copg_engine C CXX)

if(NOT COPG_ENGINE_SRC)
    message(FATAL_ERROR "Set COPG_ENGINE_SRC to the directory written by tools/fetch-engine.py")
endif()
# ShadowHook supports arm64-v8a and armeabi-v7a only (no x86).
if(ANDROID_ABI STREQUAL "arm64-v8a")
    set(SH_ARCH arm64)
elseif(ANDROID_ABI STREQUAL "armeabi-v7a")
    set(SH_ARCH arm)
else()
    message(FATAL_ERROR "The hook engine is built for arm64-v8a and armeabi-v7a only")
endif()
if(NOT ANDROID_STL STREQUAL "c++_static")
    message(FATAL_ERROR "Use ANDROID_STL=c++_static: a shared libc++ could clash with the app's own copy")
endif()

set(PAGE_FLAGS -Wl,-z,max-page-size=16384 -Wl,--build-id=sha1)

# LSPlant as a shared library, built by its own CMake (also builds DexBuilder statically into it).
set(LSPLANT_BUILD_SHARED ON CACHE BOOL "" FORCE)
set(DEBUG_SYMBOLS_PATH ${CMAKE_BINARY_DIR}/symbols)
add_subdirectory(${COPG_ENGINE_SRC}/lsplant/lsplant/src/main/jni lsplant)
target_link_options(lsplant PRIVATE ${PAGE_FLAGS} -Wl,--exclude-libs,ALL)

# ShadowHook v1.0.10 + its bundled xDL, static and hidden inside libcopghook.so. sh_jni.c (its Java API) is left out.
set(SH ${COPG_ENGINE_SRC}/shadowhook/shadowhook/src/main/cpp)
file(GLOB SH_SOURCES ${SH}/*.c ${SH}/arch/${SH_ARCH}/*.c ${SH}/common/*.c ${SH}/third_party/*/*.c)
list(FILTER SH_SOURCES EXCLUDE REGEX "/(sh_jni|xdl)\\.c$")
list(APPEND SH_SOURCES ${CMAKE_CURRENT_SOURCE_DIR}/xdl_prefix.c)  # xdl.c + a .symtab prefix lookup
add_library(shadowhook_static STATIC ${SH_SOURCES})
target_compile_options(shadowhook_static PRIVATE -std=c17 -Oz -fvisibility=hidden -ffunction-sections -fdata-sections -w)
target_include_directories(shadowhook_static PUBLIC ${SH}/include ${SH}/third_party/xdl PRIVATE ${SH} ${SH}/arch/${SH_ARCH} ${SH}/common ${SH}/third_party/bsd ${SH}/third_party/lss)

add_library(copghook SHARED copg_hook.cpp)
set_target_properties(copghook PROPERTIES CXX_STANDARD 20 CXX_STANDARD_REQUIRED ON)
target_compile_options(copghook PRIVATE -Os -fvisibility=hidden -fno-exceptions -fno-rtti -Wall -Wextra -Werror)
target_link_libraries(copghook PRIVATE lsplant shadowhook_static log)
target_link_options(copghook PRIVATE ${PAGE_FLAGS} -Wl,--exclude-libs,ALL -Wl,--gc-sections -s)
