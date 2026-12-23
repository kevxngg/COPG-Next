// COPG Next controller (root daemon started by service.sh).
//
// Applies per-app comfort tweaks while a tagged app is running and restores them afterwards:
//   dab   -> disable auto-brightness   (screen_brightness_mode 0)
//   dnd   -> do-not-disturb            (cmd notification set_dnd priority)
//   nolog -> stop logd
//   kso   -> keep screen on            (screen_off_timeout 300000000)
//
// Battery: one thread, blocked in poll(). With no tweak-tagged app in COPG.json it never wakes
// up except for config changes. With tagged apps it checks every 2 s by reading
// /proc/<pid>/oom_score_adj (no dumpsys, no shell, no binder calls), so a check costs well
// under a millisecond. The original settings are backed up on disk before a tweak is applied,
// restored when no tagged app is active, on SIGTERM, and on the next start after a crash.
#include <algorithm>
#include <atomic>
#include <cerrno>
#include <chrono>
#include <climits>
#include <csignal>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <dirent.h>
#include <fcntl.h>
#include <fstream>
#include <iostream>
#include <map>
#include <poll.h>
#include <set>
#include <string>
#include <sys/file.h>
#include <sys/inotify.h>
#include <sys/stat.h>
#include <unistd.h>
#include <unordered_map>
#include "json.hpp"

using json = nlohmann::json;

namespace {
const char* const kModuleDir = "/data/adb/modules/COPG";
const char* const kConfigName = "COPG.json";
const std::string kConfigPath = std::string(kModuleDir) + "/" + kConfigName;
const std::string kDefaults = "/data/adb/copg_defaults";
const std::set<std::string> kKnownTweaks = {"dab", "dnd", "nolog", "kso"};
constexpr int kPollMs = 2000;          // check interval while a tweak-tagged app exists
constexpr int kDebounceChecks = 2;     // a new tweak set must be seen twice before it is applied
constexpr int kActiveAdj = 900;        // oom_score_adj below this = running (cached apps are >= 900)

std::atomic<bool> g_stop{false};
void onSignal(int) { g_stop.store(true); }

void log(const std::string& line) {
    char stamp[32];
    time_t now = time(nullptr);
    struct tm tm{};
    localtime_r(&now, &tm);
    strftime(stamp, sizeof stamp, "%m-%d %H:%M:%S", &tm);
    std::cout << stamp << ' ' << line << std::endl;
}

bool exists(const std::string& path) { struct stat st{}; return stat(path.c_str(), &st) == 0; }

std::string trim(const std::string& s) {
    size_t a = s.find_first_not_of(" \t\r\n");
    if (a == std::string::npos) return "";
    return s.substr(a, s.find_last_not_of(" \t\r\n") - a + 1);
}

std::string run(const std::string& cmd) {
    std::string out;
    FILE* pipe = popen((cmd + " 2>/dev/null").c_str(), "r");
    if (!pipe) return out;
    char buf[256];
    while (fgets(buf, sizeof buf, pipe)) out += buf;
    pclose(pipe);
    return out;
}

bool runOk(const std::string& cmd) { return system((cmd + " >/dev/null 2>&1").c_str()) == 0; }

bool readSmall(const char* path, char* buf, size_t cap) {
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd < 0) return false;
    ssize_t n = read(fd, buf, cap - 1);
    close(fd);
    if (n <= 0) return false;
    buf[n] = 0;
    return true;
}

// "pkg:tag1:tag2" -> pkg, {tag1, tag2}
std::string splitTags(const std::string& entry, std::set<std::string>& tags) {
    size_t colon = entry.find(':');
    std::string name = trim(entry.substr(0, colon));
    while (colon != std::string::npos) {
        size_t next = entry.find(':', colon + 1);
        std::string tag = trim(entry.substr(colon + 1, next == std::string::npos ? std::string::npos : next - colon - 1));
        if (!tag.empty()) tags.insert(tag);
        colon = next;
    }
    return name;
}

class Controller {
public:
    // package -> tweak tags it requests while running
    std::map<std::string, std::set<std::string>> wanted;
    // package -> its app ID (uid % 100000), from the owner of /data/data/<pkg>. A process only counts
    // when its uid matches: any app can name its process after a tagged game, but not take its uid.
    std::map<std::string, uid_t> app_ids;
    std::set<std::string> applied;

    bool loadConfig() {
        std::ifstream in(kConfigPath);
        if (!in) { wanted.clear(); return true; }  // no config: nothing tagged
        json config;
        try { in >> config; } catch (const std::exception& e) { log(std::string("Invalid COPG.json, keeping previous tweaks: ") + e.what()); return false; }
        std::map<std::string, std::set<std::string>> next;
        auto take = [&](const json& list) {
            if (!list.is_array()) return;
            for (const auto& item : list) {
                if (!item.is_string()) continue;
                std::set<std::string> tags, tweaks;
                std::string name = splitTags(item.get<std::string>(), tags);
                for (const auto& t : tags) if (kKnownTweaks.count(t)) tweaks.insert(t);
                if (!name.empty() && !tweaks.empty()) next[name].insert(tweaks.begin(), tweaks.end());
            }
        };
        if (config.is_object()) {
            for (auto it = config.begin(); it != config.end(); ++it) {
                const std::string& key = it.key();
                if (key.rfind("PACKAGES_", 0) == 0 && !(key.size() >= 7 && key.compare(key.size() - 7, 7, "_DEVICE") == 0)) take(it.value());
            }
            if (config.contains("cpu_spoof") && config["cpu_spoof"].is_object() && config["cpu_spoof"].contains("cpu_only_packages"))
                take(config["cpu_spoof"]["cpu_only_packages"]);
        }
        wanted.swap(next);
        resolveAppIds();
        log("Config loaded: " + std::to_string(wanted.size()) + " app(s) with tweaks");
        return true;
    }

    void resolveAppIds() {
        app_ids.clear();
        for (const auto& [pkg, tags] : wanted) {
            if (pkg.find('/') != std::string::npos || pkg.find("..") != std::string::npos) continue;
            struct stat st{};
            if (stat(("/data/data/" + pkg).c_str(), &st) == 0 && st.st_uid >= 10000) app_ids[pkg] = st.st_uid % 100000;
        }
    }

    // Union of the tweaks of every tagged app that has a non-cached process.
    std::set<std::string> desired() const {
        std::set<std::string> out;
        if (wanted.empty()) return out;
        DIR* proc = opendir("/proc");
        if (!proc) return out;
        char path[64], cmd[256], adj[16];
        while (dirent* e = readdir(proc)) {
            if (e->d_name[0] < '1' || e->d_name[0] > '9') continue;
            snprintf(path, sizeof path, "/proc/%s/cmdline", e->d_name);
            if (!readSmall(path, cmd, sizeof cmd)) continue;
            std::string name(cmd);                     // stops at the first NUL
            size_t colon = name.find(':');             // "pkg:service" processes count for pkg
            if (colon != std::string::npos) name.resize(colon);
            auto it = wanted.find(name);
            if (it == wanted.end()) continue;
            auto id = app_ids.find(name);
            if (id == app_ids.end()) {
                // Installed after the config was read: resolve it now (cheap, rare).
                const_cast<Controller*>(this)->resolveAppIds();
                id = app_ids.find(name);
                if (id == app_ids.end()) continue;
            }
            snprintf(path, sizeof path, "/proc/%s", e->d_name);
            struct stat owner{};
            if (stat(path, &owner) != 0 || owner.st_uid % 100000 != id->second) continue;
            bool subset = true;
            for (const auto& t : it->second) if (!out.count(t)) { subset = false; break; }
            if (subset) continue;
            snprintf(path, sizeof path, "/proc/%s/oom_score_adj", e->d_name);
            if (!readSmall(path, adj, sizeof adj) || atoi(adj) >= kActiveAdj) continue;
            out.insert(it->second.begin(), it->second.end());
        }
        closedir(proc);
        return out;
    }

    void sync(const std::set<std::string>& want) {
        for (const auto& t : want) if (!applied.count(t)) { apply(t); applied.insert(t); log("Applied tweak: " + t); }
        for (auto it = applied.begin(); it != applied.end();) {
            if (want.count(*it)) { ++it; continue; }
            restore(*it);
            log("Restored tweak: " + *it);
            it = applied.erase(it);
        }
    }

    // Undo whatever a previous instance left applied (crash, reboot while a game ran).
    void recoverLeftovers() {
        bool any = false;
        if (exists(kDefaults + ".brightness")) { restore("dab"); any = true; }
        if (exists(kDefaults + ".dnd")) { restore("dnd"); any = true; }
        if (exists(kDefaults + ".timeout")) { restore("kso"); any = true; }
        if (exists(kDefaults + ".nolog")) { restore("nolog"); any = true; }
        if (any) log("Recovered leftover system settings");
    }

private:
    void backupOnce(const std::string& suffix, const std::string& getCmd) {
        const std::string path = kDefaults + suffix;
        if (exists(path)) return;
        std::string value = trim(run(getCmd));
        if (value.empty() || value == "null") return;
        std::ofstream(path) << value;
        chmod(path.c_str(), 0600);
    }
    std::string backup(const std::string& suffix) {
        std::ifstream in(kDefaults + suffix);
        std::string value;
        if (in) in >> value;
        unlink((kDefaults + suffix).c_str());
        // Only digits are ever written back to settings.
        return !value.empty() && std::all_of(value.begin(), value.end(), ::isdigit) ? value : std::string();
    }
    void apply(const std::string& tag) {
        if (tag == "dab") {
            backupOnce(".brightness", "settings get system screen_brightness_mode");
            runOk("settings put system screen_brightness_mode 0");
        } else if (tag == "dnd") {
            backupOnce(".dnd", "settings get global zen_mode");
            runOk("cmd notification set_dnd priority");
        } else if (tag == "kso") {
            backupOnce(".timeout", "settings get system screen_off_timeout");
            runOk("settings put system screen_off_timeout 300000000");
        } else if (tag == "nolog") {
            std::ofstream(kDefaults + ".nolog") << "1";  // marker: re-enable logd after a crash
            runOk("stop logd");
        }
    }
    void restore(const std::string& tag) {
        if (tag == "dab") {
            std::string v = backup(".brightness");
            if (!v.empty()) runOk("settings put system screen_brightness_mode " + v);
        } else if (tag == "dnd") {
            std::string v = backup(".dnd");
            runOk(v == "1" ? "cmd notification set_dnd priority" : v == "2" ? "cmd notification set_dnd total"
                  : v == "3" ? "cmd notification set_dnd alarms" : "cmd notification set_dnd off");
        } else if (tag == "kso") {
            std::string v = backup(".timeout");
            if (!v.empty()) runOk("settings put system screen_off_timeout " + v);
        } else if (tag == "nolog") {
            runOk("start logd");
            unlink((kDefaults + ".nolog").c_str());
        }
    }
};

// One instance only: service.sh can run again after a soft reboot. flock is released when the
// owner dies, and the lock file sits in the root-only module directory.
int singleInstanceLock() {
    char exe[PATH_MAX];
    ssize_t n = readlink("/proc/self/exe", exe, sizeof exe - 1);
    if (n <= 0) return -1;
    exe[n] = 0;
    std::string path(exe);
    size_t slash = path.rfind('/');
    if (slash == std::string::npos) return -1;
    path = path.substr(0, slash) + "/.controller.lock";
    int fd = open(path.c_str(), O_RDWR | O_CREAT | O_CLOEXEC | O_NOFOLLOW, 0600);
    if (fd < 0) return -1;
    if (flock(fd, LOCK_EX | LOCK_NB) != 0) { int err = errno; close(fd); errno = err == EWOULDBLOCK ? EADDRINUSE : err; return -1; }
    return fd;
}
}  // namespace

int main() {
    // Exit code 3 tells the service.sh watchdog not to restart this copy.
    if (singleInstanceLock() < 0 && errno == EADDRINUSE) { log("Controller already running; exiting"); return 3; }

    struct sigaction sa{};
    sa.sa_handler = onSignal;  // no SA_RESTART: poll() returns EINTR so the loop can exit cleanly
    sigaction(SIGTERM, &sa, nullptr);
    sigaction(SIGINT, &sa, nullptr);
    sigaction(SIGHUP, &sa, nullptr);

    Controller c;
    c.recoverLeftovers();
    c.loadConfig();

    // Only completed writes and atomic replacements (the WebUI writes a temp file and mv's it).
    int inotify = inotify_init1(IN_NONBLOCK | IN_CLOEXEC);
    int watch = inotify >= 0 ? inotify_add_watch(inotify, kModuleDir, IN_CLOSE_WRITE | IN_MOVED_TO | IN_DELETE | IN_MOVED_FROM) : -1;
    if (watch < 0) log(std::string("inotify unavailable (") + strerror(errno) + "), checking the config every poll");
    log("Controller started");

    std::set<std::string> pending;
    int seen = 0;
    time_t lastMtime = 0;
    char events[4096] __attribute__((aligned(__alignof__(inotify_event))));
    while (!g_stop.load()) {
        const bool polling = !c.wanted.empty() || !c.applied.empty();
        pollfd pfd{inotify, POLLIN, 0};
        int ready = watch >= 0 ? poll(&pfd, 1, polling ? kPollMs : -1) : (usleep(kPollMs * 1000), 0);
        if (g_stop.load()) break;

        bool reload = false;
        if (ready > 0) {
            ssize_t len;
            while ((len = read(inotify, events, sizeof events)) > 0) {
                for (char* p = events; p < events + len;) {
                    auto* ev = reinterpret_cast<inotify_event*>(p);
                    if (ev->len && strcmp(ev->name, kConfigName) == 0) reload = true;
                    p += sizeof(inotify_event) + ev->len;
                }
            }
        } else if (watch < 0) {
            struct stat st{};
            time_t m = stat(kConfigPath.c_str(), &st) == 0 ? st.st_mtime : 0;
            if (m != lastMtime) { lastMtime = m; reload = true; }
        }
        if (reload) {
            usleep(150 * 1000);  // let a burst of writes settle
            if (read(inotify, events, sizeof events) < 0) {}  // drain the burst
            c.loadConfig();
            seen = 0;
        }

        std::set<std::string> want = c.desired();
        if (want == c.applied) { seen = 0; continue; }
        if (want != pending) { pending = want; seen = 1; }
        else seen++;
        if (seen >= kDebounceChecks || reload) { c.sync(want); seen = 0; }
    }
    c.sync({});
    log("Controller stopped; settings restored");
    return 0;
}
