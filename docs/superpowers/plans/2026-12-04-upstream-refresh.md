# Upstream refresh implementation plan

> Execute inline using executing-plans and test-driven-development; independently audit the original and reusable open-source modules. User delegated design and explicitly authorized installation and GitHub publication.

**Goal:** Install and inspect the latest official COPG, carry supported improvements into Next, refresh its package catalog and publish reproducible source and verified changes to kevxngg/COPG-Next.

**Architecture:** Keep Next's lightweight UI and independently implemented engine. Compare the verified official v7.8.2 asset and live UI against source capabilities. Both use internal id COPG, so inspect the original temporarily and restore Next using a complete verified snapshot. Keep user scopes byte-exact; test only diagnostic packages. Add missing source-backed behavior incrementally with tests. Never present closed/PRO features as implemented or alter original license checks.

**Tech stack:** Android13 ARM64/KernelSU/ZygiskNext, ADB, C++17/NDK29, Java/D8 API31, framework-free WebView, Node tests, GitHub CLI.

## Constraints and review focus

- No spoof activation on user apps, global network redirects or newly enabled global hooks. Original VD remains untouched.
- Back up Next, sidecar configuration and pending-module state before replacing anything. Stage official defaults with zero target apps and global options off before activation. Avoid full kernel reboot while root persistence is uncertain; use supported soft-reboot only if activation requires it.
- Commit project source only; never backups, phone configs, identifiers, tokens, compiled private binaries or downloaded assets with unverified provenance.
- Package presets must be visible separately from enabled app settings. Fresh installation, catalog refresh and GitHub sync must not silently activate apps or discard custom profiles.
- Preserve custom fields/unknown tags. Test name/key collisions, malformed profiles, partial sync failures, absent native support and runtime control app isolation.

## Tasks

- [ ] 1. Verify official asset SHA256 and latest tag; complete backup/hash manifest; install original temporarily with clean scopes; inspect live free/locked options and source availability; restore Next and verify scope/native hashes.
- [ ] 2. Publish current tested Next work, including safe disabled defaults and a separate up-to-date package preset catalog. Add tests first for catalog visibility/inertness and safe refresh/sync; preserve existing users' own configuration. Verify and push an initial checkpoint.
- [ ] 3. Resolve source-backed compatibility gaps found by audit (initial targets: independent PRODUCT/DEVICE fields, BASE_OS, validated existing custom properties, exact per-app Android ID), with Node/native regressions and diagnostic-only phone tests. Document all official-only functions and reasons source is unavailable.
- [ ] 4. Review current modules/forks with pinned commits/licenses and implement reusable improvements where they fit this engine; do not install unrelated modules or transfer closed binaries. Record evidence and any feature still requiring a separate engine or license.
- [ ] 5. Build a reproducible updated Next ZIP, install it with user scopes preserved, test all affected paths plus 74+ package navigation, restore temporary manager debugging, review the complete diff and publish final source/validation to GitHub. Report exact completed features and remaining differences honestly.

## Ledger

Initial state: JSON branch306ec8d equals origin/JSON; many uncommitted authorized Next changes from previous requests; latest phone Next0.2.0-test3, config/list hashes saved under work/auto-device-photo. Official latest7.8.2 asset matches SHA25662ba14b37c837cc1f3e3f350275dd8d759a24a091bafacfcb5543f1197c618bd. Original COPG-VD6.20 present separately. GitHub kevxngg authenticated with write permission. No AGENTS.md found in repo or ancestor paths.

Ruling: reuse current checkout and branch, preserve all existing authorized work; publish progressively as user requested. Use work/upstream-refresh for private diagnostics and ledger scratch, outside the repository. Native source newer than historical public snapshots is not assumed to exist.
