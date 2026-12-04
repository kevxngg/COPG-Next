# Place selectors implementation plan

> Execute with superpowers:executing-plans inline; no independent worktree needed for this existing uncommitted feature checkout.

**Goal:** región/idioma, ciudades/mapa y SIM por selectores ligeros.
**Architecture:** datos locales por país + JS sin framework, mapa Leaflet local lazy; conservar contrato JSON y motor.
**Tech Stack:** HTML/CSS/vanillaJS, GeoNames, catálogo MCC/MNC, Leaflet1.9.4/OSM.
**Spec:** ../specs/2026-12-04-place-selectors.md

## Constraints and review focus
No user-app profiles; cancel/close never saves coordinates. Preserve imported/custom values. No per-keystroke network or eager tiles/map. Filter stale async results. Keep accessible labels/focus and matte tokens. No native/runtime modifications.

- [x] Generate reproducible catalogs and licences; add failing data tests then implement shared selection/search/cache helpers.
- [x] Build selector UI (region auto-language, timezones, cities, SIM operators) and lazy map with explicit confirm/cancel; preserve existing manual fields and save contract.
- [x] Verify Node/regressions, mobile render/themes/offline/stale-load/cancel, phone real save + public diagnostic values, navigation perf.
- [x] Package test2 UI ZIP, back up installed UI, synchronize only own module UI, verify hashes/defaults and restore clean exact config/diagnostics; report limitations/results.

User added phone photos at existing card avatars, corrected names and then explicitly required full images without rear crops. Implemented/tested. Final27 Node,18 UI,11 lifecycle,6 public API checks;74-package40-switch benchmark0layouts0longtasks/max4.2ms. Exact configs restored, diagnostics removed, no user targets, backup/debug cleanup and ZIP hashes verified.
