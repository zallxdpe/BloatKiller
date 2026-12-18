#!/bin/sh
# Build zip modul BloatKiller -> release/BloatKiller-<version>.zip
set -e
cd "$(dirname "$0")"
VERSION=$(grep '^version=' module.prop | cut -d= -f2)
mkdir -p release
OUT="release/BloatKiller-${VERSION}.zip"
rm -f "$OUT"
# hanya file modul: module.prop, customize.sh, service.sh, uninstall.sh, scripts/, webroot/, presets/
zip -r -X "$OUT" \
  module.prop customize.sh service.sh uninstall.sh \
  scripts webroot presets \
  -x '*.DS_Store' 'webroot/cgi-bin/*~'
chmod 644 "$OUT"
echo "OK: $OUT ($(wc -c < "$OUT") bytes)"
