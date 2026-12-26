/* Çelik Arena - maç motoru: fizik, silahlar, tehlikeler, yapay zekâ, çizim (Oyun Motoru modülü) */
(function () {
  'use strict';
  var RE = window.RobotEngine = window.RobotEngine || {};
  var PI = Math.PI, PI2 = Math.PI * 2;
  var STEP = 1 / 60;
  var WALL_T = 26;
  var COUNTDOWN = 3;
  var FLIP_COUNT = 10;
  var DMG_MUL = 0.1; // genel hasar çarpanı (maç süresi dengesi)

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function angDiff(a, b) { var d = b - a; while (d > PI) d -= PI2; while (d < -PI) d += PI2; return d; }
  function hyp(x, y) { return Math.sqrt(x * x + y * y); }
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  var SIDE_OFF = { front: 0, right: PI / 2, rear: PI, left: -PI / 2, top: 0 };
  var SIDE_DIR = { front: [0, -1], rear: [0, 1], left: [-1, 0], right: [1, 0], top: [0, -1] };

  // yapay zekâ seviyeleri
  var AIP = [null,
    { react: 0.55, gain: 2.2, noise: 0.45, aware: 0.25, flank: 0, push: 0, retreat: 0, speed: 0.62, fire: 0.45, sr: 1.6, turbo: 0, hold: 0.55 },
    { react: 0.4, gain: 3.0, noise: 0.28, aware: 0.5, flank: 0.15, push: 0.15, retreat: 0.5, speed: 0.76, fire: 0.3, sr: 1.0, turbo: 0.3, hold: 0.75 },
    { react: 0.28, gain: 3.6, noise: 0.17, aware: 0.75, flank: 0.5, push: 0.4, retreat: 1, speed: 0.87, fire: 0.17, sr: 0.7, turbo: 0.6, hold: 0.9 },
    { react: 0.18, gain: 4.2, noise: 0.09, aware: 0.9, flank: 0.8, push: 0.7, retreat: 1, speed: 0.95, fire: 0.09, sr: 0.45, turbo: 0.9, hold: 1 },
    { react: 0.1, gain: 5.0, noise: 0.04, aware: 1, flank: 1, push: 1, retreat: 1, speed: 1, fire: 0.04, sr: 0.25, turbo: 1, hold: 1 }
  ];

  var SFX_GAP = { saw: 0.16, spark: 0.08, hazard_saw: 0.3, wall_hit: 0.12, clang: 0.09, hit_light: 0.12, crush: 0.5, spinner_hit: 0.06, motor_rev: 0.5, crowd_ooh: 1.2, crowd_cheer: 1.5 };

  // ================= robot kurulumu =================
  function buildRobot(design, who) {
    var ch = RE.getChassis(design && design.chassis) || RE.CHASSIS[0];
    var st = RE.computeStats(design);
    var parts = (design && design.parts) || {};
    var hw = ch.size.w / 2, hh = ch.size.h / 2;
    var r = {
      who: who, design: design, ch: ch, name: String((design && design.name) || (who === 'player' ? 'Robotun' : 'Rakip')).slice(0, 16),
      hw: hw, hh: hh, round: ch.shape === 'round',
      x: 0, y: 0, vx: 0, vy: 0, a: 0, w: 0,
      parts: [], weapons: [], armor: { front: null, rear: null, left: null, right: null }, extras: {},
      drive: null, core: null,
      baseArmor: ch.baseArmor, extraReduce: 0,
      hp: st.hp, maxHp: st.hp,
      flipped: false, flipT: 0, flipAnim: null, pendingFlip: null, air: 0, airDur: 0, lift: 0, slide: 0, grabbedBy: null,
      righting: 0, srCd: 0, turboT: 0, turboCharge: 1, immT: 0, falling: 0, roll: 0,
      inp: { thr: 0, turn: 0, strafe: 0, weapon: false, turbo: false, selfRight: false },
      lastHitBy: -9, lastContact: -9, smokeT: 0, hitFlash: 0,
      s: { dmg: 0, taken: 0, hits: 0, aggr: 0, ctrl: 0, partsDestroyed: 0, partsLost: 0, combo: 0, maxCombo: 0, lastHit: -9 }
    };
    var weight = 0;
    ch.slots.forEach(function (sl) {
      var p = RE.getPart(parts[sl.id]);
      if (!p || sl.accepts.indexOf(p.category) < 0) return;
      weight += p.weight;
      var inst = { slot: sl.id, side: sl.side, sl: sl, p: p, partId: p.id, cat: p.category, hp: p.stats.hp || 80, maxHp: p.stats.hp || 80, destroyed: false };
      r.parts.push(inst);
      if (p.category === 'drive') r.drive = inst;
      else if (p.category === 'core') r.core = inst;
      else if (p.category === 'extra') r.extras[p.id] = inst;
      else if (p.category === 'armor') { if (r.armor[sl.side] !== undefined) { inst.reduce = p.stats.reduce; r.armor[sl.side] = inst; } }
      else if (p.category === 'weapon') {
        var ws = p.stats;
        var wpn = { inst: inst, kind: ws.kind, st: ws, side: sl.side, rpm: 0, ang: Math.random() * PI2, cd: 0, anim: 0, hitCd: 0, swing: 0, grab: null, inZone: 0, sawT: 0,
          ring: sl.side === 'top' && ws.kind === 'spinner', bonus: (sl.side === 'top' && ws.kind === 'spinner' && ch.spinnerBonus) ? ch.spinnerBonus : 1 };
        r.weapons.push(wpn);
        if (ws.kind === 'wedge' && r.armor[sl.side] !== undefined && !r.armor[sl.side]) { inst.reduce = ws.reduce; r.armor[sl.side] = inst; }
      }
    });
    r.mass = Math.max(45, ch.weight + weight);
    if (r.extras.ek_zirh) r.extraReduce = r.extras.ek_zirh.p.stats.reduce;
    var dv = r.drive ? r.drive.p.stats : { speed: 0.4, turn: 0.5, accel: 0.5, grip: 0.6, strafe: 0 };
    var cv = r.core ? r.core.p.stats : { energy: 60, regen: 8, power: 0.8 };
    var exs = {}; for (var k in r.extras) exs[k] = r.extras[k].p;
    r.motion = RE.motionParams(r.mass, dv, cv, exs);
    r.maxEnergy = cv.energy; r.energy = cv.energy; r.regen = cv.regen * (r.extras.sogutucu ? r.extras.sogutucu.p.stats.regen : 1); r.power = cv.power;
    // çarpışma kutusu: ön/arka çıkıntılar dahil
    var fe = 0, re = 0;
    r.parts.forEach(function (inst) {
      var pr = inst.cat === 'weapon' ? (inst.p.stats.protrude || 0) : inst.cat === 'armor' ? 2 : 0;
      if (inst.side === 'front') fe = Math.max(fe, pr); if (inst.side === 'rear') re = Math.max(re, pr);
    });
    if (ch.builtinWedge) fe = Math.max(fe, 5);
    if (r.round) { r.cr = hw + (r.weapons.some(function (w) { return w.ring; }) ? 4 : 1); r.ex = r.cr; r.ey = r.cr; r.oy = 0; }
    else { r.ex = hw + 1; r.ey = hh + (fe + re) / 2; r.oy = (re - fe) / 2; r.fe = fe; r.re = re; }
    r.inertia = r.round ? r.mass * r.cr * r.cr * 0.5 * 1.6 : r.mass * (4 * r.ex * r.ex + 4 * r.ey * r.ey) / 12 * 1.6;
    // birincil silah (yapay zekâ ve HUD)
    var best = null, bestV = -1;
    r.weapons.forEach(function (w) { var v = (w.st.dps || 10) * (w.ring ? 1.1 : 1) + (w.kind === 'flipper' ? 18 : 0) + (w.kind === 'crusher' ? 6 : 0); if (v > bestV) { bestV = v; best = w; } });
    r.primary = best;
    r.topOff = RE.topWeaponOffset(design);
    r.boundR = Math.max(r.ex, r.ey + Math.abs(r.oy)) + 4;
    return r;
  }

  function shapeOf(r) {
    if (r.round) return { round: true, cx: r.x, cy: r.y, r: r.cr };
    var c = Math.cos(r.a), s = Math.sin(r.a);
    return { round: false, cx: r.x - s * r.oy, cy: r.y + c * r.oy, ux: c, uy: s, vx: -s, vy: c, ex: r.ex, ey: r.ey };
  }
  function toLocal(r, px, py) { var dx = px - r.x, dy = py - r.y, c = Math.cos(r.a), s = Math.sin(r.a); return { x: dx * c + dy * s, y: -dx * s + dy * c }; }
  function toWorld(r, lx, ly) { var c = Math.cos(r.a), s = Math.sin(r.a); return { x: r.x + lx * c - ly * s, y: r.y + lx * s + ly * c }; }
  function closestOn(S, px, py) {
    if (S.round) {
      var dx = px - S.cx, dy = py - S.cy, d = hyp(dx, dy) || 1e-6;
      if (d <= S.r) return { x: px, y: py, d: 0 };
      return { x: S.cx + dx / d * S.r, y: S.cy + dy / d * S.r, d: d - S.r };
    }
    var qx = px - S.cx, qy = py - S.cy, lx = qx * S.ux + qy * S.uy, ly = qx * S.vx + qy * S.vy;
    var cx = clamp(lx, -S.ex, S.ex), cy = clamp(ly, -S.ey, S.ey);
    return { x: S.cx + S.ux * cx + S.vx * cy, y: S.cy + S.uy * cx + S.vy * cy, d: hyp(lx - cx, ly - cy) };
  }
  function sideOf(r, px, py) {
    var l = toLocal(r, px, py);
    if (r.round) { var ang = Math.atan2(l.y, l.x); var deg = ang * 180 / PI; if (deg > -135 && deg < -45) return 'front'; if (deg > 45 && deg < 135) return 'rear'; return Math.abs(deg) >= 135 ? 'left' : 'right'; }
    var ny = (l.y - r.oy) / r.ey, nx = l.x / r.ex;
    if (Math.abs(ny) >= Math.abs(nx)) return ny < 0 ? 'front' : 'rear';
    return nx < 0 ? 'left' : 'right';
  }
  function boxVerts(S) {
    var v = [];
    for (var i = 0; i < 4; i++) {
      var sx = (i === 0 || i === 3) ? -1 : 1, sy = i < 2 ? -1 : 1;
      v.push({ x: S.cx + S.ux * S.ex * sx + S.vx * S.ey * sy, y: S.cy + S.uy * S.ex * sx + S.vy * S.ey * sy });
    }
    return v;
  }
  // çarpışma: normal A'dan B'ye
  function collide(A, B) {
    if (A.round && B.round) {
      var dx = B.cx - A.cx, dy = B.cy - A.cy, d = hyp(dx, dy) || 1e-6, pen = A.r + B.r - d;
      if (pen <= 0) return null;
      var nx = dx / d, ny = dy / d;
      return { nx: nx, ny: ny, pen: pen, px: A.cx + nx * (A.r - pen / 2), py: A.cy + ny * (A.r - pen / 2) };
    }
    if (A.round || B.round) {
      var C = A.round ? A : B, X = A.round ? B : A;
      var q = closestOn(X, C.cx, C.cy), nx2, ny2, pen2;
      if (q.d > 0) {
        if (q.d >= C.r) return null;
        var ddx = C.cx - q.x, ddy = C.cy - q.y, dl = hyp(ddx, ddy) || 1e-6;
        nx2 = ddx / dl; ny2 = ddy / dl; pen2 = C.r - dl;
      } else { // merkez kutunun içinde
        var lx = (C.cx - X.cx) * X.ux + (C.cy - X.cy) * X.uy, ly = (C.cx - X.cx) * X.vx + (C.cy - X.cy) * X.vy;
        var ox = X.ex - Math.abs(lx), oy = X.ey - Math.abs(ly);
        if (ox < oy) { nx2 = X.ux * (lx < 0 ? -1 : 1); ny2 = X.uy * (lx < 0 ? -1 : 1); pen2 = ox + C.r; }
        else { nx2 = X.vx * (ly < 0 ? -1 : 1); ny2 = X.vy * (ly < 0 ? -1 : 1); pen2 = oy + C.r; }
      }
      // n: kutudan daireye; A->B yönüne çevir
      var res = { nx: nx2, ny: ny2, pen: pen2, px: C.cx - nx2 * C.r, py: C.cy - ny2 * C.r };
      if (A.round) { res.nx = -nx2; res.ny = -ny2; }
      return res;
    }
    var axes = [[A.ux, A.uy, 0], [A.vx, A.vy, 0], [B.ux, B.uy, 1], [B.vx, B.vy, 1]];
    var best = 1e9, bn = null, own = 0, tx = B.cx - A.cx, ty = B.cy - A.cy;
    for (var i = 0; i < 4; i++) {
      var ax = axes[i][0], ay = axes[i][1];
      var ra = A.ex * Math.abs(A.ux * ax + A.uy * ay) + A.ey * Math.abs(A.vx * ax + A.vy * ay);
      var rb = B.ex * Math.abs(B.ux * ax + B.uy * ay) + B.ey * Math.abs(B.vx * ax + B.vy * ay);
      var dist = tx * ax + ty * ay, o = ra + rb - Math.abs(dist);
      if (o <= 0) return null;
      if (o < best) { best = o; bn = dist < 0 ? [-ax, -ay] : [ax, ay]; own = axes[i][2]; }
    }
    var verts, pick = null, pv = 0;
    if (own === 0) { verts = boxVerts(B); for (var j = 0; j < 4; j++) { var pj = verts[j].x * bn[0] + verts[j].y * bn[1]; if (!pick || pj < pv) { pick = verts[j]; pv = pj; } } }
    else { verts = boxVerts(A); for (var k = 0; k < 4; k++) { var pk = verts[k].x * bn[0] + verts[k].y * bn[1]; if (!pick || pk > pv) { pick = verts[k]; pv = pk; } } }
    return { nx: bn[0], ny: bn[1], pen: best, px: pick.x, py: pick.y };
  }

  // silah etki bölgesinin dünya merkezi ve yarıçapı
  function weaponZone(r, w) {
    var sl = w.inst.sl, d = SIDE_DIR[w.side] || SIDE_DIR.front, reach = w.st.reach || 10;
    if (w.ring) return { ring: true, x: r.x, y: r.y, r: r.round ? r.hw + 10 : Math.max(r.hw, r.hh) * 1.075 + 2 };
    var lx, ly;
    if (r.round) { lx = d[0] * r.hw; ly = d[1] * r.hw; }
    else if (w.side === 'top') { lx = r.topOff || 0; ly = -(r.hh + (r.fe || 0)); }
    else if (w.side === 'front' || w.side === 'top') { lx = 0; ly = -(r.hh + (r.fe || 0)); }
    else if (w.side === 'rear') { lx = 0; ly = r.hh + (r.re || 0); }
    else { lx = d[0] * r.ex; ly = sl.y * r.hh; }
    lx += d[0] * reach * 0.5; ly += d[1] * reach * 0.5;
    var p = toWorld(r, lx, ly);
    return { x: p.x, y: p.y, r: w.st.radius || 14, dx: d[0], dy: d[1] };
  }
  function zoneHit(r, w, e) {
    var z = weaponZone(r, w), S = shapeOf(e);
    if (z.ring) {
      // halka: rakip gövdesinin bize en yakın noktası halkanın içinde mi
      var q0 = closestOn(S, r.x, r.y), dd = hyp(q0.x - r.x, q0.y - r.y);
      return dd <= z.r ? { x: q0.x, y: q0.y, z: z } : null;
    }
    var q = closestOn(S, z.x, z.y);
    return q.d <= z.r ? { x: q.x, y: q.y, z: z } : null;
  }

  // ================= maç =================
  RE.createMatch = function (canvas, options) {
    var opts = options || {};
    var ctx = canvas.getContext('2d');
    var arena = RE.getArena(opts.arenaId || 'celik_kafes');
    var AW = arena.w, AH = arena.h;
    var duration = Math.max(10, +opts.duration || 120);
    var oppLevel = clamp(Math.round(+opts.opponentLevel || 3), 1, 5);
    var playerAI = opts.playerAI ? clamp(Math.round(+opts.playerAI), 1, 5) : 0; // test/demo
    var onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : function () {};
    var playerDesign = opts.player || RE.PRESETS[0], oppDesign = opts.opponent || RE.BOT_DESIGNS[0];
    var P = buildRobot(playerDesign, 'player'), O = buildRobot(oppDesign, 'opponent');
    var robots = [P, O];
    P.enemy = O; O.enemy = P;
    var sp = arena.spawn;
    P.x = sp[0].x; P.y = sp[0].y; P.a = sp[0].a;
    O.x = sp[1].x; O.y = sp[1].y; O.a = sp[1].a;
    var hazards = arena.hazards.map(function (h) { var o = {}; for (var k in h) o[k] = h[k]; o.state = 'idle'; o.t = 0; o.anim = 0; o.up = 0; o.sfxT = 0; return o; });
    var pit = null; hazards.forEach(function (h) { if (h.type === 'pit') pit = h; });

    var simT = 0, fightT = 0, phase = 'ready', countT = COUNTDOWN, lastBeep = 4;
    var over = false, endInfo = null, endT = 0, slowmo = 0, timeScale = 1;
    var running = false, paused = false, destroyed = false, raf = 0, last = 0, acc = 0;
    var hudT = 0, loopT = 0;
    var particles = [], debris = [], decals = [], popups = [];
    var shake = 0, flashText = null, dmgSrc = {};
    var sfxLast = {}, sfxFrame = 0;
    var loops = {};
    var Q = { level: 2, dpr: 2, maxP: 420 }, frameEma = 16, qTimer = 0;
    var dpr = 1, cssW = 800, cssH = 600, cam = { s: 1, ox: 0, oy: 0 }, bg = null;
    var keys = {}, mouseDown = false, vin = { moveX: 0, moveY: 0, weapon: false, turbo: false, selfRight: false, active: false }, vinWeaponLatch = 0;
    var ai = { player: playerAI ? makeAI(P, playerAI) : null, opponent: makeAI(O, oppLevel) };

    function emit(type, data) { try { onEvent(type, data); } catch (e) { if (window.console) console.error(e); } }
    function panOf(x) { return clamp((x / AW) * 2 - 1, -1, 1) * 0.8; }
    function sfx(name, vol, x, rate, kind) {
      var gap = SFX_GAP[name] || 0.045;
      if (sfxLast[name] != null && simT - sfxLast[name] < gap) return;
      if (sfxFrame >= 6) return;
      sfxLast[name] = simT; sfxFrame++;
      var d = { name: name, volume: clamp(vol == null ? 0.7 : vol, 0.05, 1), pan: x == null ? 0 : panOf(x) };
      if (rate) d.rate = rate; if (kind) d.kind = kind;
      emit('sfx', d);
    }
    function addShake(v) { shake = Math.min(14, shake + v); }

    // ================= parça hasarı =================
    function partDamage(r, inst, amt, attacker) {
      if (!inst || inst.destroyed || amt <= 0 || over) return;
      inst.hp -= amt;
      if (inst.hp > 0) return;
      inst.hp = 0; inst.destroyed = true;
      if (inst.cat === 'armor' || (inst.cat === 'weapon' && r.armor[inst.side] === inst)) r.armor[inst.side] = null;
      if (inst.cat === 'drive') r.driveBroken = true;
      if (inst.cat === 'core') { r.regen *= 0.3; r.power *= 0.8; }
      if (inst.cat === 'weapon') r.weapons.forEach(function (w) { if (w.inst === inst) { w.rpm = 0; if (w.grab) releaseGrab(r, w); } });
      if (inst.cat === 'extra' && inst.partId === 'ek_zirh') r.extraReduce = 0;
      r.s.partsLost++; if (attacker) attacker.s.partsDestroyed++;
      emit('partDestroyed', { who: r.who, slot: inst.slot, partId: inst.partId, name: inst.p.name });
      sfx('part_off', 0.85, r.x); sfx('crowd_cheer', 0.55, r.x);
      // kopan parça
      var sl = inst.sl, lp = { x: sl.x * r.hw, y: sl.y * r.hh };
      if (inst.side !== 'center' && inst.side !== 'top') { var dd = SIDE_DIR[inst.side]; lp.x = dd[0] * r.hw; lp.y = dd[1] * r.hh; }
      var wp = toWorld(r, lp.x, lp.y), ang = Math.atan2(wp.y - r.y, wp.x - r.x) + rand(-0.6, 0.6), sp = rand(160, 300);
      debris.push({ x: wp.x, y: wp.y, vx: Math.cos(ang) * sp + r.vx, vy: Math.sin(ang) * sp + r.vy, a: r.a, w: rand(-12, 12), id: inst.partId, life: 2.2, max: 2.2, z: 1 });
      burst(wp.x, wp.y, 18, 'spark'); burst(wp.x, wp.y, 6, 'smoke');
      addShake(5);
    }
    function randomPart(r, filter) {
      var c = r.parts.filter(function (p) { return !p.destroyed && (!filter || filter(p)); });
      return c.length ? c[Math.floor(Math.random() * c.length)] : null;
    }
    // ham hasar uygula. o: {spin, cut, pierce, partHit, top, hazard}
    function damage(t, att, raw, side, o) {
      if (over || raw <= 0 || t.falling) return 0;
      o = o || {};
      raw *= DMG_MUL;
      var red = t.baseArmor[side] || 0, plate = t.armor[side], plateTaken = 0;
      if (o.top) red = 0.04;
      else if (plate && !plate.destroyed) {
        var pr = plate.reduce || 0, ps = plate.p.stats;
        if (o.spin && ps.vsSpin) pr += ps.vsSpin;
        if (o.cut && ps.vsCut) pr += ps.vsCut;
        red = Math.max(red, pr);
        plateTaken = raw * (o.cut ? 1.2 : 0.75);
        partDamage(t, plate, plateTaken, att);
      }
      red = clamp((red + t.extraReduce) * (1 - (o.pierce || 0)), 0, 0.85);
      var body = raw * (1 - red);
      t.hp = Math.max(0, t.hp - body);
      if (o.src) dmgSrc[o.src] = (dmgSrc[o.src] || 0) + body;
      t.s.taken += body;
      t.hitFlash = 0.12;
      // aynı yandaki silahlar ve diğer parçalar
      for (var i = 0; i < t.parts.length; i++) {
        var p = t.parts[i];
        if (p.destroyed || p === plate) continue;
        if (p.cat === 'weapon' && p.side === side && !o.top) partDamage(t, p, raw * 0.28, att);
      }
      if (t.drive) partDamage(t, t.drive, raw * (o.hazard === 'saw' ? 0.45 : 0.05), att);
      if (o.partHit) partDamage(t, randomPart(t, function (p) { return p.cat !== 'armor'; }), raw * o.partHit, att);
      if (att && att !== t) {
        var credit = body + plateTaken * 0.4;
        att.s.dmg += credit;
        if ((att.who === 'player' || att.who === 'opponent') && simT - att.s.lastHit >= 0.45) { // sürekli hasar (testere vb.) her karede seri saymasın
          if (simT - att.s.lastHit < 2.5) att.s.combo++; else att.s.combo = 1;
          att.s.lastHit = simT; att.s.maxCombo = Math.max(att.s.maxCombo, att.s.combo);
          t.s.combo = 0;
        }
      }
      if (t.hp <= 0 && !over) endMatch(t === P ? 'lose' : 'win', 'ko');
      return body;
    }

    function flipRobot(r, to) {
      if (r.flipped === to || r.falling) return;
      r.flipped = to; r.flipAnim = 0; r.flipT = 0; r.righting = 0;
      if (to) { r.weapons.forEach(function (w) { if (w.grab) releaseGrab(r, w); }); }
      emit('flip', { who: r.who, flipped: to });
      if (to) { sfx('crowd_ooh', 0.7, r.x); sfx('clang', 0.7, r.x); }
    }
    function launch(t, dx, dy, speed, airT, flipChance, att) {
      var mf = 70 / t.mass;
      t.vx += dx * speed * mf; t.vy += dy * speed * mf;
      t.w += rand(-5, 5) * mf;
      t.air = Math.max(t.air, airT); t.airDur = Math.max(t.airDur, airT); t.slide = Math.max(t.slide, airT + 0.25);
      var resist = t.extras.miknatis && !t.extras.miknatis.destroyed ? t.extras.miknatis.p.stats.flipResist : 0;
      if (t.flipped) { if (Math.random() < 0.55) t.pendingFlip = false; }
      else if (Math.random() < flipChance * (1 - resist)) t.pendingFlip = true;
      if (att) att.s.ctrl += 2;
    }

    // ================= silahlar =================
    function releaseGrab(r, w) {
      if (!w.grab) return;
      var e = w.grab.e; e.grabbedBy = null;
      var f = toWorld(r, 0, -1); var dx = f.x - r.x, dy = f.y - r.y;
      e.vx += dx * 90; e.vy += dy * 90;
      w.grab = null; w.cd = w.st.cooldown || 2; w.anim = 0.3;
    }
    function updateWeapons(r, dt) {
      var e = r.enemy, inp = r.inp, holding = inp.weapon && !r.flipped && !r.falling && r.righting <= 0 && !r.grabbedBy;
      var pw = r.power * (r.energy > 1 ? 1 : 0.45);
      for (var i = 0; i < r.weapons.length; i++) {
        var w = r.weapons[i], st = w.st;
        if (w.inst.destroyed) { w.rpm = 0; continue; }
        w.cd -= dt; w.hitCd -= dt;
        if (w.kind === 'spinner' || w.kind === 'drum' || w.kind === 'saw') {
          var up = w.kind === 'saw' ? 0.4 : st.spinUp;
          if (holding && r.energy > 0) {
            w.rpm = Math.min(1, w.rpm + dt / up * pw);
            r.energy -= st.energy * dt * (w.rpm < 0.98 ? 1 : 0.3);
          } else w.rpm = Math.max(0, w.rpm - dt * (w.kind === 'saw' ? 1.2 : 0.2));
          if (r.flipped) w.rpm = Math.max(0, w.rpm - dt * 0.6);
          w.ang += dt * (w.kind === 'saw' ? w.rpm * 34 : w.rpm * 42) * (w.side === 'left' ? -1 : 1);
          if (w.rpm < (w.kind === 'saw' ? 0.15 : 0.3) || r.flipped || e.falling) { w.contact = false; continue; }
          var h = zoneHit(r, w, e);
          if (!h) { w.contact = false; continue; }
          var side = sideOf(e, h.x, h.y);
          if (w.kind === 'saw') {
            w.contact = true;
            damage(e, r, st.dps * dt * w.rpm * r.power, side, { cut: true, src: 'saw' });
            w.sawT -= dt;
            if (w.sawT <= 0) { w.sawT = 0.5; r.s.hits++; }
            sfx('saw', 0.55, h.x, 0.9 + w.rpm * 0.3);
            if (Math.random() < 0.8) spark(h.x, h.y, 2, Math.atan2(h.y - h.z.y, h.x - h.z.x));
            // hafif itme
            var pdx = h.x - h.z.x, pdy = h.y - h.z.y, pl = hyp(pdx, pdy) || 1;
            e.vx += pdx / pl * 40 * dt * 60 * (70 / e.mass) * 0.05; e.vy += pdy / pl * 40 * dt * 60 * (70 / e.mass) * 0.05;
            continue;
          }
          if (w.hitCd > 0) continue;
          // döner vuruş
          var raw = st.dmg * Math.pow(w.rpm, 1.4) * w.bonus * r.power;
          var nx = h.x - h.z.x, ny = h.y - h.z.y, nl = hyp(nx, ny); nx /= nl || 1; ny /= nl || 1;
          if (w.ring || nl < 0.5) { nx = e.x - r.x; ny = e.y - r.y; nl = hyp(nx, ny) || 1; nx /= nl; ny /= nl; }
          var dirx, diry;
          if (w.kind === 'drum') { dirx = nx; diry = ny; }
          else { var tg = w.side === 'left' ? -1 : 1; dirx = nx * 0.7 - ny * 0.55 * tg; diry = ny * 0.7 + nx * 0.55 * tg; var dl = hyp(dirx, diry); dirx /= dl; diry /= dl; }
          var kn = st.knock * w.rpm * r.power;
          var dealt = damage(e, r, raw, side, { spin: true, src: w.kind });
          if (w.kind === 'drum') launch(e, dirx, diry, kn, 0.15 + 0.2 * w.rpm, w.rpm > 0.7 ? st.flip : 0, r);
          else {
            var mf = 70 / e.mass; e.vx += dirx * kn * mf; e.vy += diry * kn * mf; e.w += (w.side === 'left' ? -1 : 1) * 7 * w.rpm * mf; e.slide = Math.max(e.slide, 0.3 + 0.25 * w.rpm);
            r.s.ctrl += w.rpm > 0.6 ? 1 : 0.3;
          }
          var rm = 70 / r.mass * (st.recoil || 0.3);
          r.vx -= dirx * kn * rm; r.vy -= diry * kn * rm; r.slide = Math.max(r.slide, 0.15);
          w.rpm *= (1 - st.drop); w.hitCd = 0.45; r.s.hits++;
          var big = raw > 30;
          sfx(big ? 'spinner_hit' : 'hit_light', clamp(0.4 + raw / 70, 0.3, 1), h.x, 0.9 + Math.random() * 0.2);
          if (big) { sfx('hit_heavy', 0.8, h.x); addShake(3 + raw / 10); if (raw > 45) sfx('crowd_ooh', 0.6, h.x); }
          spark(h.x, h.y, 8 + Math.floor(raw / 4), Math.atan2(diry, dirx));
          popup(h.x, h.y, dealt);
        } else if (w.kind === 'flipper') {
          w.anim = Math.max(0, w.anim - dt * 2.5);
          if (holding && w.cd <= 0 && r.energy >= st.energy * 0.6) {
            w.cd = st.cooldown / Math.max(0.6, r.power); w.anim = 1; r.energy -= st.energy;
            sfx('flipper', 0.8, r.x);
            var hf = e.falling ? null : zoneHit(r, w, e);
            if (hf) {
              var fd = toWorld(r, w.side === 'rear' ? 0 : 0, w.side === 'rear' ? 1 : -1), fdx = fd.x - r.x, fdy = fd.y - r.y;
              var bonus = e.lift > 0 ? 0.2 : 0;
              damage(e, r, st.dmg * r.power, sideOf(e, hf.x, hf.y), { src: 'flip' });
              launch(e, fdx, fdy, st.launch * r.power, 0.6, st.flip + bonus, r); e.flipLaunch = true;
              r.s.hits++; addShake(4); spark(hf.x, hf.y, 6, Math.atan2(fdy, fdx));
              sfx('crowd_ooh', 0.6, e.x);
              var rm2 = 70 / r.mass * 0.25; r.vx -= fdx * 60 * rm2; r.vy -= fdy * 60 * rm2;
            }
          }
        } else if (w.kind === 'hammer') {
          if (w.swing > 0) { // iniş
            w.swing += dt;
            w.anim = Math.min(1, w.swing / 0.2);
            if (w.swing >= 0.2 && !w.struck) {
              w.struck = true;
              var hh = e.falling ? null : zoneHit(r, w, e);
              if (hh) {
                var dealtH = damage(e, r, st.dmg * r.power * (e.grabbedBy === r ? 0.6 : 1), sideOf(e, hh.x, hh.y), { pierce: st.pierce, partHit: 0.45, top: false, src: 'hammer' });
                e.vx *= 0.3; e.vy *= 0.3; e.w *= 0.3; e.stun = 0.45; e.slide = Math.max(e.slide, 0.2);
                r.s.hits++; r.s.ctrl += 0.5; sfx('hammer', 0.95, hh.x); addShake(6); spark(hh.x, hh.y, 12, rand(0, PI2)); popup(hh.x, hh.y, dealtH);
                burst(hh.x, hh.y, 3, 'smoke');
              } else { var zz = weaponZone(r, w); sfx('clang', 0.5, zz.x); spark(zz.x, zz.y, 4, rand(0, PI2)); }
            }
            if (w.swing > 0.2) w.anim = Math.max(0, 1 - (w.swing - 0.2) / 0.55);
            if (w.swing > 0.75) { w.swing = 0; w.anim = 0; }
          } else if (holding && w.cd <= 0 && r.energy >= st.energy * 0.6) {
            w.swing = 0.0001; w.struck = false; w.cd = st.period / Math.max(0.6, r.power); r.energy -= st.energy;
          }
        } else if (w.kind === 'crusher') {
          if (w.grab) {
            var g = w.grab; g.t += dt;
            w.anim = Math.min(1, w.anim + dt * 6);
            if (r.flipped || e.falling || g.t > st.hold || (r.who === 'player' && !playerAI && !holding && g.t > 0.4)) { releaseGrab(r, w); continue; }
            damage(e, r, st.dps * dt * r.power, g.side, { pierce: st.pierce, cut: true, src: 'crush' });
            g.hitT -= dt; if (g.hitT <= 0) { g.hitT = 0.5; r.s.hits++; r.s.ctrl += 0.6; sfx('crush', 0.75, e.x); spark(e.x, e.y, 4, rand(0, PI2)); }
          } else {
            w.anim = Math.max(0, w.anim - dt * 3);
            if (holding && w.cd <= 0 && r.energy >= st.energy * 0.5) {
              var hc = (e.falling || e.grabbedBy) ? null : zoneHit(r, w, e);
              if (hc) {
                var lp = toLocal(r, e.x, e.y);
                w.grab = { e: e, t: 0, rx: lp.x, ry: lp.y, ra: angDiff(r.a, e.a), side: sideOf(e, hc.x, hc.y), hitT: 0.5 };
                e.grabbedBy = r; r.energy -= st.energy; w.anim = 0.5;
                sfx('crush', 0.9, e.x); sfx('crowd_ooh', 0.5, e.x); r.s.ctrl += 1.5;
              } else if (r.who === 'player' && w.anim <= 0.01 && w.cd <= 0) { w.anim = 1; w.cd = 0.6; sfx('clang', 0.3, r.x); }
            }
          }
        }
      }
      r.energy = clamp(r.energy + r.regen * dt, 0, r.maxEnergy);
    }

    // ================= sürüş =================
    function gripAt(r) {
      var g = r.motion.grip * arena.grip;
      for (var i = 0; i < hazards.length; i++) { var h = hazards[i]; if (h.type === 'oil' && hyp(r.x - h.x, r.y - h.y) < h.r) g *= 0.55; }
      var mag = r.extras.miknatis && !r.extras.miknatis.destroyed;
      if (r.lift > 0) g *= mag ? 0.6 : 0.3;
      if (r.slide > 0) g *= 0.25;
      if (r.driveBroken) g *= 0.6;
      return g;
    }
    function drive(r, dt) {
      // güvenlik ağı: sayısal hata olursa son geçerli konuma dön
      if (!(isFinite(r.vx) && isFinite(r.vy) && isFinite(r.w))) { r.vx = r.vy = r.w = 0; }
      if (!(isFinite(r.x) && isFinite(r.y) && isFinite(r.a))) { r.x = r.gx || AW / 2; r.y = r.gy || AH / 2; r.a = r.ga || 0; }
      else { r.gx = r.x; r.gy = r.y; r.ga = r.a; }
      var inp = r.inp, m = r.motion, g = gripAt(r);
      var canDrive = !r.flipped && !r.falling && r.air <= 0 && !r.grabbedBy && r.righting <= 0 && !(r.stun > 0) && phase === 'fight' && !over;
      var c = Math.cos(r.a), s = Math.sin(r.a);
      var fx = s, fy = -c, rx = c, ry = s;
      var vf = r.vx * fx + r.vy * fy, vr = r.vx * rx + r.vy * ry;
      if (r.air > 0) { /* havada: sürtünme yok */ }
      else if (canDrive) {
        var turbo = r.turboT > 0;
        var maxS = m.speed * (r.driveBroken ? 0.25 : 1) * (r.carrying ? 0.6 : 1) * (turbo ? r.extras.turbo.p.stats.turbo : 1);
        var accl = m.accel * g * (turbo ? 1.5 : 1) * (r.driveBroken ? 0.4 : 1);
        var tf = inp.thr * maxS, dv = tf - vf, lim = accl * dt * (inp.thr === 0 ? 0.9 : 1);
        vf += clamp(dv, -lim, lim);
        var tr = inp.strafe * maxS * m.strafe, kl = (m.strafe > 0 ? 5 : 12) * g;
        vr += (tr - vr) * (1 - Math.exp(-kl * dt));
        var tw = inp.turn * m.turn * (r.driveBroken ? 0.4 : 1);
        r.w += (tw - r.w) * (1 - Math.exp(-10 * Math.min(1.3, g) * dt));
      } else {
        var k = r.grabbedBy ? 0 : 2.2 * g + 0.4;
        vf *= Math.exp(-k * dt); vr *= Math.exp(-k * 1.5 * dt); r.w *= Math.exp(-(3 * g + 0.5) * dt);
      }
      r.vx = fx * vf + rx * vr; r.vy = fy * vf + ry * vr;
      var sp = hyp(r.vx, r.vy);
      if (sp > 900) { r.vx *= 900 / sp; r.vy *= 900 / sp; }
      r.w = clamp(r.w, -25, 25);
      r.x += r.vx * dt; r.y += r.vy * dt; r.a += r.w * dt;
      if (r.a > PI) r.a -= PI2; else if (r.a < -PI) r.a += PI2;
      r.roll += vf * dt * 0.35;
    }

    // ================= çarpışma =================
    function robotCollision() {
      if (P.falling || O.falling) return;
      if (P.grabbedBy === O || O.grabbedBy === P) return;
      var A = P, B = O, SA = shapeOf(A), SB = shapeOf(B);
      if (hyp(A.x - B.x, A.y - B.y) > A.boundR + B.boundR + 4) return;
      var c = collide(SA, SB);
      if (!c) return;
      var nx = c.nx, ny = c.ny;
      var iA = 1 / A.mass, iB = 1 / B.mass, iIA = 1 / A.inertia, iIB = 1 / B.inertia;
      var corr = Math.max(c.pen - 0.3, 0) * 0.85 / (iA + iB);
      A.x -= nx * corr * iA; A.y -= ny * corr * iA; B.x += nx * corr * iB; B.y += ny * corr * iB;
      var rAx = c.px - A.x, rAy = c.py - A.y, rBx = c.px - B.x, rBy = c.py - B.y;
      var vax = A.vx - A.w * rAy, vay = A.vy + A.w * rAx, vbx = B.vx - B.w * rBy, vby = B.vy + B.w * rBx;
      var rvx = vbx - vax, rvy = vby - vay, vn = rvx * nx + rvy * ny;
      A.lastContact = B.lastContact = simT;
      if (vn >= 0) { pushCredit(A, B, nx, ny, 0); return; }
      var raA = rAx * ny - rAy * nx, raB = rBx * ny - rBy * nx;
      var den = iA + iB + raA * raA * iIA + raB * raB * iIB;
      var j = -(1.25) * vn / den;
      A.vx -= nx * j * iA; A.vy -= ny * j * iA; A.w -= raA * j * iIA;
      B.vx += nx * j * iB; B.vy += ny * j * iB; B.w += raB * j * iIB;
      // sürtünme
      var tx = rvx - nx * vn, ty = rvy - ny * vn, tl = hyp(tx, ty);
      if (tl > 1e-3) {
        tx /= tl; ty /= tl;
        var rtA = rAx * ty - rAy * tx, rtB = rBx * ty - rBy * tx;
        var dt2 = iA + iB + rtA * rtA * iIA + rtB * rtB * iIB;
        var jt = clamp(-(rvx * tx + rvy * ty) / dt2, -0.3 * j, 0.3 * j);
        A.vx -= tx * jt * iA; A.vy -= ty * jt * iA; A.w -= rtA * jt * iIA;
        B.vx += tx * jt * iB; B.vy += ty * jt * iB; B.w += rtB * jt * iIB;
      }
      var closing = -vn;
      var sideA = sideOf(A, c.px, c.py), sideB = sideOf(B, c.px, c.py);
      passiveContact(A, B, sideA, sideB, closing, c, nx, ny);
      passiveContact(B, A, sideB, sideA, closing, c, -nx, -ny);
      // genel çarpma hasarı
      if (closing > 110) {
        var raw = (closing - 110) * 0.055;
        var vA = A.vx * nx + A.vy * ny, vB = -(B.vx * nx + B.vy * ny);
        var att = vA > vB ? A : B, vic = att === A ? B : A;
        damage(vic, att, raw * 2 * att.mass / (A.mass + B.mass), att === A ? sideB : sideA, { src: 'ram' });
        damage(att, null, raw * 0.5 * vic.mass / (A.mass + B.mass), att === A ? sideA : sideB, { src: 'ram' });
        sfx(closing > 220 ? 'hit_heavy' : 'hit_light', clamp(closing / 300, 0.25, 1), c.px);
        if (closing > 200) { addShake(closing / 70); spark(c.px, c.py, 6, Math.atan2(ny, nx)); }
      }
      pushCredit(A, B, nx, ny, closing);
    }
    function pushCredit(A, B, nx, ny, closing) {
      // itişte kim üstün (jüri kontrol puanı)
      var vA = A.vx * nx + A.vy * ny, vB = B.vx * nx + B.vy * ny;
      if (vA > 15 && A.inp.thr !== 0) A.s.ctrl += STEP * 0.6;
      if (vB < -15 && B.inp.thr !== 0) B.s.ctrl += STEP * 0.6;
    }
    function passiveContact(me, en, side, enSide, closing, c, nx, ny) {
      for (var i = 0; i < me.weapons.length; i++) {
        var w = me.weapons[i];
        if (w.inst.destroyed || me.flipped || w.side !== side) continue;
        if (w.kind === 'spike' && closing > w.st.minSpeed && w.hitCd <= 0) {
          var raw = w.st.dmg * closing * me.power;
          var dealtS = damage(en, me, raw, enSide, { pierce: w.st.pierce, src: 'spike' });
          w.hitCd = 0.45; me.s.hits++; me.s.ctrl += 0.4;
          sfx('hit_heavy', clamp(raw / 50, 0.35, 1), c.px); spark(c.px, c.py, 10, Math.atan2(ny, nx)); addShake(raw / 8); popup(c.px, c.py, dealtS);
        } else if (w.kind === 'wedge') wedgeLift(me, en, closing, c, enSide);
      }
      if (me.ch.builtinWedge && side === 'front' && !me.flipped) wedgeLift(me, en, closing, c, enSide);
    }
    function wedgeLift(me, en, closing, c, enSide) {
      // karşı tarafta da kama varsa daha alçak olan kazanır (rastgele)
      var enW = (en.ch.builtinWedge && enSide === 'front') || en.weapons.some(function (w) { return w.kind === 'wedge' && w.side === enSide && !w.inst.destroyed; });
      if (enW && Math.random() < 0.5) return;
      if (en.lift <= 0.05 && closing > 30) { me.s.ctrl += 0.5; sfx('clang', 0.35, c.px); }
      en.lift = Math.max(en.lift, 0.8);
      if (closing > 140) damage(en, me, closing * 0.04, enSide, { src: 'wedge' });
    }
    function walls(r) {
      if (r.falling) return;
      var S = shapeOf(r), pts;
      var hits = [];
      if (S.round) {
        if (S.cx - S.r < 0) hits.push([1, 0, S.r - S.cx, S.cx - S.r, S.cy]);
        if (S.cx + S.r > AW) hits.push([-1, 0, S.cx + S.r - AW, S.cx + S.r, S.cy]);
        if (S.cy - S.r < 0) hits.push([0, 1, S.r - S.cy, S.cx, S.cy - S.r]);
        if (S.cy + S.r > AH) hits.push([0, -1, S.cy + S.r - AH, S.cx, S.cy + S.r]);
      } else {
        pts = boxVerts(S);
        var wl = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (var k = 0; k < 4; k++) {
          var best = null, bd = 0;
          for (var i = 0; i < 4; i++) {
            var p = pts[i], d = k === 0 ? -p.x : k === 1 ? p.x - AW : k === 2 ? -p.y : p.y - AH;
            if (d > bd) { bd = d; best = p; }
          }
          if (best) hits.push([wl[k][0], wl[k][1], bd, best.x, best.y]);
        }
      }
      for (var h = 0; h < hits.length; h++) {
        var nx = hits[h][0], ny = hits[h][1], pen = hits[h][2], px = hits[h][3], py = hits[h][4];
        r.x += nx * pen; r.y += ny * pen;
        var rx = px - r.x, ry = py - r.y;
        var vx = r.vx - r.w * ry, vy = r.vy + r.w * rx, vn = vx * nx + vy * ny;
        if (vn >= 0) continue;
        var ra = rx * ny - ry * nx, den = 1 / r.mass + ra * ra / r.inertia;
        var j = -(1.35) * vn / den;
        r.vx += nx * j / r.mass; r.vy += ny * j / r.mass; r.w += ra * j / r.inertia;
        var imp = -vn;
        if (imp > 70) {
          var side = sideOf(r, px, py);
          var pusher = simT - r.lastContact < 1.2 ? r.enemy : null;
          if (arena.wallSpikes && !(r.wallCd > simT)) {
            r.wallCd = simT + 0.5;
            var raw = 5 + (imp - 70) * 0.1;
            damage(r, pusher, raw, side, { src: 'wall' });
            spark(px, py, 6, Math.atan2(ny, nx));
            sfx('clang', clamp(imp / 260, 0.3, 1), px);
            if (pusher) pusher.s.ctrl += 0.6;
          }
          sfx('wall_hit', clamp(imp / 300, 0.25, 1), px);
          if (imp > 220) addShake(imp / 90);
        }
      }
      r.x = clamp(r.x, 5, AW - 5); r.y = clamp(r.y, 5, AH - 5);
    }

    // ================= tehlikeler =================
    function updateHazards(dt) {
      for (var i = 0; i < hazards.length; i++) {
        var h = hazards[i];
        if (h.type === 'hammer') {
          h.t -= dt;
          if (h.state === 'idle') {
            h.anim = Math.max(0, h.anim - dt * 2);
            if (h.t <= 0 && phase === 'fight') {
              for (var k = 0; k < 2; k++) { var r = robots[k]; if (!r.falling && hyp(r.x - h.x, r.y - h.y) < h.r) { h.state = 'warn'; h.t = 0.5; break; } }
            }
          } else if (h.state === 'warn') {
            if (h.t <= 0) { h.state = 'smash'; h.t = 0.12; }
          } else if (h.state === 'smash') {
            h.anim = Math.min(1, h.anim + dt / 0.12);
            if (h.t <= 0) {
              sfx('hazard_hammer', 1, h.x); addShake(8); burst(h.x, h.y, 4, 'smoke'); spark(h.x, h.y, 10, rand(0, PI2));
              decals.push({ x: h.x + rand(-20, 20), y: h.y + rand(-20, 20), r: rand(10, 18), a: 0.5 });
              for (var k2 = 0; k2 < 2; k2++) {
                var rr = robots[k2];
                if (rr.falling || hyp(rr.x - h.x, rr.y - h.y) > h.r + rr.boundR * 0.5) continue;
                var att = simT - rr.lastContact < 1.5 ? rr.enemy : null;
                damage(rr, att, 30, 'front', { top: true, partHit: 0.4, hazard: 'hammer', src: 'hz_hammer' });
                rr.vx *= 0.3; rr.vy *= 0.3; rr.slide = 0.2;
                if (att) att.s.ctrl += 1.5;
                sfx('crowd_ooh', 0.7, h.x);
              }
              h.state = 'idle'; h.t = 2.6;
            }
          }
        } else if (h.type === 'floorsaw') {
          var cyc = (fightT + (h.phase || 0)) % 6;
          var target = phase === 'fight' && cyc > 3.6 ? 1 : 0;
          h.up += clamp(target - h.up, -dt * 4, dt * 4);
          h.ang = (h.ang || 0) + dt * 30 * h.up;
          if (h.up > 0.6) {
            for (var k3 = 0; k3 < 2; k3++) {
              var r3 = robots[k3];
              if (r3.falling || r3.air > 0) continue;
              var q = closestOn(shapeOf(r3), h.x, h.y);
              if (q.d > h.r * 0.6) continue;
              var att3 = simT - r3.lastContact < 1.5 ? r3.enemy : null;
              damage(r3, att3, 26 * dt, sideOf(r3, h.x, h.y), { cut: true, hazard: 'saw', src: 'hz_saw' });
              if (att3) att3.s.ctrl += dt * 0.8;
              r3.vx += rand(-1, 1) * 20; r3.vy += rand(-1, 1) * 20;
              if (Math.random() < 0.6) spark(q.x, q.y, 2, rand(0, PI2));
              sfx('hazard_saw', 0.6, h.x);
            }
          }
        }
      }
      if (pit && !over) {
        for (var k4 = 0; k4 < 2; k4++) {
          var r4 = robots[k4];
          if (r4.falling || r4.air > 0) continue;
          if (hyp(r4.x - pit.x, r4.y - pit.y) < pit.r - 4) {
            r4.falling = 0.0001; r4.vx *= 0.3; r4.vy *= 0.3;
            if (r4.grabbedBy) r4.grabbedBy.weapons.forEach(function (w) { if (w.grab) releaseGrab(r4.grabbedBy, w); });
            sfx('pit_fall', 1, pit.x); sfx('crowd_cheer', 0.9, pit.x);
            if (simT - r4.lastContact < 2) r4.enemy.s.ctrl += 3;
            endMatch(r4 === P ? 'lose' : 'win', 'pit');
          }
        }
      }
    }

    // ================= parçacıklar =================
    function spark(x, y, n, dir) {
      n = Math.min(n, Q.level === 0 ? 4 : 14);
      for (var i = 0; i < n; i++) {
        if (particles.length >= Q.maxP) return;
        var a = dir + rand(-0.9, 0.9), s = rand(120, 420);
        particles.push({ t: 'spark', x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.15, 0.4), max: 0.4 });
      }
    }
    function burst(x, y, n, type) {
      for (var i = 0; i < n; i++) {
        if (particles.length >= Q.maxP) return;
        var a = rand(0, PI2), s = type === 'spark' ? rand(80, 360) : rand(10, 50);
        particles.push({ t: type, x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: type === 'smoke' ? rand(0.8, 1.6) : rand(0.2, 0.5), max: type === 'smoke' ? 1.6 : 0.5, r: rand(5, 10) });
      }
    }
    function popup(x, y, v) { if (v >= 4 && popups.length < 12) popups.push({ x: x, y: y, v: Math.round(v), life: 0.8 }); }
    function updateParticles(dt) {
      for (var i = particles.length - 1; i >= 0; i--) {
        var p = particles[i]; p.life -= dt;
        if (p.life <= 0) { particles[i] = particles[particles.length - 1]; particles.pop(); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.t === 'smoke') { p.vx *= 0.97; p.vy = p.vy * 0.97 - 8 * dt; p.r += 12 * dt; }
        else if (p.t === 'fire') { p.vy -= 30 * dt; }
        else { p.vx *= 0.92; p.vy *= 0.92; }
      }
      for (var j = debris.length - 1; j >= 0; j--) {
        var d = debris[j]; d.life -= dt;
        if (d.life <= 0) { debris.splice(j, 1); continue; }
        d.x += d.vx * dt; d.y += d.vy * dt; d.a += d.w * dt; d.vx *= 0.96; d.vy *= 0.96; d.w *= 0.97;
        d.z = Math.max(0, d.z - dt * 2.2);
        if (d.x < 0 || d.x > AW) d.vx *= -0.5; if (d.y < 0 || d.y > AH) d.vy *= -0.5;
        d.x = clamp(d.x, 0, AW); d.y = clamp(d.y, 0, AH);
      }
      for (var k = popups.length - 1; k >= 0; k--) { popups[k].life -= dt; popups[k].y -= 30 * dt; if (popups[k].life <= 0) popups.splice(k, 1); }
      if (decals.length > 40) decals.splice(0, decals.length - 40);
    }

    // ================= maç akışı =================
    function endMatch(result, method) {
      if (over) return;
      over = true;
      var judges = null;
      if (method === 'judges') { judges = judge(); var pw = 0; judges.forEach(function (j) { if (j.total[0] > j.total[1]) pw++; }); result = pw >= 2 ? 'win' : 'lose'; }
      endInfo = { result: result, method: method, judges: judges };
      if (method === 'ko' || method === 'pit') {
        slowmo = 1.4; endT = 1.9;
        var loser = result === 'win' ? O : P;
        if (method === 'ko') { sfx('explode', 1, loser.x); burst(loser.x, loser.y, 30, 'spark'); burst(loser.x, loser.y, 12, 'smoke'); addShake(12); }
        flashText = { text: method === 'ko' ? 'NAKAVT!' : 'ÇUKURA DÜŞTÜ!', t: 0 };
      } else if (method === 'countout') { endT = 1.2; flashText = { text: 'SAYIM!', t: 0 }; sfx('buzzer', 0.9); }
      else { endT = 1.0; flashText = { text: 'SÜRE DOLDU', t: 0 }; sfx('buzzer', 1); }
      sfx('crowd_cheer', 1);
      robots.forEach(function (r) { r.inp.thr = r.inp.turn = r.inp.strafe = 0; r.inp.weapon = false; });
    }
    function finish() {
      if (finished) return;
      finished = true;
      stopLoops();
      sfx(endInfo.result === 'win' ? 'win' : 'lose', 0.9);
      emit('matchEnd', {
        result: endInfo.result, method: endInfo.method, judges: endInfo.judges,
        stats: { damageDealt: Math.round(P.s.dmg), damageTaken: Math.round(P.s.taken), hits: P.s.hits, partsDestroyed: P.s.partsDestroyed,
          partsLost: P.s.partsLost, duration: Math.round(fightT * 10) / 10, maxCombo: P.s.maxCombo }
      });
    }
    var finished = false;
    function judge() {
      function split(max, a, b, noise) {
        var share = (a + 0.5) / (a + b + 1);
        var p = Math.round(clamp(share + noise, 0, 1) * max);
        return [p, max - p];
      }
      var out = [];
      var hpShareP = P.hp / P.maxHp, hpShareO = O.hp / O.maxHp;
      for (var i = 0; i < 3; i++) {
        var dm = split(5, P.s.dmg + hpShareP * 20, O.s.dmg + hpShareO * 20, rand(-0.07, 0.07));
        var ag = split(3, P.s.aggr, O.s.aggr, rand(-0.1, 0.1));
        var cpP = Math.max(0, P.s.ctrl - P.flipTotal * 0.3), cpO = Math.max(0, O.s.ctrl - O.flipTotal * 0.3);
        var co = split(3, cpP, cpO, rand(-0.1, 0.1));
        out.push({ damage: dm, aggression: ag, control: co, total: [dm[0] + ag[0] + co[0], dm[1] + ag[1] + co[1]] });
      }
      return out;
    }

    function updateRobotState(r, dt) {
      if (r.falling) { r.falling += dt; return; }
      r.lift = Math.max(0, r.lift - dt); r.slide = Math.max(0, r.slide - dt); r.stun = Math.max(0, (r.stun || 0) - dt); r.hitFlash = Math.max(0, r.hitFlash - dt);
      if (r.air > 0) {
        r.air -= dt;
        if (r.air <= 0) {
          r.air = 0;
          if (r.pendingFlip != null) { flipRobot(r, r.pendingFlip); r.pendingFlip = null; }
          sfx('clang', clamp(r.airDur * 1.4, 0.3, 0.9), r.x); burst(r.x, r.y, 3, 'smoke');
          if (r.flipLaunch) damage(r, null, 14, 'rear', { src: 'land' });
          r.airDur = 0;
          r.flipLaunch = false;
        }
      }
      if (r.flipAnim != null) { r.flipAnim += dt / 0.45; if (r.flipAnim >= 1) r.flipAnim = null; }
      r.srCd -= dt;
      var righter = r.extras.dogrultucu && !r.extras.dogrultucu.destroyed;
      if (r.righting > 0) {
        r.righting += dt;
        if (r.righting > 0.7) { r.righting = 0; flipRobot(r, false); r.srCd = r.extras.dogrultucu.p.stats.cooldown; sfx('self_right', 0.8, r.x); }
      } else if (r.flipped && righter && r.inp.selfRight && r.srCd <= 0 && r.air <= 0 && phase === 'fight') {
        r.righting = 0.0001; r.energy = Math.max(0, r.energy - 10);
      }
      if (r.flipped) { r.flipT += dt; r.flipTotal += dt; } else r.flipT = 0;
      // turbo
      var tb = r.extras.turbo && !r.extras.turbo.destroyed ? r.extras.turbo.p.stats : null;
      if (tb) {
        if (r.turboT > 0) { r.turboT -= dt; if (Math.random() < 0.5) particles.length < Q.maxP && particles.push({ t: 'fire', x: toWorld(r, rand(-6, 6), r.hh + 4).x, y: toWorld(r, 0, r.hh + 4).y, vx: rand(-20, 20), vy: rand(-20, 20), life: 0.25, max: 0.25, r: 4 }); }
        else r.turboCharge = Math.min(1, r.turboCharge + dt / tb.recharge);
        if (r.inp.turbo && r.turboCharge >= 1 && r.turboT <= 0 && !r.flipped && phase === 'fight' && r.energy > 10) {
          r.turboT = tb.duration; r.turboCharge = 0; r.energy -= 10; sfx('turbo', 0.8, r.x);
          if (r === P) sfx('motor_rev', 0.6, r.x);
        }
      }
      // hareketsizlik
      var sp = hyp(r.vx, r.vy);
      if (r.driveBroken && sp < 10 && !r.grabbedBy) r.immT += dt; else r.immT = Math.max(0, r.immT - dt * 2);
      // duman
      var hpf = r.hp / r.maxHp;
      if (hpf < 0.4 && phase === 'fight') {
        r.smokeT -= dt;
        if (r.smokeT <= 0) {
          r.smokeT = hpf < 0.15 ? 0.06 : 0.16;
          if (particles.length < Q.maxP) particles.push({ t: 'smoke', x: r.x + rand(-8, 8), y: r.y + rand(-8, 8), vx: rand(-10, 10), vy: rand(-25, -5), life: 1.4, max: 1.4, r: rand(4, 8) });
          if (hpf < 0.15 && particles.length < Q.maxP) particles.push({ t: 'fire', x: r.x + rand(-6, 6), y: r.y + rand(-6, 6), vx: rand(-8, 8), vy: rand(-30, -10), life: 0.35, max: 0.35, r: 4 });
        }
      }
      // jüri: saldırganlık
      var e = r.enemy, dx = e.x - r.x, dy = e.y - r.y, d = hyp(dx, dy) || 1;
      var toward = (r.vx * dx + r.vy * dy) / d;
      if (toward > 35 && d < 420) r.s.aggr += dt;
      if (d < 120 && r.inp.weapon) r.s.aggr += dt * 0.5;
    }

    function grabConstraint() {
      for (var k = 0; k < 2; k++) {
        var r = robots[k]; r.carrying = false;
        for (var i = 0; i < r.weapons.length; i++) {
          var g = r.weapons[i].grab; if (!g) continue;
          r.carrying = true;
          var e = g.e, tp = toWorld(r, g.rx, g.ry);
          e.x += (tp.x - e.x) * 0.5; e.y += (tp.y - e.y) * 0.5;
          e.a = r.a + g.ra; e.vx = r.vx; e.vy = r.vy; e.w = r.w;
        }
      }
    }

    function step(dt) {
      simT += dt;
      if (phase === 'ready') return;
      if (phase === 'countdown') {
        countT -= dt;
        var n = Math.ceil(countT);
        if (n < lastBeep && n >= 1) { lastBeep = n; sfx('countdown_beep', 0.8); }
        if (countT <= 0) { phase = 'fight'; sfx('fight_horn', 1); sfx('motor_rev', 0.7); sfx('crowd_cheer', 0.7); if (!flashText) flashText = { text: 'SAVAŞ!', t: 0 }; }
      }
      if (phase === 'fight' && !over) fightT += dt;
      // girdiler
      if (!over) {
        readPlayerInput();
        if (ai.player) ai.player.update(dt);
        ai.opponent.update(dt);
      }
      if (phase === 'fight' && !over) { updateWeapons(P, dt); updateWeapons(O, dt); }
      else robots.forEach(function (r) { r.weapons.forEach(function (w) { w.rpm = Math.max(0, w.rpm - dt * 0.4); w.ang += dt * w.rpm * 40; w.anim = Math.max(0, w.anim - dt * 2); }); });
      drive(P, dt); drive(O, dt);
      grabConstraint();
      robotCollision();
      walls(P); walls(O);
      updateHazards(dt);
      updateRobotState(P, dt); updateRobotState(O, dt);
      if (!over && phase === 'fight') {
        // sayım (ters/hareketsiz)
        for (var k = 0; k < 2; k++) {
          var r = robots[k];
          if (r.flipT >= FLIP_COUNT || r.immT >= FLIP_COUNT) { endMatch(r === P ? 'lose' : 'win', 'countout'); break; }
        }
        if (!over && fightT >= duration) endMatch(null, 'judges');
      }
      updateParticles(dt);
      if (over && !finished) { endT -= dt / Math.max(0.3, timeScale); if (endT <= 0) finish(); }
    }

    // ================= girdi =================
    function readPlayerInput() {
      if (playerAI) return;
      var inp = P.inp;
      var kUp = keys.KeyW || keys.ArrowUp, kDn = keys.KeyS || keys.ArrowDown, kL = keys.KeyA || keys.ArrowLeft, kR = keys.KeyD || keys.ArrowRight;
      var anyKey = kUp || kDn || kL || kR;
      inp.strafe = 0;
      if (anyKey) {
        inp.thr = (kUp ? 1 : 0) - (kDn ? 1 : 0);
        inp.turn = (kR ? 1 : 0) - (kL ? 1 : 0);
      } else if (vin.active) {
        var mx = vin.moveX, my = vin.moveY, mag = Math.min(1, hyp(mx, my));
        if (mag < 0.18) { inp.thr = 0; inp.turn = 0; }
        else {
          var desired = Math.atan2(my, mx), fwd = P.a - PI / 2, err = angDiff(fwd, desired);
          if (P.motion.strafe > 0) {
            var c = Math.cos(P.a), s = Math.sin(P.a), ux = mx / mag, uy = my / mag;
            inp.thr = (ux * s - uy * c) * mag; inp.strafe = (ux * c + uy * s) * mag;
            inp.turn = clamp(err * 1.5, -1, 1) * 0.7;
          } else {
            inp.turn = clamp(err * 3, -1, 1);
            inp.thr = mag * clamp(Math.cos(err) * 1.4 - 0.4, 0, 1);
          }
        }
      } else { inp.thr = 0; inp.turn = 0; }
      inp.weapon = !!(keys.Space || mouseDown || vin.weapon || vinWeaponLatch > simT);
      inp.turbo = !!(keys.ShiftLeft || keys.ShiftRight || vin.turbo);
      inp.selfRight = !!(keys.KeyE || vin.selfRight);
    }

    // ================= yapay zekâ =================
    function makeAI(me, level) {
      var p = AIP[level];
      var st = { think: 0, mode: 'approach', tx: me.x, ty: me.y, noise: 0, stuck: 0, rev: 0, revTurn: 1, srWait: 0, flankSide: Math.random() < 0.5 ? -1 : 1, fireWait: 0, holdRoll: 1, pushing: false, contactT: 0, backoff: 0, orbitT: 0 };
      function hazardRepulse(x, y) {
        var rx = 0, ry = 0;
        for (var i = 0; i < hazards.length; i++) {
          var h = hazards[i], R;
          if (h.type === 'pit') R = h.r + 150; else if (h.type === 'floorsaw') R = h.up > 0.2 || ((fightT + (h.phase || 0)) % 6) > 3.0 ? h.r + 55 : 0; else if (h.type === 'hammer') R = h.r + 25; else continue;
          if (!R) continue;
          var dx = x - h.x, dy = y - h.y, d = hyp(dx, dy) || 1;
          if (d < R) { var f = (1 - d / R) * (h.type === 'pit' ? 3 : 1.4); rx += dx / d * f; ry += dy / d * f; }
        }
        var m = 70;
        if (x < m) rx += (1 - x / m) * 0.8; if (x > AW - m) rx -= (1 - (AW - x) / m) * 0.8;
        if (y < m) ry += (1 - y / m) * 0.8; if (y > AH - m) ry -= (1 - (AH - y) / m) * 0.8;
        return { x: rx * p.aware, y: ry * p.aware };
      }
      function nearestHazard(x, y) {
        var best = null, bd = 1e9;
        for (var i = 0; i < hazards.length; i++) {
          var h = hazards[i]; if (h.type !== 'pit' && h.type !== 'hammer') continue;
          var d = hyp(x - h.x, y - h.y) - h.r; if (d < bd) { bd = d; best = h; }
        }
        // dikenli duvar
        if (arena.wallSpikes) {
          var wd = [x, AW - x, y, AH - y], wi = 0;
          for (var k = 1; k < 4; k++) if (wd[k] < wd[wi]) wi = k;
          if (wd[wi] < bd) { bd = wd[wi]; best = { x: wi === 0 ? -60 : wi === 1 ? AW + 60 : x, y: wi === 2 ? -60 : wi === 3 ? AH + 60 : y, r: 60, wall: true }; }
        }
        return best ? { h: best, d: bd } : null;
      }
      return {
        update: function (dt) {
          var inp = me.inp, e = me.enemy;
          if (phase !== 'fight' || me.falling) { inp.thr = inp.turn = inp.strafe = 0; inp.weapon = false; return; }
          // ters dönünce doğrul
          if (me.flipped) {
            st.srWait += dt; inp.thr = inp.turn = 0; inp.weapon = false;
            inp.selfRight = st.srWait > p.sr;
            return;
          }
          st.srWait = 0; inp.selfRight = false;
          var w = me.primary;
          var dx = e.x - me.x, dy = e.y - me.y, dist = hyp(dx, dy) || 1;
          st.think -= dt;
          if (st.think <= 0) {
            st.think = p.react * rand(0.7, 1.3);
            st.noise = rand(-1, 1) * p.noise;
            st.holdRoll = Math.random();
            // hedef nokta ve mod
            var lead = clamp(dist / 400, 0, 0.5);
            var ex = e.x + e.vx * lead, ey = e.y + e.vy * lead;
            st.mode = 'approach'; st.tx = ex; st.ty = ey;
            var cont = w && (w.kind === 'spinner' || w.kind === 'drum');
            // devir almak için geri çekil
            if (cont && w.rpm < 0.45 && dist < 170 && Math.random() < p.retreat && !w.inst.destroyed) {
              st.mode = 'retreat'; st.tx = me.x - dx / dist * 150; st.ty = me.y - dy / dist * 150;
            } else {
              // rakibin önünden kaçıp yandan gir
              var ew = e.primary, ef = e.a - PI / 2 + (ew ? SIDE_OFF[ew.side] || 0 : 0);
              var toMe = Math.atan2(me.y - e.y, me.x - e.x);
              var dangerous = ew && !ew.inst.destroyed && !ew.ring && ew.kind !== 'wedge';
              if (dangerous && Math.abs(angDiff(ef, toMe)) < 0.85 && dist < 280 && dist > 70 && Math.random() < p.flank) {
                var pa = ef + st.flankSide * 1.9;
                st.mode = 'flank'; st.tx = e.x + Math.cos(pa) * 95; st.ty = e.y + Math.sin(pa) * 95;
              } else if (Math.random() < p.push) {
                var nh = nearestHazard(e.x, e.y);
                if (nh && nh.d < 170 && !(pit && nh.h === pit && hyp(me.x - pit.x, me.y - pit.y) < pit.r + 60)) {
                  var hx = e.x - nh.h.x, hy = e.y - nh.h.y, hl = hyp(hx, hy) || 1;
                  var bx = e.x + hx / hl * 70, by = e.y + hy / hl * 70;
                  var behind = ((me.x - e.x) * hx + (me.y - e.y) * hy) / (hl * dist);
                  if (behind < 0.6) { st.mode = 'setup'; st.tx = bx; st.ty = by; }
                  else { st.mode = 'push'; st.tx = e.x; st.ty = e.y; }
                }
              }
            }
            if (Math.random() < 0.02) st.flankSide = -st.flankSide;
          }
          // hareket yönü
          var tx = st.tx - me.x, ty = st.ty - me.y, tl = hyp(tx, ty) || 1;
          var rep = hazardRepulse(me.x, me.y);
          var mvx = tx / tl + rep.x * 1.5, mvy = ty / tl + rep.y * 1.5;
          var moveAng = Math.atan2(mvy, mvx) + st.noise;
          var engage = (st.mode === 'approach' || st.mode === 'push') && dist < 150 + me.boundR;
          var fwd = me.a - PI / 2, off = 0, reverse = false;
          if (w && !w.ring) off = SIDE_OFF[w.side] || 0;
          var desired = moveAng, thrSign = 1;
          if (engage && w && !w.ring) {
            desired = Math.atan2(dy, dx) + st.noise * 0.5 - off;
            if (w.side === 'rear') { thrSign = -1; }
            else if (w.side === 'left' || w.side === 'right') thrSign = 0.35;
          } else if (st.mode === 'retreat') {
            // geri geri kaç (silah rakibe dönük kalsın)
            desired = Math.atan2(dy, dx) - off; thrSign = -1;
          }
          var err = angDiff(fwd, desired);
          var spd = p.speed;
          inp.turn = clamp(err * p.gain * (engage ? 0.7 : 0.35), -1, 1);
          var align = Math.cos(err);
          if (st.mode === 'retreat') inp.thr = -spd * clamp(align, 0.2, 1);
          else if (engage && thrSign !== 1) inp.thr = thrSign * spd * clamp(align * 1.3 - 0.3, 0, 1);
          else if (engage) inp.thr = spd * clamp((align - 0.8) / 0.17, -0.25, 1);
          else inp.thr = spd * clamp(align * 1.5 - 0.5, -0.3, 1);
          inp.strafe = 0;
          if (me.motion.strafe > 0) { // omni: hedefe yan kayarak
            var c = Math.cos(me.a), s = Math.sin(me.a), ux = Math.cos(moveAng), uy = Math.sin(moveAng);
            if (!engage) { inp.thr = (ux * s - uy * c) * spd; inp.strafe = (ux * c + uy * s) * spd; }
            else inp.strafe = clamp((ux * c + uy * s), -1, 1) * spd * 0.5;
          }
          // kıskaçla yakaladıysa: rakibi en yakın tehlikeye (çukur / dikenli duvar / çekiç) taşı
          var carrying = false;
          for (var gi = 0; gi < me.weapons.length; gi++) if (me.weapons[gi].grab) carrying = true;
          if (carrying && level >= 2) {
            var nh2 = nearestHazard(e.x, e.y);
            if (nh2) {
              var ca = Math.atan2(nh2.h.y - me.y, nh2.h.x - me.x), ce = angDiff(fwd, ca);
              inp.turn = clamp(ce * 2.5, -1, 1); inp.thr = clamp(Math.cos(ce) * 1.4 - 0.2, 0.2, 1) * spd;
            }
          }
          // çukurdan acil kaçış (taşıdığı rakip çukura bizden önce girecekse devam)
          if (pit) {
            var pdx = me.x - pit.x, pdy = me.y - pit.y, pd = hyp(pdx, pdy);
            var carryOk = carrying && hyp(e.x - pit.x, e.y - pit.y) < pd - 20 && pd > pit.r + 12;
            if (pd < pit.r + 45 && !carryOk && Math.random() < p.aware + 0.1) {
              var away = Math.atan2(pdy, pdx), e2 = angDiff(fwd, away);
              if (Math.abs(e2) < PI / 2) { inp.thr = 1; inp.turn = clamp(e2 * 3, -1, 1); }
              else { inp.thr = -1; inp.turn = clamp(angDiff(fwd + PI, away) * 3, -1, 1); }
            }
          }
          // sıkışma
          var sp = hyp(me.vx, me.vy);
          if (Math.abs(inp.thr) > 0.4 && sp < 14 && simT - me.lastContact > 0.4) st.stuck += dt; else st.stuck = Math.max(0, st.stuck - dt);
          if (st.stuck > 0.9) { st.rev = 0.55; st.stuck = 0; st.revTurn = Math.random() < 0.5 ? -1 : 1; }
          if (st.rev > 0) { st.rev -= dt; inp.thr = -0.9 * Math.sign(inp.thr || 1); inp.turn = st.revTurn; }
          // toslayıcı: temas uzayınca geri çekil, sonra yeniden hızlanıp vur
          // teğet temasta dönüp duruyorsa (yörünge) kısa geri çekilip yeniden hizalan
          if (engage && simT - me.lastContact < 0.05 && Math.abs(err) > 0.55) st.orbitT += dt; else st.orbitT = Math.max(0, st.orbitT - dt);
          if (st.orbitT > 0.7 && Math.random() < p.retreat + 0.4) { st.backoff = 0.3 + Math.random() * 0.2; st.orbitT = 0; }
          var rammer = w && (w.kind === 'spike' || w.kind === 'wedge');
          if (rammer && simT - me.lastContact < 0.05) st.contactT += dt; else st.contactT = Math.max(0, st.contactT - dt * 0.5);
          if (rammer && st.contactT > 0.45 && Math.random() < p.retreat + 0.3) { st.backoff = 0.35 + Math.random() * 0.3; st.contactT = 0; }
          if (st.backoff > 0) { st.backoff -= dt; inp.thr = -p.speed * (w.side === 'rear' ? -1 : 1); inp.turn = clamp(inp.turn, -0.3, 0.3); }
          // silah
          var fire = false; var inZone = false;
          for (var i = 0; i < me.weapons.length; i++) {
            var ww = me.weapons[i]; if (ww.inst.destroyed) continue;
            if (ww.kind === 'spinner' || ww.kind === 'drum' || ww.kind === 'saw') { if (dist < (ww.kind === 'saw' ? 140 : 300) && st.holdRoll < p.hold + 0.1) fire = true; }
            else if (ww.kind === 'hammer' || ww.kind === 'flipper' || ww.kind === 'crusher') {
              if (zoneHit(me, ww, e)) inZone = true;
            }
          }
          if (inZone) { st.fireWait += dt; if (st.fireWait > p.fire) fire = true; } else st.fireWait = Math.max(0, st.fireWait - dt);
          inp.weapon = fire;
          // turbo
          inp.turbo = !!(me.extras.turbo && Math.abs(err) < 0.3 && dist > 90 && dist < 320 && st.mode !== 'retreat' && st.holdRoll < p.turbo);
        }
      };
    }

    // ================= çizim =================
    function resize() {
      if (destroyed) return;
      dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, Q.dpr, 2));
      var par = canvas.parentElement;
      var w = (par && par.clientWidth) || canvas.clientWidth || window.innerWidth || 800;
      var h = (par && par.clientHeight) || canvas.clientHeight || window.innerHeight || 600;
      var vv = window.visualViewport;
      if (vv && vv.width && vv.height) { w = Math.min(w, Math.round(vv.width)) || w; h = Math.min(h, Math.round(vv.height)) || h; }
      cssW = Math.max(1, Math.round(w)); cssH = Math.max(1, Math.round(h));
      var bw = Math.round(cssW * dpr), bh = Math.round(cssH * dpr);
      if (canvas.width !== bw) canvas.width = bw;
      if (canvas.height !== bh) canvas.height = bh;
      if (canvas.style) { canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px'; }
      var portrait = cssH > cssW;
      view.top = portrait ? 92 : 64; view.bottom = portrait ? 150 : 22; view.side = 12;
      view.w = Math.max(50, cssW - view.side * 2); view.h = Math.max(50, cssH - view.top - view.bottom);
      view.fit = Math.max(0.05, Math.min(view.w / (AW + WALL_T * 2), view.h / (AH + WALL_T * 2)));
      updateCamera(1);
      if (!bg) buildBg();
      if (!running || paused) { try { render(0); } catch (e) { if (window.console) console.error(e); } }
    }
    // kamera: arenayı sığdırır; robotlar yakınken hafifçe yakınlaşıp ikisini birlikte takip eder
    var view = { top: 64, bottom: 22, side: 12, w: 800, h: 600, fit: 1 };
    function updateCamera(k) {
      var mx = (P.x + O.x) / 2, my = (P.y + O.y) / 2;
      var needW = Math.max(Math.abs(P.x - O.x) + 300, 420), needH = Math.max(Math.abs(P.y - O.y) + 300, 420);
      var sT = Math.min(view.w / needW, view.h / needH);
      if (phase === 'ready' || phase === 'countdown') sT = view.fit;
      sT = clamp(sT, view.fit, Math.max(view.fit, Math.min(view.fit * 2.3, 1.7)));
      cam.s += (sT - cam.s) * k;
      var s = cam.s, hwv = view.w / (2 * s), hhv = view.h / (2 * s);
      var lim = WALL_T + 10;
      var cx = hwv * 2 >= AW + lim * 2 ? AW / 2 : clamp(mx, -lim + hwv, AW + lim - hwv);
      var cy = hhv * 2 >= AH + lim * 2 ? AH / 2 : clamp(my, -lim + hhv, AH + lim - hhv);
      if (cam.cx == null || k >= 1) { cam.cx = cx; cam.cy = cy; } else { cam.cx += (cx - cam.cx) * k; cam.cy += (cy - cam.cy) * k; }
      cam.ox = view.side + view.w / 2 - cam.cx * s; cam.oy = view.top + view.h / 2 - cam.cy * s;
    }
    // arena zemini bir kez yüksek çözünürlükte çizilir, her karede ölçeklenerek kopyalanır
    function buildBg() {
      if (!document.createElement) { bg = null; return; }
      var full = Math.max(AW, AH) + WALL_T * 2;
      bgScale = Math.min(2.4, 2400 / full);
      bg = document.createElement('canvas');
      bg.width = Math.round((AW + WALL_T * 2) * bgScale); bg.height = Math.round((AH + WALL_T * 2) * bgScale);
      var g = bg.getContext('2d');
      if (!g) { bg = null; return; }
      g.setTransform(bgScale, 0, 0, bgScale, WALL_T * bgScale, WALL_T * bgScale);
      drawArenaStatic(g);
    }
    var bgScale = 1;
    function drawArenaStatic(g) {
      // duvar
      var wg = g.createLinearGradient(-WALL_T, -WALL_T, AW + WALL_T, AH + WALL_T);
      wg.addColorStop(0, '#6b7480'); wg.addColorStop(0.5, '#3a414b'); wg.addColorStop(1, '#565f6b');
      g.fillStyle = wg; g.fillRect(-WALL_T, -WALL_T, AW + WALL_T * 2, AH + WALL_T * 2);
      // seyirci camı ışıltısı
      g.strokeStyle = 'rgba(160,200,255,0.25)'; g.lineWidth = 3; g.strokeRect(-WALL_T + 3, -WALL_T + 3, AW + WALL_T * 2 - 6, AH + WALL_T * 2 - 6);
      // uyarı şeridi
      g.save(); g.beginPath(); g.rect(-10, -10, AW + 20, AH + 20); g.rect(0, 0, AW, AH); g.clip('evenodd');
      for (var i = -AH; i < AW + AH; i += 28) { g.fillStyle = (i / 28) % 2 ? '#f1c40f' : '#1b1b1b'; g.beginPath(); g.moveTo(i, -10); g.lineTo(i + 14, -10); g.lineTo(i + 14 - (AH + 20), AH + 10); g.lineTo(i - (AH + 20), AH + 10); g.fill(); }
      g.restore();
      // zemin
      g.fillStyle = arena.floor; g.fillRect(0, 0, AW, AH);
      var seed = 7;
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      var tile = 100;
      for (var x = 0; x < AW; x += tile) for (var y = 0; y < AH; y += tile) {
        var sh = (rnd() - 0.5) * 0.08;
        g.fillStyle = sh > 0 ? 'rgba(255,255,255,' + sh + ')' : 'rgba(0,0,0,' + (-sh) + ')';
        g.fillRect(x + 1, y + 1, tile - 2, tile - 2);
        // elmas desen
        g.strokeStyle = 'rgba(255,255,255,0.035)'; g.lineWidth = 1;
        for (var k = 8; k < tile; k += 16) { g.beginPath(); g.moveTo(x + k, y + 4); g.lineTo(x + k + 5, y + 9); g.stroke(); g.beginPath(); g.moveTo(x + k, y + 54); g.lineTo(x + k + 5, y + 59); g.stroke(); }
      }
      g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 2;
      for (var gx = tile; gx < AW; gx += tile) { g.beginPath(); g.moveTo(gx, 0); g.lineTo(gx, AH); g.stroke(); }
      for (var gy = tile; gy < AH; gy += tile) { g.beginPath(); g.moveTo(0, gy); g.lineTo(AW, gy); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,0.5)';
      for (var bx = tile; bx < AW; bx += tile) for (var by = tile; by < AH; by += tile) { g.beginPath(); g.arc(bx, by, 2.4, 0, PI2); g.fill(); }
      // çizikler
      g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1;
      for (var sc = 0; sc < 60; sc++) { var sx = rnd() * AW, sy = rnd() * AH, sa = rnd() * PI2, sl = 10 + rnd() * 40; g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(sx + Math.cos(sa) * sl * 0.5 + 5, sy + Math.sin(sa) * sl * 0.5, sx + Math.cos(sa) * sl, sy + Math.sin(sa) * sl); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,0.18)';
      for (var oc = 0; oc < 14; oc++) { g.beginPath(); g.ellipse(rnd() * AW, rnd() * AH, 10 + rnd() * 26, 6 + rnd() * 14, rnd() * 3, 0, PI2); g.fill(); }
      // başlangıç kareleri
      arena.spawn.forEach(function (s, i) {
        g.strokeStyle = i === 0 ? 'rgba(52,152,219,0.6)' : 'rgba(231,76,60,0.6)'; g.lineWidth = 3;
        g.strokeRect(s.x - 50, s.y - 50, 100, 100);
      });
      // orta çember
      if (!pit) { g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 3; g.beginPath(); g.arc(AW / 2, AH / 2, 90, 0, PI2); g.stroke(); }
      // tehlike tabanları
      hazards.forEach(function (h) {
        if (h.type === 'pit') {
          g.save(); g.beginPath(); g.arc(h.x, h.y, h.r + 10, 0, PI2); g.clip();
          for (var a = 0; a < 24; a++) { g.fillStyle = a % 2 ? '#f1c40f' : '#111'; g.beginPath(); g.moveTo(h.x, h.y); g.arc(h.x, h.y, h.r + 10, a / 24 * PI2, (a + 1) / 24 * PI2); g.fill(); }
          g.restore();
          var pg = g.createRadialGradient(h.x, h.y, 2, h.x, h.y, h.r);
          pg.addColorStop(0, '#000'); pg.addColorStop(0.75, '#050505'); pg.addColorStop(1, '#2a2a2a');
          g.fillStyle = pg; g.beginPath(); g.arc(h.x, h.y, h.r, 0, PI2); g.fill();
          g.strokeStyle = '#555'; g.lineWidth = 2; g.stroke();
        } else if (h.type === 'floorsaw') {
          g.save(); g.translate(h.x, h.y);
          g.fillStyle = 'rgba(241,196,15,0.25)'; g.beginPath(); g.arc(0, 0, h.r + 8, 0, PI2); g.fill();
          g.strokeStyle = '#f1c40f'; g.setLineDash ? g.setLineDash([6, 5]) : 0; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, h.r + 8, 0, PI2); g.stroke();
          if (g.setLineDash) g.setLineDash([]);
          g.fillStyle = '#0b0b0b'; g.fillRect(-h.r, -4, h.r * 2, 8);
          g.restore();
        } else if (h.type === 'hammer') {
          g.save(); g.beginPath(); g.arc(h.x, h.y, h.r, 0, PI2); g.clip();
          g.fillStyle = 'rgba(192,57,43,0.18)'; g.fillRect(h.x - h.r, h.y - h.r, h.r * 2, h.r * 2);
          g.strokeStyle = 'rgba(241,196,15,0.35)'; g.lineWidth = 6;
          for (var s2 = -h.r * 2; s2 < h.r * 2; s2 += 18) { g.beginPath(); g.moveTo(h.x + s2, h.y - h.r); g.lineTo(h.x + s2 + h.r * 2, h.y + h.r); g.stroke(); }
          g.restore();
          g.strokeStyle = '#c0392b'; g.lineWidth = 2.5; g.beginPath(); g.arc(h.x, h.y, h.r, 0, PI2); g.stroke();
        } else if (h.type === 'oil') {
          var og = g.createRadialGradient(h.x - 20, h.y - 20, 5, h.x, h.y, h.r);
          og.addColorStop(0, 'rgba(70,90,120,0.55)'); og.addColorStop(0.6, 'rgba(15,20,30,0.55)'); og.addColorStop(1, 'rgba(15,20,30,0)');
          g.fillStyle = og; g.beginPath(); g.ellipse(h.x, h.y, h.r * 1.2, h.r * 0.85, 0.3, 0, PI2); g.fill();
          g.strokeStyle = 'rgba(160,120,255,0.18)'; g.lineWidth = 3; g.beginPath(); g.ellipse(h.x - 10, h.y - 6, h.r * 0.6, h.r * 0.35, 0.3, 0, PI2); g.stroke();
        }
      });
      // dikenler
      if (arena.wallSpikes) {
        g.fillStyle = '#c3cad2'; g.strokeStyle = '#4b535c'; g.lineWidth = 1;
        var spk = function (x, y, nx, ny) { g.beginPath(); g.moveTo(x - ny * 7, y + nx * 7); g.lineTo(x + nx * 12, y + ny * 12); g.lineTo(x + ny * 7, y - nx * 7); g.closePath(); g.fill(); g.stroke(); };
        for (var px = 40; px < AW - 20; px += 34) { spk(px, 0, 0, 1); spk(px, AH, 0, -1); }
        for (var py = 40; py < AH - 20; py += 34) { spk(0, py, 1, 0); spk(AW, py, -1, 0); }
      }
      // köşe çekiç tabanları
      hazards.forEach(function (h) {
        if (h.type !== 'hammer') return;
        var bp = hammerBase(h);
        g.fillStyle = '#2b3036'; g.beginPath(); g.arc(bp.x, bp.y, 20, 0, PI2); g.fill();
        g.strokeStyle = '#f1c40f'; g.lineWidth = 3; g.stroke();
      });
      g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 3; g.strokeRect(0, 0, AW, AH);
    }
    function hammerBase(h) { return { x: h.x < AW / 2 ? -WALL_T * 0.4 : AW + WALL_T * 0.4, y: h.y < AH / 2 ? -WALL_T * 0.4 : AH + WALL_T * 0.4 }; }

    function drawHazardsDynamic(g, t) {
      hazards.forEach(function (h) {
        if (h.type === 'floorsaw') {
          if (h.up > 0.02) {
            g.save(); g.globalAlpha = Math.min(1, h.up * 1.5);
            RE._sawDisc(g, h.x, h.y, h.r * (0.6 + 0.4 * h.up), h.ang || 0, h.up);
            g.restore();
          } else if (((fightT + (h.phase || 0)) % 6) > 3.0 && phase === 'fight') {
            g.fillStyle = 'rgba(241,196,15,' + (0.25 + 0.25 * Math.sin(t * 20)) + ')';
            g.beginPath(); g.arc(h.x, h.y, h.r + 8, 0, PI2); g.fill();
          }
        } else if (h.type === 'hammer') {
          var bp = hammerBase(h);
          if (h.state === 'warn') { g.strokeStyle = 'rgba(255,60,40,' + (0.5 + 0.5 * Math.sin(t * 30)) + ')'; g.lineWidth = 5; g.beginPath(); g.arc(h.x, h.y, h.r, 0, PI2); g.stroke(); }
          // kol: dinlenirken duvar boyunca, vururken hedefe
          var restA = Math.atan2(h.y < AH / 2 ? 1 : -1, 0) + (h.x < AW / 2 ? -0.35 : 0.35) * (h.y < AH / 2 ? -1 : 1);
          var hitA = Math.atan2(h.y - bp.y, h.x - bp.x);
          var wind = h.state === 'warn' ? 0.25 : 0;
          var a = restA + angDiff(restA, hitA) * clamp(h.anim - wind, -0.3, 1);
          var L = hyp(h.x - bp.x, h.y - bp.y), hs = 1 + 0.5 * Math.sin(clamp(h.anim, 0, 1) * PI);
          var hx = bp.x + Math.cos(a) * L, hy = bp.y + Math.sin(a) * L;
          g.strokeStyle = '#7f8a96'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(bp.x, bp.y); g.lineTo(hx, hy); g.stroke(); g.lineCap = 'butt';
          g.save(); g.translate(hx, hy); g.rotate(a); g.scale(hs, hs);
          g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(-14 + 6, -22 + 6, 28, 44);
          var hg = g.createLinearGradient(-14, 0, 14, 0); hg.addColorStop(0, '#5d6670'); hg.addColorStop(0.5, '#dfe5ea'); hg.addColorStop(1, '#5d6670');
          g.fillStyle = hg; g.fillRect(-14, -22, 28, 44); g.strokeStyle = '#2b3036'; g.lineWidth = 2; g.strokeRect(-14, -22, 28, 44);
          g.fillStyle = '#f1c40f'; g.fillRect(-14, -4, 28, 8);
          g.restore();
          g.fillStyle = '#2b3036'; g.beginPath(); g.arc(bp.x, bp.y, 11, 0, PI2); g.fill();
        }
      });
    }

    function robotOpts(r, t) {
      var spin = {}, ang = {}, anim = {}, dmg = {};
      r.weapons.forEach(function (w) { spin[w.inst.slot] = w.rpm; ang[w.inst.slot] = w.ang; anim[w.inst.slot] = w.kind === 'hammer' ? w.anim : w.kind === 'crusher' ? (w.grab ? 1 : w.anim) : w.anim; });
      r.parts.forEach(function (p) { dmg[p.slot] = p.destroyed ? 1 : 1 - p.hp / p.maxHp; });
      return { t: t, roll: r.roll, spin: spin, spinAngle: ang, anim: anim, damage: dmg, bodyDamage: 1 - r.hp / r.maxHp,
        flipped: r.flipped, flipAnim: r.flipAnim, air: r.air > 0 && r.airDur > 0 ? Math.sin(clamp(1 - r.air / r.airDur, 0, 1) * PI) : 0,
        turbo: r.turboT > 0, selfRightAnim: r.righting > 0 ? Math.sin(r.righting / 0.7 * PI) : 0, energy: r.energy / r.maxEnergy, shadow: Q.level > 0 };
    }

    function render(realDt) {
      if (!ctx) return;
      var t = simT;
      var shx = 0, shy = 0;
      if (shake > 0.2) { shx = rand(-1, 1) * shake; shy = rand(-1, 1) * shake; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#0d1014'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, shx * dpr, shy * dpr);
      ctx.translate(cam.ox, cam.oy); ctx.scale(cam.s, cam.s);
      if (bg) ctx.drawImage(bg, -WALL_T, -WALL_T, AW + WALL_T * 2, AH + WALL_T * 2); else drawArenaStatic(ctx);
      // izler
      for (var i = 0; i < decals.length; i++) { var dc = decals[i]; ctx.fillStyle = 'rgba(0,0,0,' + dc.a + ')'; ctx.beginPath(); ctx.arc(dc.x, dc.y, dc.r, 0, PI2); ctx.fill(); }
      drawHazardsDynamic(ctx, t);
      // enkaz
      for (var j = 0; j < debris.length; j++) {
        var d = debris[j];
        ctx.save(); ctx.globalAlpha = clamp(d.life / 0.6, 0, 1); ctx.translate(d.x, d.y); ctx.rotate(d.a);
        RE.drawPartIcon(ctx, d.id, 0, 0, 24 * (1 + d.z * 0.4));
        ctx.restore();
      }
      // robotlar (havadaki en üstte)
      var order = robots.slice().sort(function (a, b) { return (a.air > 0 ? 1 : 0) - (b.air > 0 ? 1 : 0); });
      for (var k = 0; k < order.length; k++) {
        var r = order[k];
        var o = robotOpts(r, t), sc = 1 + o.air * 0.3;
        ctx.save();
        if (r.falling) { var f = clamp(r.falling / 0.8, 0, 1); sc *= 1 - f * 0.75; ctx.globalAlpha = 1 - f * 0.9; }
        RE.drawRobot(ctx, r.design, r.x, r.y, sc, r.a, o);
        if (r.hitFlash > 0 && Q.level > 0) {
          ctx.globalAlpha = r.hitFlash * 3; ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(r.x, r.y, r.boundR * 0.7, 0, PI2); ctx.globalAlpha = r.hitFlash * 1.5; ctx.fill();
        }
        ctx.restore();
        // isim etiketi / işaret
        if (!r.falling) {
          ctx.fillStyle = r === P ? '#3498db' : '#e74c3c';
          var mk = r.boundR + 14;
          ctx.beginPath(); ctx.moveTo(r.x - 7, r.y - mk - 9); ctx.lineTo(r.x + 7, r.y - mk - 9); ctx.lineTo(r.x, r.y - mk); ctx.closePath(); ctx.fill();
          if (r.flipped && r.flipT > 0) {
            ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffdd57';
            ctx.fillText(String(Math.max(0, Math.ceil(FLIP_COUNT - r.flipT))), r.x, r.y - mk - 14);
          }
        }
      }
      // parçacıklar
      var add = Q.level >= 2;
      for (var m = 0; m < particles.length; m++) {
        var p = particles[m], lf = p.life / p.max;
        if (p.t === 'spark') {
          ctx.strokeStyle = lf > 0.5 ? '#fffbe0' : '#ffb347'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke();
        } else if (p.t === 'smoke') {
          ctx.fillStyle = 'rgba(70,70,75,' + (0.45 * lf) + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, PI2); ctx.fill();
        } else if (p.t === 'fire') {
          ctx.fillStyle = 'rgba(255,' + Math.round(120 + 100 * lf) + ',40,' + (0.8 * lf) + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.5 + lf), 0, PI2); ctx.fill();
        }
      }
      if (add) { /* kalite yüksek: hasar sayıları */
        ctx.textAlign = 'center'; ctx.font = 'bold 18px sans-serif';
        for (var q = 0; q < popups.length; q++) { var pp = popups[q]; ctx.globalAlpha = clamp(pp.life / 0.4, 0, 1); ctx.fillStyle = pp.v >= 30 ? '#ff5e3a' : '#ffd166'; ctx.fillText(String(pp.v), pp.x, pp.y); }
        ctx.globalAlpha = 1;
      }
      // ekran metni
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (flashText) {
        flashText.t += realDt || 0;
        var ft = flashText.t, dur = flashText.text === 'SAVAŞ!' ? 0.9 : 2.2;
        if (ft > dur) flashText = null;
        else {
          var al = ft < 0.15 ? ft / 0.15 : clamp((dur - ft) / 0.4, 0, 1), scl = 1 + Math.max(0, 0.15 - ft) * 3;
          ctx.save(); ctx.translate(cssW / 2, cssH * 0.45); ctx.scale(scl, scl); ctx.globalAlpha = al;
          ctx.font = '900 ' + Math.round(Math.min(cssW, cssH) * 0.12) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.strokeText(flashText.text, 0, 0);
          ctx.fillStyle = flashText.text === 'SAVAŞ!' ? '#ffdd57' : '#ff4d3a'; ctx.fillText(flashText.text, 0, 0);
          ctx.restore();
        }
      }
    }

    // ================= HUD / döngü sesleri =================
    function partList(r) { return r.parts.map(function (p) { return { slot: p.slot, partId: p.partId, hp: Math.round(p.hp), maxHp: p.maxHp, destroyed: p.destroyed }; }); }
    function emitHud() {
      var impulse = P.weapons.filter(function (w) { return !w.inst.destroyed && (w.kind === 'flipper' || w.kind === 'hammer' || w.kind === 'crusher'); });
      var ready = 1;
      if (impulse.length) { ready = 0; impulse.forEach(function (w) { var tot = w.kind === 'flipper' ? w.st.cooldown : w.kind === 'hammer' ? w.st.period : (w.st.cooldown || 2); ready = Math.max(ready, w.grab ? 0 : clamp(1 - w.cd / tot, 0, 1)); }); }
      else if (!P.weapons.some(function (w) { return !w.inst.destroyed; })) ready = 0;
      ready *= clamp(P.energy / 15, 0, 1);
      var spin = 0, hasCont = false;
      P.weapons.forEach(function (w) { if (!w.inst.destroyed && (w.kind === 'spinner' || w.kind === 'drum' || w.kind === 'saw')) { hasCont = true; spin = Math.max(spin, w.rpm); } });
      var righter = P.extras.dogrultucu && !P.extras.dogrultucu.destroyed;
      emit('hud', {
        timeLeft: Math.max(0, Math.round((duration - fightT) * 10) / 10),
        player: { name: P.name, hp: Math.round(P.hp), maxHp: P.maxHp, parts: partList(P), weaponReady: Math.round(ready * 100) / 100,
          spin: hasCont ? Math.round(spin * 100) / 100 : 0, turbo: P.extras.turbo && !P.extras.turbo.destroyed ? Math.round((P.turboT > 0 ? 0 : P.turboCharge) * 100) / 100 : null,
          flipped: P.flipped, selfRight: righter ? (P.righting > 0 ? 0 : Math.round(clamp(1 - P.srCd / P.extras.dogrultucu.p.stats.cooldown, 0, 1) * 100) / 100) : null,
          energy: Math.round(P.energy / P.maxEnergy * 100) / 100, flipCount: P.flipped ? Math.max(0, Math.ceil(FLIP_COUNT - P.flipT)) : null },
        opponent: { name: O.name, hp: Math.round(O.hp), maxHp: O.maxHp, flipped: O.flipped },
        countdown: phase === 'countdown' ? Math.max(1, Math.ceil(countT)) : (phase === 'fight' && fightT < 0.8 ? 0 : null)
      });
    }
    function setLoop(id, name, on, rate, vol) {
      var L = loops[id];
      if (!on) { if (L && L.on) { L.on = false; emit('loop', { id: id, name: name, on: false, rate: 1, volume: 0 }); } return; }
      rate = clamp(rate, 0.5, 2); vol = clamp(vol, 0, 1);
      if (!L || !L.on || Math.abs(L.rate - rate) > 0.1 || Math.abs(L.vol - vol) > 0.08) {
        loops[id] = { on: true, rate: rate, vol: vol, name: name };
        emit('loop', { id: id, name: name, on: true, rate: Math.round(rate * 100) / 100, volume: Math.round(vol * 100) / 100 });
      }
    }
    function updateLoops() {
      if (over || paused || phase === 'ready') { stopLoops(); return; }
      robots.forEach(function (r) {
        var pre = r.who, mine = r === P, sp = hyp(r.vx, r.vy) / Math.max(60, r.motion.speed);
        var mv = r.falling ? 0 : (mine ? 0.35 : 0.18);
        setLoop(pre + '_motor', 'motor', !r.falling, 0.6 + sp * 1.1 + (r.turboT > 0 ? 0.3 : 0), mv * (0.5 + sp * 0.5));
        var spn = 0, saw = 0;
        r.weapons.forEach(function (w) { if (w.inst.destroyed) return; if (w.kind === 'saw') saw = Math.max(saw, w.rpm); else if (w.kind === 'spinner' || w.kind === 'drum') spn = Math.max(spn, w.rpm); });
        setLoop(pre + '_spinner', 'spinner', spn > 0.05 && !r.falling, 0.5 + spn * 1.5, (mine ? 0.5 : 0.3) * (0.3 + spn * 0.7));
        setLoop(pre + '_saw', 'saw_loop', saw > 0.05 && !r.falling, 0.7 + saw * 0.9, (mine ? 0.45 : 0.28) * saw);
      });
    }
    function stopLoops() { for (var id in loops) if (loops[id].on) setLoop(id, loops[id].name, false); }

    // ================= ana döngü =================
    function frame(ts) {
      if (!running || paused || destroyed) return;
      raf = requestAnimationFrame(frame);
      var now = nowMs(), realDt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
      sfxFrame = 0;
      if (slowmo > 0) { slowmo -= realDt; timeScale = 0.3; } else timeScale = 1;
      acc += realDt * timeScale;
      var n = 0;
      while (acc >= STEP && n < 8) { step(STEP); acc -= STEP; n++; }
      if (n >= 8) acc = 0;
      shake *= Math.pow(0.02, realDt); if (shake < 0.2) shake = 0;
      updateCamera(1 - Math.exp(-realDt * 2.5));
      try { render(realDt); } catch (err) { if (window.console) console.error(err); }
      hudT -= realDt; loopT -= realDt;
      if (hudT <= 0) { hudT = 0.1; if (!finished) emitHud(); }
      if (loopT <= 0) { loopT = 0.1; if (!finished) updateLoops(); }
      // uyarlanabilir kalite
      frameEma += (realDt * 1000 - frameEma) * 0.05;
      qTimer += realDt;
      if (qTimer > 2.5) {
        if (frameEma > 24 && Q.level > 0) { setQuality(Q.level - 1); qTimer = 0; }
        else if (frameEma < 14 && Q.level < 2 && qTimer > 10) { setQuality(Q.level + 1); qTimer = 0; }
      }
    }
    function setQuality(l) {
      Q.level = l; Q.dpr = l === 2 ? 2 : l === 1 ? 1.5 : 1; Q.maxP = l === 2 ? 420 : l === 1 ? 220 : 100;
      resize();
    }

    // ================= olay dinleyicileri =================
    var GAME_KEYS = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Space: 1, KeyE: 1, ShiftLeft: 1, ShiftRight: 1 };
    function keyCode(e) {
      if (e.code) return e.code;
      var map = { w: 'KeyW', a: 'KeyA', s: 'KeyS', d: 'KeyD', e: 'KeyE', ' ': 'Space', Shift: 'ShiftLeft' };
      return map[(e.key || '').length === 1 ? e.key.toLowerCase() : e.key] || e.key;
    }
    function typing(e) { var tg = e && e.target; var tn = tg && tg.tagName; return tn === 'INPUT' || tn === 'TEXTAREA' || tn === 'SELECT' || (tg && tg.isContentEditable); }
    function onKeyDown(e) {
      if (typing(e)) return;
      var c = keyCode(e);
      if (!GAME_KEYS[c] || paused || !running) return;
      keys[c] = true; vin.active = false;
      if (c === 'Space' || c.indexOf('Arrow') === 0) e.preventDefault();
    }
    function onKeyUp(e) { keys[keyCode(e)] = false; }
    function onBlur() { keys = {}; mouseDown = false; }
    function onMouseDown(e) { if (e.button === 0 && running && !paused && !(e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents)) mouseDown = true; }
    function onMouseUp(e) { if (e.button === 0) mouseDown = false; }
    function onContext(e) { e.preventDefault(); }
    var resizeTimers = [];
    function clearResizeTimers() { if (window.clearTimeout) for (var i = 0; i < resizeTimers.length; i++) window.clearTimeout(resizeTimers[i]); resizeTimers = []; }
    function onResize() {
      if (destroyed) return;
      resize();
      if (window.setTimeout) { clearResizeTimers(); resizeTimers = [window.setTimeout(onLateResize, 150), window.setTimeout(onLateResize, 450)]; }
    }
    function onLateResize() { if (!destroyed) resize(); }
    var vv = window.visualViewport || null;
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.addEventListener('mouseup', onMouseUp);
    if (vv && vv.addEventListener) vv.addEventListener('resize', onResize);
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('contextmenu', onContext);

    P.flipTotal = 0; O.flipTotal = 0;
    resize();

    return {
      start: function () {
        if (running || destroyed) return;
        running = true; paused = false; phase = 'countdown'; countT = COUNTDOWN; lastBeep = 4;
        resize();
        last = nowMs(); acc = 0;
        sfx('countdown_beep', 0.8); lastBeep = 3;
        emitHud();
        raf = requestAnimationFrame(frame);
      },
      pause: function () {
        if (!running || paused || destroyed) return;
        paused = true; cancelAnimationFrame(raf);
        keys = {}; mouseDown = false;
        stopLoops();
        try { render(0); } catch (e) { /* yoksay */ }
      },
      resume: function () {
        if (!running || !paused || destroyed) return;
        paused = false; last = nowMs(); acc = 0;
        raf = requestAnimationFrame(frame);
      },
      destroy: function () {
        if (destroyed) return;
        stopLoops();
        destroyed = true; running = false;
        cancelAnimationFrame(raf);
        clearResizeTimers();
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        window.removeEventListener('resize', onResize);
        window.removeEventListener('orientationchange', onResize);
        window.removeEventListener('mouseup', onMouseUp);
        if (vv && vv.removeEventListener) vv.removeEventListener('resize', onResize);
        canvas.removeEventListener('mousedown', onMouseDown);
        canvas.removeEventListener('contextmenu', onContext);
        particles.length = debris.length = decals.length = popups.length = 0;
        bg = null;
      },
      setVirtualInput: function (inp) {
        if (!inp) return;
        vin.moveX = clamp(+inp.moveX || 0, -1, 1); vin.moveY = clamp(+inp.moveY || 0, -1, 1);
        if (inp.weapon && !vin.weapon) vinWeaponLatch = simT + 0.15; // kısa dokunuş kaybolmasın
        vin.weapon = !!inp.weapon; vin.turbo = !!inp.turbo; vin.selfRight = !!inp.selfRight;
        vin.active = true;
      },
      resize: resize,
      // ---- sözleşme dışı: test / demo yardımcıları ----
      _simulate: function (seconds) { // render etmeden hızlı simülasyon (headless test)
        if (!running) { running = true; phase = 'countdown'; countT = COUNTDOWN; }
        var n = Math.round(seconds / STEP);
        for (var i = 0; i < n && !finished; i++) {
          sfxFrame = 0;
          step(STEP);
          hudT -= STEP; if (hudT <= 0) { hudT = 0.1; emitHud(); updateLoops(); }
        }
        updateCamera(1);
        return finished;
      },
      _debug: function () { return { simT: simT, fightT: fightT, phase: phase, over: over, finished: finished, player: P, opponent: O, particles: particles.length, quality: Q.level, cam: cam, endInfo: endInfo, dmgSrc: dmgSrc }; }
    };
  };
})();
