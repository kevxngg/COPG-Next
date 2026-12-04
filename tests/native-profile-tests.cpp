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
static_assert(sizeof(extraBuildFields)/sizeof(extraBuildFields[0]) == 12);
