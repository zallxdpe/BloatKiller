# DEVELOPER.md — Briefing Developer BloatKiller

Dokumen ini menjelaskan arsitektur, alur data, dan cara mengembangkan modul ini.

## Arsitektur

```
BloatKiller/
├── module.prop            # metadata Magisk
├── customize.sh           # installer: buat /data/adb/bloatkiller (token+log), chmod, disclaimer
├── service.sh             # boot: reapply_overlay + start daemon
├── uninstall.sh           # restore semua paket pm (install-existing), overlay hilang otomatis
├── scripts/
│   ├── bk_applier.sh      # INTI: hapus/restore/protect/log (pure CLI, bisa dry-run)
│   ├── bk_daemon.sh       # busybox httpd -f -p 127.0.0.1:8083 -h webroot
│   └── bk_blacklist.txt   # daftar paket krusial (grep -xF + prefix di kode)
├── webroot/
│   ├── index.html / style.css / app.js   # WebUI offline
│   └── cgi-bin/bk         # CGI root endpoint (dipanggil httpd)
└── presets/presets.tsv    # pkg \t label \t risk(safe|risky) \t kategori(samsung|google|other)
```

## Dua metode penghapusan

1. **pm** — `pm uninstall -k --user 0 <pkg>`. Instan, APK masih di /system, restore `cmd package install-existing`.
2. **overlay** — dari `pm path <pkg>` diambil folder APK. Hanya `/system/app/*` & `/system/priv-app/*` yang didukung. Modul membuat `system/<rel>/.replace` → magic mount mengganti folder asli dengan folder kosong → efektif setelah reboot. Saat hard-delete, `pm uninstall` juga dijalankan agar hilang instan.

Overlay **hanya** /system. `/product`, `/system_ext`, `/vendor`, `/data` ditolak (exit 5) — silakan perluas kalau perlu, tapi uji bootloop-nya.

## Keamanan

- **Blacklist file** `scripts/bk_blacklist.txt` (match persis, `grep -xF`).
- **Prefix protection** di `bk_applier.sh is_protected()`: `com.android.providers.*`, `com.samsung.android.providers.*`, `com.android.inputmethod.*`, `com.google.android.gms*`, `com.android.webview*`, `com.samsung.android.knox.*`, `com.android.settings.*`.
- Validasi nama paket: `^[A-Za-z0-9._]{3,120}$` — diterapkan di applier DAN CGI.
- CGI wajib token (256-bit, `/data/adb/bloatkiller/token`, chmod 600) + bind `127.0.0.1` saja + header CORS `*` (token tetap menutup akses).
- Semua perubahan dicatat TSV di `/data/adb/bloatkiller/removed.tsv` (pkg, method, rel, epoch). File ini di luar modul agar **tahan update modul**.

## Akses root WebUI (pola terbukti PixelDown v2)

Urutan: `window.ksu.exec` → `window.magisk.exec` (+ bentuk argumen terbalik) → `window.WebUIX.exec` → helper daemon `busybox httpd` → panel manual `su -c`. Callback dinormalisasi semua bentuk (string JSON / objek / errno vs code / stdout vs output). Ada fallback `su -c '<cmd>'` bila exec langsung gagal. Kalau semua gagal: user menempel token daemon secara manual di tab Info.

## Logika dry-run

`BK_DRY_RUN=1` membuat applier **mencetak** perintah alih-alih menjalankannya (log tetap ditulis ke `BK_LOG`). Semua test di `tests/run.js` memakai ini + `BK_MOCK_PM_PATH` untuk mock `pm path`.

## Menjalankan test

```sh
node tests/run.js   # 72 test: struktur, sintaks sh, blacklist, applier dry-run, preset, zip, CI
./build.sh          # build zip ke release/BloatKiller-<versi>.zip
```

Aturan preset: TSV 4 kolom, tanpa duplikat, tidak boleh ada di blacklist, `risk` hanya `safe|risky`. Test T60–T67 menjaga ini.

## Menambah preset / fitur

- Tambah preset: tambah baris di `presets/presets.tsv` (urutkan per kategori). Risk `risky` = bisa mengganggu fitur.
- Tambah prefix krusial: `is_protected()` + test baru.
- Jangan pernah buang validasi pkg/charset atau cek token di CGI.

## Catatan rilis & lingkungan

- Push GitHub dilakukan via `gh api repos/.../contents` PUT (git push https ditolak; update file butuh `sha` lama).
- Asset release GitHub kadang keblokir → zip di folder `release/` repo + mirror gofile.io + SHA256 di release notes.
- Target device: SM-A025F arm32 Android 10. Tidak ada binary — semua shell + JS, jadi tidak perlu NDK.

## Hal yang TIDAK diverifikasi otomatis

Efek nyata di HP (ikon hilang, reboot overlay, daemon hidup di Magisk app, bootloop behavior) harus dites manual di device. Test di sini hanya memverifikasi logika script, struktur zip, dan WebUI.
