#!/system/bin/sh
# BloatKiller service: re-apply overlay + jalankan helper daemon root untuk WebUI
MODDIR=${0%/*}
LOGDIR=/data/adb/bloatkiller
mkdir -p "$LOGDIR"

# 1. Re-apply overlay dir dari log persisten (tahan update modul)
sh "$MODDIR/scripts/bk_applier.sh" reapply_overlay >/dev/null 2>&1

# 2. Helper daemon root: busybox httpd 127.0.0.1:8083 (pola terbukti PixelDown v2)
nohup sh "$MODDIR/scripts/bk_daemon.sh" >/dev/null 2>&1 &
