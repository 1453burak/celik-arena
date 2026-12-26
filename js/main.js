/* Çelik Arena — Koordinasyon (main.js)
 * Modülleri birbirine bağlar: RobotUI (ekranlar) ↔ RobotEngine (maç) ↔ RobotAudio (ses) ↔ RobotStats (istatistik).
 * Hızlı maç, rövanş, duraklatma, turnuva (8 robot, eleme) akışları burada yönetilir.
 * Yeni global tanımlamaz.
 */
(function () {
  'use strict';

  var E = window.RobotEngine, UI = window.RobotUI;
  var canvas = document.getElementById('game-canvas');

  // ---------------- Güvenli modül çağrıları ----------------
  function audio(fn) {
    var A = window.RobotAudio;
    if (!A || typeof A[fn] !== 'function') return undefined;
    try { return A[fn].apply(A, Array.prototype.slice.call(arguments, 1)); } catch (e) { return undefined; }
  }
  function stats(fn, arg) {
    var S = window.RobotStats;
    if (!S || typeof S[fn] !== 'function') return;
    try { S[fn](arg); } catch (e) { /* istatistik oyunu asla bozmasın */ }
  }
  function clone(o) { try { return JSON.parse(JSON.stringify(o)); } catch (e) { return null; } }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  if (!E || !UI || typeof E.createMatch !== 'function') {
    try { if (UI && UI.toast) UI.toast('Oyun yüklenemedi — sayfayı yenile'); } catch (e) { /* */ }
    return;
  }

  // ---------------- Maç durumu ----------------
  // cur: { match, mode:'quick'|'tournament', opts:{player,opponent,level,arenaId}, ended, paused, token }
  var cur = null;
  var lastQuick = null;     // rövanş için: { opponent, arenaId, level }
  var tokenSeq = 0;
  var crowdT = 0;

  function isRunning() { return !!(cur && cur.match && !cur.ended); }

  function destroyMatch() {
    if (cur && cur.match) { try { cur.match.destroy(); } catch (e) { /* */ } }
    if (cur) cur.match = null;
    audio('stopAllLoops');
  }

  function startMatch(mode, player, opponent, level, arenaId, extra) {
    destroyMatch();
    var token = ++tokenSeq;
    var state = {
      match: null, mode: mode, ended: false, paused: false, token: token,
      opts: { player: player, opponent: opponent, level: level, arenaId: arenaId },
      round: extra && extra.round != null ? extra.round : null
    };
    cur = state;
    // Önce ekranı göster: motor tuvali ebeveynden ölçer
    UI.showScreen('game');
    try {
      state.match = E.createMatch(canvas, {
        player: player,
        opponent: opponent,
        opponentLevel: level,
        arenaId: arenaId,
        duration: 120,
        onEvent: function (type, data) { onEngineEvent(state, type, data); }
      });
    } catch (e) {
      if (window.console) console.error(e);
      cur = null;
      UI.toast('Maç başlatılamadı');
      UI.showScreen('menu');
      return;
    }
    audio('duck', 1);
    audio('startMusic', 'battle');
    crowdT = 0;
    audio('loop', 'crowd', 'crowd', { on: true, volume: 0.5, rate: 1 });
    stats('matchStart', {
      mode: mode, round: state.round, arenaId: arenaId, design: player,
      opponentName: opponent && opponent.name, level: level
    });
    state.match.start();
  }

  function onEngineEvent(state, type, data) {
    if (state !== cur || state.token !== tokenSeq) return; // eski maçtan kalan olay
    switch (type) {
      case 'hud':
        UI.updateHud(data);
        // Seyirci uğultusu: ses kilidi sonradan açılırsa da başlasın (loop çağrısı başlat/güncelle)
        var now = Date.now();
        if (!state.paused && now - crowdT > 1000) { crowdT = now; audio('loop', 'crowd', 'crowd', { on: true, volume: 0.5, rate: 1 }); }
        break;
      case 'sfx':
        if (data && data.name) audio('play', data.name, { volume: data.volume, pan: data.pan, rate: data.rate });
        break;
      case 'loop':
        if (data && data.id) audio('loop', data.id, data.name, data);
        break;
      case 'partDestroyed':
      case 'flip':
        if (UI.onEngineEvent) UI.onEngineEvent(type, data);
        break;
      case 'matchEnd':
        onMatchEnd(state, data || {});
        break;
    }
  }

  function onMatchEnd(state, data) {
    if (state.ended) return;
    state.ended = true;
    audio('stopAllLoops'); // motor kazanma/kaybetme sesini kendisi 'sfx' olarak çalar
    stats('matchEnd', { result: data.result, method: data.method, stats: data.stats });
    var p = state.opts.player, o = state.opts.opponent;
    var payload = {
      result: data.result, method: data.method, judges: data.judges, stats: data.stats,
      mode: state.mode,
      playerName: (p && p.name) || 'Sen',
      opponentName: (o && o.name) || 'Rakip'
    };
    if (state.mode === 'tournament') tourPlayerResult(data.result === 'win');
    // Motorun bitiş yazısı bir an görünsün, sonra sonuç ekranı
    setTimeout(function () {
      if (cur !== state) return;
      if (state.match) { try { state.match.destroy(); } catch (e) { /* */ } state.match = null; }
      audio('stopAllLoops');
      audio('duck', 0.7);
      audio('startMusic', 'menu');
      UI.showResult(payload);
    }, 700);
  }

  // ---------------- Hızlı maç ----------------
  function onQuickMatch(opponentDesign, arenaId, level) {
    tour = null;
    var opp = opponentDesign || E.BOT_DESIGNS[0];
    lastQuick = { opponent: clone(opp), arenaId: arenaId, level: level || 2 };
    startMatch('quick', UI.getActiveDesign(), clone(opp), lastQuick.level, arenaId);
  }

  function onRematch() {
    if (!lastQuick) { UI.showScreen('opponent'); return; }
    startMatch('quick', UI.getActiveDesign(), clone(lastQuick.opponent), lastQuick.level, lastQuick.arenaId);
  }

  // ---------------- Duraklatma ----------------
  function onPauseToggle() {
    var screen = UI.currentScreen ? UI.currentScreen() : '';
    if (!cur || !cur.match) return;
    if (screen === 'pause' && cur.paused) {
      cur.paused = false;
      try { cur.match.resume(); } catch (e) { /* */ }
      audio('duck', 1);
      crowdT = 0;
      UI.showScreen('game');
    } else if (screen === 'game' && !cur.paused && !cur.ended) {
      cur.paused = true;
      try { cur.match.pause(); } catch (e) { /* */ }
      audio('stopAllLoops');
      audio('duck', 0.35);
      UI.showScreen('pause');
    }
  }

  // ---------------- Menüye dönüş ----------------
  function onMenu() {
    if (isRunning()) stats('matchCancel'); // yarıda bırakılan maç kaydedilmez
    destroyMatch();
    cur = null;
    tour = null;
    audio('duck', 1);
    audio('startMusic', 'menu');
    UI.showScreen('menu');
  }

  function onVirtualInput(input) {
    if (cur && cur.match && !cur.paused) { try { cur.match.setVirtualInput(input); } catch (e) { /* */ } }
  }

  function onGarageSave(design) {
    // Aktif tasarımı RobotUI zaten kaydetti; burada ek iş yok (oyuncu takma adı istatistikte Pilot-XXXX olarak kalır)
    void design;
  }

  // ---------------- Turnuva ----------------
  // tour: { round, entrants:[{name,design,isPlayer,tier}], matches:[[a,b,winner|null]] (düz: 4+2+1), playerAlive,
  //         phase:'ready'|'result'|'spectate'|'done', arenas:[3] }
  var tour = null;
  var PLAYER_LEVEL = [2, 3, 5];       // tur başına rakip yapay zekâ zorluğu
  var ROUND_START = [0, 4, 6];        // düz dizide tur başlangıçları
  var ROUND_SIZE = [4, 2, 1];

  function tierOf(d) { return (d && +d.tier) || 3; }

  function onTournamentStart() {
    destroyMatch();
    cur = null;
    var bots = shuffle(E.BOT_DESIGNS.slice()).slice(0, 7);
    bots.sort(function (a, b) { return tierOf(a) - tierOf(b); });
    // Oyuncu 0. sırada: çeyrek finalde en zayıf (1), yarı finalde orta (2-3), finalde en güçlüler (4-7)
    var player = UI.getActiveDesign();
    var entrants = [{ name: player.name || 'Robotum', design: player, isPlayer: true }];
    bots.forEach(function (b) { entrants.push({ name: b.name, design: clone(b), isPlayer: false, tier: tierOf(b) }); });
    var arenas = shuffle((E.ARENAS || []).map(function (a) { return a.id; }));
    while (arenas.length < 3) arenas.push(arenas[0] || 'celik_kafes');
    tour = {
      round: 0, entrants: entrants,
      matches: [[0, 1, null], [2, 3, null], [4, 5, null], [6, 7, null]],
      playerAlive: true, phase: 'ready', arenas: arenas
    };
    audio('startMusic', 'menu');
    showTour();
  }

  function showTour() {
    if (!tour) return;
    UI.showBracket({ round: tour.round, entrants: tour.entrants, matches: tour.matches, playerAlive: tour.playerAlive });
  }

  function roundMatches(r) {
    var out = [];
    for (var i = 0; i < ROUND_SIZE[r]; i++) { var m = tour.matches[ROUND_START[r] + i]; if (m) out.push(m); }
    return out;
  }
  function playerMatch(r) {
    var ms = roundMatches(r);
    for (var i = 0; i < ms.length; i++) if (tour.entrants[ms[i][0]].isPlayer || tour.entrants[ms[i][1]].isPlayer) return ms[i];
    return null;
  }

  function onTournamentNext() {
    if (!tour) { onMenu(); return; }
    if (tour.phase === 'ready') {
      var m = playerMatch(tour.round);
      if (!m || m[2] != null) { tour.phase = 'result'; return onTournamentNext(); }
      var oppIdx = tour.entrants[m[0]].isPlayer ? m[1] : m[0];
      var opp = tour.entrants[oppIdx];
      startMatch('tournament', tour.entrants[0].design, clone(opp.design), PLAYER_LEVEL[tour.round],
        tour.arenas[tour.round], { round: tour.round });
    } else if (tour.phase === 'result' || tour.phase === 'spectate') {
      resolveRound(tour.round);
      advance();
      audio('startMusic', 'menu');
      showTour();
    } else {
      showTour();
    }
  }

  // Oyuncunun maçı bitti: kazananı yaz (diğer maçlar "Devam"da çözülür)
  function tourPlayerResult(won) {
    if (!tour) return;
    var m = playerMatch(tour.round);
    if (!m) return;
    var pIdx = tour.entrants[m[0]].isPlayer ? m[0] : m[1];
    var oIdx = pIdx === m[0] ? m[1] : m[0];
    m[2] = won ? pIdx : oIdx;
    if (!won) tour.playerAlive = false;
    tour.phase = 'result';
  }

  function resolveRound(r) {
    roundMatches(r).forEach(function (m) {
      if (m[2] != null) return;
      m[2] = aiDuel(m[0], m[1], r);
    });
  }

  function advance() {
    var r = tour.round;
    var ms = roundMatches(r);
    if (r >= 2) { tour.phase = 'done'; return; }
    var next = r + 1;
    for (var i = 0; i < ms.length; i += 2) tour.matches.push([ms[i][2], ms[i + 1][2], null]);
    tour.round = next;
    tour.phase = tour.playerAlive ? 'ready' : 'spectate';
  }

  // Yapay zekâ — yapay zekâ maçı: motorun ekransız simülasyonu (iki taraf da YZ), olmazsa puanlara göre ağırlıklı kura
  function aiDuel(a, b, round) {
    var ea = tour.entrants[a], eb = tour.entrants[b];
    var lvA = Math.min(5, Math.max(1, tierOf(ea.design) + round - 1)), lvB = Math.min(5, Math.max(1, tierOf(eb.design) + round - 1));
    var winner = null, m = null;
    try {
      var off = document.createElement('canvas');
      off.width = 4; off.height = 4;
      var result = null;
      m = E.createMatch(off, {
        player: clone(ea.design), opponent: clone(eb.design), opponentLevel: lvB, playerAI: lvA,
        arenaId: tour.arenas[round], duration: 120,
        onEvent: function (type, data) { if (type === 'matchEnd') result = data; }
      });
      if (m && typeof m._simulate === 'function') {
        m._simulate(135);
        if (result) winner = result.result === 'win' ? a : b;
      }
    } catch (e) { winner = null; }
    if (m) { try { m.destroy(); } catch (e) { /* */ } }
    if (winner != null) return winner;
    return ratingDuel(a, b);
  }
  function rating(d) {
    try {
      var s = E.computeStats(d), r = s.ratings || {};
      return 4 + (+r.attack || 0) * 1.2 + (+r.defense || 0) + (+r.speed || 0) * 0.6 + (+r.control || 0) * 0.6 + tierOf(d);
    } catch (e) { return 10; }
  }
  function ratingDuel(a, b) {
    var ra = rating(tour.entrants[a].design), rb = rating(tour.entrants[b].design);
    return Math.random() * (ra + rb) < ra ? a : b;
  }

  // ---------------- Pencere olayları ----------------
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && cur && cur.match && !cur.paused && !cur.ended && UI.currentScreen && UI.currentScreen() === 'game') onPauseToggle();
  });
  window.addEventListener('resize', function () {
    if (cur && cur.match) { try { cur.match.resize(); } catch (e) { /* */ } }
  });

  // ---------------- Açılış ----------------
  stats('start');
  UI.init({
    onQuickMatch: onQuickMatch,
    onTournamentStart: onTournamentStart,
    onTournamentNext: onTournamentNext,
    onGarageSave: onGarageSave,
    onPauseToggle: onPauseToggle,
    onMenu: onMenu,
    onRematch: onRematch,
    onVirtualInput: onVirtualInput
  });
  audio('startMusic', 'menu');
})();
