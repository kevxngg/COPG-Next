# ==========================================================================
# COPG Next - flash-time installer
#
# Sourced by the Magisk, KernelSU or APatch module installer (busybox ash).
# Everything here shares the installer's shell, so all helpers and variables
# are prefixed with copg_/COPG_ to avoid clobbering installer names such as
# grep_prop, ABI, ARCH or IS64BIT. No ANSI colours: managers print raw text.
# Every printed line stays <= 42 columns so it fits a phone screen.
# ==========================================================================

COPG_LIVE=/data/adb/modules/COPG          # installed copy (old version on update)
COPG_UPD_ROOT=/data/adb/modules_update     # where pending (not yet rebooted) modules live
COPG_LIVE_ROOT=/data/adb/modules

# ---------------------------------------------------------------- helpers --

copg_p() { ui_print "$1"; }

# Read KEY from a prop file without touching the installer's own grep_prop.
copg_prop() {
  [ -f "$1" ] || return 0
  sed -n "s/^$2=//p" "$1" 2>/dev/null | head -n 1 | tr -d '\r'
}

copg_getprop() { getprop "$1" 2>/dev/null | tr -d '\r'; }

# First non-empty value among several system properties.
copg_firstprop() {
  for copg_k in "$@"; do
    copg_v=$(copg_getprop "$copg_k")
    [ -n "$copg_v" ] && { echo "$copg_v"; return 0; }
  done
  return 0
}

# Section header: " ── Title ─────────" padded to 41 columns.
copg_section() {
  copg_hdr=" ── $1 "
  copg_n=$((41 - ${#1} - 5))
  while [ "$copg_n" -gt 0 ]; do copg_hdr="$copg_hdr─"; copg_n=$((copg_n - 1)); done
  copg_p " "
  copg_p "$copg_hdr"
}

# "  Label     value" - long values wrap under the value column (30 cols).
copg_kv() {
  copg_val=$2
  [ -n "$copg_val" ] || copg_val="unknown"
  copg_lbl=$(printf '  %-10s' "$1")
  while [ ${#copg_val} -gt 30 ]; do
    copg_p "$copg_lbl$(echo "$copg_val" | cut -c1-30)"
    copg_val=$(echo "$copg_val" | cut -c31-)
    copg_lbl="            "
  done
  copg_p "$copg_lbl$copg_val"
}

copg_ok()   { copg_p "  ✓ $1"; }
copg_bad()  { copg_p "  ✗ $1"; }
copg_warn() { copg_p "  ! $1"; }
copg_note() { copg_p "    $1"; }
copg_skip() { copg_p "  – $1"; }

copg_fail() {
  # $1.. = reason lines. abort() cleans up the half-installed module;
  # a bare `exit 1` would leave it in modules_update and apply on reboot.
  copg_p " "
  for copg_l in "$@"; do copg_bad "$copg_l"; done
  copg_p " "
  abort "  Installation aborted."
}

# ',arm64-v8a,armeabi-v7a,' style list for exact membership tests.
copg_has_abi() {
  case ",$COPG_ABILIST," in *",$1,"*) return 0 ;; esac
  return 1
}

# ELF e_machine of a file: b7=aarch64 28=arm 3e=x86_64 03=x86.
copg_elf_machine() {
  od -An -tx1 -j18 -N1 "$1" 2>/dev/null | tr -d ' \n\r'
}

copg_machine_abi() {
  case "$1" in
    b7) echo arm64-v8a ;;
    28) echo armeabi-v7a ;;
    3e) echo x86_64 ;;
    03) echo x86 ;;
    *)  echo unknown ;;
  esac
}

# "name (code)", or just one of them when the other is empty or identical.
copg_ver() {
  if [ -n "$1" ] && [ -n "$2" ] && [ "$1" != "$2" ]; then echo "$1 ($2)"
  else echo "${1:-$2}"; fi
}

copg_lower() { echo "$1" | tr '[:upper:]' '[:lower:]'; }

# ------------------------------------------------------------ environment --

COPG_API=$API
case "$COPG_API" in ''|*[!0-9]*) COPG_API=$(copg_getprop ro.build.version.sdk) ;; esac
case "$COPG_API" in ''|*[!0-9]*) COPG_API=0 ;; esac

COPG_ABILIST=$(copg_getprop ro.product.cpu.abilist)
COPG_ABILIST64=$(copg_getprop ro.product.cpu.abilist64)
[ -n "$COPG_ABILIST" ] || COPG_ABILIST=$(copg_getprop ro.product.cpu.abi)

# Primary ABI: the installer's $ARCH first (arm, arm64, x86, x64), then props.
case "$ARCH" in
  arm64) COPG_ABI=arm64-v8a ;;
  arm)   COPG_ABI=armeabi-v7a ;;
  x64)   COPG_ABI=x86_64 ;;
  x86)   COPG_ABI=x86 ;;
  *)
    COPG_ABI=$(copg_getprop ro.product.cpu.abi)
    case "$COPG_ABI" in
      arm64*|aarch64)  COPG_ABI=arm64-v8a ;;
      armeabi*|armv7*) COPG_ABI=armeabi-v7a ;;
      x86_64|amd64)    COPG_ABI=x86_64 ;;
    esac
    ;;
esac

if [ -d "$COPG_LIVE" ]; then COPG_UPDATE=true; else COPG_UPDATE=false; fi

# ----------------------------------------------------------------- banner --

copg_banner() {
  COPG_VERSION=$(copg_prop "$MODPATH/module.prop" version)
  COPG_VCODE=$(copg_prop "$MODPATH/module.prop" versionCode)
  copg_p " "
  copg_p " ┌──────────────────────────────────────┐"
  copg_p " │                                      │"
  copg_p " │   ╔═╗╔═╗╔═╗╔═╗  ╔╗╔╔═╗═╗ ╦╔╦╗        │"
  copg_p " │   ║  ║ ║╠═╝║ ╦  ║║║║╣ ╔╩╦╝ ║         │"
  copg_p " │   ╚═╝╚═╝╩  ╚═╝  ╝╚╝╚═╝╩ ╚═ ╩         │"
  copg_p " │                                      │"
  copg_p " │   Per-app device spoofing · Zygisk   │"
  copg_p " └──────────────────────────────────────┘"
  if [ -n "$COPG_VERSION" ]; then
    copg_p "   Version $COPG_VERSION · build ${COPG_VCODE:-?}"
  else
    copg_p "   Version unknown (module.prop missing)"
  fi
  if $COPG_UPDATE; then
    copg_p "   Mode    update (settings kept)"
  else
    copg_p "   Mode    first install"
  fi
}

# ----------------------------------------------------------------- device --

copg_device() {
  copg_section "Device"
  copg_brand=$(copg_getprop ro.product.brand)
  copg_name=$(copg_firstprop ro.product.marketname ro.product.vendor.marketname \
    ro.product.odm.marketname ro.vendor.oplus.market.name ro.product.model)
  # Avoid "Xiaomi Xiaomi 14" when the market name already starts with the brand.
  case "$(copg_lower "$copg_name")" in
    "$(copg_lower "$copg_brand")"*) copg_model=$copg_name ;;
    *) copg_model="$copg_brand $copg_name" ;;
  esac
  copg_kv "Model" "$copg_model"
  copg_kv "Codename" "$(copg_getprop ro.product.device)"
  copg_kv "Android" "$(copg_getprop ro.build.version.release) (API $COPG_API)"
  copg_kv "Patch" "$(copg_getprop ro.build.version.security_patch)"
  copg_kv "ABIs" "$COPG_ABILIST"

  copg_socm=$(copg_getprop ro.soc.manufacturer)
  copg_soc=$(copg_getprop ro.soc.model)
  if [ -n "$copg_soc" ]; then
    copg_soc=$(echo "$copg_socm $copg_soc" | sed 's/^ *//')
  else
    copg_soc=$(copg_firstprop ro.board.platform ro.hardware.chipname ro.hardware)
  fi
  copg_kv "SoC" "$copg_soc"

  copg_pg=$(getconf PAGESIZE 2>/dev/null)
  case "$copg_pg" in
    ''|*[!0-9]*) ;;
    *) copg_kv "Page size" "$((copg_pg / 1024)) KB" ;;
  esac
}

# ------------------------------------------------------------------- root --

copg_root() {
  copg_section "Root"
  COPG_ROOT=unknown
  copg_rname=""
  copg_rver=""

  # 1) Installer-provided variables are authoritative. APatch is checked
  #    before KernelSU, and both before Magisk, because KernelSU/APatch also
  #    export MAGISK_VER_CODE for compatibility with Magisk-only modules.
  if [ "$APATCH" = true ]; then
    COPG_ROOT=apatch
    copg_rname=APatch
    copg_rver=$(copg_ver "$APATCH_VER" "$APATCH_VER_CODE")
  elif [ "$KSU" = true ]; then
    COPG_ROOT=ksu
    if [ "$KSU_NEXT" = true ] || [ -d /data/data/com.rifsxd.ksunext ]; then
      copg_rname="KernelSU Next"
    elif [ "$KSU_SUKISU" = true ] || [ -d /data/data/com.sukisu.ultra ]; then
      copg_rname="SukiSU Ultra"
    else
      copg_rname=KernelSU
    fi
    copg_rver=$(copg_ver "$KSU_VER" "$KSU_VER_CODE")
  elif [ -n "$MAGISK_VER_CODE" ]; then
    COPG_ROOT=magisk
    case "$(copg_lower "$MAGISK_VER")" in
      *kitsune*|*delta*) copg_rname="Kitsune Mask" ;;
      *alpha*)           copg_rname="Magisk Alpha" ;;
      *)                 copg_rname=Magisk ;;
    esac
    copg_rver=$(copg_ver "$MAGISK_VER" "$MAGISK_VER_CODE")
  fi

  # 2) Binaries only as a fallback. Several can coexist as leftovers from an
  #    old setup, so the first match wins and the rest are just reported.
  copg_left=""
  for copg_b in apd ksud magisk; do
    if command -v "$copg_b" >/dev/null 2>&1 || [ -f "/data/adb/$copg_b" ]; then
      case "$COPG_ROOT:$copg_b" in
        unknown:apd)    COPG_ROOT=apatch; copg_rname=APatch ;;
        unknown:ksud)   COPG_ROOT=ksu;    copg_rname=KernelSU ;;
        unknown:magisk) COPG_ROOT=magisk; copg_rname=Magisk ;;
        apatch:apd|ksu:ksud|magisk:magisk) ;;
        apatch:ksud) ;;  # APatch ships a ksud-compatible shim
        *) copg_left="$copg_left $copg_b" ;;
      esac
    fi
  done

  if [ "$COPG_ROOT" = unknown ]; then
    copg_warn "Root manager not recognised"
  else
    copg_kv "Manager" "$copg_rname"
    [ -n "$copg_rver" ] && copg_kv "Version" "$copg_rver"
    [ "$COPG_ROOT" = ksu ] && [ -n "$KSU_KERNEL_VER_CODE" ] && \
      copg_kv "Kernel" "KernelSU $KSU_KERNEL_VER_CODE"
  fi
  [ -n "$copg_left" ] && copg_note "Other root binaries:$copg_left (ignored)"

  copg_zygisk
}

# ----------------------------------------------------------------- zygisk --

# Probe one standalone Zygisk module. Sets copg_zst / copg_zver.
# States: active | pending (flashed, waiting for reboot) | disabled | removing
copg_zprobe() {
  copg_zst=""
  copg_zver=""
  copg_live="$COPG_LIVE_ROOT/$1"
  copg_upd="$COPG_UPD_ROOT/$1"
  if [ -d "$copg_upd" ]; then
    # Installing over a module clears its disable/remove flags on reboot.
    if [ -d "$copg_live" ] && [ ! -f "$copg_live/disable" ] && [ ! -f "$copg_live/remove" ]; then
      copg_zst=active
    else
      copg_zst=pending
    fi
    copg_zver=$(copg_prop "$copg_upd/module.prop" version)
  elif [ -d "$copg_live" ]; then
    if [ -f "$copg_live/remove" ]; then
      copg_zst=removing
    elif [ -f "$copg_live/disable" ]; then
      copg_zst=disabled
    else
      copg_zst=active
    fi
    copg_zver=$(copg_prop "$copg_live/module.prop" version)
  else
    return 1
  fi
  return 0
}

copg_zygisk() {
  COPG_ZYGISK=""          # implementation that will load COPG
  COPG_ZYGISK_LATER=false # true when it only starts after a reboot
  copg_zactive=0
  copg_zfound=""
  copg_zoff=""

  # Magisk built-in Zygisk (only meaningful on Magisk itself).
  copg_builtin=off
  if [ "$COPG_ROOT" = magisk ]; then
    if [ "$ZYGISK_ENABLED" = 1 ] || [ "$ZYGISK_ENABLED" = true ]; then
      copg_builtin=on
    elif command -v magisk >/dev/null 2>&1; then
      case "$(magisk --sqlite "SELECT value FROM settings WHERE key='zygisk'" 2>/dev/null)" in
        *value=1*) copg_builtin=on ;;
        *value=*)  copg_builtin=off ;;
        *)         copg_builtin=off ;;
      esac
    fi
  fi

  for copg_z in "zygisksu:Zygisk Next" "rezygisk:ReZygisk" "neozygisk:NeoZygisk"; do
    copg_zid=${copg_z%%:*}
    copg_zname=${copg_z#*:}
    copg_zprobe "$copg_zid" || continue
    copg_zlabel="$copg_zname${copg_zver:+ $copg_zver}"
    copg_zfound="$copg_zfound $copg_zid"
    case "$copg_zst" in
      active)
        copg_ok "$copg_zlabel - active"
        copg_zactive=$((copg_zactive + 1))
        [ -n "$COPG_ZYGISK" ] || COPG_ZYGISK=$copg_zlabel
        ;;
      pending)
        copg_ok "$copg_zlabel - after reboot"
        if [ -z "$COPG_ZYGISK" ]; then
          COPG_ZYGISK=$copg_zlabel
          COPG_ZYGISK_LATER=true
        fi
        copg_zactive=$((copg_zactive + 1))
        ;;
      disabled)
        copg_bad "$copg_zlabel - disabled"
        copg_zoff="$copg_zname"
        ;;
      removing)
        copg_bad "$copg_zlabel - being removed"
        ;;
    esac
  done

  if [ "$COPG_ROOT" = magisk ]; then
    if [ "$copg_builtin" = on ]; then
      copg_ok "Magisk built-in Zygisk - on"
      if [ "${MAGISK_VER_CODE:-0}" -lt 26000 ] 2>/dev/null; then
        copg_warn "Zygisk API v4 needs Magisk 26+."
        copg_note "Update Magisk or COPG stays idle."
      fi
      if [ "$copg_zactive" -gt 0 ]; then
        copg_note "Built-in Zygisk is on, so standalone"
        copg_note "Zygisk modules stay idle. Keep one."
      fi
      COPG_ZYGISK="Magisk built-in"
      COPG_ZYGISK_LATER=false
    else
      copg_skip "Magisk built-in Zygisk - off"
    fi
  fi

  if [ "$copg_zactive" -gt 1 ] && [ "$copg_builtin" != on ]; then
    copg_warn "More than one Zygisk is enabled."
    copg_note "Keep only one of them."
  fi

  if [ -z "$COPG_ZYGISK" ]; then
    copg_p " "
    if [ -n "$copg_zoff" ]; then
      copg_warn "$copg_zoff is disabled."
      copg_note "Enable it in your root manager"
      copg_note "and reboot."
    else
      copg_warn "No Zygisk found. Install one of:"
      copg_note "Zygisk Next, ReZygisk or NeoZygisk"
      [ "$COPG_ROOT" = magisk ] && \
        copg_note "(or Magisk > Settings > Zygisk)"
    fi
    copg_note "COPG Next installs, but stays idle"
    copg_note "until Zygisk is running."
  fi
}

# ------------------------------------------------------------- integrity --

# Optional: CI may ship checksums.sha256 ("<sha256>  <path>" per line,
# relative to the module root). Runs before anything is renamed or removed.
copg_checksums() {
  copg_sums="$MODPATH/checksums.sha256"
  if [ ! -f "$copg_sums" ]; then
    copg_skip "Checksums: none in this ZIP"
    return 0
  fi
  if ! command -v sha256sum >/dev/null 2>&1; then
    copg_skip "Checksums: sha256sum missing"
    return 0
  fi
  # META-INF is never extracted into the module, and the list cannot hash itself.
  copg_tmp="${TMPDIR:-$MODPATH}/copg-sums.$$"
  tr -d '\r' < "$copg_sums" \
    | grep -E '^[0-9a-fA-F]{64} [ *]' \
    | grep -vE '^[0-9a-fA-F]{64} [ *](\./)?(META-INF/|checksums\.sha256$)' \
    > "$copg_tmp"
  copg_total=$(grep -c . "$copg_tmp")
  if [ "$copg_total" -eq 0 ]; then
    rm -f "$copg_tmp"
    copg_skip "Checksums: list is empty"
    return 0
  fi
  copg_out=$(cd "$MODPATH" && sha256sum -c "$copg_tmp" 2>&1)
  copg_good=$(echo "$copg_out" | grep -c ': OK$')
  rm -f "$copg_tmp"
  if [ "$copg_good" -ne "$copg_total" ]; then
    copg_bad "Checksums: $((copg_total - copg_good)) of $copg_total failed"
    echo "$copg_out" | grep -v ': OK$' | grep -v 'WARNING' | head -n 3 | while IFS= read -r copg_l; do
      copg_note "$(echo "$copg_l" | cut -c1-36)"
    done
    copg_fail "The ZIP is damaged or modified." \
              "Download it again from the release."
  fi
  copg_ok "Checksums: $copg_total files verified"
  # The list no longer matches once the controller is renamed and the
  # user's config is restored, so do not leave a stale copy behind.
  rm -f "$copg_sums"
}

# ------------------------------------------------------------ components --

copg_controller_for() {
  case "$1" in
    arm64-v8a)           echo controller_arm64 ;;
    armeabi-v7a|armeabi) echo controller_armv7 ;;
    x86_64)              echo controller_x86_64 ;;
  esac
}

copg_install_controller() {
  copg_ctl=""
  copg_ctl_abi=""
  for copg_a in $COPG_ABI $(echo "$COPG_ABILIST" | tr ',' ' '); do
    copg_c=$(copg_controller_for "$copg_a")
    [ -n "$copg_c" ] && [ -f "$MODPATH/$copg_c" ] || continue
    copg_ctl=$copg_c
    copg_ctl_abi=$copg_a
    break
  done
  if [ -n "$copg_ctl" ]; then
    mv -f "$MODPATH/$copg_ctl" "$MODPATH/controller" \
      || copg_fail "Could not install the controller."
  elif [ -f "$MODPATH/controller" ]; then
    copg_ctl_abi=$(copg_machine_abi "$(copg_elf_machine "$MODPATH/controller")")
  else
    copg_fail "No controller for this CPU." \
              "Supported: arm64-v8a, armeabi-v7a," \
              "x86_64. ABIs here: $COPG_ABI"
  fi
  rm -f "$MODPATH/controller_arm64" "$MODPATH/controller_armv7" \
        "$MODPATH/controller_x86_64" 2>/dev/null
  chmod 0755 "$MODPATH/controller" 2>/dev/null
  if [ -x "$MODPATH/controller" ] && [ -s "$MODPATH/controller" ]; then
    copg_ok "Controller ($copg_ctl_abi)"
  else
    copg_fail "Controller is not executable."
  fi
}

# Drop Zygisk libraries for ABIs this device cannot run. x86_64 emulators
# list their translated ARM ABIs in abilist, so those libraries stay.
copg_prune_libs() {
  [ -n "$COPG_ABILIST" ] || return 0
  for copg_so in "$MODPATH"/zygisk/*.so; do
    [ -f "$copg_so" ] || continue
    copg_a=${copg_so##*/}
    copg_a=${copg_a%.so}
    [ "$copg_a" = "$COPG_ABI" ] && continue
    copg_has_abi "$copg_a" || rm -f "$copg_so"
  done
}

copg_check_engine() {
  # Engine = engine/<abi>/liblsplant.so + libcopghook.so (arm64-v8a and
  # armeabi-v7a), read by the Zygisk library through the module dir.
  # 0.0.7 and older shipped a flat engine/ folder (arm64 only).
  COPG_ENGINE_ABIS=""
  for copg_a in arm64-v8a armeabi-v7a; do
    copg_has_abi "$copg_a" || [ "$copg_a" = "$COPG_ABI" ] || {
      rm -rf "$MODPATH/engine/$copg_a"; continue; }
    copg_e1="$MODPATH/engine/$copg_a/liblsplant.so"
    copg_e2="$MODPATH/engine/$copg_a/libcopghook.so"
    if [ -s "$copg_e1" ] && [ -s "$copg_e2" ]; then
      copg_m=$(copg_machine_abi "$(copg_elf_machine "$copg_e2")")
      if [ "$copg_m" = "$copg_a" ] || [ "$copg_m" = unknown ]; then
        copg_ok "Hook engine ($copg_a)"
        COPG_ENGINE_ABIS="$COPG_ENGINE_ABIS $copg_a"
      else
        copg_bad "Hook engine $copg_a is $copg_m"
      fi
    elif [ -e "$copg_e1" ] || [ -e "$copg_e2" ]; then
      copg_bad "Hook engine $copg_a incomplete"
    fi
  done
  if [ -z "$COPG_ENGINE_ABIS" ]; then
    case "$COPG_ABI" in
      arm64-v8a|armeabi-v7a)
        copg_skip "Hook engine not in this ZIP"
        copg_note "GPU/DRM/tweaks need the engine." ;;
    esac
  fi
}

# --------------------------------------------------------- user settings --

copg_preserve() {
  COPG_KEPT=""
  COPG_CPU_KEPT=0
  # Keep the user's exact configuration on upgrades. Shipped defaults are inert.
  if [ "$MODPATH" != "$COPG_LIVE" ] && [ -d "$COPG_LIVE" ]; then
    for copg_f in COPG.json list.json; do
      if [ -s "$COPG_LIVE/$copg_f" ]; then
        cp -f "$COPG_LIVE/$copg_f" "$MODPATH/$copg_f" \
          || copg_fail "Cannot keep your $copg_f."
        chmod 0644 "$MODPATH/$copg_f"
        chcon u:object_r:system_file:s0 "$MODPATH/$copg_f" 2>/dev/null
        COPG_KEPT="$COPG_KEPT $copg_f"
      fi
    done
    # Keep imported CPU data without replacing updated bundled profiles.
    mkdir -p "$MODPATH/CPU"
    for copg_f in custom-models.json previous-models.json; do
      [ -s "$COPG_LIVE/CPU/$copg_f" ] && cp -f "$COPG_LIVE/CPU/$copg_f" "$MODPATH/CPU/$copg_f"
    done
    if [ ! -s "$MODPATH/CPU/previous-models.json" ] && [ -s "$COPG_LIVE/CPU/manifest.json" ]; then
      cp -f "$COPG_LIVE/CPU/manifest.json" "$MODPATH/CPU/previous-models.json"
    fi
    for copg_f in "$COPG_LIVE"/CPU/cpuinfo_*; do
      [ -f "$copg_f" ] || continue
      copg_n=${copg_f##*/}
      if [ ! -e "$MODPATH/CPU/$copg_n" ]; then
        cp -f "$copg_f" "$MODPATH/CPU/$copg_n"
        chmod 0444 "$MODPATH/CPU/$copg_n"
        chcon u:object_r:system_file:s0 "$MODPATH/CPU/$copg_n" 2>/dev/null
        COPG_CPU_KEPT=$((COPG_CPU_KEPT + 1))
      fi
    done
    chmod 0644 "$MODPATH"/CPU/*.json 2>/dev/null
    chcon u:object_r:system_file:s0 "$MODPATH"/CPU/*.json 2>/dev/null

    # Keep this phone's bounded photo cache; never copy app targets from a catalog.
    if [ -d "$COPG_LIVE/webroot/device-cache" ]; then
      mkdir -p "$MODPATH/webroot/device-cache"
      for copg_f in current.json current.jpg; do
        [ -f "$COPG_LIVE/webroot/device-cache/$copg_f" ] && \
          cp -f "$COPG_LIVE/webroot/device-cache/$copg_f" "$MODPATH/webroot/device-cache/$copg_f"
      done
      chmod 0644 "$MODPATH"/webroot/device-cache/* 2>/dev/null
    fi
  fi
}

copg_permissions() {
  chmod 0755 "$MODPATH/service.sh" "$MODPATH/uninstall.sh" 2>/dev/null
  chmod 0644 "$MODPATH/COPG.json" "$MODPATH/list.json" 2>/dev/null
  for copg_f in "$MODPATH/COPG.json" "$MODPATH/list.json" "$MODPATH/service.sh"; do
    [ -f "$copg_f" ] && chcon u:object_r:system_file:s0 "$copg_f" 2>/dev/null
  done
  # Per-app CPU profiles (CPU/cpuinfo_<key>) are bind-mounted onto
  # /proc/cpuinfo, so each must look like a normal system file: 0444 and
  # system_file (a wrong context = unreadable mount / tamper signal).
  # CPU/cpuinfo_sd8elite is also the default/fallback profile.
  if [ -d "$MODPATH/CPU" ]; then
    chmod 0644 "$MODPATH/CPU/manifest.json" 2>/dev/null
    for copg_f in "$MODPATH"/CPU/cpuinfo_*; do
      [ -f "$copg_f" ] && chmod 0444 "$copg_f" 2>/dev/null
    done
    for copg_f in "$MODPATH"/CPU/*; do
      [ -f "$copg_f" ] && chcon u:object_r:system_file:s0 "$copg_f" 2>/dev/null
    done
  fi
}

# ================================================================== main ==

copg_banner
copg_device

if [ "$BOOTMODE" != true ]; then
  copg_fail "Recovery install is not supported." \
            "Flash it from Magisk, KernelSU" \
            "or APatch."
fi

if [ "$COPG_API" -lt 29 ]; then
  copg_fail "Android 10 (API 29) or newer is" \
            "required. This is API $COPG_API."
fi

case "$COPG_ABI" in
  arm64-v8a|armeabi-v7a|x86_64) ;;
  *) copg_fail "CPU '$COPG_ABI' is not supported." \
               "Supported: arm64-v8a, armeabi-v7a," \
               "x86_64." ;;
esac

copg_root

copg_section "Checks"
copg_checksums

if [ -s "$MODPATH/zygisk/$COPG_ABI.so" ]; then
  copg_ok "Zygisk library ($COPG_ABI)"
else
  copg_fail "zygisk/$COPG_ABI.so is missing." \
            "This ZIP was built for another CPU."
fi
if [ "$COPG_ABI" != armeabi-v7a ] && copg_has_abi armeabi-v7a; then
  if [ -s "$MODPATH/zygisk/armeabi-v7a.so" ]; then
    copg_ok "Zygisk library (armeabi-v7a)"
  else
    copg_skip "No 32-bit library: 32-bit apps"
    copg_note "are not spoofed."
  fi
fi

copg_install_controller
copg_check_engine

if [ -s "$MODPATH/runtime/classes.dex" ]; then
  copg_ok "Runtime (runtime/classes.dex)"
else
  copg_fail "runtime/classes.dex is missing." \
            "Download the full release ZIP."
fi
if [ -s "$MODPATH/runtime/fetch.dex" ]; then
  copg_ok "Downloader (runtime/fetch.dex)"
else
  copg_skip "No fetch.dex: online content"
  copg_note "downloads need curl."
fi

if [ -s "$MODPATH/webroot/index.html" ]; then
  copg_ok "WebUI"
else
  copg_bad "WebUI missing (webroot/index.html)"
fi

copg_permissions
copg_preserve
copg_prune_libs

copg_cpu_n=0
for copg_f in "$MODPATH"/CPU/cpuinfo_*; do
  [ -f "$copg_f" ] && copg_cpu_n=$((copg_cpu_n + 1))
done
if [ "$copg_cpu_n" -gt 0 ]; then
  copg_ok "CPU profiles: $copg_cpu_n"
  [ "$COPG_CPU_KEPT" -gt 0 ] && copg_note "($COPG_CPU_KEPT custom kept from old install)"
else
  copg_bad "No CPU profiles (CPU/cpuinfo_*)"
fi
if [ -s "$MODPATH/GPU/manifest.json" ]; then
  copg_ok "GPU manifest"
else
  copg_bad "GPU manifest missing"
fi

if [ -n "$COPG_KEPT" ]; then
  copg_ok "Config kept:$COPG_KEPT"
elif [ -s "$MODPATH/COPG.json" ]; then
  copg_ok "Config created (defaults)"
else
  copg_fail "COPG.json is missing."
fi

# ---------------------------------------------------------- compatibility --

copg_section "Compatibility"
copg_issue=false
if [ "$COPG_API" -lt 31 ]; then
  copg_issue=true
  copg_warn "Android 10-11: device, CPU and GPU"
  copg_note "profiles work. SIM, location,"
  copg_note "region, IDs, Google IDs, DRM and"
  copg_note "tweaks need Android 12+."
fi
if [ "$COPG_ABI" = x86_64 ]; then
  copg_issue=true
  copg_warn "x86_64: engine features (GPU, DRM,"
  copg_note "tweaks) are unavailable."
fi
if [ -z "$COPG_ZYGISK" ]; then
  copg_issue=true
  copg_warn "No Zygisk: nothing is applied yet."
fi
$copg_issue || copg_ok "No known limitations on this device"

# ---------------------------------------------------------------- footer --

copg_section "Next steps"
copg_step=1
if [ -z "$COPG_ZYGISK" ]; then
  copg_p "  $copg_step. Install and enable a Zygisk"
  copg_p "     implementation (see Root above)."
  copg_step=$((copg_step + 1))
fi
if $COPG_UPDATE; then
  copg_p "  $copg_step. Reboot to load the new version."
  copg_p "     Your settings were kept."
else
  copg_p "  $copg_step. Reboot to activate COPG Next."
fi
copg_step=$((copg_step + 1))
case "$COPG_ROOT" in
  ksu|apatch)
    copg_p "  $copg_step. Open the WebUI: Modules > COPG"
    copg_p "     Next > WebUI in your manager."
    ;;
  *)
    copg_p "  $copg_step. Open the WebUI with WebUI X or"
    copg_p "     KsuWebUI (Magisk has no WebUI)."
    ;;
esac
copg_p "     Profile changes need no reboot."
copg_p " "
copg_p " ✓ COPG Next $COPG_VERSION installed"
copg_p " "
