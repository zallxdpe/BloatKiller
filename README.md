# BloatKiller 🧹

Modul Magisk untuk **menghapus** bloatware / aplikasi sistem Samsung (bukan cuma menonaktifkan) secara **systemless** — APK benar-benar hilang dari launcher, tanpa mengedit partisi `/system` sama sekali.

Dibuat & diuji di Samsung Galaxy A02s (SM-A025F, OneUI Android 10). Harusnya jalan di OneUI/Android lain, tapi nama paket presetnya disetel untuk Samsung.

> ⚠️ **DISCLAIMER**
> Menghapus paket sistem yang salah bisa menyebabkan **bootloop** atau fitur rusak. Gunakan dengan risiko sendiri. Paket krusial (launcher, SystemUI, keyboard, dialer, GMS, dll) **diblokir otomatis** — tapi tetap periksa nama paket sebelum menghapus. Backup data dulu.

## Cara kerja (systemless)

Dua metode, bisa dipilih per paket:

| Metode | Efek | Restore |
|---|---|---|
| `pm uninstall` | `pm uninstall -k --user 0 <pkg>` — ikon hilang **instan** dari launcher, APK masih ada di `/system` | `cmd package install-existing <pkg>` |
| overlay `/system` | folder APK di `/system/app/…` atau `/system/priv-app/…` diganti folder kosong modul (file `.replace`) → APK **hilang beneran dari /system** setelah reboot | hapus folder overlay modul + reboot |

Intinya:

- `/system` **asli tidak pernah ditulis**. Magisk magic mount hanya memasang folder kosong modul di atas folder APK.
- Log semua penghapusan tersimpan permanen di `/data/adb/bloatkiller/removed.tsv` (tahan update modul).
- **Uninstall modul = semua kembali.** `uninstall.sh` otomatis menjalankan `install-existing` untuk paket pm; paket overlay kembali saat folder modul hilang (reboot).

## Install

1. Flash `BloatKiller-vX.Y.Z.zip` di **Magisk app → Modules → Install from storage**.
2. Reboot.
3. Buka **Magisk app → Modules → BloatKiller → WebUI** (atau akses `127.0.0.1:8083` dari browser di HP).

## Fitur

- Daftar semua paket sistem terpasang + pencarian, tombol **Hapus (pm)** dan **Hapus /system (overlay)**.
- Tab **Preset**: 55 bloat Samsung OneUI (Bixby, AR Zone, Facebook app manager, Microsoft, Google extras) dengan badge `safe`/`risky` + tombol **Hapus semua preset aman**.
- Mode manual: ketik nama paket apa pun.
- Tab **Pulihkan**: daftar yang sudah dihapus + **Pulihkan semua**.
- Akses root berlapis: `ksu.exec` → `magisk.exec` → WebUIX → helper daemon `busybox httpd 127.0.0.1:8083` → panel manual (`su -c`).
- Token 256-bit (chmod 600) + bind localhost saja — WebUI tidak bisa dipanggil dari app lain.
- Blacklist otomatis + prefix protection untuk paket krusial.

## Kalau bootloop

1. Masuk **Recovery** (Volume Up + Power di A02s).
2. Pilih **Magisk → Modules** → disable/uninstall **BloatKiller**.
3. Reboot. Semua paket kembali (overlay ikut hilang bersama modul, pm di-restore otomatis).

## License

GPL-3.0. Buatannya `zallxdpe`, dikembangkan bersama asisten Today (fuad). Terinspirasi pola modul systemless debloater klasik.
