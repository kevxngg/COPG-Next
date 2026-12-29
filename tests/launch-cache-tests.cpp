// Per-launch config shortcuts (src/include/launch_cache.hpp). Built and run by the checks workflow.
#undef NDEBUG
#include <cassert>
#include <cstdio>
#include <string>
#include "launch_cache.hpp"
using namespace copg;

static void unlistedAppsSkipTheParse() {
    const std::string config = "{\"PACKAGES_A\":[\"com.example.a:cow\"],\"cpu_spoof\":{\"blacklist\":[\"com.example.b\"]}}";
    assert(mayMentionPackage(config, "com.example.a") && mayMentionPackage(config, "com.example.b"));
    assert(!mayMentionPackage(config, "com.example.c"));
    assert(mayMentionPackage(config, "com.example"));               // a longer name contains it: parse and decide
    assert(mayMentionPackage("[\"com\\u002eexample.c\"]", "com.example.c"));   // escaped text cannot be searched
    assert(!mayMentionPackage("", "com.example.a"));
}

static void packageLookupKeepsGroupOrder() {
    PackageIndex<std::string> index;
    assert(!index.find("com.example.a"));
    index.add("com.example.a", 0, "first");
    index.add("com.example.a", 0, "repeated");   // same group: the last entry wins
    index.add("com.example.a", 1, "later");      // another group: the first group wins
    index.add("com.example.b", 1, "b");
    const auto* a = index.find("com.example.a");
    assert(a && a->device == 0 && a->flags == "repeated");
    const auto* b = index.find("com.example.b");
    assert(b && b->device == 1 && b->flags == "b");
    assert(!index.find("com.example"));
}

int main() {
    unlistedAppsSkipTheParse();
    packageLookupKeepsGroupOrder();
    std::puts("launch cache: ok");
}
