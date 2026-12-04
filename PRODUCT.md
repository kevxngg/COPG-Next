# COPG Next

## Platform
web

## Stack
Existing HTML/CSS/JavaScript, Android WebView and Zygisk C++ companion. No runtime UI framework.

## Users and purpose
The user manages per-app device/CPU profiles on a rooted Android phone and reports stutter during navigation and app listing. Success is a responsive interface on that phone, not only a fast PC preview.

## Constraints
Preserve COPG Next naming, internal COPG identifier, configuration and translations. Use light, lightweight UI with visual character. The user delegated design and implementation decisions. Historical native sources must be aligned with the controls we expose; no claim to reproduce upstream PRO features.

## Validation
Browser preview verifies UI flows; Android integration, GPU performance and hooks require a connected phone. Do not invent device data or mark browser preview as an active Android module.
