# App environment: SIM, location and region

Date: 2026-12-02. User delegated implementation choices and authorizes installation/testing on own rooted Android16 phone, only own diagnostic apps. Existing CPU/Build/Android ID and matte performance fixes must survive.

## Scope and constraints

- Per-package opt-in `app_environment` root object, separate from existing Build/CPU package lists. Exact package matching, including its colon-suffixed secondary processes. All groups default disabled; no wildcard/global rules. Empty/disabled entries may be displayed without hooks.
- SIM scope: MCC+MNC, carrier name, ISO country for existing subscriptions, network operator/country and corresponding subscription metadata. This does not program a physical SIM, create subscriptions or spoof IMEI/IMSI/ICCID/phone number. Preserve real SIM state, subscription IDs and permission checks.
- Location scope: standard Android LocationManager last-known, current single request, repeated listener updates and removal/cancellation. Fresh Location timestamps, configured latitude/longitude/altitude/accuracy. Fine/coarse permissions and app-ops remain required. No global mock provider or global location toggle. No claim of Google Play Services fused/IP/cell/Wi-Fi coverage without independent verification.
- Region scope: process Locale/LocaleList, Application and Activity resource Configuration locales, LocaleManager reads and java.util.TimeZone/java.time.ZoneId. Override bind/configuration data locally; never persist system/app locale settings. Actual clock/IP remain unchanged.
- New environment runtime tested on this Android16/API36 ARM64 device. Detect missing reflection/service contracts, log unsupported groups and preserve original behavior instead of crashing. Existing features retain Android29 floor.
- Test with target `com.kevxngg.copgprobe` and untargeted control `com.kevxngg.copgcontrol`. Neither has network permission. Grant permissions only to those own test apps. No profile targeting user apps; restore byte-exact clean config after tests and uninstall both APKs.
- Snapshot currently installed Next test2/config/external state before native replacement. Keep original COPG7.8.2 backup unchanged. Prepare rollback to Next test2 using official KernelSU module staging + soft reboot. On a released candidate failure, restore clean known-good state while fixing; never leave test profiles active.

## Approaches considered

Global properties/mock GPS/system language affect other apps and violate isolation. An ART inline-hook library introduces new native dependencies and version-sensitive interception. Selected design: private property COW already proven in this code, plus a small in-memory Java/Dex helper using process-local service proxies and configuration/lifecycle interception. No third-party binary dependency, app repackaging or global settings changes. Native module reads Dex before specialization and loads it only for a configured app; unselected apps unload normally.

## Native and Java boundary

Native parses/validates enabled sections; bounded strings/numbers, no NaN/out-of-range values, exact package names. Validate timezone against Android TimeZone before private COW. SIM COW changes existing operator properties for active slots; preserve empty slots. Java schedules installation at ActivityThread.H.BIND_APPLICATION, after initServiceCache and before Application/providers, and installs the service wrappers required for enabled groups via ServiceManager.sCache, handles already initialized framework service caches and unwraps InvocationTargetException. IBinder wrappers return local interface proxies but asBinder/transact delegate to original binder. Never publish a proxy as a binder parcel.

`runtime/classes.dex` loaded with InMemoryDexClassLoader from a Java-owned heap ByteBuffer, populated from a bounded byte vector read through getModuleDir before app UID/SELinux transition. Reflection exemptions are process-local and only set for configured environment apps. Post-specialization RuntimeInit.install(package,json) leaves Java objects/proxies reachable from framework caches; native library remains resident for configured environment processes: deferred property commit/rollback uses a registered JNI callback. Unselected processes do not load the helper. Keep source-credit/license files.

SIM Java proxies patch country reads, and clone SubscriptionInfo objects returned by allowed real service calls before changing MCC/MNC/carrier/country. COW handles system-property operator getters. Never expose restricted subscriber identifiers. An optional virtual slot-0 identity is process-local when all real slots are absent; metadata still requires real READ_PHONE_STATE/AppOps authorization.

Location proxy handles known ILocationManager AIDL methods and delegates unknown ones. Obtain real application permission/app-op state. Configured requests deliver private synthetic fixes through real LocationManager transports on requested executors/loopers; no system provider mutation. Cancel/stop prevents further callbacks; API-specific return types are checked before interception. Preserve security exceptions when denied. Coarse-only permission receives coarse rounded coordinates/accuracy.

Region wraps the process IActivityManager singleton only to install an ActivityThread Handler callback before attachApplication reaches the system. BIND_APPLICATION and subsequent configuration objects get local locale overrides. Preserve existing callback dispatch; handle each message once. Register activity lifecycle resource refresh after binding. Private timezone COW supplies ActivityThread's timezone cache reset; explicit defaults and resources are refreshed only on bind/configuration/activity events, not every UI message. Locale service getters are proxied without calling setters.

## UI and persistence

Separate `EnvironmentConfig` validation and `Environment` sheet. Package editor links to SIM/location/region for its entered package; Library exposes an environment-only entry path without requiring CPU/Build selection. Environment-only entries appear alongside existing package rows; shared entries expose enabled group chips. Disabled entries remain visible but perform no hooks. Saving/deleting a package removes/migrates its environment deliberately; preserve unrelated old tags. Forms default off and show concrete supported API scope. Maintain opaque/matte styling, chunked/cached list behavior and focus management.

## Verification

Unit regressions first for config validation, exact isolation, preserving existing package data, independent toggles, environment-only rows/deletion, disabled entries and malformed values. Build Java/Dex + ARM64 and package all runtime artifacts/manifest/licenses. APK probe reads public real APIs, not internal runtime state. Test baseline, each independent toggle on/off, combined, repeated launches, Application.onCreate and Activity resource locale, slot-aware SIM reads, location single/listener/cancellation/removal, denied permissions/coarse precision, malformed profiles and untargeted control consistency. Recheck CPU/Build/Android ID. Final state: Next candidate installed only if all required checks pass; zero enabled target apps, original backups intact, diagnostic APKs removed and ZIP/report delivered.
