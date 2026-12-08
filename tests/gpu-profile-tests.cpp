// GPU identity profile parsing (src/include/gpu_profile.hpp). Built and run by the checks workflow.
#include <cassert>
#include <cstdio>
#include "gpu_profile.hpp"
using namespace copg;

static_assert(validGpuKey("adreno830"));
static_assert(validGpuKey("mali_g720"));
static_assert(!validGpuKey(""));
static_assert(!validGpuKey("Adreno830"));
static_assert(!validGpuKey("../adreno"));
static_assert(!validGpuKey("adreno;id"));
static_assert(validGpuText("Adreno (TM) 830", 127));
static_assert(!validGpuText("bad\nline", 127));
static_assert(!validGpuText("", 127));

int main() {
    uint32_t v = 0;
    assert(parseGpuId("0x5143", v) && v == 0x5143);
    assert(parseGpuId("44050A31", v) && v == 0x44050A31);
    assert(!parseGpuId("0x", v) && !parseGpuId("0x0", v) && !parseGpuId("0x123456789", v) && !parseGpuId("zz", v));

    // The original's public format (top-level array) and Next's optional device_id.
    const std::string original = R"([
      { "key": "adreno830", "name": "Adreno 830", "renderer": "Adreno (TM) 830", "vendor": "Qualcomm", "vendor_id": "0x5143" },
      { "key": "adreno840", "name": "Adreno 840", "renderer": "Adreno (TM) 840", "vendor": "Qualcomm", "vendor_id": "0x5143", "device_id": "0x44070041" }
    ])";
    GpuIdentity g;
    assert(findGpuModel(original, "adreno830", g));
    assert(g.renderer == "Adreno (TM) 830" && g.vendor == "Qualcomm" && g.vk_vendor == 0x5143 && g.vk_device == 0);
    assert(findGpuModel(original, "adreno840", g) && g.vk_device == 0x44070041);
    assert(!findGpuModel(original, "adreno999", g));
    assert(!findGpuModel(original, "../x", g));
    assert(findGpuModel(R"({"models":[{"key":"x","renderer":"R"}]})", "x", g) && g.renderer == "R" && g.vendor.empty());

    // Fail closed on malformed rows: the spoof must not apply half a profile.
    GpuIdentity untouched; untouched.renderer = "keep";
    GpuIdentity out = untouched;
    assert(!findGpuModel(R"([{"key":"x","renderer":"a\nb"}])", "x", out) && out.renderer == "keep");
    assert(!findGpuModel(R"([{"key":"x","renderer":"R","vendor_id":5143}])", "x", out));
    assert(!findGpuModel(R"([{"key":"x","renderer":"R","device_id":"0xZZ"}])", "x", out));
    assert(!findGpuModel(R"([{"key":"x"}])", "x", out));
    assert(!findGpuModel("not json", "x", out));
    assert(!findGpuModel("", "x", out));
    // Driver strings and Vulkan versions (optional, validated like the rest).
    uint32_t api = 0;
    assert(parseVkVersion("1.3.284", api) && api == ((1u << 22) | (3u << 12) | 284u));
    assert(!parseVkVersion("1.3", api) && !parseVkVersion("4.0.0", api) && !parseVkVersion("1..2", api) && !parseVkVersion("1.3.x", api));
    assert(findGpuModel(R"([{"key":"v","renderer":"R","gl_version":"OpenGL ES 3.2 V@0800.0","glsl_version":"OpenGL ES GLSL ES 3.20","egl_version":"1.5","vk_api_version":"1.3.295"}])", "v", g));
    assert(g.gl_version == "OpenGL ES 3.2 V@0800.0" && g.egl_version == "1.5" && g.vk_api == ((1u << 22) | (3u << 12) | 295u) && g.vk_driver == 0);
    assert(!findGpuModel(R"([{"key":"v","renderer":"R","vk_api_version":"9.9"}])", "v", out));
    assert(!findGpuModel(R"([{"key":"v","renderer":"R","gl_version":"bad\nversion"}])", "v", out));
    std::puts("gpu profile tests passed");
    return 0;
}
