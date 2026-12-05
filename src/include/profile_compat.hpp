// COPG Next additions to the recovered upstream snapshot.
#pragma once
#include <cstdint>
#include <cstdio>
#include <string>
#include <string_view>

namespace copg {
constexpr int runtimeReadyMask(int prepared,int allowed){return prepared&allowed&15;}
constexpr bool shortPropertySerial(uint32_t serial){return (serial&(1u<<16))==0;}
constexpr bool validExactAndroidId(std::string_view id) {
    if (id.size()!=16) return false;
    for(char c:id) if(!((c>='0'&&c<='9')||(c>='a'&&c<='f')||(c>='A'&&c<='F')))return false;
    return true;
}
constexpr bool validPropertyOverride(std::string_view key,std::string_view value) {
    if(key.empty()||key.size()>128||value.size()>91)return false;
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
}
