#!/system/bin/sh
# COPG Next late_start service: labels the config for zygote and keeps the controller running.
MODDIR=${0%/*}
LOG="$MODDIR/controller.log"

until [ "$(getprop sys.boot_completed)" = "1" ]; do
    sleep 2
done
sleep 5

chmod 0644 "$MODDIR/COPG.json"
chcon u:object_r:system_file:s0 "$MODDIR/COPG.json"

# Game resolutions chosen in the editor.
[ -f "$MODDIR/scale.sh" ] && sh "$MODDIR/scale.sh" boot >/dev/null 2>&1

stamp() { date '+%m-%d %H:%M:%S'; }

# Watchdog: restart the controller if it dies, with a growing pause so a crash loop
# cannot drain the battery. The log is capped at 256 KB (one rotated copy).
(
    fails=0
    while [ ! -f "$MODDIR/disable" ] && [ ! -f "$MODDIR/remove" ]; do
        if [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt 262144 ]; then
            mv -f "$LOG" "$LOG.1"
        fi
        echo "$(stamp) watchdog: starting controller" >> "$LOG"
        started=$(date +%s)
        "$MODDIR/controller" >> "$LOG" 2>&1
        rc=$?
        echo "$(stamp) watchdog: controller exited (code $rc)" >> "$LOG"
        # 3 = another controller already runs (service.sh ran again after a soft reboot).
        [ "$rc" = 3 ] && break
        # A run that lasted over 10 minutes was healthy: start counting again.
        [ $(( $(date +%s) - started )) -gt 600 ] && fails=0
        fails=$((fails + 1))
        if [ "$fails" -le 3 ]; then sleep 5
        elif [ "$fails" -le 10 ]; then sleep 60
        else sleep 600
        fi
    done
) &
