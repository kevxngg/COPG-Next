#pragma once
// GPU identity profiles: tag `gpu=<key>` selects an entry of module/GPU/manifest.json (the original's
// public format: [{key,name,renderer,vendor,vendor_id}], plus the optional Next field device_id).
// Everything is validated here; an invalid or unknown entry disables the GPU spoof (fail closed).
#include <cstdint>
#include <string>
#include <string_view>
#include "json.hpp"

namespace copg {
struct GpuIdentity {
    std::string vendor, renderer;
    uint32_t vk_vendor = 0, vk_device = 0;  // 0 = keep the real value
};

constexpr bool validGpuKey(std::string_view key) {
    if (key.empty() || key.size() > 32) return false;
    for (char c : key) if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_')) return false;
    return true;
}

// Printable ASCII only, 1..max bytes: these strings are returned to the app from glGetString/Vulkan.
constexpr bool validGpuText(std::string_view text, size_t max) {
    if (text.empty() || text.size() > max) return false;
    for (char c : text) if (c < 0x20 || c > 0x7e) return false;
    return true;
}

// "0x5143" / "5143" (hex) → value; 0 and anything else invalid → false.
constexpr bool parseGpuId(std::string_view text, uint32_t& out) {
    if (text.size() > 2 && text[0] == '0' && (text[1] == 'x' || text[1] == 'X')) text.remove_prefix(2);
    if (text.empty() || text.size() > 8) return false;
    uint32_t value = 0;
    for (char c : text) {
        int digit = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1;
        if (digit < 0) return false;
        value = value * 16 + static_cast<uint32_t>(digit);
    }
    if (!value) return false;
    out = value;
    return true;
}

inline bool findGpuModel(const std::string& manifest, std::string_view key, GpuIdentity& out) {
    if (!validGpuKey(key)) return false;
    const auto parsed = nlohmann::json::parse(manifest, nullptr, false);
    const auto& doc = parsed.is_object() && parsed.contains("models") ? parsed["models"] : parsed;
    if (!doc.is_array()) return false;
    for (const auto& row : doc) {
        if (!row.is_object() || !row.contains("key") || !row["key"].is_string() || row["key"].get<std::string>() != key) continue;
        auto text = [&](const char* field, std::string& dst, size_t max) {
            if (!row.contains(field)) return true;
            if (!row[field].is_string()) return false;
            dst = row[field].get<std::string>();
            return validGpuText(dst, max);
        };
        auto id = [&](const char* field, uint32_t& dst) {
            if (!row.contains(field)) return true;
            return row[field].is_string() && parseGpuId(row[field].get<std::string>(), dst);
        };
        GpuIdentity g;
        if (!text("vendor", g.vendor, 63) || !text("renderer", g.renderer, 127) ||
            !id("vendor_id", g.vk_vendor) || !id("device_id", g.vk_device)) return false;
        if (g.renderer.empty() && g.vendor.empty()) return false;
        out = g;
        return true;
    }
    return false;
}
}  // namespace copg
