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

- [x] 1. Verify official asset SHA256 and latest tag; complete backup/hash manifest; install original temporarily with clean scopes; inspect live free/locked options and source availability; restore Next and verify scope/native hashes.
- [x] 2. Publish current tested Next work, including safe disabled defaults and a separate up-to-date package preset catalog. Add tests first for catalog visibility/inertness and safe refresh/sync; preserve existing users' own configuration. Verify and push an initial checkpoint.
- [x] 3. Resolve source-backed compatibility gaps found by audit (initial targets: independent PRODUCT/DEVICE fields, BASE_OS, validated existing custom properties, exact per-app Android ID), with Node/native regressions and diagnostic-only phone tests. Document all official-only functions and reasons source is unavailable.
- [ ] 4. Review current modules/forks with pinned commits/licenses and implement reusable improvements where they fit this engine; do not install unrelated modules or transfer closed binaries. Record evidence and any feature still requiring a separate engine or license.
- [ ] 5. Build a reproducible updated Next ZIP, install it with user scopes preserved, test all affected paths plus 74+ package navigation, restore temporary manager debugging, review the complete diff and publish final source/validation to GitHub. Report exact completed features and remaining differences honestly.

## Ledger

Initial state: JSON branch306ec8d equals origin/JSON; many uncommitted authorized Next changes from previous requests; latest phone Next0.2.0-test3, config/list hashes saved under work/auto-device-photo. Official latest7.8.2 asset matches SHA25662ba14b37c837cc1f3e3f350275dd8d759a24a091bafacfcb5543f1197c618bd. Original COPG-VD6.20 present separately. GitHub kevxngg authenticated with write permission. No AGENTS.md found in repo or ancestor paths.

Ruling: reuse current checkout and branch, preserve all existing authorized work; publish progressively as user requested. Use work/upstream-refresh for private diagnostics and ledger scratch, outside the repository. Native source newer than historical public snapshots is not assumed to exist.

Progress:97bd1fc published the full prior Next work plus inert75-package catalog/safe merge; CI passed. User reprioritized profile-selector photos: captured physical before/after, reused DeviceArt without interactive credit interception, released images on close, verified29/29 photos, search/order/thumbnail selection and byte-exact config/list; f2486ea pushed, CI passed. Original7.8.2 was actually activated via soft reboot, live editor inspected with no app targets/global features; Next restored exactly afterward.

Important state correction: user had already configured one native package and one app_environment record (location/region on) before this audit, and later edited settings during work. Preserve those existing choices; source/new-install defaults are zero, but never claim the phone has zero existing selections. Fresh secure snapshot in work/upstream-refresh/current-user-state.json and outputs backup before corrections; private config/readings stay outside Git.

Review identified inherited P1 CPU global namespace mount, long-property COW corruption and shell injection in backup filenames; all addressed in source, with private-namespace reject tests physically passing. Also fixed transactional sync persistence, download catalog persistence, concurrent sync/edit rejection, failed-rollback recovery retention, imported CPU metadata/permissions, malformed profile isolation, SDK export and license packaging.50 Node tests pass; native contracts compile. New Build/DEVICE/PRODUCT/BASE_OS/RADIO/SKU/ODM_SKU and COW reads pass physically in main/remote/alternate-name processes. Exact Android ID failed legacy A15 cache on API33; independent resident settings-provider runtime bit8 implemented with host fixtures and compiled, current physical test pending. CPU private mount still under physical diagnosis; pre-stage diagnostic logs added, no global fallback allowed. Do not ship updated ZIP as fully verified until both pass and control/revert checks pass.

Active developer artifacts: tools/package-module.py and tools/build-diagnostics.py reproducible source; diagnostics source tests/android. Candidate0.3.0-test1 currently installed, source_dirty manifests intentionally only local testing. Native/runtime can be deployed using work/upstream-refresh/deploy-core.py, preserving config/list. Phone test helper guards user changes and restores byte-exact; only its diagnostic package is added. Final required: finish CPU/AID physical fixes, run rollback/refresh integration and75+ package performance, fresh review, publish final source and verified ZIP, restore WebUI debug and remove CDP forward.

Update (Claude, 2026-12-04): the soft-reboot wait ended in a self-initiated full reboot; framework then booted and stayed stable, config/list/VD hashes unchanged. CPU fix (reopen profile after setns, dev/inode check) passed physically: main and remote probes get the profile, control and root namespace unchanged, revert works, phase=done(6), no zombies. Full phone suite passed (27 checks) with byte-exact restore. A real long system property does not exist on the test phone, so that case remains uncovered. Controller duplicates after soft reboots fixed with an abstract-socket single-instance lock, verified on phone (3 launches, 1 survivor). Remaining: install clean-revision ZIP, persistence sandbox and 75+ package performance with the final UI, restore WebUI debug.

Later the same day: controller lock moved to a root-only flock (a public abstract socket name could be squatted by an app). Candidate 0.3.0-test3 packaged from clean revision 412ad5b (CI green), installed with a normal reboot; every module file matches BUILD-MANIFEST, user config/list and COPG-VD unchanged. Full phone suite and focused CPU test passed again on that install. Persistence sandbox passed 6/6 with the final UI. Real catalog (>=75) performance: 40 Library tab switches, JS 2.6 ms average / 5.6 ms max, no long tasks, frames p90 21 ms / p99 36 ms, matching earlier accepted baselines (no regression, no improvement). WebUI debugging restored, diagnostic apps removed. Not a release: no GitHub release was created for this batch.
