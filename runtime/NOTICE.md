# Runtime references and credits

COPG Next environment runtime is implemented for process-local Zygisk use. It does not run a global resetprop script or hook system_server.

- SIM property-family coverage (including optional vendor slot suffixes) adapted from ffhmfd/sim-country-spoofer, commit cad2e53a17dd76ea305fd6c43b850d1d5d0aef59, MIT, copyright 2026 Fuyao. License: third_party/sim-country-spoofer-LICENSE.txt.
- Reviewed, but did not copy Xposed-dependent source from PrivacyMask (a2011a694a6410372cf223c27398338a093e929e), GPS Setter (0577d8e8a3a0fea7d0e421509be8506c760080ba) and AppGuard (7b2d2f39ba3036e270fe08bfc303dcd4971d660c). They informed the API coverage/test checklist; their Xposed hooks are not bundled or claimed as running in Next.
- Framework interface contracts verified against Android Open Source Project android13-release and android16-release sources. This code calls platform APIs; it does not distribute modified framework classes.

Public sources:
https://github.com/ffhmfd/sim-country-spoofer
https://github.com/Xposed-Modules-Repo/com.privacymask.xposed
https://github.com/jqssun/android-gps-setter
https://github.com/imkamaran/AppGuard
