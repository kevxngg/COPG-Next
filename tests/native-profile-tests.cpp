#include "profile_compat.hpp"
using namespace copg;
static_assert(validCpuKey("sd8elite"));
static_assert(validCpuKey("dimensity9400plus"));
static_assert(!validCpuKey("../sd8elite"));
static_assert(!validCpuKey("sd8elite;id"));
static_assert(!validCpuKey(""));
static_assert(!validCpuKey("UPPER"));
static_assert(cpuKeyOrDefault("") == "sd8elite");
static_assert(cpuKeyOrDefault("../x").empty());
static_assert(androidIdHash("0123456789abcdef", "com.example.app") == 0x5d0f73aab8753b79ULL);
static_assert(androidIdHash("0123456789abcdef", "com.example.app") != androidIdHash("0123456789abcdef", "com.example.other"));
static_assert(!shouldSpoofAndroidId(true, false));
static_assert(!shouldSpoofAndroidId(false, true));
static_assert(shouldSpoofAndroidId(true, true));
static_assert(sizeof(extraBuildFields)/sizeof(extraBuildFields[0]) == 16);
static_assert(validExactAndroidId("0123456789abcdef"));
static_assert(!validExactAndroidId("0123456789abcdeg"));
static_assert(!validExactAndroidId("short"));
static_assert(validPropertyOverride("ro.product.board","test"));
static_assert(!validPropertyOverride("bad key","test"));
static_assert(!validPropertyOverride("ro.foo",std::string_view("a\0b",3)));
static_assert(appPackageFromDataDir("/data/user/0/com.example.app",10123)=="com.example.app");
static_assert(appPackageFromDataDir("/data/data/com.example.app",10123)=="com.example.app");
static_assert(appPackageFromDataDir("/data/user_de/10/com.example.app",1010123)=="com.example.app");
static_assert(appPackageFromDataDir("/data/user/10/com.example.app",10123).empty());
static_assert(appPackageFromDataDir("/data/user/0/com.example.app:remote",10123).empty());
static_assert(appPackageFromDataDir("/data/user/0/com.example.app",1000).empty());
static_assert(appPackageFromDataDir("/data/user/0/com.example.app",99001).empty());
static_assert(chipPlatform("SM8650")=="pineapple"&&chipPlatform("SM8750-AB")=="sun"&&chipPlatform("Tensor G5")=="laguna");
static_assert(chipPlatform("SM8975").empty()&&chipPlatform("").empty()&&chipPlatform("MT6991").empty());
static_assert(platformSpoofSafe({true,true,false,false,false,true,true}));    // Redmi Note 13: gralloc.bengal.so, mapper 4
static_assert(!platformSpoofSafe({true,false,true,false,true,false,true}));   // vulkan.<platform>.so with no property
static_assert(!platformSpoofSafe({true,true,false,false,false,true,false}));  // old gralloc loader
static_assert(platformSpoofSafe({false,false,false,false,false,false,false}));
static_assert(shortPropertySerial(0));
static_assert(!shortPropertySerial(1u<<16));
static_assert(!shortPropertySerial((80u<<24)|(1u<<16)));
static_assert(runtimeReadyMask(8,8)==8);
static_assert(runtimeReadyMask(15,7)==7);
static_assert(runtimeReadyMask(255,255)==15);
