#!/system/bin/sh
# The root manager removes the module directory. Keep user backups and external
# COPG state intact so an experimental installation can be rolled back.

# Give games their own resolution back (see scale.sh). Android is not up yet when this
# runs, so the list is read now and a background job waits for the end of the boot.
SCALED=$(cat "${0%/*}/scale.list" 2>/dev/null)
[ -n "$SCALED" ] && (
    until [ "$(getprop sys.boot_completed)" = "1" ]; do sleep 2; done
    sleep 5
    printf '%s\n' "$SCALED" | while read -r pkg pct id; do
        am compat reset --no-kill 168419799 "$pkg" </dev/null
        am compat reset --no-kill "$id" "$pkg" </dev/null
    done
) >/dev/null 2>&1 &
exit 0
