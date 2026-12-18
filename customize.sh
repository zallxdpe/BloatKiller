#!/system/bin/sh
SKIPUNZIP=0

ui_print "==================================="
ui_print "  BloatKiller - Penghapus Bloatware"
ui_print "  systemless untuk Samsung OneUI"
ui_print "==================================="
ui_print "- Device: $(getprop ro.product.model) (Android $(getprop ro.build.version.release))"

if ! $BOOTMODE; then
  ui_print "! Dipasang dari recovery: WebUI daemon"
  ui_print "! akan aktif setelah boot pertama."
fi

ui_print "- Menyiapkan direktori data persisten..."
mkdir -p /data/adb/bloatkiller
[ -f /data/adb/bloatkiller/removed.tsv ] || touch /data/adb/bloatkiller/removed.tsv
[ -f /data/adb/bloatkiller/token ] || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > /data/adb/bloatkiller/token
chmod 600 /data/adb/bloatkiller/token
chmod 644 /data/adb/bloatkiller/removed.tsv

ui_print "- Menyiapkan struktur overlay systemless..."
mkdir -p "$MODPATH/system"

ui_print "- Mengatur izin..."
chmod -R 755 "$MODPATH/scripts" "$MODPATH/webroot/cgi-bin"
chmod 644 "$MODPATH/module.prop" "$MODPATH/presets/presets.tsv" "$MODPATH/scripts/bk_blacklist.txt"

ui_print ""
ui_print "  PERINGATAN / DISCLAIMER"
ui_print "  Menghapus paket sistem yang salah"
ui_print "  bisa menyebabkan bootloop atau"
ui_print "  fitur rusak. Paket krusial sudah"
ui_print "  diblokir, tapi tetap cek nama paket"
ui_print "  sebelum menghapus."
ui_print ""
ui_print "  Kalau bootloop:"
ui_print "  Recovery -> Magisk -> Modules ->"
ui_print "  disable/uninstall BloatKiller."
ui_print ""
ui_print "  Semua /system asli TIDAK disentuh."
ui_print "  Uninstall modul = semua kembali."
ui_print ""
ui_print "- Selesai! Reboot, lalu buka:"
ui_print "  Magisk app -> Modules -> BloatKiller"
ui_print "  -> WebUI (atau buka 127.0.0.1:8083"
ui_print "  dari browser di HP setelah daemon jalan)"
