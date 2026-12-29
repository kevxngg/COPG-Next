# COPG Next interface

## Direction
Operate mode: solid light surfaces, warm neutral ground, deep green accent and crisp system typography. The brief prioritizes low GPU cost and legibility on Android. Existing screen structure remains familiar: Home, Library (Devices/Packages), Settings. Saved theme choices remain supported.

## Performance contract
No backdrop blur, animated orbs, full-page transitions, staggered rows or font downloads (the fonts in Settings > Font ship in `webroot/fonts`; scripts they lack use the phone's font). Navigation responds immediately. Sheet transforms (220ms), overlay opacity (180ms), press feedback and toasts carry useful feedback. Reduced motion shortens transitions. Rendering a hidden Library must not create rows. Long lists yield between batches. Installed-app enumeration is shared while pending; icon downloads are bounded per session and explicit refresh invalidates row caches.

## Opening and personalisation
One authored moment: the opening animation (intro.js / intro.css, Web Animations) — a perspective stage with extruded letters (crisp layered text-shadow, painted once) that fall T X E N then G P O C, tumbling on X/Y/Z, land with a squash, jolt the scene, open a floor ripple and kick dust; then the camera straightens with a presentation zoom and one Home cascade. About 2.5 s, skipped on tap, off in Settings, a fade under reduced motion. Theme and accent are applied before first paint so it opens in the user's colours. Accents: 13 named colours plus a Custom hue slider; each has a dark-theme variant chosen for contrast.

## Surfaces
White opaque panels, 12–16px corner radius, fine neutral borders, 44px primary touch targets, visible keyboard focus. Ink primary text and muted green-gray secondary text. Dark and AMOLED use opaque surfaces too. No decorative gradients or continuous badge pulses.

## Environment tools and device artwork

Region selects language; country/city/operator catalogs are local, country-scoped, cached and rendered in bounded lists. The environment editor and nested choices are mounted only for their task and disposed after closing. Leaflet and visible OSM tiles load only on explicit map open; confirm/cancel and no real-GPS query. Solid map controls share the green accent, 44px targets, source attribution and reduced motion. No per-keystroke network.

Existing Library phone avatars contain small local product photographs fitted without changing the card structure. Card names prefer market NAME; hardware DEVICE remains separate. Image dimensions are reserved, bitmap decode asynchronous, load lazy, broken-image fallback retained. No remote product-photo fetch from the phone UI.

User correction: show the complete phone image with object-fit:contain; no half-phone crops, even if the source includes the screen/front. Rear views are preferred at source selection only.

## Device page and editor

- A device card opens the device page (`js/device-page.js`): photo, name, processor, then its games; the comparison with the real phone comes last. Sharing and deleting stay in the ⋮ menu.
- A page row is a 68px target with a 44px icon, the name, and one line that says how the game is. State uses an icon plus words, never colour alone.
- Values a profile leaves empty are shown as unchanged, never as simulated.
- Long forms are grouped (`.egroup`): closed by default, each group summed up in one line, and a group with something to fix opens by itself. Cancel and Save sit in a fixed bar (`.edit-bar`).
- While another sheet is over the page, the page is dimmed and a tap on it only closes that sheet.
- The app editor follows the same order as the decision: the app, the device it is seen as, then its options (`js/spoof-groups.js`). A group with something on says it in the accent colour.
- An app card shows name, device and one line of options in words, not chips; Open or Activate appears only for installed apps.
