// COPG Next additions to the recovered upstream snapshot.
#pragma once
#include <cstdint>
#include <cstdio>
#include <string>
#include <string_view>

namespace copg {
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
    {"SOC_MANUFACTURER", "ro.soc.manufacturer", false}, {"SOC_MODEL", "ro.soc.model", false}
};
}
