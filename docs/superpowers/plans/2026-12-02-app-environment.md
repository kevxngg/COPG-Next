# App Environment Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Working per-app SIM/operator, Android location and locale/timezone controls, verified on the user's phone with only diagnostic targets.

**Architecture:** Keep CPU/Build/AID native engine. Add validated `app_environment` profiles, selected-process Dex helper and local framework service/lifecycle wrappers. UI and native parser share schema; disabled entries are inert.

**Tech Stack:** C++17/NDK29 ARM64, Java/Android SDK36/D8, vanilla JS, node:test, ADB/KernelSU soft reboot.

**Spec:** ../specs/2026-12-02-app-environment-design.md

## Global Constraints

No target user apps, global settings/mock provider changes, physical SIM edits, app repackaging or untested all-app coverage claims. Keep previous Next test2 and original COPG backups and prepare rollback. Final config restored exactly. New runtime requires compatible reflection/AIDL contracts; preserve originals if unsupported. Existing Android29 feature floor remains.

## Review Focus

Malformed profile enables no partial unsafe configuration; primary vs subprocess vs similar package isolation; permission revocation/coarse-only location; handler original callback and lifecycle ordering; optional environment-only entry deletion never deletes unrelated Build/CPU flags.

## Task 1: Config and plan gate

- [x] Review design against Android16 sources with fresh builder reviewer; settle implementation details.
- [x] Write failing JS schema/data tests for independent/off/invalid profiles, environment-only rows, rename/delete, preservation of old features.
- [x] Implement `webroot/js/environment-config.js` and COPG data APIs; run existing + new tests.

## Task 2: Native/Dex bridge

- [x] Add bounded validated parser in `src/include/environment_profile.hpp` and exact package matching/flags in `spoof_module.cpp`.
- [x] Add Dex file read pre-specialization, restricted hidden-API reflection and Java loader post-specialization.
- [x] Add reproducible Java/D8 build script and runtime Dex packaging. Verify disabled/unselected paths do not load helper.

## Task 3: Runtime groups

- [x] `runtime/java/.../BinderOverrides.java` and reflection helpers: transparent unknown method delegation, stable binder identity, unwrapped service exceptions.
- [x] SIM private properties + selected process telephony/subscription wrappers, no new subscriber identifiers or permissions.
- [x] Location private callbacks with permission/app-op checks, coarse precision, fresh timestamps, cancellation and listener/pending-intent lifecycle. Delegate unsupported contracts.
- [x] Region process defaults/config bind changes/activity resources/timezone and read-only locale service wrappers; no global mutations.

## Task 4: UI

- [x] Add environment sheet with independently disabled controls and validated fields; link package editor and Library add/environment-only rows.
- [x] Keep package cache signatures, read-only disabled entries, focus/keyboard/matte layout and existing CPU/Build editor intact.
- [x] Review code and run all regressions/build checks.

## Task 5: Phone and recovery

- [x] Snapshot the current phone state (COPG-VD present, Next initially absent), preserve earlier phone backups, verify archive/hash and stage rollback script.
- [x] Build own target/control diagnostics, baseline real public reads, install candidate via official KSU + soft reboot preserving temporary root.
- [x] Execute independent/combined/on-off/relaunch/lifecycle/SIM slots/location callbacks/permission/control. Verify legacy selection preservation in Node and Android ID unchanged on phone. Fix failures and repeat affected checks; finish with a complete physical suite.

## Task 6: Completion

- [x] Restore exact original clean Next config, remove diagnostics/temporary selections, verify native/runtime/UI package hashes and enabled/root state.
- [x] Review final diff, verify package defaults disabled/no fixture, produce ZIP/results/limitations and update user docs.

## Final evidence, 2026-12-04

Android13 phone: 38/38 integration checks and 7/7 actual WebUI checks pass. Node17/17, JS29 syntax, native parser executable passes on this phone. Installed native/runtime/all WebUI files match final ZIP hashes. Root/Next enabled, one own controller, zero target selections, diagnostics removed, existing COPG-VD configuration/enabled state unchanged and backup hash verified.

The current user scope is SIM/location/region, exclusively own diagnostics. CPU/Build/AID spoofing was not enabled on this new phone; earlier-device results are not recertified. No physical SIM is inserted: virtual-if-absent identity is tested, physical active SIM/eSIM is not. PendingIntent/minimum distance/provider-toggle transitions and Google fused/IP are outside the physical test coverage; see delivered report.
