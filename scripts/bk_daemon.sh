#!/system/bin/sh
# Helper daemon: busybox httpd di localhost, menjalankan CGI sebagai root.
MODDIR=${0%/*}
BB=/data/adb/magisk/busybox
BKDIR=/data/adb/bloatkiller
PIDFILE=$BKDIR/daemon.pid

# matikan daemon lama kalau ada
if [ -f "$PIDFILE" ]; then
  OLDPID=$(cat "$PIDFILE" 2>/dev/null)
  [ -n "$OLDPID" ] && kill "$OLDPID" 2>/dev/null
  rm -f "$PIDFILE"
fi
sleep 1
echo $$ > "$PIDFILE"
exec "$BB" httpd -f -p 127.0.0.1:8083 -h "$MODDIR/webroot"
