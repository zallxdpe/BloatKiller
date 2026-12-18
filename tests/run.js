#!/usr/bin/env node
/* BloatKiller test suite - menjalankan logika nyata shell & memvalidasi struktur modul. */
'use strict';
const { execFileSync, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const failures = [];

function test(name, fn) {
  try { fn(); pass++; console.log('  PASS ' + name); }
  catch (e) { fail++; failures.push(name + ': ' + e.message); console.log('  FAIL ' + name + ' :: ' + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion gagal'); }
function eq(a, b, msg) { assert(a === b, (msg || 'nilai beda') + ` [got=${JSON.stringify(a)} want=${JSON.stringify(b)}]`); }
function contains(hay, needle, msg) { assert(String(hay).includes(needle), (msg || '') + ` tidak mengandung "${needle}"`); }
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }
function exists(p) { return fs.existsSync(path.join(ROOT, p)); }

function sh(cmd, env) {
  return execSync(cmd, { encoding: 'utf8', cwd: ROOT, env: Object.assign({}, process.env, env || {}), stdio: ['pipe', 'pipe', 'pipe'] });
}
function applierRun(args, env) {
  const e = Object.assign({
    BK_DRY_RUN: '1',
    BK_MODDIR: ROOT,
    BK_BLACKLIST: path.join(ROOT, 'scripts/bk_blacklist.txt'),
    BK_BKDIR: TMPDIR,
    BK_LOG: TMPLOG
  }, env || {});
  try {
    return { code: 0, out: execFileSync('sh', ['scripts/bk_applier.sh'].concat(args), { encoding: 'utf8', env: e, cwd: ROOT }) };
  } catch (err) {
    return { code: err.status, out: (err.stdout || '') + (err.stderr || '') };
  }
}

// ---------- fixture ----------
const TMPDIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bktest-'));
const TMPLOG = path.join(TMPDIR, 'removed.tsv');
fs.writeFileSync(TMPLOG, '');

// ============================================================
console.log('== Struktur modul ==');
test('T01 module.prop ada', () => assert(exists('module.prop')));
test('T02 module.prop wajib punya kunci utama', () => {
  const m = read('module.prop');
  ['id=', 'name=', 'version=', 'versionCode=', 'author=', 'description='].forEach(k => contains(m, k, 'missing ' + k));
});
test('T03 module id valid format', () => eq(/^id=([a-z][a-z0-9._-]{4,})$/m.exec(read('module.prop')) !== null, true));
test('T04 customize.sh ada & shebang', () => contains(read('customize.sh'), '#!/system/bin/sh'));
test('T05 customize.sh buat /data/adb/bloatkiller + token', () => {
  const c = read('customize.sh');
  contains(c, '/data/adb/bloatkiller');
  contains(c, 'token');
});
test('T06 customize.sh punya disclaimer', () => {
  const c = read('customize.sh');
  contains(c, 'PERINGATAN', 'disclaimer');
  contains(c, 'bootloop', 'bootloop warning');
});
test('T07 service.sh re-apply overlay + daemon', () => {
  const s = read('service.sh');
  contains(s, 'reapply_overlay');
  contains(s, 'bk_daemon.sh');
});
test('T08 uninstall.sh restore install-existing', () => contains(read('uninstall.sh'), 'install-existing'));
test('T09 webroot lengkap (index.html, style.css, app.js, cgi)', () => {
  ['webroot/index.html', 'webroot/style.css', 'webroot/app.js', 'webroot/cgi-bin/bk', 'scripts/bk_applier.sh', 'scripts/bk_daemon.sh', 'scripts/bk_blacklist.txt'].forEach(p => assert(exists(p), p));
});
test('T10 module.prop di dalam zip build (build.sh jalan)', () => {
  const out = sh('sh build.sh');
  contains(out, 'OK: release/', 'build output');
});

console.log('== Sintaks & statik WebUI ==');
const shells = ['scripts/bk_applier.sh', 'scripts/bk_daemon.sh', 'webroot/cgi-bin/bk', 'customize.sh', 'service.sh', 'uninstall.sh'];
shells.forEach((f, i) => test(`T1${1 + i} sh -n ${path.basename(f)}`, () => { execFileSync('sh', ['-n', f], { cwd: ROOT }); }));

test('T17 app.js lolos node --check', () => { execFileSync('node', ['--check', 'webroot/app.js'], { cwd: ROOT }); });
test('T18 app.js punya layer exec ksu -> magisk -> WebUIX', () => {
  const a = read('webroot/app.js');
  contains(a, 'window.ksu', 'ksu');
  contains(a, 'window.magisk', 'magisk');
  contains(a, 'window.WebUIX', 'WebUIX');
});
test('T19 app.js fallback su -c', () => contains(read('webroot/app.js'), 'su -c'));
test('T20 app.js pakai daemon 127.0.0.1:8083', () => contains(read('webroot/app.js'), '127.0.0.1:8083'));
test('T21 app.js tangani token', () => contains(read('webroot/app.js'), 'token'));
test('T22 app.js ada tombol restore_all', () => contains(read('webroot/app.js'), 'restore_all'));
test('T23 app.js TIDAK pakai innerHTML untuk konten dinamis', () => assert(!/innerHTML/.test(read('webroot/app.js'))));
test('T24 app.js normalisasi bentuk callback multi-API', () => {
  const a = read('webroot/app.js');
  contains(a, 'errno', 'errno');
  contains(a, 'JSON.parse', 'parse callback string');
});
test('T25 index.html punya semua tab', () => {
  const h = read('webroot/index.html');
  ['tab-apps', 'tab-manual', 'tab-restore', 'tab-info'].forEach(id => contains(h, id, id));
});
test('T26 index.html ada konfirmasi modal', () => contains(read('webroot/index.html'), 'modal-ok'));
test('T27 CGI cek token & CORS', () => {
  const c = read('webroot/cgi-bin/bk');
  contains(c, 'token');
  contains(c, 'Access-Control-Allow-Origin');
});
test('T28 CGI validasi charset paket', () => contains(read('webroot/cgi-bin/bk'), 'nama paket tidak valid'));
test('T29 daemon bind localhost saja', () => contains(read('scripts/bk_daemon.sh'), '127.0.0.1:8083'));

console.log('== Blacklist ==');
const blacklist = read('scripts/bk_blacklist.txt').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));
test('T30 blacklist >= 25 paket krusial', () => assert(blacklist.length >= 25, 'hanya ' + blacklist.length));
test('T31 blacklist: android & systemui & launcher Samsung', () => {
  ['android', 'com.android.systemui', 'com.sec.android.app.launcher'].forEach(p => assert(blacklist.includes(p), p));
});
test('T32 blacklist: keyboard Samsung & dialer & call UI', () => {
  ['com.samsung.android.honeyboard', 'com.samsung.android.dialer', 'com.samsung.android.incallui', 'com.samsung.android.app.telephonyui'].forEach(p => assert(blacklist.includes(p), p));
});
test('T33 blacklist: WebView, phone, settings, GMS', () => {
  ['com.google.android.webview', 'com.android.phone', 'com.android.settings', 'com.google.android.gsf.login'].forEach(p => assert(blacklist.includes(p), p));
});
test('T34 blacklist tanpa duplikat', () => eq(new Set(blacklist).size, blacklist.length));
test('T35 semua entri blacklist valid nama paket', () => {
  blacklist.forEach(p => assert(/^[A-Za-z0-9._]{3,120}$/.test(p), p));
});

console.log('== Applier: validasi & proteksi ==');
test('T36 check: pkg valid exit 0', () => eq(applierRun(['check', 'com.test.app']).code, 0));
test('T37 check: pkg invalid ditolak', () => eq(applierRun(['check', '../evil']).code, 1));
test('T38 check: pkg kosong ditolak', () => eq(applierRun(['check', '']).code, 1));
test('T39 protected: android exit 0 (terproteksi)', () => eq(applierRun(['protected', 'android']).code, 0));
test('T40 protected: prefix com.android.providers exit 0', () => eq(applierRun(['protected', 'com.android.providers.contacts']).code, 0));
test('T41 protected: bloat normal exit 1', () => eq(applierRun(['protected', 'com.samsung.android.voc']).code, 1));
test('T42 protected: GMS prefix exit 0', () => eq(applierRun(['protected', 'com.google.android.gms.unstable']).code, 0));
test('T43 protected: pkg di blacklist file exit 0', () => eq(applierRun(['protected', 'com.samsung.android.honeyboard']).code, 0));

console.log('== Applier: delete ==');
test('T44 delete pm dry-run: perintah benar', () => {
  const r = applierRun(['delete', 'pm', 'com.test.bloat']);
  eq(r.code, 0, 'exit code');
  contains(r.out, "pm uninstall -k --user 0 'com.test.bloat'");
  assert(!r.out.includes('install-existing'), 'tidak boleh restore saat delete');
});
test('T45 delete pm: protected ditolak exit 3', () => eq(applierRun(['delete', 'pm', 'com.samsung.android.honeyboard']).code, 3));
test('T46 delete pm: pkg invalid ditolak exit 2', () => eq(applierRun(['delete', 'pm', 'x!']).code, 2));
test('T47 delete overlay: folder app dibuat + .replace', () => {
  const r = applierRun(['delete', 'overlay', 'com.test.bloat2'], { BK_MOCK_PM_PATH: '/system/app/VeryBloat/VeryBloat.apk' });
  eq(r.code, 0, 'exit code');
  contains(r.out, 'system/app/VeryBloat');
  contains(r.out, '.replace');
});
test('T48 delete overlay: priv-app juga didukung', () => {
  const r = applierRun(['delete', 'overlay', 'com.test.bloat3'], { BK_MOCK_PM_PATH: '/system/priv-app/BixbyHome/BixbyHome.apk' });
  eq(r.code, 0);
  contains(r.out, 'system/priv-app/BixbyHome');
});
test('T49 delete overlay: otomatis pm uninstall juga (instan)', () => {
  const r = applierRun(['delete', 'overlay', 'com.test.bloat4'], { BK_MOCK_PM_PATH: '/system/app/X/X.apk' });
  contains(r.out, 'pm uninstall -k --user 0');
});
test('T50 delete overlay: path /product ditolak (exit 5)', () => {
  const r = applierRun(['delete', 'overlay', 'com.test.bloat5'], { BK_MOCK_PM_PATH: '/product/app/X/X.apk' });
  eq(r.code, 5);
  assert(!r.out.includes('mkdir'), 'tidak boleh mkdir untuk /product');
});
test('T51 delete overlay: path /data ditolak', () => {
  const r = applierRun(['delete', 'overlay', 'com.test.bloat6'], { BK_MOCK_PM_PATH: '/data/app/X/base.apk' });
  eq(r.code, 5);
});
test('T52 delete overlay: pkg tak ada (path kosong) exit 4', () => {
  const r = applierRun(['delete', 'overlay', 'com.not.installed'], { BK_MOCK_PM_PATH: '' });
  eq(r.code, 4);
});
test('T53 delete overlay: metode tidak dikenal exit 2', () => eq(applierRun(['delete', 'rm-rf', 'com.x']).code, 2));

console.log('== Applier: log & restore ==');
const freshLog = () => { fs.writeFileSync(TMPLOG, ''); };
test('T54 log: tercatat setelah delete pm (dry-run tetap tulis log)', () => {
  freshLog();
  applierRun(['delete', 'pm', 'com.test.log1']);
  const log = fs.readFileSync(TMPLOG, 'utf8');
  contains(log, 'com.test.log1');
  contains(log, 'pm');
});
test('T55 log: tanpa duplikat untuk pkg sama', () => {
  freshLog();
  applierRun(['delete', 'pm', 'com.test.log2']);
  applierRun(['delete', 'pm', 'com.test.log2']);
  const lines = fs.readFileSync(TMPLOG, 'utf8').trim().split('\n').filter(Boolean);
  eq(lines.length, 1, 'harus 1 baris');
});
test('T56 restore pm: install-existing + baris log hilang', () => {
  freshLog();
  applierRun(['delete', 'pm', 'com.test.r1']);
  const r = applierRun(['restore', 'com.test.r1']);
  contains(r.out, "cmd package install-existing 'com.test.r1'");
  eq(fs.readFileSync(TMPLOG, 'utf8').trim(), '', 'log harus kosong');
});
test('T57 restore overlay: rm -rf folder overlay', () => {
  freshLog();
  applierRun(['delete', 'overlay', 'com.test.r2'], { BK_MOCK_PM_PATH: '/system/app/Trash/Trash.apk' });
  const r = applierRun(['restore', 'com.test.r2']);
  assert(/rm -rf '[^']*system\/app\/Trash'/.test(r.out), 'rm -rf overlay folder: ' + r.out);
  contains(r.out, "cmd package install-existing 'com.test.r2'");
});
test('T58 restore_all: semua pkg dicoba', () => {
  freshLog();
  applierRun(['delete', 'pm', 'com.test.all1']);
  applierRun(['delete', 'pm', 'com.test.all2']);
  const r = applierRun(['restore_all']);
  contains(r.out, 'com.test.all1');
  contains(r.out, 'com.test.all2');
  eq(fs.readFileSync(TMPLOG, 'utf8').trim(), '', 'log kosong setelah restore_all');
});
test('T59 reapply_overlay: hanya overlay yang dibuat ulang', () => {
  freshLog();
  applierRun(['delete', 'overlay', 'com.test.re1'], { BK_MOCK_PM_PATH: '/system/app/Re1/Re1.apk' });
  applierRun(['delete', 'pm', 'com.test.re2']);
  const r = applierRun(['reapply_overlay']);
  contains(r.out, 'system/app/Re1');
  assert(!r.out.includes("pm uninstall"), 'reapply tidak boleh pm uninstall');
  eq(fs.readFileSync(TMPLOG, 'utf8').trim().split('\n').filter(Boolean).length, 2, 'log tidak berubah');
});

console.log('== Preset ==');
const presets = read('presets/presets.tsv').trim().split('\n').map(l => l.split('\t'));
test('T60 preset >= 45 entri Samsung OneUI', () => assert(presets.length >= 45, 'hanya ' + presets.length));
test('T61 preset 4 kolom semua baris', () => presets.forEach(p => eq(p.length, 4, p.join(' '))));
test('T62 preset risk hanya safe|risky', () => presets.forEach(p => contains(['safe', 'risky'], p[2], p[0])));
test('T63 preset kategori samsung|google|other', () => presets.forEach(p => contains(['samsung', 'google', 'other'], p[3], p[0])));
test('T64 preset tanpa duplikat', () => eq(new Set(presets.map(p => p[0])).size, presets.length));
test('T65 preset label tidak kosong', () => presets.forEach(p => assert(p[1] && p[1].length >= 3, p[0])));
test('T66 tidak ada preset di blacklist', () => presets.forEach(p => assert(!blacklist.includes(p[0]), p[0] + ' di blacklist!')));
test('T67 preset bloat umum ada (Bixby, FB, spage)', () => {
  const pkgs = presets.map(p => p[0]);
  ['com.samsung.android.bixby.agent', 'com.facebook.appmanager', 'com.samsung.android.app.spage'].forEach(x => contains(pkgs, x, x));
});

console.log('== Build & CI ==');
test('T68 zip berisi semua komponen modul', () => {
  const out = sh('unzip -l release/*.zip');
  ['module.prop', 'customize.sh', 'service.sh', 'uninstall.sh', 'scripts/bk_applier.sh', 'webroot/app.js', 'webroot/cgi-bin/bk', 'presets/presets.tsv'].forEach(f => contains(out, f, f));
});
test('T69 zip TIDAK berisi file dev', () => {
  const out = sh('unzip -l release/*.zip');
  ['tests/', '.github', 'docs/', 'README', 'node_modules'].forEach(f => assert(!out.includes(f), f));
});
test('T70 zip valid (unzip -t)', () => { sh('unzip -t release/*.zip > /dev/null'); });
test('T71 CI workflow ada & jalankan test node', () => {
  const w = read('.github/workflows/ci.yml');
  contains(w, 'node');
  contains(w, 'tests/run.js');
});
test('T72 CI punya step build zip', () => contains(read('.github/workflows/ci.yml'), 'build.sh'));


console.log('== Fitur preset & pencarian (fase 2) ==');
test('T73 presets.js ada & valid', () => { execFileSync('node', ['--check', 'webroot/presets.js'], { cwd: ROOT }); });
test('T74 presets.js sinkron 1:1 dengan presets.tsv', () => {
  const m = /window\.BK_PRESETS = \[([\s\S]*?)\];/.exec(read('webroot/presets.js'));
  assert(m, 'var BK_PRESETS tidak ketemu');
  const js = m[1].match(/\{ p:"([^"]+)", l:"([^"]+)", r:"([^"]+)", c:"([^"]+)" \}/g) || [];
  eq(js.length, presets.length, 'jumlah entri');
  js.forEach((obj, i) => {
    const g = /\{ p:"([^"]+)", l:"([^"]+)", r:"([^"]+)", c:"([^"]+)" \}/.exec(obj);
    eq(g[1], presets[i][0], 'baris ' + i + ' pkg');
    eq(g[2], presets[i][1], 'baris ' + i + ' label');
    eq(g[3], presets[i][2], 'baris ' + i + ' risk');
    eq(g[4], presets[i][3], 'baris ' + i + ' cat');
  });
});
test('T75 index.html punya tab preset & input pencarian', () => {
  const h = read('webroot/index.html');
  contains(h, 'tab-preset');
  contains(h, 'app-search');
  contains(h, 'preset-search');
  contains(h, 'preset-cat');
});
test('T76 index.html memuat presets.js sebelum app.js', () => {
  const h = read('webroot/index.html');
  const ip = h.indexOf('presets.js'), ia = h.indexOf('app.js');
  assert(ip !== -1 && ia !== -1 && ip < ia, 'urutan script salah');
});
test('T77 app.js merender preset dgn badge risk & status terpasang', () => {
  const a = read('webroot/app.js');
  contains(a, 'BK_PRESETS');
  contains(a, "ps.r === 'risky'");
  contains(a, 'tidak terpasang');
});
test('T78 app.js filter pencarian aplikasi', () => {
  const a = read('webroot/app.js');
  contains(a, 'app-search');
  contains(a, "it.p.indexOf(STATE.query)");
});
test('T79 app.js batch hapus preset aman hanya safe', () => {
  const a = read('webroot/app.js');
  contains(a, "ps.r === 'safe'");
  contains(a, 'batchDeleteSafe');
  contains(a, 'isProtected(ps.p)');
});
test('T80 app.js filter kategori preset', () => contains(read('webroot/app.js'), 'presetCat'));

console.log(`\nTotal: ${pass} PASS, ${fail} FAIL`);
if (fail > 0) { failures.forEach(f => console.log('  FAILED: ' + f)); process.exit(1); }
