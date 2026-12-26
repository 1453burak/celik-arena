/* Çelik Arena — Garaj (robot tasarımcı)
 * RobotUI.garage = { open(), close(), resize(), getDraft(), setDraft(d) }
 * Sürükle-bırak: Pointer Events (fare + dokunmatik). Kullanıcı girdisi yalnızca textContent ile.
 */
(function () {
  'use strict';

  var RobotUI = window.RobotUI || (window.RobotUI = {});
  var GARAGE_ANGLE = 0;   // önizlemede robot yukarı bakar
  var MAX_W = 120;
  var SAVE_SLOTS = 5;
  var TABS = [
    { id: 'chassis', name: 'Şasi', ico: '▣' },
    { id: 'drive', name: 'Sürüş', ico: '◎' },
    { id: 'armor', name: 'Zırh', ico: '⛨' },
    { id: 'weapon', name: 'Silah', ico: '⚔' },
    { id: 'core', name: 'Güç', ico: '⚡' },
    { id: 'extra', name: 'Ekstra', ico: '✚' }
  ];
  var CAT_NAME = { drive: 'sürüş', armor: 'zırh', weapon: 'silah', core: 'güç', extra: 'ekstra' };
  var SWATCHES = ['#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#16a085', '#2980b9', '#8e44ad', '#2c3e50', '#7f8c8d', '#ecf0f1', '#d35400', '#111111'];
  var STAT_LABEL = {
    damage: 'Hasar', dps: 'Hasar/sn', armor: 'Zırh', defense: 'Dayanım', hp: 'Can', speed: 'Hız', accel: 'İvme',
    turn: 'Dönüş', grip: 'Tutunma', energy: 'Enerji', power: 'Güç', capacity: 'Kapasite', reach: 'Menzil', knockback: 'İtme',
    spinUp: 'Devirlenme', flip: 'Fırlatma', cooldown: 'Bekleme', boost: 'Turbo', pull: 'Çekim', absorb: 'Emilim'
  };

  var E = function () { return window.RobotEngine || null; };
  function $(id) { return document.getElementById(id); }
  function num(v, d) { v = +v; return isFinite(v) ? v : (d || 0); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function clone(o) { try { return JSON.parse(JSON.stringify(o)); } catch (e) { return null; } }
  function sfx(n) { if (RobotUI._sfx) RobotUI._sfx(n); }
  function toast(t) { if (RobotUI.toast) RobotUI.toast(t); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(cls, text, title) {
    var b = el('button', 'btn ' + (cls || ''), text);
    b.type = 'button';
    if (title) { b.title = title; b.setAttribute('aria-label', title); }
    return b;
  }

  // ---------------- Durum ----------------
  var S = {
    built: false, open: false,
    draft: null, selected: null, tab: 'weapon', focusPart: null,
    undo: [], drag: null, pending: null,
    view: { cx: 0, cy: 0, s: 1, w: 0, h: 0 },
    raf: 0, savedJson: '', stats: null
  };
  var D = {};   // DOM referansları

  function chassisList() { var e = E(); return (e && e.CHASSIS) || []; }
  function partList() { var e = E(); return (e && e.PARTS) || []; }
  function chassisOf(id) { var l = chassisList(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function partOf(id) { var l = partList(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function curChassis() { return chassisOf(S.draft && S.draft.chassis) || chassisList()[0] || null; }
  function slotOf(id) { var ch = curChassis(); if (!ch) return null; for (var i = 0; i < ch.slots.length; i++) if (ch.slots[i].id === id) return ch.slots[i]; return null; }
  function accepts(slot, part) { return !!(slot && part && slot.accepts && slot.accepts.indexOf(part.category) >= 0); }
  function engineOk() { var e = E(); return !!(e && e.CHASSIS && e.CHASSIS.length && e.PARTS && typeof e.drawRobot === 'function' && typeof e.computeStats === 'function'); }

  function computeStats(d) {
    try { return E().computeStats(d); } catch (e) { return null; }
  }

  // ---------------- Değişiklik + geri al ----------------
  function snapshot() { return JSON.stringify(S.draft); }
  function pushUndo() {
    S.undo.push(snapshot());
    if (S.undo.length > 40) S.undo.shift();
  }
  function doUndo() {
    if (!S.undo.length) { sfx('ui_error'); return; }
    try { S.draft = JSON.parse(S.undo.pop()); } catch (e) { return; }
    if (S.selected && !slotOf(S.selected)) S.selected = null;
    sfx('ui_remove');
    changed(true);
  }
  function changed(skipDraftSave) {
    S.stats = computeStats(S.draft);
    renderStats();
    renderCards();
    renderSlotInfo();
    syncIdentity();
    D.undo.disabled = !S.undo.length;
    try { localStorage.setItem('celikArena.draft', JSON.stringify(S.draft)); } catch (e) { /* */ }
    void skipDraftSave;
  }

  // ---------------- Parça işlemleri ----------------
  function placePart(slotId, partId, opts) {
    var slot = slotOf(slotId), part = partOf(partId);
    if (!slot || !part) return false;
    if (!accepts(slot, part)) {
      sfx('ui_error');
      toast(part.name + ' bu yuvaya takılamaz (' + slot.name + ')');
      return false;
    }
    if (S.draft.parts[slotId] === partId && !(opts && opts.force)) { S.selected = slotId; changed(); return true; }
    if (!(opts && opts.noUndo)) pushUndo();
    S.draft.parts[slotId] = partId;
    S.selected = slotId;
    sfx('ui_drop');
    flashSlot(slotId);
    changed();
    var st = S.stats;
    if (st && num(st.weight) > MAX_W) toast('Dikkat: ağırlık sınırı aşıldı (' + Math.round(st.weight) + '/' + MAX_W + ' kg)');
    return true;
  }
  function removePart(slotId, quiet) {
    var pid = S.draft.parts[slotId];
    if (!pid) return false;
    pushUndo();
    delete S.draft.parts[slotId];
    sfx('ui_remove');
    var p = partOf(pid);
    if (!quiet) toast((p ? p.name : 'Parça') + ' çıkarıldı');
    changed();
    return true;
  }
  function movePart(fromSlot, toSlot) {
    var a = S.draft.parts[fromSlot], b = S.draft.parts[toSlot];
    var pa = partOf(a), pb = partOf(b);
    var sFrom = slotOf(fromSlot), sTo = slotOf(toSlot);
    if (!accepts(sTo, pa)) { sfx('ui_error'); toast((pa ? pa.name : 'Parça') + ' bu yuvaya takılamaz'); return false; }
    pushUndo();
    S.draft.parts[toSlot] = a;
    if (pb && accepts(sFrom, pb)) S.draft.parts[fromSlot] = b;
    else {
      delete S.draft.parts[fromSlot];
      if (pb) toast(pb.name + ' çıkarıldı');
    }
    S.selected = toSlot;
    sfx('ui_drop');
    flashSlot(toSlot);
    changed();
    return true;
  }

  function setChassis(chId, quiet) {
    var nc = chassisOf(chId);
    if (!nc) return;
    if (S.draft.chassis === chId) { if (!quiet) toast(nc.name + ' zaten seçili'); return; }
    pushUndo();
    var old = S.draft.parts || {};
    var oldCh = curChassis();
    var newParts = {}, dropped = [];
    var order = Object.keys(old);
    // 1) Aynı id'li uyumlu slot
    order.forEach(function (sid) {
      var p = partOf(old[sid]);
      if (!p) return;
      var ns = null;
      nc.slots.forEach(function (s) { if (s.id === sid) ns = s; });
      if (ns && accepts(ns, p) && !newParts[sid]) { newParts[sid] = p.id; old[sid] = null; }
    });
    // 2) Aynı taraftaki / herhangi bir boş uyumlu slot
    order.forEach(function (sid) {
      if (!old[sid]) return;
      var p = partOf(old[sid]);
      if (!p) return;
      var side = null;
      if (oldCh) oldCh.slots.forEach(function (s) { if (s.id === sid) side = s.side; });
      var cand = nc.slots.filter(function (s) { return !newParts[s.id] && accepts(s, p); });
      cand.sort(function (x, y) { return (x.side === side ? 0 : 1) - (y.side === side ? 0 : 1); });
      if (cand.length) newParts[cand[0].id] = p.id;
      else dropped.push(p.name);
    });
    S.draft.chassis = chId;
    S.draft.parts = newParts;
    S.selected = null;
    sfx('ui_drop');
    changed();
    if (dropped.length) toast('Şasi: ' + nc.name + ' — uyumsuz parçalar çıkarıldı: ' + dropped.join(', '));
    else if (!quiet) toast('Şasi: ' + nc.name);
  }

  // "Ekle": ilk uyumlu boş slot → seçili uyumlu slot → açıklama
  function addPart(partId) {
    var part = partOf(partId);
    if (!part) return;
    var ch = curChassis();
    var compat = ch.slots.filter(function (s) { return accepts(s, part); });
    if (!compat.length) { sfx('ui_error'); toast(ch.name + ' şasisinde ' + (CAT_NAME[part.category] || 'bu') + ' parçası takılacak yuva yok'); return; }
    var sel = S.selected && slotOf(S.selected);
    if (sel && accepts(sel, part) && !S.draft.parts[sel.id]) { placePart(sel.id, partId); return; }
    var empty = compat.filter(function (s) { return !S.draft.parts[s.id]; });
    if (empty.length) { placePart(empty[0].id, partId); return; }
    if (sel && accepts(sel, part)) { placePart(sel.id, partId); return; }
    sfx('ui_error');
    toast('Uygun boş yuva yok — değiştirmek için robotta bir ' + (CAT_NAME[part.category] || '') + ' yuvasına dokun');
    S.focusPart = partId;
    renderSlotInfo();
  }

  // ---------------- Rastgele / hazır / kayıtlar ----------------
  function randomDesign() {
    var chs = chassisList(), parts = partList();
    if (!chs.length) return null;
    var best = null;
    for (var tries = 0; tries < 300; tries++) {
      var ch = chs[Math.floor(Math.random() * chs.length)];
      var d = { v: 1, name: S.draft.name || 'Robotum', colors: clone(S.draft.colors), chassis: ch.id, parts: {} };
      var haveWeapon = false;
      var slots = ch.slots.slice().sort(function () { return Math.random() - 0.5; });
      // önce zorunlular
      ['drive', 'core', 'weapon'].forEach(function (cat) {
        var s = slots.filter(function (x) { return !d.parts[x.id] && x.accepts.indexOf(cat) >= 0; })[0];
        var pool = parts.filter(function (p) { return p.category === cat; });
        if (s && pool.length) { d.parts[s.id] = pool[Math.floor(Math.random() * pool.length)].id; if (cat === 'weapon') haveWeapon = true; }
      });
      slots.forEach(function (s) {
        if (d.parts[s.id] || Math.random() < 0.2) return;
        var pool = parts.filter(function (p) { return s.accepts.indexOf(p.category) >= 0; });
        if (pool.length) d.parts[s.id] = pool[Math.floor(Math.random() * pool.length)].id;
      });
      var st = computeStats(d);
      // fazla kiloyu at: zırh/ekstra parçaları sırayla çıkar
      var guard = 0;
      while (st && !st.valid && num(st.weight) > MAX_W && guard++ < 8) {
        var removable = Object.keys(d.parts).filter(function (k) { var p = partOf(d.parts[k]); return p && (p.category === 'armor' || p.category === 'extra'); });
        if (!removable.length) break;
        delete d.parts[removable[Math.floor(Math.random() * removable.length)]];
        st = computeStats(d);
      }
      if (st && st.valid && haveWeapon) return d;
      if (!best) best = d;
    }
    return best;
  }

  function loadSaves() {
    var arr = null;
    try { arr = JSON.parse(localStorage.getItem('celikArena.designs') || 'null'); } catch (e) { arr = null; }
    if (!Array.isArray(arr)) arr = [];
    var out = [];
    for (var i = 0; i < SAVE_SLOTS; i++) out.push(arr[i] ? RobotUI._sanitize(arr[i]) : null);
    return out;
  }
  function writeSaves(arr) {
    try { localStorage.setItem('celikArena.designs', JSON.stringify(arr)); return true; } catch (e) { toast('Kaydedilemedi (depolama kapalı)'); return false; }
  }
  function loadDesign(d, label) {
    var sd = RobotUI._sanitize(clone(d));
    if (!sd || !chassisOf(sd.chassis)) { sfx('ui_error'); toast('Tasarım yüklenemedi'); return; }
    pushUndo();
    S.draft = sd;
    S.selected = null;
    sfx('ui_drop');
    changed();
    if (label) toast(label);
  }

  function readyToFight() {
    var st = computeStats(S.draft);
    if (!st || !st.valid) {
      sfx('ui_error');
      var err = (st && st.errors && st.errors[0]) || 'Tasarım geçersiz';
      toast('Savaşa giremezsin: ' + err);
      D.stats.classList.remove('shake'); void D.stats.offsetWidth; D.stats.classList.add('shake');
      return;
    }
    if (!S.draft.name || !S.draft.name.trim()) S.draft.name = 'Robotum';
    RobotUI.setActiveDesign(S.draft);
    S.savedJson = snapshot();
    RobotUI._call('onGarageSave', clone(S.draft));
    toast(S.draft.name + ' savaşa hazır!');
    RobotUI.showScreen('menu');
  }

  // ---------------- DOM kurulumu ----------------
  function build() {
    var root = $('garage-root');
    if (!root) return;
    root.textContent = '';
    if (!engineOk()) {
      var m = el('div', 'g-fail');
      m.appendChild(el('div', 'g-fail-title', 'Motor yüklenemedi'));
      m.appendChild(el('p', '', 'Robot parçaları yüklenemedi. Sayfayı yenilemeyi dene.'));
      var b = btn('btn-big btn-steel', '← Menü');
      b.addEventListener('click', function () { RobotUI.showScreen('menu'); });
      m.appendChild(b);
      root.appendChild(m);
      S.built = false;
      return;
    }

    // Üst çubuk
    var head = el('div', 'g-head');
    D.back = btn('btn-small btn-steel', '← Menü', 'Menüye dön');
    head.appendChild(D.back);
    head.appendChild(el('div', 'g-title', 'GARAJ'));
    var acts = el('div', 'g-actions');
    D.undo = btn('btn-small btn-steel', '↶', 'Geri al');
    D.random = btn('btn-small btn-steel', '🎲 Rastgele', 'Rastgele robot');
    D.savesBtn = btn('btn-small btn-steel', '💾 Kayıtlar', 'Kayıtlar ve hazır tasarımlar');
    D.ready = btn('btn-small btn-hazard g-ready', 'SAVAŞA HAZIR ✔', 'Savaşa hazır');
    acts.appendChild(D.undo); acts.appendChild(D.random); acts.appendChild(D.savesBtn); acts.appendChild(D.ready);
    head.appendChild(acts);
    root.appendChild(head);

    var body = el('div', 'g-body');
    // Palet
    var pal = el('div', 'g-palette');
    var tabs = el('div', 'g-tabs');
    tabs.setAttribute('role', 'tablist');
    D.tabs = {};
    TABS.forEach(function (t) {
      var b = el('button', 'g-tab');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('data-tab', t.id);
      b.appendChild(el('span', 'g-tab-ico', t.ico));
      b.appendChild(el('span', 'g-tab-name', t.name));
      b.addEventListener('click', function () { S.tab = t.id; S.focusPart = null; sfx('ui_click'); renderCards(); renderSlotInfo(); });
      tabs.appendChild(b);
      D.tabs[t.id] = b;
    });
    pal.appendChild(tabs);
    D.cards = el('div', 'g-cards');
    pal.appendChild(D.cards);
    body.appendChild(pal);

    // Orta: önizleme
    var center = el('div', 'g-center');
    D.canvasWrap = el('div', 'g-canvas-wrap');
    D.canvas = el('canvas', 'g-preview');
    D.canvas.setAttribute('aria-label', 'Robot önizleme');
    D.canvasWrap.appendChild(D.canvas);
    D.hint = el('div', 'g-hint', 'Parçayı robota sürükle ya da “Ekle”ye bas');
    D.canvasWrap.appendChild(D.hint);
    center.appendChild(D.canvasWrap);
    D.slotInfo = el('div', 'g-slotinfo');
    center.appendChild(D.slotInfo);
    body.appendChild(center);

    // Sağ: istatistik + kimlik
    D.stats = el('div', 'g-stats');
    D.statClose = btn('btn-small btn-steel g-stat-close', '✕ Kapat', 'İstatistikleri kapat');
    D.stats.appendChild(D.statClose);
    var idBox = el('div', 'g-ident');
    var nl = el('label', 'g-lbl', 'Robot adı');
    D.name = el('input', 'g-name');
    D.name.type = 'text'; D.name.maxLength = 16; D.name.autocomplete = 'off'; D.name.spellcheck = false;
    D.name.setAttribute('aria-label', 'Robot adı');
    D.name.id = 'g-name';
    nl.setAttribute('for', 'g-name');
    idBox.appendChild(nl); idBox.appendChild(D.name);
    D.sw = {};
    [['body', 'Gövde'], ['accent', 'Detay']].forEach(function (c) {
      var row = el('div', 'g-swrow');
      row.appendChild(el('span', 'g-lbl', c[1]));
      var list = el('div', 'g-swatches');
      SWATCHES.forEach(function (hex) {
        var s = el('button', 'g-swatch');
        s.type = 'button';
        s.style.background = hex;
        s.setAttribute('data-hex', hex);
        s.setAttribute('aria-label', c[1] + ' rengi ' + hex);
        s.addEventListener('click', function () {
          if (S.draft.colors[c[0]] === hex) return;
          pushUndo();
          S.draft.colors[c[0]] = hex;
          sfx('ui_click');
          changed();
        });
        list.appendChild(s);
      });
      row.appendChild(list);
      idBox.appendChild(row);
      D.sw[c[0]] = list;
    });
    D.stats.appendChild(idBox);
    D.statBody = el('div', 'g-statbody');
    D.stats.appendChild(D.statBody);
    body.appendChild(D.stats);
    root.appendChild(body);

    // Dikey ekranda istatistik sayfası aç/kapa
    D.statToggle = btn('btn-small btn-steel g-stat-toggle', '📊 Detay', 'İstatistikleri göster');
    D.miniStats = el('div', 'g-ministats');
    center.appendChild(D.miniStats);
    center.appendChild(D.statToggle);

    // Kayıtlar modalı
    D.modal = el('div', 'g-modal hidden');
    D.modal.setAttribute('role', 'dialog');
    D.modal.setAttribute('aria-modal', 'true');
    root.appendChild(D.modal);

    // Sürükleme hayaleti
    D.ghost = el('div', 'g-ghost hidden');
    D.ghostCv = el('canvas', 'g-ghost-cv');
    D.ghostCv.width = 128; D.ghostCv.height = 128;
    D.ghost.appendChild(D.ghostCv);
    D.ghostLabel = el('div', 'g-ghost-label');
    D.ghost.appendChild(D.ghostLabel);
    document.body.appendChild(D.ghost);

    // Olaylar
    D.back.addEventListener('click', function () {
      if (S.savedJson && snapshot() !== S.savedJson) toast('Değişiklikler aktif robota uygulanmadı — “Savaşa Hazır” ile onayla');
      RobotUI.showScreen('menu');
    });
    D.undo.addEventListener('click', doUndo);
    D.random.addEventListener('click', function () {
      var d = null;
      try {
        var e = E();
        if (e && typeof e.randomDesign === 'function') {
          d = e.randomDesign();
          var st = d && computeStats(d);
          if (!st || !st.valid) d = null;
          else d.name = S.draft.name || d.name;   // adı koru, renkler rastgele
        }
      } catch (er) { d = null; }
      if (!d) d = randomDesign();
      if (d) loadDesign(d, 'Rastgele robot: ' + (chassisOf(d.chassis) || {}).name);
    });
    D.savesBtn.addEventListener('click', openSaves);
    D.ready.addEventListener('click', readyToFight);
    D.statToggle.addEventListener('click', function () {
      var on = !D.stats.classList.contains('open');
      D.stats.classList.toggle('open', on);
      D.statToggle.textContent = on ? '✕ Kapat' : '📊 Detay';
    });
    D.statClose.addEventListener('click', function () { D.stats.classList.remove('open'); D.statToggle.textContent = '📊 Detay'; });
    D.name.addEventListener('input', function () {
      var v = D.name.value.replace(/[\u0000-\u001f<>]/g, '').slice(0, 16);
      if (v !== D.name.value) D.name.value = v;
      S.draft.name = v;
      try { localStorage.setItem('celikArena.draft', JSON.stringify(S.draft)); } catch (e) { /* */ }
    });
    D.name.addEventListener('change', function () { if (!S.draft.name.trim()) { S.draft.name = 'Robotum'; D.name.value = 'Robotum'; } });
    D.name.addEventListener('keydown', function (e) { if (e.key === 'Enter') D.name.blur(); });

    D.canvas.addEventListener('pointerdown', onCanvasDown);
    D.cards.addEventListener('pointerdown', onCardDown);
    document.addEventListener('pointermove', onMove, { passive: false });
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
    document.addEventListener('touchmove', function (e) { if (S.drag && e.cancelable) e.preventDefault(); }, { passive: false });
    window.addEventListener('keydown', function (e) {
      if (!S.open) return;
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); doUndo(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && S.selected) { e.preventDefault(); removePart(S.selected); }
      else if (e.key === 'Escape') { if (!D.modal.classList.contains('hidden')) closeSaves(); else if (S.drag) cancelDrag(); }
    });
    S.built = true;
  }

  // ---------------- Kartlar ----------------
  function keyStat(p) {
    var st = p.stats || {};
    var K = (E() && E().WEAPON_KIND_NAMES) || {};
    try {
      if (p.category === 'weapon') return (st.dps != null ? Math.round(st.dps) + ' hsr/sn' : '') + (K[st.kind] ? ' · ' + K[st.kind] : '');
      if (p.category === 'armor' && st.reduce != null) return 'Koruma %' + Math.round(st.reduce * 100) + ' · Can ' + Math.round(num(st.hp));
      if (p.category === 'drive' && st.speed != null) return 'Hız ' + Math.round(st.speed * 100) + ' · Tutunma ' + Math.round(num(st.grip) * 100);
      if (p.category === 'core' && st.energy != null) return 'Enerji ' + Math.round(st.energy) + ' · Güç ' + Math.round(num(st.power, 1) * 100);
      if (p.category === 'extra') {
        if (st.selfRight) return 'Ters dönünce doğrultur';
        if (st.turbo) return 'Hız ×' + st.turbo;
        if (st.bodyHp) return '+' + st.bodyHp + ' gövde canı';
        if (st.flipResist) return 'Tutunma ×' + num(st.grip, 1);
        if (st.regen) return 'Enerji yenilenme ×' + st.regen;
      }
    } catch (e) { /* */ }
    var keys = Object.keys(st);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], v = st[k];
      if (typeof v === 'number' && isFinite(v) && STAT_LABEL[k]) return STAT_LABEL[k] + ' ' + (Math.abs(v) < 10 && v % 1 ? v.toFixed(1) : Math.round(v));
    }
    return '';
  }

  function drawIcon(cv, item, isChassis) {
    var c = RobotUI._prepCanvas(cv);
    if (!c) return;
    try {
      if (isChassis) {
        var d = { v: 1, name: '', colors: S.draft.colors, chassis: item.id, parts: {} };
        E().drawRobot(c.ctx, d, c.w / 2, c.h / 2, RobotUI._fitScale(d, c.w, c.h, 1.25), GARAGE_ANGLE, { t: 0, spin: 0 });
      } else {
        E().drawPartIcon(c.ctx, item.id, c.w / 2, c.h / 2, Math.min(c.w, c.h) * 0.92);
      }
    } catch (e) { /* */ }
  }

  function placedCount(pid) {
    var n = 0;
    for (var k in S.draft.parts) if (S.draft.parts[k] === pid && slotOf(k)) n++;
    return n;
  }

  function renderCards() {
    if (!S.built) return;
    for (var t in D.tabs) {
      D.tabs[t].classList.toggle('on', t === S.tab);
      D.tabs[t].setAttribute('aria-selected', t === S.tab ? 'true' : 'false');
    }
    var scroll = D.cards.scrollTop, scrollL = D.cards.scrollLeft;
    var sameTab = D.cards.getAttribute('data-tab') === S.tab;
    D.cards.textContent = '';
    D.cards.setAttribute('data-tab', S.tab);
    var ch = curChassis();
    var items, isCh = S.tab === 'chassis';
    if (isCh) items = chassisList();
    else items = partList().filter(function (p) { return p.category === S.tab; });
    var compatSlots = isCh ? [] : ch.slots.filter(function (s) { return s.accepts.indexOf(S.tab) >= 0; });
    if (!isCh && !compatSlots.length) D.cards.appendChild(el('div', 'g-note', ch.name + ' şasisinde ' + CAT_NAME[S.tab] + ' yuvası yok.'));
    items.forEach(function (it) {
      var card = el('div', 'g-card');
      card.setAttribute('data-id', it.id);
      card.setAttribute('data-kind', isCh ? 'chassis' : 'part');
      var on = isCh ? S.draft.chassis === it.id : placedCount(it.id) > 0;
      if (on) card.classList.add('on');
      if (!isCh && !compatSlots.length) card.classList.add('dim');
      if (S.focusPart === it.id) card.classList.add('focus');
      var cv = el('canvas', 'g-card-icon');
      card.appendChild(cv);
      var info = el('div', 'g-card-info');
      info.appendChild(el('div', 'g-card-name', it.name));
      var meta = el('div', 'g-card-meta');
      meta.appendChild(el('span', 'g-card-w', Math.round(num(it.weight)) + ' kg'));
      var ks = isCh ? ('Can ' + Math.round(num(it.hp)) + ' · ' + it.slots.length + ' yuva') : keyStat(it);
      if (ks) meta.appendChild(el('span', 'g-card-k', ks));
      info.appendChild(meta);
      card.appendChild(info);
      if (on) card.appendChild(el('span', 'g-card-badge', isCh ? 'SEÇİLİ' : (placedCount(it.id) > 1 ? '×' + placedCount(it.id) : 'TAKILI')));
      var add = el('button', 'g-add', isCh ? 'Seç' : 'Ekle');
      add.type = 'button';
      add.setAttribute('aria-label', (isCh ? 'Seç: ' : 'Ekle: ') + it.name);
      add.addEventListener('click', function (e) {
        e.stopPropagation();
        if (isCh) setChassis(it.id); else addPart(it.id);
      });
      card.appendChild(add);
      card.title = it.desc || it.name;
      D.cards.appendChild(card);
    });
    requestAnimationFrame(function () {
      var cvs = D.cards.querySelectorAll('.g-card');
      for (var i = 0; i < cvs.length; i++) {
        var id = cvs[i].getAttribute('data-id');
        var item = isCh ? chassisOf(id) : partOf(id);
        if (item) drawIcon(cvs[i].querySelector('canvas'), item, isCh);
      }
    });
    if (sameTab) { D.cards.scrollTop = scroll; D.cards.scrollLeft = scrollL; }
    else { D.cards.scrollTop = 0; D.cards.scrollLeft = 0; }
  }

  // ---------------- Seçili slot bilgisi ----------------
  function renderSlotInfo() {
    if (!S.built) return;
    var box = D.slotInfo;
    box.textContent = '';
    var slot = S.selected && slotOf(S.selected);
    if (slot) {
      var pid = S.draft.parts[slot.id], p = partOf(pid);
      var head = el('div', 'si-head');
      head.appendChild(el('span', 'si-slot', slot.name));
      head.appendChild(el('span', 'si-acc', slot.accepts.map(function (c) { return CAT_NAME[c] || c; }).join(' / ')));
      box.appendChild(head);
      var row = el('div', 'si-row');
      if (p) {
        row.appendChild(el('span', 'si-part', p.name + ' · ' + Math.round(num(p.weight)) + ' kg'));
        var rm = btn('btn-small btn-red', 'Çıkar', 'Parçayı çıkar');
        rm.addEventListener('click', function () { removePart(slot.id); });
        row.appendChild(rm);
      } else {
        row.appendChild(el('span', 'si-empty', 'Boş yuva — bir parça sürükle'));
        var cat = slot.accepts[0];
        if (cat && S.tab !== cat && slot.accepts.indexOf(S.tab) < 0) {
          var go = btn('btn-small btn-steel', 'Parçalar →', 'Uygun parçaları göster');
          go.addEventListener('click', function () { S.tab = cat; renderCards(); renderSlotInfo(); });
          row.appendChild(go);
        }
      }
      box.appendChild(row);
      if (p && p.desc) box.appendChild(el('div', 'si-desc', p.desc));
      D.hint.classList.add('hidden');
    } else if (S.focusPart && partOf(S.focusPart)) {
      var fp = partOf(S.focusPart);
      var h2 = el('div', 'si-head');
      h2.appendChild(el('span', 'si-slot', fp.name));
      h2.appendChild(el('span', 'si-acc', Math.round(num(fp.weight)) + ' kg'));
      box.appendChild(h2);
      if (fp.desc) box.appendChild(el('div', 'si-desc', fp.desc));
      var r2 = el('div', 'si-row');
      var ad = btn('btn-small btn-hazard', 'Ekle', 'Ekle');
      ad.addEventListener('click', function () { addPart(fp.id); });
      r2.appendChild(el('span', 'si-empty', keyStat(fp)));
      r2.appendChild(ad);
      box.appendChild(r2);
    } else {
      var ch = curChassis();
      var h3 = el('div', 'si-head');
      h3.appendChild(el('span', 'si-slot', ch.name));
      h3.appendChild(el('span', 'si-acc', 'Şasi · ' + Math.round(num(ch.weight)) + ' kg'));
      box.appendChild(h3);
      box.appendChild(el('div', 'si-desc', ch.desc || 'Bir yuvaya dokunarak seç.'));
    }
  }

  // ---------------- İstatistik paneli ----------------
  function bar(parent, label, val, max, cls, text) {
    var row = el('div', 'st-row ' + (cls || ''));
    row.appendChild(el('span', 'st-k', label));
    var b = el('div', 'st-bar');
    var f = el('div', 'st-fill');
    f.style.width = (clamp(num(val) / max, 0, 1) * 100).toFixed(1) + '%';
    b.appendChild(f);
    row.appendChild(b);
    row.appendChild(el('span', 'st-v', text != null ? text : String(Math.round(num(val)))));
    parent.appendChild(row);
    return row;
  }

  function renderStats() {
    if (!S.built) return;
    var st = S.stats;
    var box = D.statBody;
    box.textContent = '';
    if (!st) { box.appendChild(el('div', 'st-err', 'İstatistik hesaplanamadı')); return; }
    var maxW = num(st.maxWeight, MAX_W) || MAX_W;
    var over = num(st.weight) > maxW;
    var wbox = el('div', 'st-weight' + (over ? ' over' : ''));
    var wt = el('div', 'st-wtext');
    wt.appendChild(el('span', '', 'AĞIRLIK'));
    wt.appendChild(el('b', '', Math.round(num(st.weight)) + ' / ' + maxW + ' kg'));
    wbox.appendChild(wt);
    var wb = el('div', 'st-wbar');
    var wf = el('div', 'st-wfill');
    wf.style.width = (clamp(num(st.weight) / maxW, 0, 1) * 100).toFixed(1) + '%';
    wb.appendChild(wf);
    wbox.appendChild(wb);
    box.appendChild(wbox);

    var nums = el('div', 'st-nums');
    [['CAN', Math.round(num(st.hp))], ['HIZ', Math.round(num(st.speed))], ['ENERJİ', Math.round(num(st.energy))]].forEach(function (n) {
      var c = el('div', 'st-num');
      c.appendChild(el('b', '', String(n[1])));
      c.appendChild(el('span', '', n[0]));
      nums.appendChild(c);
    });
    box.appendChild(nums);

    var r = st.ratings || {};
    bar(box, 'Saldırı', r.attack, 10, 'r-atk', num(r.attack).toFixed(1));
    bar(box, 'Savunma', r.defense, 10, 'r-def', num(r.defense).toFixed(1));
    bar(box, 'Hız', r.speed, 10, 'r-spd', num(r.speed).toFixed(1));
    bar(box, 'Kontrol', r.control, 10, 'r-ctl', num(r.control).toFixed(1));

    if (st.armor) {
      var ar = el('div', 'st-armor');
      ar.appendChild(el('span', 'st-k', 'Zırh'));
      [['Ön', 'front'], ['Arka', 'rear'], ['Sol', 'left'], ['Sağ', 'right']].forEach(function (a) {
        var c = el('span', 'st-arm');
        c.appendChild(el('i', '', a[0]));
        c.appendChild(el('b', '', Math.round(num(st.armor[a[1]])) + '%'));
        ar.appendChild(c);
      });
      box.appendChild(ar);
    }
    if (st.weapons && st.weapons.length) {
      var wl = el('div', 'st-weapons');
      st.weapons.forEach(function (w) {
        var it = el('div', 'st-wep');
        it.appendChild(el('span', '', '⚔ ' + (w.name || w.partId)));
        if (w.dps != null) it.appendChild(el('b', '', Math.round(num(w.dps)) + ' hsr/sn'));
        wl.appendChild(it);
      });
      box.appendChild(wl);
    }
    var errs = st.errors || [];
    if (!st.valid || errs.length) {
      var eb = el('ul', 'st-errors');
      (errs.length ? errs : ['Tasarım geçersiz']).forEach(function (e) { eb.appendChild(el('li', '', String(e))); });
      box.appendChild(eb);
    } else box.appendChild(el('div', 'st-ok', '✔ Savaşa hazır'));
    D.ready.classList.toggle('invalid', !st.valid);

    // Dikey mini özet
    D.miniStats.textContent = '';
    var mw = el('div', 'ms-w' + (over ? ' over' : ''));
    var mwf = el('div', 'ms-wfill');
    mwf.style.width = (clamp(num(st.weight) / maxW, 0, 1) * 100).toFixed(1) + '%';
    mw.appendChild(mwf);
    mw.appendChild(el('span', 'ms-wt', Math.round(num(st.weight)) + '/' + maxW + ' kg'));
    D.miniStats.appendChild(mw);
    D.miniStats.appendChild(el('span', 'ms-v ' + (st.valid ? 'ok' : 'bad'), st.valid ? '✔ Hazır' : ('⚠ ' + (errs[0] || 'Geçersiz'))));
  }

  function syncIdentity() {
    if (!S.built) return;
    if (document.activeElement !== D.name) D.name.value = S.draft.name || '';
    ['body', 'accent'].forEach(function (k) {
      var list = D.sw[k].children;
      for (var i = 0; i < list.length; i++) list[i].classList.toggle('on', list[i].getAttribute('data-hex') === S.draft.colors[k]);
    });
  }

  // ---------------- Kayıtlar modalı ----------------
  function openSaves() {
    var m = D.modal;
    m.textContent = '';
    var box = el('div', 'g-modal-box panel');
    var head = el('div', 'g-modal-head');
    head.appendChild(el('div', 'panel-title', 'KAYITLAR'));
    var x = btn('btn-small btn-steel', '✕', 'Kapat');
    x.addEventListener('click', closeSaves);
    head.appendChild(x);
    box.appendChild(head);
    var list = el('div', 'g-save-list');
    var saves = loadSaves();
    saves.forEach(function (d, i) {
      var row = el('div', 'g-save' + (d ? '' : ' empty'));
      row.appendChild(el('span', 'g-save-no', String(i + 1)));
      var cv = el('canvas', 'g-save-cv');
      row.appendChild(cv);
      var info = el('div', 'g-save-info');
      info.appendChild(el('div', 'g-save-name', d ? d.name : 'Boş yuva'));
      if (d) {
        var st = computeStats(d), ch = chassisOf(d.chassis);
        info.appendChild(el('div', 'g-save-sub', (ch ? ch.name : '?') + (st ? ' · ' + Math.round(num(st.weight)) + ' kg' + (st.valid ? '' : ' · geçersiz') : '')));
      }
      row.appendChild(info);
      var b1 = btn('btn-small btn-hazard', 'Kaydet', 'Bu yuvaya kaydet');
      b1.addEventListener('click', function () {
        var arr = loadSaves();
        arr[i] = clone(S.draft);
        if (writeSaves(arr)) { sfx('ui_drop'); toast((i + 1) + '. yuvaya kaydedildi'); openSaves(); }
      });
      row.appendChild(b1);
      if (d) {
        var b2 = btn('btn-small btn-steel', 'Yükle', 'Yükle');
        b2.addEventListener('click', function () { loadDesign(d, d.name + ' yüklendi'); closeSaves(); });
        var b3 = btn('btn-small btn-red', '🗑', 'Sil');
        b3.addEventListener('click', function () {
          var arr = loadSaves(); arr[i] = null;
          if (writeSaves(arr)) { sfx('ui_remove'); toast((i + 1) + '. yuva silindi'); openSaves(); }
        });
        row.appendChild(b2); row.appendChild(b3);
      }
      list.appendChild(row);
      if (d) requestAnimationFrame(function () { RobotUI._drawRobotIn(cv, d, 0, { angle: GARAGE_ANGLE, spin: 0 }); });
    });
    box.appendChild(list);
    var presets = (E() && E().PRESETS) || [];
    if (presets.length) {
      box.appendChild(el('div', 'panel-title g-pre-title', 'HAZIR TASARIMLAR'));
      var pl = el('div', 'g-presets');
      presets.forEach(function (p) {
        var c = el('button', 'g-preset');
        c.type = 'button';
        var cv = el('canvas', 'g-preset-cv');
        c.appendChild(cv);
        c.appendChild(el('span', 'g-preset-name', p.name || 'Hazır'));
        c.addEventListener('click', function () { loadDesign(p, (p.name || 'Hazır tasarım') + ' yüklendi'); closeSaves(); });
        pl.appendChild(c);
        requestAnimationFrame(function () { RobotUI._drawRobotIn(cv, p, 0, { angle: GARAGE_ANGLE, spin: 0 }); });
      });
      box.appendChild(pl);
    }
    m.appendChild(box);
    m.classList.remove('hidden');
    m.onclick = function (e) { if (e.target === m) closeSaves(); };
  }
  function closeSaves() { D.modal.classList.add('hidden'); D.modal.textContent = ''; }

  // ---------------- Önizleme çizimi ----------------
  var flash = { slot: null, until: 0 };
  function flashSlot(id) { flash.slot = id; flash.until = performance.now() + 600; }

  function layoutCanvas() {
    var c = RobotUI._prepCanvas(D.canvas);
    if (!c) return null;
    var ch = curChassis();
    S.view.w = c.w; S.view.h = c.h;
    S.view.cx = c.w / 2; S.view.cy = c.h / 2 + c.h * 0.03;
    S.view.s = RobotUI._fitScale(S.draft, c.w, c.h * 0.94, 2.05);
    void ch;
    return c;
  }
  function slotXY(slot) {
    return RobotUI._slotScreen(curChassis(), slot, S.view.cx, S.view.cy, S.view.s, GARAGE_ANGLE);
  }
  function hitRadius() { return Math.max(20, Math.min(S.view.w, S.view.h) * 0.075); }

  function drawPreview(ts) {
    if (!S.open) { S.raf = 0; return; }
    S.raf = requestAnimationFrame(drawPreview);
    if (document.hidden) return;
    var c = layoutCanvas();
    if (!c) return;
    var ctx = c.ctx, t = ts / 1000;
    var v = S.view;
    // zemin: döner platform
    var R = Math.min(c.w, c.h) * 0.46;
    var g = ctx.createRadialGradient(v.cx, v.cy, R * 0.1, v.cx, v.cy, R);
    g.addColorStop(0, '#3a4048'); g.addColorStop(0.8, '#23272d'); g.addColorStop(1, 'rgba(20,22,26,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(v.cx, v.cy, R, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.strokeStyle = 'rgba(255,196,0,0.22)'; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -t * 12;
    ctx.beginPath(); ctx.arc(v.cx, v.cy, R * 0.86, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // robot (sürüklenen yerleşik parça geçici olarak gizlenir)
    var d = S.draft;
    if (S.drag && S.drag.fromSlot) { d = clone(S.draft); delete d.parts[S.drag.fromSlot]; }
    try {
      E().drawRobot(ctx, d, v.cx, v.cy, v.s, GARAGE_ANGLE, { t: t, spin: 1, highlightSlot: S.selected });
    } catch (e) { /* */ }

    // yuvalar
    var ch = curChassis();
    var r = hitRadius() * 0.62;
    var dragPart = S.drag ? (S.drag.kind === 'chassis' ? null : partOf(S.drag.partId)) : null;
    var focus = !S.drag && S.focusPart ? partOf(S.focusPart) : null;
    ch.slots.forEach(function (sl) {
      var p = slotXY(sl);
      var filled = !!d.parts[sl.id];
      var state = 'idle';
      if (dragPart) state = accepts(sl, dragPart) ? (S.drag.over === sl.id ? 'target' : 'ok') : 'bad';
      else if (S.drag && S.drag.kind === 'chassis') state = 'bad';
      else if (focus) state = accepts(sl, focus) ? 'ok' : 'bad';
      var pulse = 0.5 + 0.5 * Math.sin(t * 6);
      ctx.save();
      if (state === 'bad') ctx.globalAlpha = 0.25;
      ctx.beginPath(); ctx.arc(p.x, p.y, state === 'target' ? r * 1.35 : r, 0, Math.PI * 2);
      if (state === 'ok' || state === 'target') {
        ctx.shadowColor = '#5dff8a'; ctx.shadowBlur = state === 'target' ? 22 : 10 + pulse * 8;
        ctx.fillStyle = state === 'target' ? 'rgba(93,255,138,0.45)' : 'rgba(93,255,138,' + (0.12 + pulse * 0.12) + ')';
        ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = '#5dff8a'; ctx.stroke();
      } else if (S.selected === sl.id) {
        ctx.shadowColor = '#ffc400'; ctx.shadowBlur = 14;
        ctx.lineWidth = 3.5; ctx.strokeStyle = '#ffc400'; ctx.stroke();
      } else if (!filled) {
        ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill();
        ctx.setLineDash([4, 4]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke();
      } else {
        ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke();
      }
      ctx.setLineDash([]); ctx.shadowBlur = 0;
      if (!filled && state !== 'bad') {
        ctx.strokeStyle = state === 'idle' ? 'rgba(255,255,255,0.85)' : '#eaffef'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(p.x - r * 0.4, p.y); ctx.lineTo(p.x + r * 0.4, p.y); ctx.moveTo(p.x, p.y - r * 0.4); ctx.lineTo(p.x, p.y + r * 0.4); ctx.stroke();
      }
      if (flash.slot === sl.id && performance.now() < flash.until) {
        var k = 1 - (flash.until - performance.now()) / 600;
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = '#ffb020'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * (1 + k * 1.6), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
      // etiket: seçili / hedef yuva
      if (S.selected === sl.id || state === 'target') {
        ctx.save();
        ctx.font = '700 12px system-ui, sans-serif';
        var label = sl.name;
        var tw = ctx.measureText(label).width + 12;
        var ly = p.y - r - 16;
        if (ly < 12) ly = p.y + r + 16;
        ctx.fillStyle = 'rgba(10,12,14,0.85)';
        roundRect(ctx, p.x - tw / 2, ly - 10, tw, 20, 5); ctx.fill();
        ctx.fillStyle = state === 'target' ? '#5dff8a' : '#ffc400';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, p.x, ly + 1);
        ctx.restore();
      }
    });
    // sürüklerken yerleşik parça dışarı çıkarılacaksa
    if (S.drag && S.drag.fromSlot && S.drag.active && !S.drag.over) {
      D.ghost.classList.toggle('remove', S.drag.outside);
    }
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // İşaretçi → en yakın yuva
  function canvasPoint(cx, cy) {
    var b = D.canvas.getBoundingClientRect();
    return { x: cx - b.left, y: cy - b.top, inside: cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom };
  }
  function nearestSlot(px, py, filter, maxMul) {
    var ch = curChassis(), best = null, bd = Infinity;
    var R = hitRadius() * (maxMul || 1);
    ch.slots.forEach(function (sl) {
      if (filter && !filter(sl)) return;
      var p = slotXY(sl), dx = p.x - px, dy = p.y - py, dd = Math.sqrt(dx * dx + dy * dy);
      if (dd < bd) { bd = dd; best = sl; }
    });
    return best && bd <= R ? best : null;
  }
  function robotRadius() {
    var ch = curChassis();
    var sw = (ch.size && ch.size.w) || 60, sh = (ch.size && ch.size.h) || 60;
    return Math.max(sw, sh) / 2 * S.view.s * 1.15;
  }

  // ---------------- Sürükle-bırak ----------------
  function onCardDown(e) {
    if (e.button != null && e.button > 0) return;
    if (e.target.closest('.g-add')) return;
    var card = e.target.closest('.g-card');
    if (!card) return;
    S.pending = {
      id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType,
      kind: card.getAttribute('data-kind'), partId: card.getAttribute('data-id'), card: card,
      timer: null
    };
    if (e.pointerType === 'touch') {
      var pend = S.pending;
      pend.timer = setTimeout(function () {
        if (S.pending === pend) { startDrag(pend, pend.x, pend.y); try { if (navigator.vibrate) navigator.vibrate(15); } catch (er) { /* */ } }
      }, 320);
    }
  }
  function onCanvasDown(e) {
    if (e.button != null && e.button > 0) return;
    e.preventDefault();
    var p = canvasPoint(e.clientX, e.clientY);
    var sl = nearestSlot(p.x, p.y);
    if (sl && S.draft.parts[sl.id]) {
      S.pending = { id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType, kind: 'placed', partId: S.draft.parts[sl.id], fromSlot: sl.id, slot: sl.id };
    } else {
      S.pending = { id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType, kind: 'tap', slot: sl ? sl.id : null };
    }
    try { D.canvas.setPointerCapture(e.pointerId); } catch (er) { /* */ }
  }

  function startDrag(pend, x, y) {
    if (pend.timer) { clearTimeout(pend.timer); pend.timer = null; }
    S.pending = null;
    S.drag = { id: pend.id, kind: pend.kind, partId: pend.partId, fromSlot: pend.fromSlot || null, type: pend.type, over: null, outside: false, active: true };
    if (pend.card) pend.card.classList.add('dragging');
    S.drag.card = pend.card || null;
    S.focusPart = null;
    // hayalet
    var item = pend.kind === 'chassis' ? chassisOf(pend.partId) : partOf(pend.partId);
    D.ghostLabel.textContent = item ? item.name : '';
    var c = RobotUI._prepCanvas(D.ghostCv);
    if (c && item) {
      try {
        if (pend.kind === 'chassis') {
          var dd = { v: 1, name: '', colors: S.draft.colors, chassis: item.id, parts: {} };
          E().drawRobot(c.ctx, dd, c.w / 2, c.h / 2, RobotUI._fitScale(dd, c.w, c.h, 1.2), GARAGE_ANGLE, { t: 0, spin: 0 });
        } else E().drawPartIcon(c.ctx, item.id, c.w / 2, c.h / 2, c.w * 0.9);
      } catch (er) { /* */ }
    }
    D.ghost.classList.remove('hidden', 'remove');
    document.body.classList.add('g-dragging');
    moveGhost(x, y);
    updateDragTarget(x, y);
    sfx('ui_click');
  }
  function moveGhost(x, y) {
    var off = S.drag && S.drag.type === 'touch' ? 56 : 0;
    D.ghost.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y - off) + 'px)';
  }
  function dropPoint(x, y) {
    // dokunmatikte hayalet parmağın üstünde; bırakma noktası da oraya kaydırılır
    var off = S.drag && S.drag.type === 'touch' ? 40 : 0;
    return canvasPoint(x, y - off);
  }
  function updateDragTarget(x, y) {
    var d = S.drag;
    if (!d) return;
    var p = dropPoint(x, y);
    d.over = null; d.outside = false; d.onRobot = false;
    if (d.kind === 'chassis') {
      d.onRobot = p.inside;
      D.canvasWrap.classList.toggle('drop-chassis', p.inside);
      return;
    }
    var part = partOf(d.partId);
    if (p.inside) {
      var sl = nearestSlot(p.x, p.y, function (s) { return accepts(s, part); }, 1.6);
      if (!sl) {
        var dx = p.x - S.view.cx, dy = p.y - S.view.cy;
        if (Math.sqrt(dx * dx + dy * dy) < robotRadius()) {
          d.onRobot = true;
          // gövdeye bırakılırsa: uygun en yakın boş yuva
          var empties = curChassis().slots.filter(function (s) { return accepts(s, part) && !S.draft.parts[s.id]; });
          if (empties.length) sl = nearestSlot(p.x, p.y, function (s) { return empties.indexOf(s) >= 0; }, 99);
        }
      }
      if (sl) d.over = sl.id;
    }
    if (d.fromSlot) {
      var dx2 = p.x - S.view.cx, dy2 = p.y - S.view.cy;
      d.outside = !p.inside || (!d.over && Math.sqrt(dx2 * dx2 + dy2 * dy2) > robotRadius());
      if (d.over === d.fromSlot) d.over = null;
    }
    D.ghost.classList.toggle('ok', !!d.over);
    D.ghost.classList.toggle('remove', !!(d.fromSlot && d.outside));
  }

  function onMove(e) {
    if (S.pending && e.pointerId === S.pending.id) {
      var dx = e.clientX - S.pending.x, dy = e.clientY - S.pending.y;
      if (dx * dx + dy * dy > 64) {
        if (S.pending.kind === 'tap') { S.pending = null; return; }
        startDrag(S.pending, e.clientX, e.clientY);
      }
    }
    if (S.drag && e.pointerId === S.drag.id) {
      if (e.cancelable) e.preventDefault();
      moveGhost(e.clientX, e.clientY);
      updateDragTarget(e.clientX, e.clientY);
    }
  }
  function onUp(e) {
    var pend = S.pending;
    if (pend && e.pointerId === pend.id) {
      if (pend.timer) clearTimeout(pend.timer);
      S.pending = null;
      if (pend.kind === 'tap' || pend.kind === 'placed') {
        // yuvaya dokunma → seç / seçimi kaldır
        if (pend.slot) {
          var prev = S.selected;
          S.selected = prev === pend.slot ? null : pend.slot;
          var fp = S.focusPart && partOf(S.focusPart);
          var sl = slotOf(pend.slot);
          if (fp && sl && accepts(sl, fp) && S.selected) { placePart(sl.id, fp.id); S.focusPart = null; renderCards(); return; }
          var acc = sl && sl.accepts;
          if (S.selected && acc && acc.indexOf(S.tab) < 0 && TABS.some(function (t) { return t.id === acc[0]; })) { S.tab = acc[0]; renderCards(); }
          sfx('ui_click');
        } else S.selected = null;
        S.focusPart = null;
        renderSlotInfo();
      } else if (pend.kind === 'part') {
        S.focusPart = S.focusPart === pend.partId ? null : pend.partId;
        S.selected = null;
        sfx('ui_click');
        renderCards(); renderSlotInfo();
      } else if (pend.kind === 'chassis') {
        setChassis(pend.partId);
      }
      return;
    }
    if (S.drag && e.pointerId === S.drag.id) finishDrag(e.clientX, e.clientY);
  }
  function onCancel(e) {
    if (S.pending && e.pointerId === S.pending.id) { if (S.pending.timer) clearTimeout(S.pending.timer); S.pending = null; }
    if (S.drag && e.pointerId === S.drag.id) cancelDrag();
  }
  function endDragUi() {
    if (S.drag && S.drag.card) S.drag.card.classList.remove('dragging');
    S.drag = null;
    D.ghost.classList.add('hidden');
    D.ghost.classList.remove('ok', 'remove');
    D.canvasWrap.classList.remove('drop-chassis');
    document.body.classList.remove('g-dragging');
  }
  function cancelDrag() { endDragUi(); }
  function finishDrag(x, y) {
    updateDragTarget(x, y);
    var d = S.drag;
    endDragUi();
    if (!d) return;
    if (d.kind === 'chassis') { if (d.onRobot) setChassis(d.partId); return; }
    if (d.fromSlot) {
      if (d.over) movePart(d.fromSlot, d.over);
      else if (d.outside) removePart(d.fromSlot);
      return;
    }
    if (d.over) placePart(d.over, d.partId);
    else if (d.onRobot) {
      var p = partOf(d.partId);
      var any = curChassis().slots.filter(function (s) { return accepts(s, p); });
      sfx('ui_error');
      toast(any.length ? 'Boş ' + (CAT_NAME[p.category] || '') + ' yuvası yok — dolu bir yuvanın üstüne bırak' : 'Bu şaside ' + (CAT_NAME[p.category] || 'bu') + ' yuvası yok');
    }
  }

  // ---------------- Aç / kapat ----------------
  function initDraft() {
    var d = null;
    try { d = RobotUI._sanitize(JSON.parse(localStorage.getItem('celikArena.draft') || 'null')); } catch (e) { d = null; }
    if (!d || !chassisOf(d.chassis)) d = RobotUI.getActiveDesign();
    S.draft = RobotUI._sanitize(d) || { v: 1, name: 'Robotum', colors: { body: '#c0392b', accent: '#f1c40f' }, chassis: chassisList()[0].id, parts: {} };
    if (!chassisOf(S.draft.chassis)) S.draft.chassis = chassisList()[0].id;
    S.savedJson = JSON.stringify(RobotUI._sanitize(RobotUI.getActiveDesign()));
  }

  function open() {
    if (!S.built) build();
    if (!S.built) return;
    if (!S.draft) initDraft();
    S.open = true;
    S.selected = S.selected && slotOf(S.selected) ? S.selected : null;
    changed();
    if (!S.raf) S.raf = requestAnimationFrame(drawPreview);
  }
  function close() {
    S.open = false;
    if (S.drag) cancelDrag();
    S.pending = null;
    if (S.built) { closeSaves(); D.stats.classList.remove('open'); D.statToggle.textContent = '📊 Detay'; }
  }

  RobotUI.garage = {
    open: open,
    close: close,
    resize: function () { if (S.open) renderCards(); },
    getDraft: function () { return clone(S.draft); },
    setDraft: function (d) { if (!S.built) build(); if (!S.built) return; if (!S.draft) initDraft(); loadDesign(d); },
    // test/hata ayıklama yardımcıları
    _state: S,
    _slotXY: function (id) { var sl = slotOf(id); return sl && D.canvas ? (function () { var p = slotXY(sl), b = D.canvas.getBoundingClientRect(); return { x: b.left + p.x, y: b.top + p.y }; })() : null; },
    _random: randomDesign
  };
})();
