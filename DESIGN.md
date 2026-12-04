# COPG Next interface

## Direction
Operate mode: solid light surfaces, warm neutral ground, deep green accent and crisp system typography. The brief prioritizes low GPU cost and legibility on Android. Existing screen structure remains familiar: Home, Library (Devices/Packages), Settings. Saved theme choices remain supported.

## Performance contract
No backdrop blur, animated orbs, full-page transitions, staggered rows or display-font downloads. Navigation responds immediately. Sheet transforms (220ms), overlay opacity (180ms), press feedback and toasts carry useful feedback. Reduced motion shortens transitions. Rendering a hidden Library must not create rows. Long lists yield between batches. Installed-app enumeration is shared while pending; icon downloads are bounded per session and explicit refresh invalidates row caches.

## Surfaces
White opaque panels, 12–16px corner radius, fine neutral borders, 44px primary touch targets, visible keyboard focus. Ink primary text and muted green-gray secondary text. Dark and AMOLED use opaque surfaces too. No decorative gradients or continuous badge pulses.

## Environment tools and device artwork

Region selects language; country/city/operator catalogs are local, country-scoped, cached and rendered in bounded lists. The environment editor and nested choices are mounted only for their task and disposed after closing. Leaflet and visible OSM tiles load only on explicit map open; confirm/cancel and no real-GPS query. Solid map controls share the green accent, 44px targets, source attribution and reduced motion. No per-keystroke network.

Existing Library phone avatars contain small local product photographs fitted without changing the card structure. Card names prefer market NAME; hardware DEVICE remains separate. Image dimensions are reserved, bitmap decode asynchronous, load lazy, broken-image fallback retained. No remote product-photo fetch from the phone UI.

User correction: show the complete phone image with object-fit:contain; no half-phone crops, even if the source includes the screen/front. Rear views are preferred at source selection only.
