/* Çelik Arena — Arayüz (ekranlar, HUD, dokunmatik kontroller, sonuç, turnuva ağacı)
 * Global: window.RobotUI   (garaj tasarımcısı js/builder.js içinde RobotUI.garage olarak eklenir)
 */
(function () {
  'use strict';

  var RobotUI = window.RobotUI || {};
  window.RobotUI = RobotUI;

  var LS = 'celikArena.';
  var SCREENS = ['menu', 'garage', 'opponent', 'bracket', 'game', 'pause', 'result'];
  var cb = {};
  var initialized = false;
  var currentScreen = 'menu';
  var isTouch = false;

  function $(id) { return document.getElementById(id); }
  function eng() { return window.RobotEngine || null; }
  function hasEngine() {
    var E = eng();
    return !!(E && E.CHASSIS && E.PARTS && typeof E.drawRobot === 'function');
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function num(v, d) { v = +v; return isFinite(v) ? v : (d || 0); }
  function clone(o) { try { return JSON.parse(JSON.stringify(o)); } catch (e) { return null; } }

  function call(name) {
    var f = cb[name];
    if (typeof f !== 'function') return undefined;
    var args = Array.prototype.slice.call(arguments, 1);
    try { return f.apply(null, args); } catch (e) { try { console.warn('RobotUI callback ' + name + ' hata:', e); } catch (e2) { /* */ } }
    return undefined;
  }

  function sfx(name, opts) {
    try { if (window.RobotAudio && typeof RobotAudio.play === 'function') RobotAudio.play(name, opts || {}); } catch (e) { /* */ }
  }

  function lsGet(key, def) {
    try { var v = localStorage.getItem(LS + key); return v == null ? def : JSON.parse(v); } catch (e) { return def; }
  }
  function lsSet(key, val) {
    try { localStorage.setItem(LS + key, JSON.stringify(val)); return true; } catch (e) { return false; }
  }

  // ---------------- Canvas yardımcıları ----------------
  function prepCanvas(cv) {
    if (!cv) return null;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = cv.clientWidth || cv.width, h = cv.clientHeight || cv.height;
    if (!w || !h) return null;
    var pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h, dpr: dpr };
  }

  function findChassis(id) {
    var E = eng();
    if (!E || !E.CHASSIS) return null;
    for (var i = 0; i < E.CHASSIS.length; i++) if (E.CHASSIS[i].id === id) return E.CHASSIS[i];
    return E.CHASSIS[0] || null;
  }
  function findPart(id) {
    var E = eng();
    if (!E || !E.PARTS || !id) return null;
    for (var i = 0; i < E.PARTS.length; i++) if (E.PARTS[i].id === id) return E.PARTS[i];
    return null;
  }

  // Robotun çizim ölçeği: şasi boyutu + silah taşması payı kutuya sığsın.
  // Varsayım: drawRobot ölçeği 1'de şasi size.w x size.h piksel kaplar.
  function fitScale(design, w, h, pad) {
    var ch = findChassis(design && design.chassis);
    var sw = (ch && ch.size && ch.size.w) || 60, sh = (ch && ch.size && ch.size.h) || 60;
    var ext = Math.max(sw, sh) * (pad || 1.55);
    return Math.max(0.05, Math.min(w, h) / ext);
  }

  function drawRobotIn(cv, design, t, opts) {
    var c = prepCanvas(cv);
    if (!c) return null;
    if (!design || !hasEngine()) return c;
    try {
      var s = fitScale(design, c.w, c.h);
      var o = opts || {};
      eng().drawRobot(c.ctx, design, c.w / 2, c.h / 2, s, o.angle != null ? o.angle : 0,
        { t: t || 0, spin: o.spin != null ? o.spin : 1, damage: o.damage, highlightSlot: o.highlightSlot });
    } catch (e) { /* motor çizim hatası yoksayılır */ }
    return c;
  }

  // ---------------- Aktif tasarım ----------------
  function stats(design) {
    var E = eng();
    if (!E || typeof E.computeStats !== 'function' || !design) return null;
    try { return E.computeStats(design); } catch (e) { return null; }
  }
  function validate(design) {
    var E = eng();
    if (!design) return { valid: false, errors: ['Tasarım yok'] };
    if (!E) return { valid: false, errors: ['Motor yüklenemedi'] };
    try {
      if (typeof E.validateDesign === 'function') return E.validateDesign(design) || { valid: false, errors: [] };
      var s = E.computeStats(design);
      return { valid: !!s.valid, errors: s.errors || [] };
    } catch (e) { return { valid: false, errors: ['Tasarım okunamadı'] }; }
  }

  function sanitizeDesign(d) {
    if (!d || typeof d !== 'object' || typeof d.chassis !== 'string') return null;
    var out = {
      v: 1,
      name: String(d.name || 'Robotum').slice(0, 16),
      colors: { body: '#c0392b', accent: '#f1c40f' },
      chassis: d.chassis,
      parts: {}
    };
    var re = /^#[0-9a-fA-F]{6}$/;
    if (d.colors && re.test(d.colors.body)) out.colors.body = d.colors.body;
    if (d.colors && re.test(d.colors.accent)) out.colors.accent = d.colors.accent;
    if (d.parts && typeof d.parts === 'object') {
      for (var k in d.parts) if (Object.prototype.hasOwnProperty.call(d.parts, k) && typeof d.parts[k] === 'string' && d.parts[k]) out.parts[k] = d.parts[k];
    }
    return out;
  }

  function getActiveDesign() {
    var d = sanitizeDesign(lsGet('active', null));
    if (d && hasEngine() && findChassis(d.chassis) && findChassis(d.chassis).id === d.chassis) return d;
    var E = eng();
    if (E && E.PRESETS && E.PRESETS[0]) return sanitizeDesign(clone(E.PRESETS[0]));
    return d || { v: 1, name: 'Robotum', colors: { body: '#c0392b', accent: '#f1c40f' }, chassis: 'kutu', parts: {} };
  }

  function setActiveDesign(design) {
    var d = sanitizeDesign(design);
    if (!d) return false;
    var ok = lsSet('active', d);
    refreshMenuRobot();
    return ok;
  }

  // ---------------- Ekranlar ----------------
  function showScreen(name) {
    if (SCREENS.indexOf(name) < 0) return;
    var prev = currentScreen;
    currentScreen = name;
    for (var i = 0; i < SCREENS.length; i++) {
      var el = $('screen-' + SCREENS[i]);
      if (!el) continue;
      var on = SCREENS[i] === name || (name === 'pause' && SCREENS[i] === 'game');
      el.classList.toggle('hidden', !on);
    }
    document.body.setAttribute('data-screen', name);
    var inMatch = name === 'game' || name === 'pause' || name === 'result';
    $('workshop-bg').classList.toggle('hidden', inMatch);
    if (name !== 'game') resetTouch(true);
    if (name === 'menu') refreshMenuRobot();
    if (name === 'opponent') openOpponent();
    if (name === 'garage') {
      if (RobotUI.garage && typeof RobotUI.garage.open === 'function') { try { RobotUI.garage.open(); } catch (e) { console.warn(e); } }
    } else if (prev === 'garage' && RobotUI.garage && typeof RobotUI.garage.close === 'function') {
      try { RobotUI.garage.close(); } catch (e) { /* */ }
    }
    if (name === 'game' && prev !== 'pause') resetHud();
    if (name !== 'bracket') $('champion').classList.add('hidden');
    updateRotate();
    startLoop();
  }

  // ---------------- Animasyon döngüsü (menü / rakip önizlemeleri) ----------------
  var loopOn = false, menuDesign = null;
  function startLoop() {
    if (loopOn) return;
    if (currentScreen !== 'menu' && currentScreen !== 'opponent') return;
    loopOn = true;
    requestAnimationFrame(loop);
  }
  function loop(ts) {
    if (currentScreen !== 'menu' && currentScreen !== 'opponent') { loopOn = false; return; }
    var t = ts / 1000;
    if (document.hidden) { requestAnimationFrame(loop); return; }
    if (currentScreen === 'menu') {
      drawRobotIn($('menu-robot-canvas'), menuDesign, t, { angle: Math.sin(t * 0.6) * 0.35 });
    } else {
      drawRobotIn($("opp-me-canvas"), menuDesign, t, { angle: Math.PI / 2 });
      drawRobotIn($("opp-them-canvas"), oppState.design, t, { angle: -Math.PI / 2 });
    }
    requestAnimationFrame(loop);
  }

  function refreshMenuRobot() {
    menuDesign = getActiveDesign();
    var nameEl = $('menu-robot-name'), info = $('menu-robot-info');
    if (!nameEl) return;
    if (!hasEngine()) { nameEl.textContent = 'Motor yüklenemedi'; info.textContent = ''; return; }
    nameEl.textContent = menuDesign.name || 'Robotum';
    var s = stats(menuDesign);
    info.textContent = '';
    if (s) {
      var ch = findChassis(menuDesign.chassis);
      var w = (s.weapons || []).map(function (x) { return x.name; }).filter(Boolean);
      addSpan(info, (ch ? ch.name : '') + ' · ' + Math.round(num(s.weight)) + ' kg', 'mri-line');
      addSpan(info, w.length ? w.join(', ') : 'Silahsız', 'mri-line');
      if (!s.valid) addSpan(info, '⚠ Geçersiz tasarım', 'mri-line mri-bad');
    }
  }
  function addSpan(parent, text, cls) {
    var s = document.createElement('span');
    s.className = cls || '';
    s.textContent = text;
    parent.appendChild(s);
    return s;
  }

  function activeReady() {
    if (!hasEngine()) { toast('Motor yüklenemedi'); return false; }
    var v = validate(getActiveDesign());
    if (!v.valid) {
      sfx('ui_error');
      toast('Robotun savaşa hazır değil: ' + ((v.errors && v.errors[0]) || 'geçersiz tasarım'));
      showScreen('garage');
      return false;
    }
    return true;
  }

  // ---------------- Rakip seçimi ----------------
  var oppState = { index: 0, design: null, level: 2, arena: null };

  function openOpponent() {
    var E = eng();
    menuDesign = getActiveDesign();
    $('opp-me-name').textContent = menuDesign ? menuDesign.name : '—';
    var list = $('opp-list');
    list.textContent = '';
    if (!E || !E.BOT_DESIGNS) { addSpan(list, 'Motor yüklenemedi', 'empty-note'); return; }
    oppState.level = clamp(Math.round(num(lsGet('level', 2), 2)), 1, 5);
    var bots = E.BOT_DESIGNS;
    if (oppState.index >= bots.length) oppState.index = 0;
    bots.forEach(function (bot, i) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'opp-card';
      card.setAttribute('role', 'option');
      card.setAttribute('data-i', String(i));
      var cv = document.createElement('canvas');
      cv.className = 'opp-card-cv';
      card.appendChild(cv);
      addSpan(card, bot.name || ('Robot ' + (i + 1)), 'opp-card-name');
      var ch = findChassis(bot.chassis);
      var weps = [];
      for (var k in (bot.parts || {})) { var p = findPart(bot.parts[k]); if (p && p.category === 'weapon') weps.push(p.name); }
      if (bot.style) addSpan(card, String(bot.style), 'opp-card-style');
      addSpan(card, (ch ? ch.name : '') + (weps.length ? ' · ' + weps.join(', ') : ''), 'opp-card-sub');
      card.addEventListener('click', function () { selectOpponent(i); });
      list.appendChild(card);
    });
    // Kart önizlemeleri (statik) yerleşim sonrası çizilir
    requestAnimationFrame(function () {
      var cvs = list.querySelectorAll('canvas');
      for (var i = 0; i < cvs.length; i++) drawRobotIn(cvs[i], bots[i], 0.3, { angle: 0, spin: 0 });
    });
    buildStars();
    buildArenas();
    selectOpponent(oppState.index, true);
  }

  function selectOpponent(i, silent) {
    var E = eng();
    if (!E || !E.BOT_DESIGNS || !E.BOT_DESIGNS[i]) return;
    oppState.index = i;
    oppState.design = E.BOT_DESIGNS[i];
    $('opp-them-name').textContent = oppState.design.name || 'Rakip';
    var cards = $('opp-list').querySelectorAll('.opp-card');
    for (var c = 0; c < cards.length; c++) {
      var on = +cards[c].getAttribute('data-i') === i;
      cards[c].classList.toggle('selected', on);
      cards[c].setAttribute('aria-selected', on ? 'true' : 'false');
      if (on && !silent && cards[c].scrollIntoView) { try { cards[c].scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* */ } }
    }
    if (!silent) sfx('ui_click');
  }

  var LEVEL_NAMES = ['Çaylak', 'Amatör', 'Usta', 'Uzman', 'Efsane'];
  function buildStars() {
    var box = $('opp-level');
    box.textContent = '';
    for (var i = 1; i <= 5; i++) {
      (function (lv) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'star' + (lv <= oppState.level ? ' on' : '');
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', lv === oppState.level ? 'true' : 'false');
        b.setAttribute('aria-label', lv + ' yıldız: ' + LEVEL_NAMES[lv - 1]);
        b.textContent = '★';
        b.addEventListener('click', function () { oppState.level = lv; lsSet('level', lv); sfx('ui_click'); buildStars(); });
        box.appendChild(b);
      })(i);
    }
    addSpan(box, LEVEL_NAMES[oppState.level - 1], 'star-name');
  }

  function buildArenas() {
    var E = eng();
    var box = $('arena-list');
    box.textContent = '';
    var arenas = (E && E.ARENAS) || [];
    if (!arenas.length) return;
    var saved = lsGet('arena', null);
    if (!oppState.arena) oppState.arena = saved;
    if (!arenas.some(function (a) { return a.id === oppState.arena; })) oppState.arena = arenas[0].id;
    arenas.forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'arena-opt' + (a.id === oppState.arena ? ' on' : '');
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', a.id === oppState.arena ? 'true' : 'false');
      addSpan(b, a.name || a.id, 'arena-name');
      if (a.desc) addSpan(b, a.desc, 'arena-desc');
      b.addEventListener('click', function () { oppState.arena = a.id; lsSet('arena', a.id); sfx('ui_click'); buildArenas(); });
      box.appendChild(b);
    });
  }

  // ---------------- Turnuva ağacı ----------------
  var ROUND_NAMES = ['Çeyrek Final', 'Yarı Final', 'Final'];
  var lastBracket = null, champShownKey = null;

  function entrantOf(state, x) {
    if (x == null) return null;
    if (typeof x === 'number') return (state.entrants || [])[x] || null;
    if (typeof x === 'object') return x;
    return null;
  }
  function sameEntrant(state, a, b) {
    if (a == null || b == null) return false;
    if (a === b) return true;
    var ea = entrantOf(state, a), eb = entrantOf(state, b);
    return !!(ea && eb && ea === eb);
  }

  // Maçları 3 tura ayırır: [[m,m,m,m],[m,m],[m]] — m = {a, b, w} (entrant nesneleri veya null)
  function bracketRounds(state) {
    var raw = state.matches || [];
    var rounds = [[], [], []];
    var nested = raw.length && Array.isArray(raw[0]) && Array.isArray(raw[0][0]);
    var flat = [];
    if (nested) { for (var r = 0; r < 3; r++) flat[r] = raw[r] || []; }
    else flat = [raw.slice(0, 4), raw.slice(4, 6), raw.slice(6, 7)];
    var sizes = [4, 2, 1];
    for (var ri = 0; ri < 3; ri++) {
      for (var mi = 0; mi < sizes[ri]; mi++) {
        var m = flat[ri][mi];
        var a = null, b = null, w = null;
        if (m) {
          a = entrantOf(state, m[0]); b = entrantOf(state, m[1]);
          if (m[2] != null) w = sameEntrant(state, m[2], m[0]) ? a : (sameEntrant(state, m[2], m[1]) ? b : entrantOf(state, m[2]));
        } else if (ri === 0) {
          a = entrantOf(state, mi * 2); b = entrantOf(state, mi * 2 + 1);
        } else {
          var p1 = rounds[ri - 1][mi * 2], p2 = rounds[ri - 1][mi * 2 + 1];
          a = p1 && p1.w; b = p2 && p2.w;
        }
        rounds[ri].push({ a: a, b: b, w: w });
      }
    }
    return rounds;
  }

  function showBracket(state) {
    state = state || {};
    lastBracket = state;
    var rounds = bracketRounds(state);
    var round = clamp(Math.round(num(state.round, 0)), 0, 2);
    var tree = $('bracket-tree');
    tree.textContent = '';
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'bracket-lines');
    tree.appendChild(svg);
    var cols = [];
    for (var r = 0; r < 3; r++) {
      var col = document.createElement('div');
      col.className = 'br-col br-col-' + r + (r === round ? ' current' : '');
      addSpan(col, ROUND_NAMES[r], 'br-col-title');
      var inner = document.createElement('div');
      inner.className = 'br-col-matches';
      col.appendChild(inner);
      rounds[r].forEach(function (m, mi) {
        var box = document.createElement('div');
        box.className = 'br-match' + (r === round && !m.w ? ' live' : '') + (m.w ? ' done' : '');
        box.setAttribute('data-r', r); box.setAttribute('data-m', mi);
        [m.a, m.b].forEach(function (e) {
          var row = document.createElement('div');
          row.className = 'br-row' + (e && e.isPlayer ? ' player' : '') + (m.w && e && m.w === e ? ' win' : '') + (m.w && e && m.w !== e ? ' lose' : '');
          var dot = document.createElement('span');
          dot.className = 'br-dot';
          var col1 = e && e.design && e.design.colors ? e.design.colors.body : '#555';
          dot.style.background = /^#[0-9a-fA-F]{6}$/.test(col1) ? col1 : '#555';
          row.appendChild(dot);
          addSpan(row, e ? (e.name || (e.design && e.design.name) || '?') : '—', 'br-name');
          if (e && e.isPlayer) addSpan(row, 'SEN', 'br-you');
          box.appendChild(row);
        });
        inner.appendChild(box);
      });
      tree.appendChild(col);
      cols.push(col);
    }
    // Şampiyon sütunu
    var champ = rounds[2][0].w;
    var cc = document.createElement('div');
    cc.className = 'br-col br-col-champ';
    addSpan(cc, 'Şampiyon', 'br-col-title');
    var cbx = document.createElement('div');
    cbx.className = 'br-champ-box' + (champ ? ' has' : '') + (champ && champ.isPlayer ? ' player' : '');
    addSpan(cbx, '🏆', 'br-cup');
    addSpan(cbx, champ ? (champ.name || '?') : '?', 'br-name');
    var ccm = document.createElement('div');
    ccm.className = 'br-col-matches';
    ccm.appendChild(cbx);
    cc.appendChild(ccm);
    tree.appendChild(cc);

    $('bracket-round').textContent = champ ? 'Tamamlandı' : ROUND_NAMES[round];

    // Oyuncunun sıradaki maçı
    var status = $('bracket-status');
    var next = $('btn-bracket-next');
    var alive = state.playerAlive !== false;
    status.classList.toggle('out', !alive);
    if (champ) {
      status.textContent = champ.isPlayer ? 'Turnuvayı kazandın! 🏆' : ('Şampiyon: ' + (champ.name || '?'));
      next.textContent = 'Menüye Dön';
      next.setAttribute('data-act', 'menu');
    } else if (alive) {
      var opp = null;
      rounds[round].forEach(function (m) {
        if (!m.w && m.a && m.b) { if (m.a.isPlayer) opp = m.b; else if (m.b.isPlayer) opp = m.a; }
      });
      status.textContent = opp ? ('Sıradaki rakibin: ' + (opp.name || '?')) : 'Sıradaki maça hazır ol!';
      next.textContent = 'Sıradaki Maç ▶';
      next.setAttribute('data-act', 'next');
    } else {
      status.textContent = 'Elendin… Turnuvanın sonunu izle.';
      next.textContent = 'Devam ▶';
      next.setAttribute('data-act', 'next');
    }
    if (currentScreen !== 'bracket') showScreen('bracket');
    requestAnimationFrame(drawBracketLines);
    if (champ) {
      var key = (champ.name || '') + '|' + (state.entrants || []).map(function (e) { return e && e.name; }).join(',');
      if (champShownKey !== key) {
        champShownKey = key;
        $('champ-title').textContent = champ.isPlayer ? 'ŞAMPİYON SENSİN!' : 'ŞAMPİYON';
        $('champ-name').textContent = champ.name || '';
        $('champion').classList.toggle('player', !!champ.isPlayer);
        $('champion').classList.remove('hidden');
        sfx(champ.isPlayer ? 'win' : 'crowd_cheer');
      }
    } else champShownKey = null;
  }

  function drawBracketLines() {
    var tree = $('bracket-tree');
    var svg = tree && tree.querySelector('svg.bracket-lines');
    if (!svg || currentScreen !== 'bracket') return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var tr = tree.getBoundingClientRect();
    svg.setAttribute('width', tr.width); svg.setAttribute('height', tr.height);
    function box(r, m) {
      var el = r === 3 ? tree.querySelector('.br-champ-box') : tree.querySelector('.br-match[data-r="' + r + '"][data-m="' + m + '"]');
      if (!el) return null;
      var b = el.getBoundingClientRect();
      return { l: b.left - tr.left, r: b.right - tr.left, cy: b.top - tr.top + b.height / 2, el: el };
    }
    function isPlayerWin(el) { var w = el && el.querySelector('.br-row.win'); return !!(w && w.classList.contains('player')); }
    for (var r = 0; r < 3; r++) {
      var count = [4, 2, 1][r];
      for (var m = 0; m < count; m++) {
        var a = box(r, m), b = box(r + 1, r === 2 ? 0 : Math.floor(m / 2));
        if (!a || !b) continue;
        var mx = (a.r + b.l) / 2;
        var p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', 'M' + a.r + ' ' + a.cy + ' H' + mx + ' V' + b.cy + ' H' + b.l);
        var hot = isPlayerWin(a.el);
        p.setAttribute('class', 'br-line' + (hot ? ' hot' : '') + (a.el.classList.contains('done') ? ' done' : ''));
        svg.appendChild(p);
      }
    }
  }

  // ---------------- HUD ----------------
  var hud = { lastCountdown: null, fightTimer: null, lastSchem: 0, seenSpin: false, design: null };

  function resetHud() {
    hud.lastCountdown = null; hud.seenSpin = false;
    hud.design = getActiveDesign();
    $('hud-countdown').classList.add('hidden');
    $('hud-flip').classList.add('hidden');
    $('hud-feed').textContent = '';
    setBar('hud-p-hp', 1); setBar('hud-o-hp', 1);
    $('hud-p-hp-ghost').style.width = '100%'; $('hud-o-hp-ghost').style.width = '100%';
    $('gauge-spin').classList.add('hidden');
    $('tbtn-selfright').classList.remove('pulse');
    drawSchematic(null);
  }

  function setBar(id, frac) {
    var el = $(id);
    if (!el) return;
    frac = clamp(num(frac, 0), 0, 1);
    el.style.width = (frac * 100).toFixed(1) + '%';
    el.classList.toggle('mid', frac <= 0.5 && frac > 0.25);
    el.classList.toggle('low', frac <= 0.25);
    var ghost = $(id + '-ghost');
    if (ghost) {
      var gw = parseFloat(ghost.style.width) || 100;
      if (frac * 100 > gw) ghost.style.width = (frac * 100) + '%';
      else ghost.style.width = (frac * 100).toFixed(1) + '%';
    }
  }

  function fmtTime(s) {
    s = Math.max(0, Math.ceil(num(s, 0)));
    var m = Math.floor(s / 60), r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  function updateHud(data) {
    if (!data) return;
    try {
      var p = data.player || {}, o = data.opponent || {};
      if (p.name != null) $('hud-p-name').textContent = String(p.name);
      if (o.name != null) $('hud-o-name').textContent = String(o.name);
      setBar('hud-p-hp', num(p.hp, 0) / Math.max(1, num(p.maxHp, 1)));
      setBar('hud-o-hp', num(o.hp, 0) / Math.max(1, num(o.maxHp, 1)));
      if (data.timeLeft != null) {
        var tl = $('hud-timer');
        tl.textContent = fmtTime(data.timeLeft);
        tl.classList.toggle('urgent', num(data.timeLeft) <= 10);
      }
      $('hud-o-flip').classList.toggle('hidden', !o.flipped);

      // Silah / devir / turbo
      var wr = p.weaponReady == null ? 1 : clamp(num(p.weaponReady), 0, 1);
      var wf = $('hud-weapon');
      wf.style.width = (wr * 100).toFixed(0) + '%';
      wf.classList.toggle('ready', wr >= 0.999);
      $('tbtn-weapon').classList.toggle('charging', wr < 0.999);
      if (p.spin != null && (num(p.spin) > 0.01 || hud.seenSpin)) {
        hud.seenSpin = true;
        $('gauge-spin').classList.remove('hidden');
        $('hud-spin').style.width = (clamp(num(p.spin), 0, 1) * 100).toFixed(0) + '%';
      }
      var hasTurbo = p.turbo != null;
      $('gauge-turbo').classList.toggle('hidden', !hasTurbo);
      $('tbtn-turbo').classList.toggle('hidden', !hasTurbo);
      if (hasTurbo) {
        $('hud-turbo').style.width = (clamp(num(p.turbo), 0, 1) * 100).toFixed(0) + '%';
        $('tbtn-turbo').classList.toggle('charging', num(p.turbo) < 0.15);
      }

      // Ters dönme
      var flip = $('hud-flip');
      var srBtn = $('tbtn-selfright');
      if (p.flipped) {
        flip.classList.remove('hidden');
        var canSR = p.selfRight != null;
        var txt = $('hud-flip-text');
        if (!canSR) txt.textContent = 'TERS! Doğrultucu yok — sayım başladı!';
        else txt.textContent = isTouch ? 'TERS! DOĞRULT butonuna bas' : 'TERS! Doğrult (E)';
        var prog = canSR ? clamp(num(p.selfRight), 0, 1) : 0;
        $('hud-flip-prog').style.width = (prog * 100).toFixed(0) + '%';
        flip.classList.toggle('no-sr', !canSR);
        srBtn.classList.toggle('pulse', canSR);
      } else {
        flip.classList.add('hidden');
        srBtn.classList.remove('pulse');
      }

      // Geri sayım
      var cd = data.countdown;
      var cdEl = $('hud-countdown');
      if (cd != null && num(cd) > 0) {
        var n = Math.ceil(num(cd));
        if (n !== hud.lastCountdown) {
          hud.lastCountdown = n;
          showCountdownText(String(n), false);
        }
      } else if (hud.lastCountdown != null) {
        hud.lastCountdown = null;
        showCountdownText('SAVAŞ!', true);
      }

      // Parça şeması (~5 Hz)
      var now = Date.now();
      if (now - hud.lastSchem > 180) { hud.lastSchem = now; drawSchematic(p); }
      void cdEl;
    } catch (e) { /* HUD hatası oyunu durdurmasın */ }
  }

  function showCountdownText(text, fight) {
    var el = $('hud-countdown');
    el.textContent = text;
    el.classList.remove('hidden', 'pop', 'fight');
    void el.offsetWidth;
    el.classList.add('pop');
    if (fight) el.classList.add('fight');
    if (hud.fightTimer) clearTimeout(hud.fightTimer);
    hud.fightTimer = setTimeout(function () { el.classList.add('hidden'); hud.fightTimer = null; }, fight ? 1000 : 1100);
  }

  function drawSchematic(p) {
    var cv = $('hud-schematic');
    var c = prepCanvas(cv);
    if (!c) return;
    var design = (p && p.design) || hud.design;
    if (!design || !hasEngine()) return;
    var ctx = c.ctx;
    var parts = (p && p.parts) || [];
    var dmg = {};
    parts.forEach(function (pt) { if (pt && pt.slot) dmg[pt.slot] = pt.destroyed ? 1 : 1 - clamp(num(pt.hp) / Math.max(1, num(pt.maxHp, 1)), 0, 1); });
    var s = fitScale(design, c.w, c.h, 1.7);
    ctx.save();
    ctx.globalAlpha = 0.9;
    try { eng().drawRobot(ctx, design, c.w / 2, c.h / 2, s, 0, { t: 0, spin: 0, damage: dmg }); } catch (e) { /* */ }
    ctx.restore();
    // Slot durum noktaları
    var ch = findChassis(design.chassis);
    if (!ch || !ch.slots) return;
    ch.slots.forEach(function (sl) {
      if (!design.parts || !design.parts[sl.id]) return;
      var sp = slotScreen(ch, sl, c.w / 2, c.h / 2, s, 0);
      var px = sp.x, py = sp.y;
      var d = dmg[sl.id];
      if (d == null) d = 0;
      var destroyed = parts.some(function (pt) { return pt.slot === sl.id && pt.destroyed; });
      ctx.beginPath();
      var dr = Math.max(2.6, c.w / 24);
      ctx.arc(px, py, destroyed ? dr * 1.25 : dr, 0, Math.PI * 2);
      ctx.fillStyle = destroyed ? '#ff2a2a' : (d > 0.66 ? '#ff6a2a' : (d > 0.33 ? '#ffd23a' : '#4cff7a'));
      ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.stroke();
      if (destroyed) {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(px - 3, py - 3); ctx.lineTo(px + 3, py + 3); ctx.moveTo(px + 3, py - 3); ctx.lineTo(px - 3, py + 3); ctx.stroke();
      }
    });
  }

  function slotPos(ch, sl) {
    var E = eng();
    try { if (E && typeof E.slotPosition === 'function') { var p = E.slotPosition(ch.id, sl.id); if (p) return p; } } catch (e) { /* */ }
    return { x: num(sl.x), y: num(sl.y) };
  }

  // Slotun ekran konumu: drawRobot(ctx, d, cx, cy, s, angle) ile aynı dönüşüm.
  // Yerel çerçeve: x = normalize * size.w/2 (ön = -y, açı 0 = yukarı), y = normalize * size.h/2.
  function slotScreen(ch, sl, cx, cy, s, angle) {
    var pos = slotPos(ch, sl);
    var sw = (ch.size && ch.size.w) || 60, sh = (ch.size && ch.size.h) || 60;
    var lx = num(pos.x) * sw / 2, ly = num(pos.y) * sh / 2;
    var ca = Math.cos(angle), sa = Math.sin(angle);
    return { x: cx + (lx * ca - ly * sa) * s, y: cy + (lx * sa + ly * ca) * s };
  }

  var feedTimer = null;
  function feed(text, cls) {
    var box = $('hud-feed');
    if (!box) return;
    var it = document.createElement('div');
    it.className = 'feed-item ' + (cls || '');
    it.textContent = text;
    box.appendChild(it);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(function () { if (it.parentNode) it.parentNode.removeChild(it); }, 2600);
    void feedTimer;
  }

  // Motor olaylarını isteğe bağlı olarak aktarmak için (main.js): parça kopması, ters dönme
  function onEngineEvent(type, data) {
    try {
      if (type === 'partDestroyed' && data) {
        if (data.who === 'opponent') feed((data.name || 'Parça') + ' koptu! 💥', 'good');
        else feed('Robotunun ' + (data.name || 'parçası') + ' koptu!', 'bad');
      } else if (type === 'flip' && data && data.flipped) {
        feed(data.who === 'opponent' ? 'Rakip ters döndü!' : 'Ters döndün!', data.who === 'opponent' ? 'good' : 'bad');
      } else if (type === 'hud') updateHud(data);
    } catch (e) { /* */ }
  }

  // ---------------- Sonuç ----------------
  var METHOD = { ko: 'NAKAVT!', pit: 'ÇUKUR!', countout: 'SAYIM!', judges: 'JÜRİ KARARI' };
  var lastResult = null;

  function showResult(data) {
    data = data || {};
    lastResult = data;
    var win = data.result === 'win';
    var tour = data.mode === 'tournament' || data.tournament === true;
    var banner = $('res-banner');
    banner.classList.toggle('win', win);
    banner.classList.toggle('lose', !win);
    $('res-outcome').textContent = win ? 'KAZANDIN!' : 'KAYBETTİN';
    $('res-method').textContent = METHOD[data.method] || '';
    var vs = $('res-vs');
    vs.textContent = '';
    var pn = data.playerName || ($('hud-p-name').textContent || 'Sen');
    var on = data.opponentName || ($('hud-o-name').textContent || 'Rakip');
    if (pn || on) vs.textContent = pn + '  vs  ' + on;
    banner.classList.remove('anim'); void banner.offsetWidth; banner.classList.add('anim');

    // Jüri kartları
    var jbox = $('res-judges');
    jbox.textContent = '';
    var judges = Array.isArray(data.judges) ? data.judges : null;
    jbox.classList.toggle('hidden', !judges);
    if (judges) {
      var crit = [['damage', 'Hasar', 5, 'Hsr'], ['aggression', 'Saldırganlık', 3, 'Sld'], ['control', 'Kontrol', 3, 'Knt']];
      judges.slice(0, 3).forEach(function (j, idx) {
        var card = document.createElement('div');
        card.className = 'judge-card';
        card.style.animationDelay = (0.35 + idx * 0.45) + 's';
        addSpan(card, (idx + 1) + '. HAKEM', 'jc-title');
        var tbl = document.createElement('div');
        tbl.className = 'jc-grid';
        addSpan(tbl, '', 'jc-h');
        addSpan(tbl, 'SEN', 'jc-h jc-p');
        addSpan(tbl, 'RAKİP', 'jc-h jc-o');
        crit.forEach(function (c) {
          var v = (j && j[c[0]]) || [0, 0];
          var kk = addSpan(tbl, '', 'jc-k'); kk.title = c[1] + ' (en fazla ' + c[2] + ')'; addSpan(kk, c[1], 'jc-long'); addSpan(kk, c[3], 'jc-short');
          addSpan(tbl, String(num(v[0])), 'jc-v jc-p');
          addSpan(tbl, String(num(v[1])), 'jc-v jc-o');
        });
        var tot = (j && j.total) || [0, 0];
        addSpan(tbl, 'TOPLAM', 'jc-k jc-tot');
        addSpan(tbl, String(num(tot[0])), 'jc-v jc-p jc-tot' + (num(tot[0]) > num(tot[1]) ? ' best' : ''));
        addSpan(tbl, String(num(tot[1])), 'jc-v jc-o jc-tot' + (num(tot[1]) > num(tot[0]) ? ' best' : ''));
        card.appendChild(tbl);
        var verdict = num(tot[0]) > num(tot[1]) ? 'SEN' : (num(tot[0]) < num(tot[1]) ? 'RAKİP' : 'BERABERE');
        var vd = addSpan(card, verdict, 'jc-verdict ' + (verdict === 'SEN' ? 'p' : (verdict === 'RAKİP' ? 'o' : '')));
        void vd;
        jbox.appendChild(card);
      });
    }

    // İstatistikler
    var st = data.stats || {};
    var sbox = $('res-stats');
    sbox.textContent = '';
    var items = [
      ['Verilen Hasar', Math.round(num(st.damageDealt))],
      ['Alınan Hasar', Math.round(num(st.damageTaken))],
      ['İsabet', Math.round(num(st.hits))],
      ['Koparılan Parça', Math.round(num(st.partsDestroyed))],
      ['Kaybedilen Parça', Math.round(num(st.partsLost))],
      ['En Uzun Seri', Math.round(num(st.maxCombo))],
      ['Süre', fmtTime(st.duration)]
    ];
    items.forEach(function (it) {
      var d = document.createElement('div');
      d.className = 'stat-cell';
      addSpan(d, String(it[1]), 'sc-v');
      addSpan(d, it[0], 'sc-k');
      sbox.appendChild(d);
    });

    $('btn-rematch').classList.toggle('hidden', tour);
    $('btn-res-continue').classList.toggle('hidden', !tour);
    $('btn-res-garage').classList.toggle('hidden', tour);
    showScreen('result');
  }

  // ---------------- Dokunmatik kontroller ----------------
  var input = { moveX: 0, moveY: 0, weapon: false, turbo: false, selfRight: false };
  var moveTouch = null, weaponId = null, turboId = null, srTimer = null, lastSent = '';
  var els = {};

  function emit(force) {
    var key = input.moveX.toFixed(3) + ',' + input.moveY.toFixed(3) + ',' + input.weapon + ',' + input.turbo + ',' + input.selfRight;
    if (!force && key === lastSent) return;
    lastSent = key;
    call('onVirtualInput', { moveX: input.moveX, moveY: input.moveY, weapon: input.weapon, turbo: input.turbo, selfRight: input.selfRight });
  }
  function findTouch(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
    return null;
  }
  function floatStick(el, touch) {
    var size = el.offsetWidth || 130, rad = size / 2;
    var W = window.innerWidth, H = window.innerHeight;
    var cx = clamp(touch.clientX, rad + 6, Math.max(rad + 6, W - rad - 6));
    var cy = clamp(touch.clientY, rad + 6, Math.max(rad + 6, H - rad - 6));
    el.style.left = (cx - rad) + 'px'; el.style.top = (cy - rad) + 'px';
    el.style.right = 'auto'; el.style.bottom = 'auto';
    el.classList.add('active');
    return { cx: cx, cy: cy, rad: rad, id: touch.identifier };
  }
  function unfloatStick(el) {
    el.style.left = el.style.top = el.style.right = el.style.bottom = '';
    el.classList.remove('active');
    var k = el.firstElementChild; if (k) k.style.transform = '';
  }
  function updateMove(touch) {
    var dx = (touch.clientX - moveTouch.cx) / moveTouch.rad, dy = (touch.clientY - moveTouch.cy) / moveTouch.rad;
    var m = Math.sqrt(dx * dx + dy * dy);
    if (m > 1) { dx /= m; dy /= m; m = 1; }
    if (m < 0.14) { input.moveX = 0; input.moveY = 0; } else { input.moveX = dx; input.moveY = dy; }
    var k = els.joy.firstElementChild;
    if (k) k.style.transform = 'translate(' + (dx * moveTouch.rad * 0.6).toFixed(1) + 'px,' + (dy * moveTouch.rad * 0.6).toFixed(1) + 'px)';
  }
  function isUiTarget(t) {
    if (!t || t.nodeType !== 1 || !t.closest) return false;
    return !!t.closest('button, a, input, .rotate-overlay');
  }
  function pulseSelfRight() {
    input.selfRight = true;
    els.sr.classList.add('pressed');
    if (srTimer) clearTimeout(srTimer);
    srTimer = setTimeout(function () { srTimer = null; input.selfRight = false; els.sr.classList.remove('pressed'); emit(); }, 260);
  }
  function onTouchStart(ev) {
    if (currentScreen !== 'game' || document.body.classList.contains('rotate-on')) return;
    var t = ev.changedTouches, handled = false, block = false;
    for (var i = 0; i < t.length; i++) {
      var touch = t[i], target = touch.target;
      if (weaponId === null && els.weapon.contains(target)) { weaponId = touch.identifier; input.weapon = true; els.weapon.classList.add('pressed'); handled = true; continue; }
      if (turboId === null && els.turbo.contains(target)) { turboId = touch.identifier; input.turbo = true; els.turbo.classList.add('pressed'); handled = true; continue; }
      if (els.sr.contains(target)) { pulseSelfRight(); handled = true; continue; }
      if (isUiTarget(target)) continue;
      block = true;
      if (!moveTouch && touch.clientX < window.innerWidth * 0.55) {
        moveTouch = floatStick(els.joy, touch);
        updateMove(touch);
        handled = true;
      }
    }
    if ((handled || block) && ev.cancelable) ev.preventDefault();
    if (handled) emit();
  }
  function onTouchMove(ev) {
    if (currentScreen === 'game' && ev.cancelable) ev.preventDefault();
    if (!moveTouch) return;
    var tm = findTouch(ev.changedTouches, moveTouch.id);
    if (tm) { updateMove(tm); emit(); }
  }
  function onTouchEnd(ev) {
    var t = ev.changedTouches, handled = false;
    if (moveTouch && findTouch(t, moveTouch.id)) { moveTouch = null; input.moveX = input.moveY = 0; unfloatStick(els.joy); handled = true; }
    if (weaponId !== null && findTouch(t, weaponId)) { weaponId = null; input.weapon = false; els.weapon.classList.remove('pressed'); handled = true; }
    if (turboId !== null && findTouch(t, turboId)) { turboId = null; input.turbo = false; els.turbo.classList.remove('pressed'); handled = true; }
    if (handled) { if (ev.cancelable) ev.preventDefault(); emit(); }
  }
  function resetTouch(sendZero) {
    if (!initialized || !isTouch) return;
    var was = input.moveX || input.moveY || input.weapon || input.turbo || input.selfRight;
    moveTouch = null; weaponId = null; turboId = null;
    if (srTimer) { clearTimeout(srTimer); srTimer = null; }
    input.moveX = input.moveY = 0; input.weapon = input.turbo = input.selfRight = false;
    unfloatStick(els.joy);
    els.weapon.classList.remove('pressed'); els.turbo.classList.remove('pressed'); els.sr.classList.remove('pressed');
    if (sendZero && was) emit(true);
  }
  function setupTouch() {
    isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0 && window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    RobotUI.isTouch = isTouch;
    els.joy = $('joy-move'); els.weapon = $('tbtn-weapon'); els.turbo = $('tbtn-turbo'); els.sr = $('tbtn-selfright');
    if (!isTouch) return;
    document.body.classList.add('touch');
    $('touch-controls').classList.remove('hidden');
    var o = { passive: false };
    window.addEventListener('touchstart', onTouchStart, o);
    window.addEventListener('touchmove', onTouchMove, o);
    window.addEventListener('touchend', onTouchEnd, o);
    window.addEventListener('touchcancel', onTouchEnd, o);
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); }, o);
    window.addEventListener('blur', function () { resetTouch(true); });
    window.addEventListener('orientationchange', function () { resetTouch(true); });
    document.addEventListener('contextmenu', function (e) {
      var t = e.target;
      if (t && t.closest && t.closest('input, textarea')) return;
      e.preventDefault();
    });
  }

  // ---------------- Yan çevir uyarısı ----------------
  var rotateSkipped = false;
  function updateRotate() {
    var portrait = window.innerHeight > window.innerWidth;
    var want = isTouch && portrait && !rotateSkipped && (currentScreen === 'game' || currentScreen === 'pause');
    var was = document.body.classList.contains('rotate-on');
    document.body.classList.toggle('rotate-on', want);
    if (want && !was) {
      resetTouch(true);
      if (currentScreen === 'game') call('onPauseToggle');
    }
  }

  // ---------------- Tam ekran ----------------
  function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    var d = document.documentElement;
    try { return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) && (d.requestFullscreen || d.webkitRequestFullscreen)); } catch (e) { return false; }
  }
  function toggleFullscreen() {
    try {
      if (fsEl()) {
        var p = document.exitFullscreen ? document.exitFullscreen() : (document.webkitExitFullscreen && document.webkitExitFullscreen());
        if (p && p.catch) p.catch(function () { });
      } else {
        var d = document.documentElement;
        var q = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen();
        if (q && q.then) q.then(function () {
          try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () { }); } catch (e) { /* */ }
        }, function () { });
      }
    } catch (e) { /* */ }
  }
  function refreshFs() {
    var b = $('btn-fullscreen');
    if (!fsSupported() || !isTouch) { b.classList.add('hidden'); return; }
    b.classList.remove('hidden');
    b.classList.toggle('on', !!fsEl());
    b.setAttribute('aria-label', fsEl() ? 'Tam ekrandan çık' : 'Tam ekran');
  }

  // ---------------- Ses ----------------
  function refreshMute() {
    var m = false;
    try { m = !!(window.RobotAudio && RobotAudio.isMuted && RobotAudio.isMuted()); } catch (e) { /* */ }
    var b = $('btn-mute');
    b.textContent = m ? '🔇' : '🔊';
    b.classList.toggle('muted', m);
    b.setAttribute('aria-label', m ? 'Sesi aç' : 'Sesi kapat');
  }

  // ---------------- Toast ----------------
  var toastTimer = null;
  function toast(text) {
    var t = $('toast');
    if (!t) return;
    t.textContent = String(text == null ? '' : text);
    t.classList.remove('hidden', 'out');
    t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.add('out');
      toastTimer = setTimeout(function () { t.classList.add('hidden'); toastTimer = null; }, 300);
    }, 2300);
  }

  // ---------------- Kurulum ----------------
  function on(id, fn) {
    var el = $(id);
    if (el) el.addEventListener('click', function (ev) { try { fn(ev); } catch (e) { console.warn(e); } });
  }

  function init(callbacks) {
    cb = callbacks || {};
    if (initialized) { refreshMenuRobot(); return RobotUI; }
    initialized = true;
    setupTouch();

    // Tüm butonlarda tık sesi
    document.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest && ev.target.closest('.btn, .btn-icon');
      if (b && !b.classList.contains('no-sfx')) sfx('ui_click');
    }, true);

    on('btn-quick', function () { if (activeReady()) showScreen('opponent'); });
    on('btn-tournament', function () { if (activeReady()) call('onTournamentStart'); });
    on('btn-garage', function () { showScreen('garage'); });
    on('btn-menu-edit', function () { showScreen('garage'); });

    on('btn-opp-back', function () { showScreen('menu'); });
    on('btn-opp-random', function () {
      var E = eng();
      if (!E || !E.BOT_DESIGNS || !E.BOT_DESIGNS.length) return;
      selectOpponent(Math.floor(Math.random() * E.BOT_DESIGNS.length));
      if (E.ARENAS && E.ARENAS.length) { oppState.arena = E.ARENAS[Math.floor(Math.random() * E.ARENAS.length)].id; buildArenas(); }
    });
    on('btn-opp-fight', function () {
      if (!activeReady()) return;
      if (!oppState.design) { toast('Bir rakip seç'); return; }
      call('onQuickMatch', clone(oppState.design), oppState.arena, oppState.level);
    });

    on('btn-bracket-menu', function () { call('onMenu'); });
    on('btn-bracket-next', function () {
      if ($('btn-bracket-next').getAttribute('data-act') === 'menu') call('onMenu');
      else call('onTournamentNext');
    });
    on('btn-champ-ok', function () { $('champion').classList.add('hidden'); });

    on('btn-pause', function () { call('onPauseToggle'); });
    on('btn-resume', function () { call('onPauseToggle'); });
    on('btn-pause-menu', function () { call('onMenu'); });

    on('btn-rematch', function () { call('onRematch'); });
    on('btn-res-continue', function () { call('onTournamentNext'); });
    on('btn-res-menu', function () { call('onMenu'); });
    on('btn-res-garage', function () { call('onMenu'); showScreen('garage'); });

    on('btn-mute', function () {
      try {
        if (window.RobotAudio && RobotAudio.setMuted) RobotAudio.setMuted(!(RobotAudio.isMuted && RobotAudio.isMuted()));
      } catch (e) { /* */ }
      refreshMute();
    });
    on('btn-fullscreen', toggleFullscreen);
    document.addEventListener('fullscreenchange', refreshFs);
    document.addEventListener('webkitfullscreenchange', refreshFs);
    on('btn-rotate-skip', function () { rotateSkipped = true; updateRotate(); });

    // Esc / P: duraklat (oyun veya duraklat ekranında)
    window.addEventListener('keydown', function (e) {
      if (e.repeat) return;
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if ((e.key === 'Escape' || e.key === 'p' || e.key === 'P') && (currentScreen === 'game' || currentScreen === 'pause')) {
        e.preventDefault();
        call('onPauseToggle');
      }
    });

    var rzT = null;
    window.addEventListener('resize', function () {
      updateRotate();
      if (rzT) clearTimeout(rzT);
      rzT = setTimeout(function () {
        rzT = null;
        if (currentScreen === 'bracket') drawBracketLines();
        if (currentScreen === 'opponent') openOpponent();
        if (currentScreen === 'garage' && RobotUI.garage && RobotUI.garage.resize) { try { RobotUI.garage.resize(); } catch (e) { /* */ } }
      }, 120);
    });

    refreshMute();
    refreshFs();
    showScreen('menu');
    return RobotUI;
  }

  // ---------------- Dışa açılan API ----------------
  RobotUI.init = init;
  RobotUI.showScreen = showScreen;
  RobotUI.updateHud = updateHud;
  RobotUI.showResult = showResult;
  RobotUI.showBracket = showBracket;
  RobotUI.toast = toast;
  RobotUI.getActiveDesign = getActiveDesign;
  RobotUI.setActiveDesign = setActiveDesign;
  RobotUI.onEngineEvent = onEngineEvent;
  RobotUI.feed = feed;
  RobotUI.currentScreen = function () { return currentScreen; };
  // builder.js için iç yardımcılar
  RobotUI._call = call;
  RobotUI._sfx = sfx;
  RobotUI._lsGet = lsGet;
  RobotUI._lsSet = lsSet;
  RobotUI._prepCanvas = prepCanvas;
  RobotUI._fitScale = fitScale;
  RobotUI._drawRobotIn = drawRobotIn;
  RobotUI._sanitize = sanitizeDesign;
  RobotUI._findChassis = findChassis;
  RobotUI._findPart = findPart;
  RobotUI._slotPos = slotPos;
  RobotUI._slotScreen = slotScreen;
  RobotUI._hasEngine = hasEngine;
})();
