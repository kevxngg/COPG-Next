# Automatic device photo implementation plan

**Goal:** Resolve detected Android brand/model to a complete photo automatically; persist and reuse offline without blocking navigation.
**Architecture:** Existing getprop snapshot; lazy local Google Play model-name shard, bundled images first, exact-title Wikimedia/Commons lookup, bounded raster download via root bridge to single persistent current-image cache. No native/runtime/profile changes. Hardware codes not guaranteed commercially named, and unavailable/ambiguous images retain fallback.

User delegated implementation. Use Superpowers inline execution and tests first; review before completion.

- [x] Test identity matching, dedupe, positive/negative cache, stale UI, image URL limits and mismatched variants; implement lazy service and bridge cache.
- [x] Connect only This phone visible avatar, attribution, full-image fitting. Preserve cache on module update.
- [x] Test actual phone network/cache/offline/relaunch, config hashes unchanged and navigation with74 fixture packages; build test3 ZIP and verify installed hashes, restore debug and deliver report.

Network sends brand/commercial model only, no IDs/apps/serial/location. Commons free-photo licensing/author recorded and accessible. Only trusted HTTPS endpoints, bounded JSON and <=256KiB raster thumbnails, strict shell quoting, timeouts. Success is indefinitely reused; network failure backs off1hour, not found7days. One cached image+metadata so storage remains bounded. No CORS proxy, scraping or persistent workers.

Completed with 36 Node tests, 33 JS syntax checks, physical curl and fetch fallback downloads, fresh-session offline cache (0 requests), stale-row lifecycle, installer cache-copy exercise, and 74-package/40-switch phone measurement: 0 layout passes, 0 long tasks, maximum handler4.1ms. Hardware Redmi Note13; additional network query Pixel8 only, without spoofing. test3 ZIP and installed UI verified by SHA256; engine unchanged; user config/list byte-exact; technical query cache removed and manager debugging restored. Review found and fixed single-file A→B→A invalidation and model-suffix matching regressions. Bundled current-hardware detection also bypasses networking before a card model is populated. See workspace outputs report for evidence and limitations.
