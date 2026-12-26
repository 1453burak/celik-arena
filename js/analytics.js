/* ==========================================================
   Çelik Arena — Anonim istatistikler (analytics.js) → window.RobotStats
   Supabase REST'e (kütüphanesiz, fetch ile) yazar: rb_visits, rb_matches, rpc/rb_heartbeat.
   IP adresi toplanmaz. Sadece canlı sitede (ROBOT_ANALYTICS.liveSites) veya adres
   ?istatistik=test ile açıldığında çalışır; aksi halde tüm metotlar hiçbir şey yapmaz.
   Hiçbir hata oyunu etkilemez (tüm metotlar try/catch içinde, asla hata fırlatmaz).
   Ayarlar: js/analytics-config.js — Şema: supabase/schema.sql
   API:
     RobotStats.start()
     RobotStats.setName(name)
     RobotStats.matchStart({ mode:'quick'|'tournament', round, arenaId, design, opponentName, level })
     RobotStats.matchEnd({ result:'win'|'lose'|'left', method, stats:{ damageDealt, damageTaken, hits,
                           partsDestroyed, partsLost, duration } })
     RobotStats.matchCancel()
     RobotStats.enabled  (bool)
   ========================================================== */
(function () {
  'use strict';

  var HEARTBEAT_MS = 30000;
  var VID_KEY = 'celikArena.vid';
  var NAME_KEY = 'celikArena.name';

  function noop() {}
  var api = {
    enabled: false,
    start: noop, setName: noop, matchStart: noop, matchEnd: noop, matchCancel: noop
  };
  window.RobotStats = api;

  function int(v, lo, hi) {
    v = Number(v);
    if (!isFinite(v)) v = 0;
    v = Math.round(v);
    return v < lo ? lo : v > hi ? hi : v;
  }

  function str(v, max, fallback) {
    v = v == null || typeof v === 'object' || typeof v === 'function' ? '' : String(v).replace(/[\u0000-\u001f\u007f]/g, '').trim();
    if (Array.from) v = Array.from(v).slice(0, max).join(''); else v = v.slice(0, max);
    return v || fallback || '';
  }

  var cfg = window.ROBOT_ANALYTICS || {};
  var testMode = false, live = false;
  try {
    testMode = /[?&]istatistik=test(?:&|#|$)/.test(location.search);
    var host = String(location.hostname || '').toLowerCase();
    var path = String(location.pathname || '/');
    var pathSlash = path.charAt(path.length - 1) === '/' ? path : path + '/';
    var sites = Array.isArray(cfg.liveSites) ? cfg.liveSites : [];
    for (var i = 0; i < sites.length; i++) {
      var s = sites[i] || {};
      var p = String(s.path || '/');
      if (String(s.host || '').toLowerCase() === host && (path.indexOf(p) === 0 || pathSlash.indexOf(p) === 0)) { live = true; break; }
    }
  } catch (e) { live = false; }

  var baseUrl = typeof cfg.url === 'string' ? cfg.url.trim().replace(/\/+$/, '') : '';
  var key = typeof cfg.anonKey === 'string' ? cfg.anonKey.trim() : '';
  if (!baseUrl || !key || !(live || testMode) || typeof window.fetch !== 'function') return;

  // ---------------- Etkin ----------------
  var REST = baseUrl + '/rest/v1/';
  var headers = { 'apikey': key, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' };
  if (key.indexOf('eyJ') === 0) headers['Authorization'] = 'Bearer ' + key; // eski JWT "anon" anahtarı

  function uuid() {
    try { if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID(); } catch (e) { /* yedek */ }
    var b = new Array(16), j;
    try {
      var a = new Uint8Array(16); crypto.getRandomValues(a);
      for (j = 0; j < 16; j++) b[j] = a[j];
    } catch (e) { for (j = 0; j < 16; j++) b[j] = Math.floor(Math.random() * 256); }
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    var h = b.map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function store(k, v) {
    try {
      if (!window.localStorage) return null;
      if (v === undefined) return localStorage.getItem(k);
      localStorage.setItem(k, v); return v;
    } catch (e) { return null; }
  }

  var visitorId = store(VID_KEY);
  if (!visitorId || !UUID_RE.test(visitorId)) { visitorId = uuid(); store(VID_KEY, visitorId); }
  var visitId = uuid();
  var visitOk = false;     // ziyaret satırı yazıldı mı (maçlar ona bağlanır)
  var started = false;
  var hbTimer = null;
  var current = null;      // devam eden maç

  var playerName = defaultName();
  function defaultName() {
    var n = str(store(NAME_KEY), 24, '');
    return n || ('Pilot-' + visitorId.slice(-4).toUpperCase());
  }

  function log() {
    if (!testMode || !window.console) return;
    try { console.info.apply(console, ['[RobotStats]'].concat(Array.prototype.slice.call(arguments))); } catch (e) { /* yoksay */ }
  }
  function dbg(msg, x) { try { if (window.console && console.debug) console.debug('[RobotStats] ' + msg, x === undefined ? '' : x); } catch (e) { /* yoksay */ } }

  function send(path, body, keepalive) {
    log('POST ' + path, body);
    try {
      return fetch(REST + path, {
        method: 'POST', headers: headers, body: JSON.stringify(body),
        mode: 'cors', credentials: 'omit', cache: 'no-store', keepalive: !!keepalive
      }).then(function (res) {
        if (!res.ok) { dbg(path + ' → HTTP ' + res.status); return false; }
        return true;
      }, function (err) {
        dbg(path + ' gönderilemedi', err && err.message);
        return false;
      });
    } catch (e) { return Promise.resolve(false); }
  }

  function device() {
    var ua = navigator.userAgent || '';
    var touch = (navigator.maxTouchPoints || 0) > 1;
    if (/iPad|Tablet|PlayBook|Silk|Kindle/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ||
        (/Macintosh/i.test(ua) && touch)) return 'tablet';
    if (/Mobi|iPhone|iPod|Android|IEMobile|Opera Mini/i.test(ua)) return 'mobile';
    return 'desktop';
  }

  function browser() {
    var ua = navigator.userAgent || '';
    if (/SamsungBrowser/i.test(ua)) return 'Samsung';
    if (/Edg(e|A|iOS)?\//.test(ua)) return 'Edge';
    if (/Firefox\/|FxiOS/.test(ua)) return 'Firefox';
    if (/OPR\/|Opera|YaBrowser|Vivaldi/.test(ua)) return 'Other';
    if (/Chrome\/|CriOS|Chromium/.test(ua)) return 'Chrome';
    if (/Safari\//.test(ua)) return 'Safari';
    return 'Other';
  }

  var lastHb = 0;
  function heartbeat(keepalive) {
    if (!started) return;
    var now = Date.now();
    if (now - lastHb < 2000) return; // sayfa kapanırken visibilitychange + pagehide birlikte gelir
    lastHb = now;
    send('rpc/rb_heartbeat', { p_visit: visitId, p_visitor: visitorId, p_name: playerName }, keepalive);
  }

  function startHb() {
    if (hbTimer || document.hidden) return;
    hbTimer = setInterval(function () { heartbeat(false); }, HEARTBEAT_MS);
  }
  function stopHb() { if (hbTimer) { clearInterval(hbTimer); hbTimer = null; } }

  function start() {
    if (started) return;
    started = true;
    send('rb_visits', {
      id: visitId,
      visitor_id: visitorId,
      player_name: playerName,
      device: device(),
      browser: browser(),
      lang: str(navigator.language, 16, '') || null,
      app_version: str(cfg.appVersion, 24, '') || null
    }).then(function (ok) { visitOk = !!ok; });
    startHb();

    document.addEventListener('visibilitychange', function () {
      try {
        if (document.hidden) { stopHb(); heartbeat(true); }
        else { heartbeat(false); startHb(); }
      } catch (e) { /* yoksay */ }
    });
    window.addEventListener('pagehide', function () {
      try {
        stopHb();
        // Maçın ortasında sayfa kapanırsa (en az 5 sn oynanmışsa): 'left' olarak kaydet
        if (current && Date.now() - current.t0 > 5000) end({ result: 'left' }, true);
        heartbeat(true);
      } catch (e) { /* yoksay */ }
    });
  }

  function setName(name) {
    if (typeof name !== 'string') return;
    var n = str(name, 24, '');
    if (n) playerName = n;
  }

  // Tasarım özeti: şasi, sürüş, silahlar (parça kimlikleri), ağırlık
  function summarize(design) {
    var out = { robot: null, chassis: null, drive: null, weapons: [], weight: null };
    if (!design || typeof design !== 'object') return out;
    var parts = design.parts && typeof design.parts === 'object' ? design.parts : {};
    out.robot = str(design.name, 24, '') || null;
    out.chassis = str(design.chassis, 24, '') || null;
    out.drive = str(parts.drive, 24, '') || null;
    var eng = window.RobotEngine, st = null;
    try { if (eng && typeof eng.computeStats === 'function') st = eng.computeStats(design); } catch (e) { st = null; }
    var w = [];
    if (st && Array.isArray(st.weapons)) {
      st.weapons.forEach(function (x) { if (x && x.partId) w.push(x.partId); });
    } else if (eng && Array.isArray(eng.PARTS)) {
      var cat = {};
      eng.PARTS.forEach(function (pp) { if (pp && pp.id) cat[pp.id] = pp.category; });
      Object.keys(parts).forEach(function (slot) { if (cat[parts[slot]] === 'weapon') w.push(parts[slot]); });
    }
    out.weapons = w.map(function (x) { return str(x, 24, ''); }).filter(Boolean).slice(0, 8);
    if (st && isFinite(Number(st.weight))) out.weight = Math.max(0, Math.min(1000, Math.round(Number(st.weight) * 10) / 10));
    return out;
  }

  function matchStart(o) {
    o = o || {};
    var mode = o.mode === 'tournament' ? 'tournament' : 'quick';
    var round = mode === 'tournament' && o.round != null && isFinite(Number(o.round)) ? int(o.round, 0, 2) : null;
    var level = o.level == null || !isFinite(Number(o.level)) ? null : int(o.level, 1, 5);
    current = {
      mode: mode,
      round: round,
      arenaId: str(o.arenaId, 24, '') || null,
      opponentName: str(o.opponentName, 24, '') || null,
      level: level,
      design: summarize(o.design),
      t0: Date.now()
    };
  }

  function end(o, keepalive) {
    var m = current;
    if (!m) return;          // matchStart olmadan veya ikinci kez: yok say
    current = null;
    o = o || {};
    var st = o.stats && typeof o.stats === 'object' ? o.stats : {};
    var result = { win: 1, lose: 1, left: 1 }[o.result] ? o.result : 'left';
    var method = result !== 'left' && { ko: 1, pit: 1, countout: 1, judges: 1 }[o.method] ? o.method : null;
    var dur = Number(st.duration);
    if (!(isFinite(dur) && dur > 0 && dur <= 3600)) dur = (Date.now() - m.t0) / 1000;
    var row = {
      id: uuid(),
      visit_id: visitOk ? visitId : null,
      visitor_id: visitorId,
      player_name: playerName,
      mode: m.mode,
      round: m.round,
      arena_id: m.arenaId,
      opponent_name: m.opponentName,
      opponent_level: m.level,
      result: result,
      method: method,
      damage_dealt: int(st.damageDealt, 0, 1000000),
      damage_taken: int(st.damageTaken, 0, 1000000),
      hits: int(st.hits, 0, 100000),
      parts_destroyed: int(st.partsDestroyed, 0, 50),
      parts_lost: int(st.partsLost, 0, 50),
      duration_sec: int(dur, 0, 3600),
      robot_name: m.design.robot,
      chassis: m.design.chassis,
      drive: m.design.drive,
      weapons: m.design.weapons,
      weight_kg: m.design.weight,
      champion: m.mode === 'tournament' && m.round === 2 && result === 'win'
    };
    send('rb_matches', row, keepalive);
  }

  function safe(fn) {
    return function () { try { fn.apply(null, arguments); } catch (e) { dbg('hata', e); } };
  }

  api.enabled = true;
  api.start = safe(start);
  api.setName = safe(setName);
  api.matchStart = safe(matchStart);
  api.matchEnd = safe(function (o) { end(o, false); });
  api.matchCancel = safe(function () { current = null; });
  log('etkin (' + (live ? 'canlı site' : 'test modu') + ')', { visitor: visitorId, visit: visitId });
})();
