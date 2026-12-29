// Shortcuts for work that would otherwise repeat on every app launch.
#pragma once
#include <cstddef>
#include <string>
#include <string_view>
#include <unordered_map>
#include <utility>

namespace copg {
// Most launched apps are not in COPG.json: a plain search tells them apart without parsing it.
// May say true for an unlisted app (part of a longer name, or escaped text); never false for a listed one.
inline bool mayMentionPackage(std::string_view config, std::string_view package) {
    return config.find(package) != std::string_view::npos || config.find("\\u") != std::string_view::npos;
}

// package name -> its device group and flags. A package listed in several groups belongs to the first
// one added; repeated inside one group, its last entry wins.
template <class Flags>
class PackageIndex {
public:
    struct Entry { size_t device; Flags flags; };
    void add(const std::string& package, size_t device, Flags flags) {
        auto it = entries_.find(package);
        if (it == entries_.end()) entries_.emplace(package, Entry{device, std::move(flags)});
        else if (it->second.device == device) it->second.flags = std::move(flags);
    }
    const Entry* find(const std::string& package) const {
        auto it = entries_.find(package);
        return it == entries_.end() ? nullptr : &it->second;
    }
private:
    std::unordered_map<std::string, Entry> entries_;
};
}
