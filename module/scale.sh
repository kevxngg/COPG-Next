#!/system/bin/sh
# COPG Next - real game resolution (tag scale=<percent>, 30 to 90 in steps of 5).
#
# Android draws the app at that share of the screen and enlarges the result. It is Android's
# own per-app compat switch, the same in 12 to 17 (com.android.server.wm.CompatModePackages):
# DOWNSCALED turns it on and one change id picks the percentage. Unlike `cmd game set`, it does
# not need the app to declare itself a game, nor a game mode, and leaves those as they are.
#
#   scale.sh        make Android match COPG.json, touching only what changed
#   scale.sh boot   the same, setting every value again (Android 13 can drop them)
#
# scale.list holds what COPG Next applied ("package percent id"), so only that is ever undone.
# A value takes effect the next time the app starts.
MODDIR=${0%/*}
CONFIG="$MODDIR/COPG.json"
STATE="$MODDIR/scale.list"
DOWNSCALED=168419799
# At boot the default would leave scale.list writable by everyone.
umask 077

if [ "$(getprop ro.build.version.sdk)" -lt 31 ]; then echo unsupported; exit 0; fi
# Unreadable configuration: undoing everything would be a guess.
[ -s "$CONFIG" ] || exit 0

change_id() {
    case $1 in
        90) echo 182811243 ;; 85) echo 189969734 ;; 80) echo 176926753 ;; 75) echo 189969779 ;;
        70) echo 176926829 ;; 65) echo 189969744 ;; 60) echo 176926771 ;; 55) echo 189970036 ;;
        50) echo 176926741 ;; 45) echo 189969782 ;; 40) echo 189970038 ;; 35) echo 189969749 ;;
        30) echo 189970040 ;;
    esac
}
turn_on() { am compat enable --no-kill "$1" "$2" 2>/dev/null </dev/null | grep -q "^Enabled"; }
turn_off() { am compat reset --no-kill "$1" "$2" >/dev/null 2>&1 </dev/null; }

old=$(cat "$STATE" 2>/dev/null)
want=$(grep -oE '"[A-Za-z0-9_.]+(:[^":]*)*:scale=[0-9]+[":]' "$CONFIG" \
    | sed -E 's/^"([^:]+):.*:?scale=([0-9]+).$/\1 \2/' | sort -u \
    | while read -r pkg pct; do
        id=$(change_id "$pct")
        [ -n "$id" ] && echo "$pkg $pct $id"
    done)
[ -n "$old$want" ] || exit 0

has() { printf '%s\n' "$1" | grep -qxF "$2"; }

printf '%s\n' "$old" | while read -r pkg pct id; do
    [ -n "$id" ] || continue
    has "$want" "$pkg $pct $id" && continue
    turn_off $DOWNSCALED "$pkg"
    turn_off "$id" "$pkg"
done

now=$(printf '%s\n' "$want" | while read -r pkg pct id; do
    [ -n "$id" ] || continue
    if [ "$1" != boot ] && has "$old" "$pkg $pct $id"; then echo "$pkg $pct $id"; continue; fi
    if turn_on "$id" "$pkg" && turn_on $DOWNSCALED "$pkg"; then echo "$pkg $pct $id"
    else turn_off "$id" "$pkg"; echo "failed $pkg"; fi
done)
printf '%s\n' "$now" | grep "^failed "
printf '%s\n' "$now" | grep -v "^failed " | grep . > "$STATE.new"
mv -f "$STATE.new" "$STATE"
exit 0
