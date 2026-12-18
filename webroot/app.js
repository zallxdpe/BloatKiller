/* BloatKiller WebUI - pola root berlapis (terbukti di PixelDown v2):
   ksu.exec -> magisk.exec -> WebUIX -> helper daemon (busybox httpd 127.0.0.1:8083) -> panel manual */
(function () {
  'use strict';

  var MODDIR = '/data/adb/modules/bloatkiller';
  var BKDIR = '/data/adb/bloatkiller';
  var DAEMON = 'http://127.0.0.1:8083/cgi-bin/bk';

  var STATE = {
    layer: null,        // 'daemon' | nama layer exec | 'manual'
    token: null,
    packages: [],
    removed: [],
    blacklist: [],
    busy: false,
    query: '',
    presetQuery: '',
    presetCat: ''
  };

  // ---------- util ----------
  function $(id) { return document.getElementById(id); }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toast._to);
    toast._to = setTimeout(function () { t.classList.add('hidden'); }, 3500);
  }
  function row(parent, className) {
    var d = document.createElement('div');
    d.className = className;
    parent.appendChild(d);
    return d;
  }
  function confirmModal(title, text, cb) {
    $('modal-title').textContent = title;
    $('modal-text').textContent = text;
    $('modal').classList.remove('hidden');
    $('modal-ok').onclick = function () { $('modal').classList.add('hidden'); cb(true); };
    $('modal-cancel').onclick = function () { $('modal').classList.add('hidden'); cb(false); };
  }

  // ---------- exec layers ----------
  function normalizeRes(r) {
    if (typeof r === 'string') {
      try { r = JSON.parse(r); } catch (e) { return { code: 0, stdout: String(r), stderr: '' }; }
    }
    if (!r || typeof r !== 'object') return { code: -1, stdout: '', stderr: 'callback tidak dikenal' };
    var code = (r.errno !== undefined) ? r.errno : (r.code !== undefined ? r.code : 0);
    var out = (r.stdout !== undefined) ? r.stdout : (r.output !== undefined ? r.output : '');
    return { code: Number(code) || 0, stdout: String(out), stderr: String(r.stderr || '') };
  }
  function probeLayer(name, call) {
    return new Promise(function (resolve) {
      var done = false;
      var to = setTimeout(function () { if (!done) { done = true; resolve(false); } }, 6000);
      try {
        call('echo __BK_OK__ && id -u', function (r) {
          if (done) return;
          done = true;
          clearTimeout(to);
          var res = normalizeRes(r);
          resolve(res.stdout.indexOf('__BK_OK__') !== -1);
        });
      } catch (e) {
        if (!done) { done = true; clearTimeout(to); resolve(false); }
      }
    });
  }
  var LAYERS = [];
  (function () {
    if (window.ksu && window.ksu.exec)
      LAYERS.push({ name: 'ksu.exec', call: function (c, cb) { window.ksu.exec(c, cb); } });
    if (window.magisk && window.magisk.exec) {
      LAYERS.push({ name: 'magisk.exec', call: function (c, cb) { window.magisk.exec(c, cb); } });
      LAYERS.push({ name: 'magisk.exec(rev)', call: function (c, cb) { window.magisk.exec(cb, c); } });
    }
    if (window.WebUIX && window.WebUIX.exec)
      LAYERS.push({ name: 'WebUIX.exec', call: function (c, cb) { window.WebUIX.exec(c, cb); } });
  })();

  function rawExec(cmd) {
    return new Promise(function (resolve) {
      var layer = STATE.layer;
      var done = false;
      var to = setTimeout(function () { if (!done) { done = true; resolve({ code: -1, stdout: '', stderr: 'timeout' }); } }, 30000);
      try {
        layer.call(cmd, function (r) {
          if (done) return;
          done = true;
          clearTimeout(to);
          resolve(normalizeRes(r));
        });
      } catch (e) {
        if (!done) { done = true; clearTimeout(to); resolve({ code: -1, stdout: '', stderr: String(e) }); }
      }
    });
  }
  // exec langsung, fallback ke `su -c` bila gagal
  async function exec(cmd) {
    if (!STATE.layer) return { code: -1, stdout: '', stderr: 'tidak ada layer exec' };
    var r = await rawExec(cmd);
    if (r.code !== 0 && STATE.layer.name !== 'su-fallback') {
      var r2 = await rawExec("su -c '" + cmd.replace(/'/g, "'\\''") + "'");
      if (r2.code === 0) return r2;
    }
    return r;
  }

  // ---------- daemon ----------
  async function api(params) {
    params.t = STATE.token;
    var qs = Object.keys(params).map(function (k) {
      return k + '=' + encodeURIComponent(params[k]);
    }).join('&');
    var r = await fetch(DAEMON + '?' + qs, { cache: 'no-store' });
    return r.json();
  }

  // ---------- init root akses ----------
  function setLayer(name, call, note) {
    STATE.layer = { name: name, call: call };
    $('status').textContent = name + (note ? ' · ' + note : '');
  }
  async function initRoot() {
    for (var i = 0; i < LAYERS.length; i++) {
      STATE.layer = { name: LAYERS[i].name, call: LAYERS[i].call };
      var ok = await probeLayer(LAYERS[i].name, LAYERS[i].call);
      if (ok) { setLayer(LAYERS[i].name, LAYERS[i].call); return true; }
    }
    STATE.layer = null;
    // coba daemon dgn token yang mungkin diambil WebUIX/env
    var cached = window.__BK_TOKEN__;
    if (cached) STATE.token = cached;
    return false;
  }

  // ---------- API tingkat tinggi ----------
  async function op(params) { // via daemon kalau token ada, kalau tidak via exec
    if (STATE.token) {
      try { return await api(params); } catch (e) { /* jatuh ke exec */ }
    }
    return opViaExec(params);
  }
  async function opViaExec(p) {
    var A = MODDIR + '/scripts/bk_applier.sh';
    if (p.action === 'list') {
      var r = await exec('pm list packages -s -f');
      var pkgs = [];
      r.stdout.split('\n').forEach(function (line) {
        var m = line.match(/^package:([^=]*)=(.*)$/);
        if (m) pkgs.push({ path: m[1], p: m[2].trim() });
      });
      return { ok: r.code === 0, packages: pkgs };
    }
    if (p.action === 'removed') {
      var r2 = await exec('cat ' + BKDIR + '/removed.tsv 2>/dev/null');
      var rows = [];
      r2.stdout.split('\n').forEach(function (line) {
        var f = line.split('\t');
        if (f.length >= 4 && f[0]) rows.push({ p: f[0], method: f[1], rel: f[2], ts: Number(f[3]) || 0 });
      });
      return { ok: r2.code === 0, removed: rows };
    }
    if (p.action === 'info') {
      var r3 = await exec('cat ' + MODDIR + '/scripts/bk_blacklist.txt 2>/dev/null');
      var bl = r3.stdout.split('\n').filter(function (s) { return s && s[0] !== '#'; });
      return { ok: r3.code === 0, blacklist: bl };
    }
    if (p.action === 'delete') {
      var rd = await exec(A + ' delete ' + p.method + ' ' + p.pkg);
      return { ok: rd.code === 0, out: rd.stdout + rd.stderr, reboot: p.method === 'overlay' };
    }
    if (p.action === 'restore') {
      var rr = await exec(A + ' restore ' + p.pkg);
      return { ok: rr.code === 0, out: rr.stdout + rr.stderr };
    }
    if (p.action === 'restore_all') {
      var ra = await exec(A + ' restore_all');
      return { ok: ra.code === 0, out: ra.stdout + ra.stderr };
    }
    if (p.action === 'status') {
      var rs = await exec('getprop ro.product.model; getprop ro.build.version.release; grep -c . ' + BKDIR + '/removed.tsv 2>/dev/null');
      var lines = rs.stdout.split('\n');
      return { ok: rs.code === 0, model: lines[0] || '', android: lines[1] || '', removed: Number(lines[2]) || 0 };
    }
    return { ok: false, error: 'aksi tidak dikenal' };
  }

  // ---------- render ----------
  var PROTECTED_PREFIXES = [
    'android', 'com.android.providers.', 'com.samsung.android.providers.',
    'com.android.inputmethod.', 'com.android.webview', 'com.google.android.gms',
    'com.samsung.android.knox.', 'com.android.settings.'
  ];
  function isProtected(pkg) {
    if (STATE.blacklist.indexOf(pkg) !== -1) return true;
    for (var i = 0; i < PROTECTED_PREFIXES.length; i++) {
      var pre = PROTECTED_PREFIXES[i];
      if (pkg === pre || pkg.indexOf(pre) === 0) return true;
    }
    return false;
  }
  function overlayable(path) {
    return /^\/system\/(app|priv-app)\/[^\/]+\/.+\.apk$/.test(path);
  }
  function renderApps() {
    var box = $('apps-list');
    box.textContent = '';
    var n = 0;
    STATE.packages.filter(function (it) {
      return !STATE.query || it.p.indexOf(STATE.query) !== -1;
    }).forEach(function (it) {
      var prot = isProtected(it.p);
      var r = row(box, 'row');
      var name = document.createElement('div');
      name.className = 'pkg';
      name.textContent = it.p;
      r.appendChild(name);
      var b = document.createElement('span');
      b.className = 'badge' + (prot ? ' protected' : '');
      b.textContent = prot ? '🔒 KRUSIAL' : (it.path.indexOf('/system/') === 0 ? 'system' : 'lain');
      r.appendChild(b);
      var act = document.createElement('div');
      act.className = 'actions';
      var bPm = document.createElement('button');
      bPm.className = 'btn small danger';
      bPm.textContent = 'Hapus pm';
      bPm.disabled = prot || STATE.busy;
      bPm.onclick = function () { askDelete('pm', it.p); };
      act.appendChild(bPm);
      var bOv = document.createElement('button');
      bOv.className = 'btn small danger';
      bOv.textContent = 'Hapus /system';
      bOv.disabled = prot || STATE.busy || !overlayable(it.path);
      bOv.onclick = function () { askDelete('overlay', it.p); };
      act.appendChild(bOv);
      r.appendChild(act);
      n++;
    });
    $('apps-count').textContent = n + ' paket sistem';
  }
  function renderPresets() {
    var box = $('preset-list');
    box.textContent = '';
    var installed = {};
    STATE.packages.forEach(function (it) { installed[it.p] = it; });
    var n = 0;
    var shown = 0;
    window.BK_PRESETS.forEach(function (ps) {
      var it = installed[ps.p];
      var matchQ = !STATE.presetQuery || ps.p.indexOf(STATE.presetQuery) !== -1 || ps.l.toLowerCase().indexOf(STATE.presetQuery) !== -1;
      var matchC = !STATE.presetCat || ps.c === STATE.presetCat;
      if (ps.r !== 'safe' && !it) { n++; return; } // risky yg tidak terpasang: hitung saja
      n++;
      if (!matchQ || !matchC) return;
      var r = row(box, 'row');
      var name = document.createElement('div');
      name.className = 'pkg';
      name.textContent = ps.l + ' (' + ps.p + ')';
      r.appendChild(name);
      var bRisk = document.createElement('span');
      bRisk.className = 'badge' + (ps.r === 'risky' ? ' risky' : '');
      bRisk.textContent = ps.r === 'risky' ? 'risky' : 'safe';
      r.appendChild(bRisk);
      if (!it) {
        var bNa = document.createElement('span');
        bNa.className = 'badge';
        bNa.textContent = 'tidak terpasang';
        r.appendChild(bNa);
      }
      var act = document.createElement('div');
      act.className = 'actions';
      var btn = document.createElement('button');
      btn.className = 'btn small danger';
      btn.textContent = 'Hapus pm';
      btn.disabled = !it || isProtected(ps.p) || STATE.busy;
      btn.onclick = function () { askDelete('pm', ps.p); };
      act.appendChild(btn);
      r.appendChild(act);
      shown++;
    });
    $('preset-count').textContent = shown + ' dari ' + n + ' preset';
  }
  async function batchDeleteSafe() {
    var installed = {};
    STATE.packages.forEach(function (it) { installed[it.p] = it; });
    var targets = window.BK_PRESETS.filter(function (ps) {
      return ps.r === 'safe' && installed[ps.p] && !isProtected(ps.p);
    }).map(function (ps) { return ps.p; });
    if (!targets.length) { toast('Tidak ada preset aman yang terpasang'); return; }
    confirmModal('Hapus ' + targets.length + ' preset aman?',
      'Semua dihapus dengan metode pm (restore mudah). Bixby, Facebook app manager, AR Zone, dll. Lanjut?',
      async function (yes) {
        if (!yes) return;
        var ok = 0, fail = 0;
        for (var i = 0; i < targets.length; i++) {
          var r = await op({ action: 'delete', method: 'pm', pkg: targets[i] });
          if (r.ok) ok++; else fail++;
          if (i % 5 === 0) toast('Progres: ' + (i + 1) + '/' + targets.length);
        }
        toast('Selesai: ' + ok + ' terhapus' + (fail ? ', ' + fail + ' gagal' : ''));
        await refreshRemoved();
        await refreshApps();
        renderPresets();
      });
  }
  function renderRemoved() {
    var box = $('removed-list');
    box.textContent = '';
    if (!STATE.removed.length) {
      var m = document.createElement('p');
      m.className = 'muted';
      m.textContent = 'Belum ada paket yang dihapus.';
      box.appendChild(m);
      return;
    }
    STATE.removed.forEach(function (it) {
      var r = row(box, 'row');
      var name = document.createElement('div');
      name.className = 'pkg';
      name.textContent = it.p;
      r.appendChild(name);
      var b = document.createElement('span');
      b.className = 'badge';
      b.textContent = it.method === 'overlay' ? 'overlay' : 'pm';
      r.appendChild(b);
      var act = document.createElement('div');
      act.className = 'actions';
      var btn = document.createElement('button');
      btn.className = 'btn small';
      btn.textContent = 'Pulihkan';
      btn.onclick = function () { doRestore(it.p); };
      act.appendChild(btn);
      r.appendChild(act);
    });
  }

  // ---------- aksi ----------
  async function askDelete(method, pkg) {
    var viaOverlay = method === 'overlay';
    confirmModal(
      'Hapus ' + pkg + '?',
      viaOverlay
        ? 'Metode overlay: folder APK di /system diganti folder kosong modul. Perlu REBOOT untuk hilang total. Restore: hapus overlay + install-existing.'
        : 'Metode pm: paket di-uninstall untuk user 0 (instan dari launcher). Restore mudah via cmd package install-existing.',
      async function (yes) {
        if (!yes) return;
        STATE.busy = true;
        toast('Menghapus ' + pkg + '…');
        var r = await op({ action: 'delete', method: method, pkg: pkg });
        STATE.busy = false;
        if (r.ok) {
          toast((viaOverlay ? 'Berhasil, REBOOT diperlukan' : 'Terhapus') + ': ' + pkg);
          if (r.out) $('manual-result').textContent = r.out;
        } else {
          toast('Gagal: ' + (r.error || 'unknown'));
        }
        await refreshRemoved();
        await refreshApps();
      }
    );
  }
  async function doRestore(pkg) {
    STATE.busy = true;
    toast('Memulihkan ' + pkg + '…');
    var r = await op({ action: 'restore', pkg: pkg });
    STATE.busy = false;
    toast(r.ok ? 'Dipulihkan: ' + pkg : 'Gagal: ' + (r.error || 'unknown'));
    await refreshRemoved();
    await refreshApps();
  }
  async function refreshApps() {
    var r = await op({ action: 'list' });
    if (r.ok) { STATE.packages = r.packages || []; renderApps(); if (window.BK_PRESETS) renderPresets(); }
    else toast('Gagal memuat daftar paket');
  }
  async function refreshRemoved() {
    var r = await op({ action: 'removed' });
    if (r.ok) { STATE.removed = r.removed || []; renderRemoved(); }
  }
  async function refreshStatus() {
    var r = await op({ action: 'status' });
    if (r.ok) {
      var txt = (r.model || '') + ' · Android ' + (r.android || '?') + ' · dihapus: ' + (r.removed || 0);
      if (STATE.layer && STATE.layer.name !== 'daemon') txt += ' · akses: ' + STATE.layer.name;
      $('status').textContent = txt;
    }
  }

  // ---------- panel manual (mode tanpa root exec) ----------
  function buildManualPanel() {
    var box = $('manual-panel');
    box.textContent = '';
    function cmd(text) {
      var p = document.createElement('p');
      var c = document.createElement('code');
      c.textContent = text;
      p.appendChild(c);
      box.appendChild(p);
    }
    cmd('su -c "cat /data/adb/bloatkiller/token"');
    cmd('su -c "sh /data/adb/modules/bloatkiller/scripts/bk_applier.sh delete pm NAMA.PAKET"');
    cmd('su -c "sh /data/adb/modules/bloatkiller/scripts/bk_applier.sh delete overlay NAMA.PAKET"');
    cmd('su -c "sh /data/adb/modules/bloatkiller/scripts/bk_applier.sh restore NAMA.PAKET"');
    cmd('su -c "sh /data/adb/modules/bloatkiller/scripts/bk_applier.sh restore_all"');
    var inp = document.createElement('input');
    inp.id = 'manual-token';
    inp.type = 'text';
    inp.placeholder = 'Tempel token di sini untuk pakai daemon';
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    box.appendChild(inp);
    var btn = document.createElement('button');
    btn.className = 'btn';
    btn.textContent = 'Pakai daemon dgn token ini';
    btn.onclick = function () {
      var t = inp.value.trim().replace(/[^a-f0-9]/gi, '');
      if (t.length < 16) { toast('Token tidak valid'); return; }
      STATE.token = t;
      toast('Token disimpan, coba muat ulang daftar');
      boot();
    };
    box.appendChild(btn);
  }

  // ---------- tab ----------
  (function initTabs() {
    var tabs = document.querySelectorAll('.tab');
    tabs.forEach(function (t) {
      t.addEventListener('click', function () {
        tabs.forEach(function (x) { x.classList.remove('active'); });
        document.querySelectorAll('.tabpane').forEach(function (p) { p.classList.remove('active'); });
        t.classList.add('active');
        $('tab-' + t.dataset.tab).classList.add('active');
        if (t.dataset.tab === 'restore') refreshRemoved();
      });
    });
  })();

  $('btn-refresh').onclick = refreshApps;
  $('btn-removed-refresh').onclick = refreshRemoved;
  $('btn-restore-all').onclick = function () {
    confirmModal('Pulihkan semua?',
      'Semua paket yang dicatat di log akan dicoba dipulihkan (install-existing). Paket overlay perlu folder overlay dihapus (otomatis) lalu reboot.',
      async function (yes) {
        if (!yes) return;
        var r = await op({ action: 'restore_all' });
        toast(r.ok ? 'Semua dicoba dipulihkan. Paket overlay: reboot diperlukan.' : 'Gagal: ' + (r.error || 'unknown'));
        await refreshRemoved();
        await refreshApps();
      });
  };
  $('btn-manual-delete').onclick = function () {
    var pkg = $('manual-pkg').value.trim();
    if (!/^[A-Za-z0-9._]{3,120}$/.test(pkg)) { toast('Nama paket tidak valid'); return; }
    askDelete($('manual-method').value, pkg);
  };

  $('app-search').addEventListener('input', function () {
    STATE.query = this.value.trim();
    renderApps();
  });
  $('preset-search').addEventListener('input', function () {
    STATE.presetQuery = this.value.trim().toLowerCase();
    renderPresets();
  });
  $('preset-cat').addEventListener('change', function () {
    STATE.presetCat = this.value;
    renderPresets();
  });
  $('btn-preset-safe').onclick = batchDeleteSafe;

  // ---------- boot ----------
  async function boot() {
    buildManualPanel();
    var hasExec = await initRoot();
    if (!hasExec && !STATE.token) {
      $('status').textContent = 'Tidak ada akses root — pakai panel manual di tab Info.';
      toast('WebUI tidak dapat akses root. Buka tab Info → panel manual.');
      return;
    }
    if (STATE.token) {
      // verifikasi daemon
      try {
        var s = await api({ action: 'status' });
        if (s && s.ok) {
          STATE.layer = null;
          $('status').textContent = 'daemon 127.0.0.1:8083 · ' + (s.model || '') + ' · Android ' + (s.android || '?');
        }
      } catch (e) { /* daemon mati, pakai exec */ }
    }
    var info = await op({ action: 'info' });
    if (info.ok) STATE.blacklist = info.blacklist || [];
    await Promise.all([refreshApps(), refreshRemoved(), refreshStatus()]);
  }
  boot();
})();
