// COPG Next additions to the recovered upstream snapshot.
#pragma once
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <string>
#include <string_view>
#include <unordered_map>

namespace copg {
constexpr int runtimeReadyMask(int prepared,int allowed){return prepared&allowed&15;}
constexpr bool shortPropertySerial(uint32_t serial){return (serial&(1u<<16))==0;}
constexpr bool validExactAndroidId(std::string_view id) {
    if (id.size()!=16) return false;
    for(char c:id) if(!((c>='0'&&c<='9')||(c>='a'&&c<='f')||(c>='A'&&c<='F')))return false;
    return true;
}
constexpr bool validPropertyOverride(std::string_view key,std::string_view value) {
    if(key.empty()||key.size()>128||value.size()>(key.substr(0,3)=="ro."?255u:91u))return false;   // only ro. can be long
    for(char c:key)if(!((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')||c=='_'||c=='.'||c=='-'))return false;
    for(unsigned char c:value)if(c<32||c==127)return false;
    return true;
}
constexpr bool validAppPackage(std::string_view name) {
    if(name.empty()||name.size()>255)return false;
    bool start=true,dot=false;
    for(char c:name){if(c=='.'){if(start)return false;start=true;dot=true;continue;}if(!((c>='a'&&c<='z')||(c>='A'&&c<='Z')||c=='_'||(!start&&c>='0'&&c<='9')))return false;start=false;}
    return dot&&!start;
}
constexpr std::string_view appPackageFromDataDir(std::string_view dir,int uid) {
    if(uid<10000||uid%100000<10000||uid%100000>=90000)return {};
    const int user=uid/100000;
    std::string_view rest;
    if(dir.substr(0,11)=="/data/data/"){if(user!=0)return {};rest=dir.substr(11);return validAppPackage(rest)?rest:std::string_view{};}
    if(dir.substr(0,11)=="/data/user/")rest=dir.substr(11);
    else if(dir.substr(0,14)=="/data/user_de/")rest=dir.substr(14);
    else if(dir.substr(0,12)=="/mnt/expand/"){
        auto slash=dir.find('/',12);if(slash==std::string_view::npos||slash==12)return {};
        auto tail=dir.substr(slash);
        if(tail.substr(0,6)=="/user/")rest=tail.substr(6);
        else if(tail.substr(0,9)=="/user_de/")rest=tail.substr(9);
        else return {};
    }else return {};
    auto slash=rest.find('/');if(slash==std::string_view::npos||slash==0||slash>5)return {};
    int statedUser=0;for(char c:rest.substr(0,slash)){if(c<'0'||c>'9')return {};statedUser=statedUser*10+c-'0';}
    rest=rest.substr(slash+1);return statedUser==user&&validAppPackage(rest)?rest:std::string_view{};
}
constexpr bool validCpuKey(std::string_view key) {
    if (key.empty() || key.size() > 40) return false;
    for (char c : key) {
        if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_')) return false;
    }
    return true;
}
constexpr std::string_view cpuKeyOrDefault(std::string_view key) {
    return key.empty() ? "sd8elite" : validCpuKey(key) ? key : "";
}
constexpr bool shouldSpoofAndroidId(bool hasSeed, bool enabled) { return hasSeed && enabled; }
constexpr uint64_t androidIdHash(std::string_view seed, std::string_view package) {
    uint64_t h = 14695981039346656037ULL;
    for (unsigned char c : seed) h = (h ^ c) * 1099511628211ULL;
    h = (h ^ ':') * 1099511628211ULL;
    for (unsigned char c : package) h = (h ^ c) * 1099511628211ULL;
    h += 0x9E3779B97F4A7C15ULL;
    h = (h ^ (h >> 30)) * 0xBF58476D1CE4E5B9ULL;
    h = (h ^ (h >> 27)) * 0x94D049BB133111EBULL;
    return h ^ (h >> 31);
}
inline std::string deriveAndroidId(std::string_view seed, std::string_view package) {
    if (seed.empty()) return {};
    char hex[17];
    std::snprintf(hex, sizeof(hex), "%016llx", static_cast<unsigned long long>(androidIdHash(seed, package)));
    return hex;
}
// Chip (ro.soc.model) → ro.board.platform, only values read on real phones. An unknown chip keeps the
// phone's own value: a made-up platform name would stand out more than the real one.
struct ChipPlatform { std::string_view soc, platform; };
inline constexpr ChipPlatform chipPlatforms[] = {
    {"SM8250", "kona"}, {"SM8350", "lahaina"}, {"SM8450", "taro"}, {"SM8475", "taro"}, {"SM8550", "kalama"},
    {"SM8650", "pineapple"}, {"SM8750", "sun"}, {"SM7750", "sun"}, {"SM8850", "canoe"},
    {"MT6983", "mt6983"}, {"MT6899", "mt6899"}, {"Tensor G4", "zumapro"}, {"Tensor G5", "laguna"}
};
constexpr std::string_view chipPlatform(std::string_view soc) {
    for (const auto& row : chipPlatforms) if (row.soc == soc) return row.platform;
    // "SM8750-AB" is the same chip as "SM8750".
    const auto dash = soc.find('-');
    if (dash == std::string_view::npos) return {};
    for (const auto& row : chipPlatforms) if (row.soc == soc.substr(0, dash)) return row.platform;
    return {};
}
// CPU model (cpu=<key>) → the chip it belongs to, as phones with it report it. A CPU without a row has no
// value read on a real phone: the app keeps the chip of its device profile. Same chips as SOC_CPU in copg-data.js.
struct CpuChip { std::string_view key, soc, maker; };
inline constexpr CpuChip cpuChips[] = {
    {"sd8elite_g5", "SM8850", "QTI"}, {"sd8elite", "SM8750", "QTI"}, {"sd8gen3", "SM8650", "QTI"},
    {"sd8gen2", "SM8550", "QTI"}, {"sd8plusgen1", "SM8475", "QTI"}, {"sd8gen1", "SM8450", "QTI"},
    {"sd888", "SM8350", "QTI"}, {"sd865", "SM8250", "QTI"}, {"tensor_g5", "Tensor G5", "Google"}
};
constexpr const CpuChip* findCpuChip(std::string_view key) {
    for (const auto& row : cpuChips) if (row.key == key) return &row;
    return nullptr;
}
// "SM8750-AB" in a profile already is "SM8750".
constexpr bool sameChip(std::string_view profile, std::string_view soc) { return profile.substr(0, profile.find('-')) == soc; }
// Android loads "<library>.<ro.board.platform>.so" inside the app when the specific property is empty.
// The platform may only be faked when no graphics library of this phone is found that way.
struct PlatformLoaders { bool egl_prop, vulkan_prop, gralloc_prop, egl_file, vulkan_file, gralloc_file, modern_mapper; };
constexpr bool platformSpoofSafe(const PlatformLoaders& l) {
    return (l.egl_prop || !l.egl_file) && (l.vulkan_prop || !l.vulkan_file) &&
           (l.gralloc_prop || !l.gralloc_file || l.modern_mapper);
}
struct ExtraBuildField { const char* key; const char* property; bool version; };
inline constexpr ExtraBuildField extraBuildFields[] = {
    {"BOARD", "ro.product.board", false}, {"HARDWARE", "ro.hardware", false},
    {"ID", "ro.build.id", false}, {"DISPLAY", "ro.build.display.id", false},
    {"BOOTLOADER", "ro.bootloader", false}, {"TAGS", "ro.build.tags", false},
    {"TYPE", "ro.build.type", false}, {"INCREMENTAL", "ro.build.version.incremental", true},
    {"SECURITY_PATCH", "ro.build.version.security_patch", true},
    {"CODENAME", "ro.build.version.codename", true},
    {"SOC_MANUFACTURER", "ro.soc.manufacturer", false}, {"SOC_MODEL", "ro.soc.model", false},
    {"BASE_OS", "ro.build.version.base_os", true}, {"RADIO", "gsm.version.baseband", false},
    {"SKU", "ro.boot.hardware.sku", false}, {"ODM_SKU", "ro.boot.product.hardware.sku", false}
};
// USB functions as they read with debugging off: "mtp,adb" -> "mtp", "adb" -> "none".
inline std::string usbWithoutAdb(std::string_view value) {
    std::string out;
    for (size_t start = 0; start <= value.size();) {
        const size_t comma = std::min(value.find(',', start), value.size());
        const std::string_view item = value.substr(start, comma - start);
        if (!item.empty() && item != "adb") { if (!out.empty()) out += ','; out += item; }
        start = comma + 1;
    }
    return out.empty() ? "none" : out;
}
// Android keeps a copy of the identity per partition (ro.product.vendor.model, ro.odm.build.fingerprint...).
// Adds to `props` the copies of the values it already has. A property the profile sets itself is kept, and
// only names for which exists(name) is true are added.
template <class Exists>
void mirrorPartitionProperties(std::unordered_map<std::string, std::string>& props, Exists exists) {
    const auto value = [&](const std::string& name) { const auto it = props.find(name); return it == props.end() ? std::string() : it->second; };
    const auto add = [&](const std::string& name, const std::string& v) { if (!props.count(name) && exists(name.c_str())) props.emplace(name, v); };
    static constexpr const char* partitions[] = {"system", "system_ext", "product", "vendor", "odm", "bootimage", "vendor_dlkm", "odm_dlkm", "system_dlkm"};
    for (const char* field : {"brand", "device", "manufacturer", "model", "name"}) {
        const std::string v = value(std::string("ro.product.") + field);
        if (!v.empty()) for (const char* p : partitions) add(std::string("ro.product.") + p + "." + field, v);
    }
    const auto build = [&](const char* field, const std::string& v) {
        if (v.empty()) return;
        add(std::string("ro.build.") + field, v);
        for (const char* p : partitions) add(std::string("ro.") + p + ".build." + field, v);
    };
    for (const char* field : {"fingerprint", "id", "tags", "type", "version.incremental"}) build(field, value(std::string("ro.build.") + field));
    const std::string release = value("ro.build.version.release"), sdk = value("ro.build.version.sdk");
    for (const char* field : {"version.release", "version.release_or_codename", "version.release_or_preview_display"}) build(field, release);
    build("version.sdk", sdk);
    if (!sdk.empty()) build("version.sdk_full", sdk + ".0");
    if (!value("ro.product.device").empty()) add("ro.build.product", value("ro.product.device"));
    // Names only some makers add. The profile has no value for them, so they read empty like on phones without them.
    if (!value("ro.product.model").empty()) { add("ro.product.marketname", ""); add("ro.product.mod_device", ""); }
    // brand/product/device:release/id/incremental:type/tags -> "product-type release id incremental tags"
    std::string part[8]; int n = 0; bool ok = true;
    for (char c : value("ro.build.fingerprint")) {
        if (c != '/' && c != ':') { part[n] += c; continue; }
        if (n == 7 || c != "//://:/"[n]) { ok = false; break; }
        n++;
    }
    if (ok && n == 7) {
        add("ro.build.description", part[1] + "-" + part[6] + " " + part[3] + " " + part[4] + " " + part[5] + " " + part[7]);
        add("ro.build.flavor", part[1] + "-" + part[6]);
    }
}
}
