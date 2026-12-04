#!/system/bin/sh

until [ "$(getprop sys.boot_completed)" = "1" ]; do
    sleep 2
done

sleep 5
MODDIR=${0%/*}
chmod 0644 "$MODDIR/COPG.json"
chcon u:object_r:system_file:s0 "$MODDIR/COPG.json"
exec "$MODDIR/controller" >/dev/null 2>&1 &
