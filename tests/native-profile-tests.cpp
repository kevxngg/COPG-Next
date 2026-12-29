#undef NDEBUG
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
// The CPU picked for an app names the whole chip, not only /proc/cpuinfo.
static_assert(findCpuChip("sd8elite")->soc=="SM8750"&&findCpuChip("sd8elite")->maker=="QTI");
static_assert(findCpuChip("tensor_g5")->soc=="Tensor G5"&&findCpuChip("tensor_g5")->maker=="Google");
static_assert(!findCpuChip("9020")&&!findCpuChip(""));                        // no value read on a real phone: keep the profile's
static_assert(sameChip("SM8750-AB","SM8750")&&!sameChip("MT6983","SM8750")&&!sameChip("","SM8750"));
constexpr bool everyCpuChipHasPlatform(){for(const auto& c:cpuChips)if(chipPlatform(c.soc).empty())return false;return true;}
static_assert(everyCpuChipHasPlatform());
// Hiding ADB keeps the other USB functions; ADB alone becomes "none", as on a phone with it off.
#include <cassert>
static void usbHidesAdb(){
    assert(usbWithoutAdb("adb")=="none"&&usbWithoutAdb("mtp,adb")=="mtp"&&usbWithoutAdb("adb,mtp")=="mtp");
    assert(usbWithoutAdb("mtp")=="mtp"&&usbWithoutAdb("")=="none");
}
// Android repeats the identity once per partition: every copy has to follow the profile.
static void partitionPropertiesFollowTheProfile(){
    std::unordered_map<std::string,std::string> p{{"ro.product.model","SM-S938B"},{"ro.product.device","pa3q"},{"ro.build.version.release","15"},
        {"ro.build.version.sdk","35"},{"ro.build.fingerprint","samsung/pa3qxxx/pa3q:15/AP3A.240905.015.A2/S938BXXU1AYA1:user/release-keys"},{"ro.product.vendor.model","chosen"}};
    const auto all=[](const char*){return true;};
    mirrorPartitionProperties(p,all);
    assert(p["ro.product.system.model"]=="SM-S938B"&&p["ro.product.odm.device"]=="pa3q"&&p["ro.build.product"]=="pa3q");
    assert(p["ro.product.vendor.model"]=="chosen");                                  // a profile's own PROPS win
    assert(!p.count("ro.product.system.brand"));                                    // sparse profile: the real value stays
    assert(p["ro.vendor.build.version.release"]=="15"&&p["ro.vendor.build.version.release_or_codename"]=="15"&&p["ro.build.version.release_or_codename"]=="15"&&p["ro.build.version.release_or_preview_display"]=="15");
    assert(p["ro.system.build.version.sdk"]=="35"&&p["ro.build.version.sdk_full"]=="35.0"&&p["ro.odm.build.version.sdk_full"]=="35.0");
    assert(p["ro.system.build.fingerprint"]==p["ro.build.fingerprint"]);
    assert(p["ro.build.description"]=="pa3qxxx-user 15 AP3A.240905.015.A2 S938BXXU1AYA1 release-keys"&&p["ro.build.flavor"]=="pa3qxxx-user");
    assert(p.count("ro.product.marketname")&&p["ro.product.marketname"].empty()&&p["ro.product.mod_device"].empty());   // maker extras: as on a phone without them
    std::unordered_map<std::string,std::string> few{{"ro.product.model","X"}};
    mirrorPartitionProperties(few,[](const char* n){return std::string_view(n)=="ro.product.odm.model";});
    assert(few.size()==2&&few["ro.product.odm.model"]=="X");                        // only what this phone has
    std::unordered_map<std::string,std::string> odd{{"ro.build.fingerprint","not a fingerprint"}};
    mirrorPartitionProperties(odd,all);assert(!odd.count("ro.build.description")&&!odd.count("ro.build.flavor"));
    std::unordered_map<std::string,std::string> none;mirrorPartitionProperties(none,all);assert(none.empty());
}
int main(){usbHidesAdb();partitionPropertiesFollowTheProfile();return 0;}
