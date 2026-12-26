/* ==========================================================
   Çelik Arena — Ses modülü (window.RobotAudio)
   Sözleşme: CONTRACT.md → "Ses — js/audio.js".
   Harici dosya yok: tüm sesler Web Audio API ile sentezlenir
   (osilatörler, filtrelenmiş gürültü, inharmonik metal rezonansları).
   Mimari Derin Arena ses motorundan alındı: ses sınırı, kısma (throttle),
   ayrı müzik veriyolu, mobil kilit açma (touchend), iOS sessiz <audio> hilesi.
   AudioContext yoksa her fonksiyon sessizce hiçbir şey yapmaz.
   ========================================================== */
(function () {
  'use strict';

  var MUTE_KEY = 'celikArena.muted';
  var MAX_VOICES = 24;
  var MAX_LOOPS = 8;
  var THROTTLE_MS = 30;
  var MUSIC_LEVEL = 0.16;
  var SFX_LEVEL = 0.8;
  var LOOP_LEVEL = 0.7;

  var AC = window.AudioContext || window.webkitAudioContext || null;

  var ctx = null;
  var master = null;     // sessiz/ses seviyesi
  var sfxBus = null;
  var loopBus = null;
  var musicBus = null;   // müzik (duck için ayrı)
  var noiseBuf = null;
  var voices = [];       // { gain, end, vol, start }
  var loops = {};        // id → döngü kaydı
  var loopSeq = 0;
  var lastPlay = {};     // throttle: isim → ms
  var muted = readMuted();
  var duckLevel = 1;
  var music = null;      // aktif müzik oturumu
  var wantMusic = null;  // 'menu' | 'battle' | null
  var R = 1;             // o an çalınan sesin hız/perde çarpanı

  function readMuted() {
    try { return !!(window.localStorage && localStorage.getItem(MUTE_KEY) === '1'); } catch (e) { return false; }
  }
  function writeMuted(v) {
    try { if (window.localStorage) localStorage.setItem(MUTE_KEY, v ? '1' : '0'); } catch (e) { /* file:// / gizli mod */ }
  }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  // ---------------- Ana zincir ----------------
  // bus'lar → master → yapıştırıcı kompresör → limitleyici → çıkış
  function buildChain(c) {
    var m = c.createGain();
    var last = m;
    try {
      var comp = c.createDynamicsCompressor();
      comp.threshold.value = -18; comp.knee.value = 10; comp.ratio.value = 3;
      comp.attack.value = 0.004; comp.release.value = 0.25;
      var lim = c.createDynamicsCompressor();
      lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20;
      lim.attack.value = 0.001; lim.release.value = 0.12;
      m.connect(comp); comp.connect(lim); last = lim;
    } catch (e) { last = m; }
    last.connect(c.destination);
    return m;
  }

  function makeNoise(c) {
    var len = Math.floor(c.sampleRate * 3);
    var b = c.createBuffer(1, len, c.sampleRate);
    var d = b.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  function ensureCtx() {
    if (ctx || !AC) return ctx;
    try { ctx = new AC(); } catch (e) { ctx = null; AC = null; return null; }
    try {
      master = buildChain(ctx);
      master.gain.value = muted ? 0 : 1;
      sfxBus = ctx.createGain(); sfxBus.gain.value = SFX_LEVEL;
      loopBus = ctx.createGain(); loopBus.gain.value = LOOP_LEVEL;
      musicBus = ctx.createGain(); musicBus.gain.value = MUSIC_LEVEL * duckLevel;
      sfxBus.connect(master); loopBus.connect(master); musicBus.connect(master);
      noiseBuf = makeNoise(ctx);
      ctx.onstatechange = function () { if (running() && wantMusic && !music) startMusic(wantMusic); };
    } catch (e) { ctx = null; AC = null; return null; }
    return ctx;
  }

  function running() { return !!(ctx && ctx.state === 'running'); }

  // iOS: zil/sessiz anahtarı kapalıyken Web Audio susar. iOS 17+ audioSession ile "playback"
  // istenir; eski sürümler için sessiz bir <audio> çalmak oturumu medya kategorisine geçirir.
  var silentEl = null;
  function iosPlaybackSession() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* yoksay */ }
    try {
      if (!silentEl) {
        var n = 800, buf = new Uint8Array(44 + n), dv = new DataView(buf.buffer);
        var w = function (o, s) { for (var i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i); };
        w(0, 'RIFF'); dv.setUint32(4, 36 + n, true); w(8, 'WAVEfmt ');
        dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
        dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true);
        dv.setUint16(34, 8, true); w(36, 'data'); dv.setUint32(40, n, true);
        for (var j = 0; j < n; j++) buf[44 + j] = 128;
        var bin = ''; for (var k = 0; k < buf.length; k++) bin += String.fromCharCode(buf[k]);
        silentEl = document.createElement('audio');
        silentEl.setAttribute('playsinline', '');
        silentEl.setAttribute('x-webkit-airplay', 'deny');
        silentEl.preload = 'auto';
        silentEl.loop = true;
        silentEl.src = 'data:audio/wav;base64,' + btoa(bin);
      }
      var pp = silentEl.play();
      if (pp && pp.catch) pp.catch(function () {});
    } catch (e) { /* yoksay */ }
  }

  function unlock() {
    if (!ensureCtx()) return;
    iosPlaybackSession();
    try {
      if (ctx.state !== 'running' && ctx.resume) {
        var p = ctx.resume();
        if (p && p.then) p.then(function () { if (wantMusic && !music) startMusic(wantMusic); }, function () {});
      }
      // iOS: etkileşim içinde sessiz bir tampon çal
      var b = ctx.createBufferSource();
      b.buffer = ctx.createBuffer(1, 1, 22050);
      b.connect(ctx.destination);
      b.start(0);
    } catch (e) { /* yoksay */ }
  }

  // Kendi kilit açma dinleyicileri: bağlam çalışana kadar her harekette yeniden dener.
  // Mobil tarayıcılar ancak touchend / pointerup (dokunmatik) / click / keydown içinde açar.
  function onGesture() {
    if (document.hidden) return;
    if (!ctx || ctx.state !== 'running') unlock();
  }
  ['touchend', 'pointerup', 'click', 'keydown'].forEach(function (n) {
    try { window.addEventListener(n, onGesture, { capture: true, passive: true }); } catch (e) { /* yoksay */ }
  });

  // Sekme gizlenince askıya al; görünür olunca dene (olmazsa sonraki harekette açılır).
  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    try {
      if (document.hidden) {
        if (ctx.state === 'running') ctx.suspend();
        if (silentEl) silentEl.pause();
      } else if (ctx.state !== 'running') {
        var p = ctx.resume();
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) { /* yoksay */ }
  });

  // ---------------- Yapı taşları ----------------
  function nyq(f) { return clamp(f, 10, ctx.sampleRate * 0.45); }

  // Zarf: 0 → peak (a sn), h sn tut, d sn'de söndür.
  function env(param, t, a, peak, d, h) {
    a = Math.max(0.002, a); d = Math.max(0.01, d); h = Math.max(0, h || 0);
    param.setValueAtTime(0.0001, t);
    param.linearRampToValueAtTime(Math.max(0.0002, peak), t + a);
    if (h) param.setValueAtTime(Math.max(0.0002, peak), t + a + h);
    param.exponentialRampToValueAtTime(0.0001, t + a + h + d);
    return a + h + d;
  }

  // Osilatör. o: { type, f, f1, slide, t, a, h, d, v, detune, filter, ff, ff1, fq, vib, vibD, noR }
  function tone(out, o) {
    var r = o.noR ? 1 : R;
    var t = o.t, a = num(o.a, 0.005), d = num(o.d, 0.15), h = num(o.h, 0);
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(nyq(o.f * r), t);
    if (o.f1) {
      var st = num(o.slide, a + h + d);
      osc.frequency.exponentialRampToValueAtTime(nyq(o.f1 * r), t + Math.max(0.005, st));
    }
    if (o.detune) osc.detune.value = o.detune;
    var len = env(g.gain, t, a, num(o.v, 0.3), d, h);
    if (o.vib) {
      var lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = o.vib; lg.gain.value = num(o.vibD, 20) * r;
      lfo.connect(lg); lg.connect(osc.frequency);
      lfo.start(t); lfo.stop(t + len + 0.05);
    }
    osc.connect(g);
    if (o.filter) {
      var f = ctx.createBiquadFilter();
      f.type = o.filter;
      f.frequency.setValueAtTime(nyq((o.ff || 1200) * r), t);
      if (o.ff1) f.frequency.exponentialRampToValueAtTime(nyq(o.ff1 * r), t + len);
      f.Q.value = num(o.fq, 1);
      g.connect(f); f.connect(out);
    } else g.connect(out);
    osc.start(t);
    osc.stop(t + len + 0.05);
    return osc;
  }

  // Filtrelenmiş gürültü. o: { t, a, h, d, v, ft, f, f1, q }
  function noise(out, o) {
    var t = o.t, a = num(o.a, 0.003), d = num(o.d, 0.15), h = num(o.h, 0);
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    var f = ctx.createBiquadFilter();
    f.type = o.ft || 'lowpass';
    f.frequency.setValueAtTime(nyq((o.f || 1000) * R), t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(nyq(o.f1 * R), t + a + h + d);
    f.Q.value = num(o.q, 1);
    var g = ctx.createGain();
    var len = env(g.gain, t, a, num(o.v, 0.3), d, h);
    src.connect(f); f.connect(g); g.connect(out);
    src.start(t, Math.random() * 2);
    src.stop(t + len + 0.05);
    return src;
  }

  // Metal rezonansı: inharmonik kısmi tonlar (çubuk/levha modları), üstler daha çabuk söner.
  var METAL = [1, 2.76, 5.40, 8.93];
  var METAL_V = [1, 0.55, 0.32, 0.18];
  function ring(out, t, f, v, d, n) {
    n = n || 4;
    for (var i = 0; i < n; i++) {
      tone(out, { type: 'sine', f: f * METAL[i] * rand(0.995, 1.005), t: t, a: 0.001, d: d / (1 + i * 0.7), v: v * METAL_V[i] });
    }
    // hafif vuruşlu (beating) ikiz temel ton
    tone(out, { type: 'sine', f: f * 1.004, t: t, a: 0.001, d: d * 0.9, v: v * 0.4 });
  }

  // Gövde darbesi: hızla düşen sinüs
  function thud(out, t, f0, f1, v, d) {
    tone(out, { type: 'sine', f: f0, f1: f1, slide: d * 0.6, t: t, a: 0.002, d: d, v: v });
  }

  // Kıvılcım çıtırtısı
  function crackle(out, t, n, span, v) {
    for (var i = 0; i < n; i++) {
      noise(out, { t: t + Math.random() * span, a: 0.001, d: rand(0.004, 0.018), v: v * rand(0.4, 1), ft: 'highpass', f: rand(3500, 7000), q: 0.8 });
    }
  }

  function notes(out, t, list, step, opt) {
    opt = opt || {};
    for (var i = 0; i < list.length; i++) {
      var tt = t + i * step;
      tone(out, { type: opt.type || 'sawtooth', f: list[i], t: tt, a: opt.a || 0.01, d: opt.d || 0.2, h: opt.h || 0, v: opt.v || 0.12, filter: 'lowpass', ff: opt.ff || 2000, fq: 1 });
      tone(out, { type: 'square', f: list[i] * 1.003, t: tt, a: opt.a || 0.01, d: opt.d || 0.2, h: opt.h || 0, v: (opt.v || 0.12) * 0.5, filter: 'lowpass', ff: (opt.ff || 2000) * 0.7 });
    }
    return list.length * step + (opt.h || 0) + (opt.d || 0.2);
  }

  // ---------------- Tek seferlik sesler ----------------
  var SOUNDS = {
    hit_light: function (o, t) {
      noise(o, { t: t, a: 0.001, d: 0.05, v: 0.8, ft: 'bandpass', f: 2600, q: 1.2 });
      thud(o, t, 190, 80, 0.6, 0.08);
      ring(o, t, rand(820, 1000), 0.14, 0.16, 3);
      return 0.25;
    },
    hit_heavy: function (o, t) {
      thud(o, t, 130, 40, 0.75, 0.26);
      noise(o, { t: t, a: 0.001, d: 0.2, v: 0.5, ft: 'lowpass', f: 3500, f1: 300, q: 0.8 });
      ring(o, t, rand(380, 460), 0.14, 0.5);
      crackle(o, t, 3, 0.08, 0.15);
      return 0.6;
    },
    spinner_hit: function (o, t) { // dev metalik çarpışma + çınlama
      noise(o, { t: t, a: 0.001, d: 0.55, v: 0.6, ft: 'bandpass', f: 4200, f1: 1200, q: 0.7 });
      noise(o, { t: t, a: 0.001, d: 0.3, v: 0.45, ft: 'lowpass', f: 2000, f1: 150, q: 1 });
      thud(o, t, 95, 32, 0.8, 0.45);
      ring(o, t, rand(290, 330), 0.2, 1.4);
      ring(o, t + 0.005, rand(1100, 1250), 0.1, 0.9, 3);
      crackle(o, t + 0.02, 10, 0.35, 0.22);
      return 1.5;
    },
    saw: function (o, t) { // taşlama patlaması
      tone(o, { type: 'sawtooth', f: 180, f1: 150, t: t, a: 0.01, h: 0.15, d: 0.18, v: 0.16, filter: 'bandpass', ff: 1800, fq: 2, vib: 47, vibD: 60 });
      noise(o, { t: t, a: 0.01, h: 0.12, d: 0.2, v: 0.35, ft: 'bandpass', f: 3800, f1: 2600, q: 3 });
      crackle(o, t, 8, 0.3, 0.18);
      return 0.4;
    },
    hammer: function (o, t) { // ağır gümleme + çınlama
      thud(o, t, 75, 32, 0.9, 0.38);
      noise(o, { t: t, a: 0.001, d: 0.12, v: 0.45, ft: 'lowpass', f: 900, q: 1 });
      ring(o, t + 0.008, rand(500, 560), 0.16, 0.6);
      return 0.7;
    },
    flipper: function (o, t) { // pnömatik tıslama + patlama
      noise(o, { t: t, a: 0.02, d: 0.16, v: 0.32, ft: 'highpass', f: 2500, q: 0.7 });
      var b = t + 0.1;
      thud(o, b, 150, 50, 0.7, 0.2);
      noise(o, { t: b, a: 0.001, d: 0.1, v: 0.45, ft: 'bandpass', f: 1500, q: 1 });
      ring(o, b, 700, 0.09, 0.3, 3);
      noise(o, { t: b + 0.05, a: 0.01, d: 0.35, v: 0.12, ft: 'highpass', f: 3500, q: 0.5 });
      return 0.55;
    },
    crush: function (o, t) { // gıcırdayan sıkıştırma
      tone(o, { type: 'sawtooth', f: 55, f1: 38, t: t, a: 0.05, h: 0.35, d: 0.25, v: 0.22, filter: 'bandpass', ff: 900, fq: 7, vib: 7, vibD: 9 });
      tone(o, { type: 'sawtooth', f: 83, f1: 61, t: t, a: 0.08, h: 0.3, d: 0.2, v: 0.12, filter: 'bandpass', ff: 1400, fq: 9, vib: 11, vibD: 6 });
      for (var i = 0; i < 6; i++) {
        var tt = t + 0.05 + i * (0.1 - i * 0.008);
        noise(o, { t: tt, a: 0.001, d: 0.02, v: 0.12 + i * 0.04, ft: 'bandpass', f: rand(1500, 3000), q: 4 });
      }
      thud(o, t + 0.55, 90, 45, 0.45, 0.2);
      return 0.85;
    },
    clang: function (o, t) {
      noise(o, { t: t, a: 0.001, d: 0.03, v: 0.35, ft: 'highpass', f: 2500, q: 1 });
      ring(o, t, rand(600, 700), 0.2, 0.9);
      return 1.0;
    },
    spark: function (o, t) {
      crackle(o, t, 12, 0.25, 0.3);
      tone(o, { type: 'sine', f: 4200, f1: 2500, t: t, a: 0.002, d: 0.08, v: 0.03 });
      return 0.32;
    },
    part_off: function (o, t) { // metal yırtılması + seken parça
      noise(o, { t: t, a: 0.01, d: 0.26, v: 0.45, ft: 'bandpass', f: 600, f1: 3200, q: 4 });
      tone(o, { type: 'sawtooth', f: 320, f1: 90, t: t, a: 0.005, d: 0.25, v: 0.13, filter: 'lowpass', ff: 2500, vib: 60, vibD: 40 });
      tone(o, { type: 'sawtooth', f: 337, f1: 95, t: t, a: 0.005, d: 0.25, v: 0.1, filter: 'lowpass', ff: 2500 });
      thud(o, t + 0.02, 120, 50, 0.45, 0.15);
      var bt = [0.3, 0.5, 0.63, 0.72], bv = [0.16, 0.1, 0.06, 0.035];
      for (var i = 0; i < bt.length; i++) {
        ring(o, t + bt[i], rand(1300, 1600), bv[i], 0.18, 3);
        thud(o, t + bt[i], 300, 150, bv[i] * 1.5, 0.05);
      }
      return 1.0;
    },
    explode: function (o, t) {
      noise(o, { t: t, a: 0.003, d: 1.2, v: 0.8, ft: 'lowpass', f: 2800, f1: 80, q: 1 });
      thud(o, t, 85, 25, 0.9, 0.9);
      noise(o, { t: t, a: 0.001, d: 0.15, v: 0.5, ft: 'highpass', f: 1500, q: 0.7 });
      ring(o, t + 0.02, 210, 0.1, 1.0);
      crackle(o, t + 0.1, 16, 0.9, 0.2);
      return 1.4;
    },
    pit_fall: function (o, t) { // düşüş vınlaması + uzaktan çarpma
      noise(o, { t: t, a: 0.08, d: 0.8, v: 0.3, ft: 'bandpass', f: 1800, f1: 200, q: 2 });
      tone(o, { type: 'sine', f: 700, f1: 90, t: t, a: 0.03, d: 0.9, v: 0.16, slide: 0.9 });
      var c = t + 1.0;
      noise(o, { t: c, a: 0.002, d: 0.5, v: 0.28, ft: 'lowpass', f: 900, f1: 120, q: 1 });
      thud(o, c, 70, 30, 0.4, 0.4);
      ring(o, c, 260, 0.04, 0.5, 2);
      return 1.6;
    },
    wall_hit: function (o, t) {
      thud(o, t, 115, 55, 0.85, 0.15);
      noise(o, { t: t, a: 0.001, d: 0.08, v: 0.7, ft: 'bandpass', f: 900, q: 1.2 });
      ring(o, t, rand(250, 280), 0.12, 0.3, 3);
      return 0.35;
    },
    hazard_saw: function (o, t) {
      tone(o, { type: 'sawtooth', f: 260, f1: 200, t: t, a: 0.02, h: 0.2, d: 0.25, v: 0.15, filter: 'bandpass', ff: 2400, fq: 2, vib: 61, vibD: 80 });
      noise(o, { t: t, a: 0.02, h: 0.18, d: 0.3, v: 0.38, ft: 'bandpass', f: 5000, f1: 3000, q: 3 });
      crackle(o, t, 12, 0.45, 0.2);
      return 0.55;
    },
    hazard_hammer: function (o, t) {
      noise(o, { t: t, a: 0.05, d: 0.1, v: 0.15, ft: 'highpass', f: 3000, q: 0.6 });
      var b = t + 0.08;
      thud(o, b, 55, 26, 1.0, 0.55);
      noise(o, { t: b, a: 0.001, d: 0.2, v: 0.5, ft: 'lowpass', f: 700, f1: 120, q: 1 });
      ring(o, b + 0.01, rand(360, 400), 0.18, 0.8);
      return 0.95;
    },
    motor_rev: function (o, t) {
      tone(o, { type: 'sawtooth', f: 60, f1: 210, slide: 0.3, t: t, a: 0.03, h: 0.2, d: 0.3, v: 0.2, filter: 'lowpass', ff: 500, ff1: 1400, fq: 4 });
      tone(o, { type: 'square', f: 30, f1: 105, slide: 0.3, t: t, a: 0.03, h: 0.2, d: 0.3, v: 0.1, filter: 'lowpass', ff: 400 });
      tone(o, { type: 'sine', f: 600, f1: 1800, slide: 0.35, t: t, a: 0.05, h: 0.15, d: 0.25, v: 0.035 });
      return 0.6;
    },
    turbo: function (o, t) {
      noise(o, { t: t, a: 0.08, d: 0.4, v: 0.8, ft: 'bandpass', f: 400, f1: 4500, q: 1.2 });
      tone(o, { type: 'sine', f: 200, f1: 1000, t: t, a: 0.03, d: 0.35, v: 0.12 });
      tone(o, { type: 'sawtooth', f: 80, f1: 160, t: t, a: 0.01, d: 0.3, v: 0.14, filter: 'lowpass', ff: 700 });
      thud(o, t, 110, 50, 0.35, 0.12);
      return 0.5;
    },
    self_right: function (o, t) { // servo vızıltısı + tok
      tone(o, { type: 'square', f: 380, f1: 720, t: t, a: 0.02, h: 0.2, d: 0.08, v: 0.08, filter: 'bandpass', ff: 1200, fq: 3, vib: 32, vibD: 25 });
      tone(o, { type: 'sawtooth', f: 95, f1: 140, t: t, a: 0.02, h: 0.2, d: 0.08, v: 0.08, filter: 'lowpass', ff: 600 });
      var c = t + 0.34;
      thud(o, c, 140, 55, 0.6, 0.18);
      noise(o, { t: c, a: 0.001, d: 0.06, v: 0.3, ft: 'bandpass', f: 1200, q: 1 });
      ring(o, c, 480, 0.08, 0.35, 3);
      return 0.75;
    },
    countdown_beep: function (o, t) {
      tone(o, { type: 'square', f: 880, t: t, a: 0.002, h: 0.08, d: 0.08, v: 0.12, filter: 'lowpass', ff: 3000 });
      tone(o, { type: 'sine', f: 880, t: t, a: 0.002, h: 0.08, d: 0.1, v: 0.2 });
      return 0.22;
    },
    fight_horn: function (o, t) { // arena kornası
      var fs = [233.08, 311.13, 349.23];
      for (var i = 0; i < fs.length; i++) {
        tone(o, { type: 'sawtooth', f: fs[i] * 0.94, f1: fs[i], slide: 0.08, t: t, a: 0.04, h: 0.75, d: 0.35, v: 0.12, filter: 'lowpass', ff: 1600, fq: 2, vib: 5.5, vibD: 2 });
      }
      tone(o, { type: 'square', f: 116.54, t: t, a: 0.04, h: 0.75, d: 0.35, v: 0.07, filter: 'lowpass', ff: 600 });
      noise(o, { t: t, a: 0.03, h: 0.7, d: 0.3, v: 0.05, ft: 'bandpass', f: 2000, q: 1 });
      return 1.25;
    },
    buzzer: function (o, t) { // maç sonu
      tone(o, { type: 'square', f: 110, t: t, a: 0.01, h: 0.8, d: 0.12, v: 0.13, filter: 'lowpass', ff: 1400 });
      tone(o, { type: 'square', f: 116.5, t: t, a: 0.01, h: 0.8, d: 0.12, v: 0.11, filter: 'lowpass', ff: 1400 });
      tone(o, { type: 'sawtooth', f: 220, t: t, a: 0.01, h: 0.8, d: 0.12, v: 0.05, filter: 'lowpass', ff: 2000 });
      return 1.0;
    },
    crowd_cheer: function (o, t) {
      var fm = [700, 1400, 2600];
      for (var i = 0; i < fm.length; i++) {
        noise(o, { t: t + i * 0.03, a: 0.3, h: 0.6, d: 1.0, v: 0.22 - i * 0.05, ft: 'bandpass', f: fm[i], f1: fm[i] * 0.85, q: 1.2 });
      }
      for (var k = 0; k < 7; k++) { // ıslıklar / bağırışlar
        var tt = t + rand(0.1, 1.2), f = rand(1600, 2600);
        tone(o, { type: 'sine', f: f, f1: f * rand(1.1, 1.35), t: tt, a: 0.03, d: rand(0.2, 0.4), v: 0.025 });
      }
      for (var c = 0; c < 10; c++) { // alkış
        noise(o, { t: t + rand(0.05, 1.5), a: 0.001, d: 0.02, v: 0.06, ft: 'bandpass', f: rand(1200, 2500), q: 1.5 });
      }
      return 2.0;
    },
    crowd_ooh: function (o, t) {
      noise(o, { t: t, a: 0.2, h: 0.2, d: 0.7, v: 0.25, ft: 'bandpass', f: 420, f1: 520, q: 3 });
      noise(o, { t: t, a: 0.2, h: 0.2, d: 0.6, v: 0.1, ft: 'bandpass', f: 900, f1: 750, q: 3 });
      for (var i = 0; i < 6; i++) {
        var f = rand(170, 260);
        tone(o, { type: 'sawtooth', f: f, f1: f * 1.18, slide: 0.35, t: t + rand(0, 0.08), a: 0.15, h: 0.15, d: 0.6, v: 0.025, filter: 'lowpass', ff: 650, fq: 1 });
      }
      return 1.2;
    },
    win: function (o, t) { // kısa fanfar
      notes(o, t, [523.25, 659.25, 783.99], 0.11, { d: 0.12, v: 0.1, ff: 2600 });
      var c = t + 0.36;
      notes(o, c, [1046.5], 0, { h: 0.5, d: 0.5, v: 0.1, ff: 3000 });
      notes(o, c, [659.25], 0, { h: 0.5, d: 0.5, v: 0.07, ff: 2400 });
      notes(o, c, [783.99], 0, { h: 0.5, d: 0.5, v: 0.07, ff: 2400 });
      ring(o, c, 1046.5 * 1.5, 0.05, 1.0, 3);
      thud(o, c, 130, 60, 0.4, 0.2);
      return 1.5;
    },
    lose: function (o, t) {
      notes(o, t, [392, 369.99, 349.23], 0.22, { d: 0.22, v: 0.09, ff: 1400 });
      tone(o, { type: 'sawtooth', f: 329.63, f1: 300, t: t + 0.66, a: 0.02, h: 0.3, d: 0.6, v: 0.09, filter: 'lowpass', ff: 1200, vib: 5, vibD: 5 });
      tone(o, { type: 'sine', f: 420, f1: 50, slide: 1.0, t: t + 0.7, a: 0.05, d: 1.0, v: 0.12 }); // güç kesilmesi
      return 1.8;
    },
    ui_click: function (o, t) {
      noise(o, { t: t, a: 0.001, d: 0.015, v: 0.9, ft: 'bandpass', f: 3500, q: 1.5 });
      tone(o, { type: 'triangle', f: 1800, t: t, a: 0.001, d: 0.035, v: 0.22 });
      return 0.08;
    },
    ui_drop: function (o, t) { // tatmin edici mekanik oturma / cıvata
      noise(o, { t: t, a: 0.001, d: 0.012, v: 0.35, ft: 'highpass', f: 3000, q: 1 });
      thud(o, t, 230, 110, 0.45, 0.07);
      ring(o, t, 1400, 0.05, 0.18, 3);
      var l = t + 0.045;
      noise(o, { t: l, a: 0.001, d: 0.02, v: 0.3, ft: 'bandpass', f: 2200, q: 3 });
      thud(o, l, 320, 200, 0.25, 0.04);
      return 0.3;
    },
    ui_remove: function (o, t) { // cıvata sökme (cırcır)
      var tt = t;
      for (var i = 0; i < 5; i++) {
        noise(o, { t: tt, a: 0.001, d: 0.012, v: 0.22 - i * 0.025, ft: 'bandpass', f: 2800 - i * 150, q: 4 });
        tt += 0.035 + i * 0.012;
      }
      tone(o, { type: 'triangle', f: 900, f1: 480, t: t, a: 0.01, d: 0.25, v: 0.05 });
      thud(o, tt, 200, 120, 0.2, 0.05);
      return 0.4;
    },
    ui_error: function (o, t) {
      tone(o, { type: 'square', f: 180, t: t, a: 0.002, h: 0.06, d: 0.04, v: 0.1, filter: 'lowpass', ff: 1200 });
      tone(o, { type: 'square', f: 150, t: t + 0.13, a: 0.002, h: 0.08, d: 0.06, v: 0.1, filter: 'lowpass', ff: 1200 });
      return 0.32;
    }
  };

  // ---------------- Ses (voice) yönetimi ----------------
  function cleanupVoices(now) {
    for (var i = voices.length - 1; i >= 0; i--) if (voices[i].end <= now) voices.splice(i, 1);
  }

  function killVoice(v) {
    try {
      var t = ctx.currentTime;
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setValueAtTime(v.gain.gain.value, t);
      v.gain.gain.linearRampToValueAtTime(0, t + 0.03);
      setTimeout(function () { try { v.gain.disconnect(); } catch (e) { /* yoksay */ } }, 80);
    } catch (e) { /* yoksay */ }
  }

  function makeRoom(now) {
    while (voices.length >= MAX_VOICES) {
      var worst = 0, worstScore = Infinity;
      for (var i = 0; i < voices.length; i++) {
        var score = voices[i].vol * (1 + (voices[i].start - now) * 2); // eski ve sessiz olan önce gider
        if (score < worstScore) { worstScore = score; worst = i; }
      }
      killVoice(voices[worst]);
      voices.splice(worst, 1);
    }
  }

  function connectPan(node, dest, pan) {
    if (pan && ctx.createStereoPanner) {
      try {
        var p = ctx.createStereoPanner();
        p.pan.value = pan;
        node.connect(p); p.connect(dest);
        return p;
      } catch (e) { /* yoksay */ }
    }
    node.connect(dest);
    return null;
  }

  function play(name, opts) {
    if (muted || !SOUNDS.hasOwnProperty(name)) return;
    if (!ctx || !running()) return; // bağlam ilk kullanıcı hareketinde (unlock) kurulur
    opts = opts || {};
    var vol = clamp(num(opts.volume, 1), 0, 1);
    if (vol < 0.01) return;

    var ms = nowMs();
    if (lastPlay[name] && ms - lastPlay[name] < THROTTLE_MS) return;
    lastPlay[name] = ms;

    var now = ctx.currentTime;
    cleanupVoices(now);
    makeRoom(now);

    try {
      var vg = ctx.createGain();
      vg.gain.value = vol;
      connectPan(vg, sfxBus, clamp(num(opts.pan, 0), -1, 1));
      var t = now + 0.005;
      R = clamp(num(opts.rate, 1), 0.25, 4);
      var dur = SOUNDS[name](vg, t, opts) || 0.5;
      voices.push({ gain: vg, end: t + dur + 0.1, vol: vol, start: now });
      setTimeout(function () { try { vg.disconnect(); } catch (e) { /* yoksay */ } }, (dur + 0.5) * 1000);
    } catch (err) {
      if (window.console) console.warn('[RobotAudio] ' + name + ' çalınamadı:', err);
    } finally { R = 1; }
  }

  // ---------------- Döngüler (sürekli sesler) ----------------
  // Her kurucu: { srcs:[başlatılacak/durdurulacak kaynaklar], scaled:[[param, taban, üs]], level(rate) }
  // param hedefi = taban * rate^üs.
  function loopNoise() {
    var s = ctx.createBufferSource();
    s.buffer = noiseBuf; s.loop = true;
    return s;
  }
  function osc(type, f) { var o = ctx.createOscillator(); o.type = type; o.frequency.value = f; return o; }
  function filt(type, f, q) { var b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  function gain(v) { var g = ctx.createGain(); g.gain.value = v; return g; }
  // AM: LFO ile kazancı salındır (taban v, derinlik dep)
  function amLfo(g, f, v, dep) {
    var l = osc('sine', f), lg = gain(dep);
    g.gain.value = v;
    l.connect(lg); lg.connect(g.gain);
    return l;
  }

  var LOOPS = {
    spinner: function (out) { // yükselen vınlama, perde ∝ rate
      var o1 = osc('sawtooth', 140), o2 = osc('sine', 560), o3 = osc('sine', 1130), nz = loopNoise();
      var bp = filt('bandpass', 900, 2), nbp = filt('bandpass', 1200, 1);
      var g1 = gain(0.35), g2 = gain(0.12), g3 = gain(0.05), gn = gain(0.18);
      var am = gain(1), lfo = amLfo(am, 18, 0.8, 0.2);
      o1.connect(bp); bp.connect(g1); o2.connect(g2); o3.connect(g3); nz.connect(nbp); nbp.connect(gn);
      g1.connect(am); g2.connect(am); g3.connect(am); gn.connect(am); am.connect(out);
      return {
        srcs: [o1, o2, o3, nz, lfo],
        scaled: [[o1.frequency, 140, 1], [o2.frequency, 560, 1], [o3.frequency, 1130, 1], [bp.frequency, 900, 1], [nbp.frequency, 1200, 1], [lfo.frequency, 18, 1]],
        level: function (r) { return 0.45 * (0.55 + 0.45 * r); }
      };
    },
    motor: function (out) { // elektrikli sürüş uğultusu
      var o1 = osc('sawtooth', 48), o2 = osc('square', 96.5), o3 = osc('sine', 740);
      var lp = filt('lowpass', 380, 3);
      var g1 = gain(0.4), g2 = gain(0.15), g3 = gain(0.035);
      var am = gain(1), lfo = amLfo(am, 24, 0.9, 0.1);
      o1.connect(g1); o2.connect(g2); g1.connect(lp); g2.connect(lp); lp.connect(am); o3.connect(g3); g3.connect(am); am.connect(out);
      return {
        srcs: [o1, o2, o3, lfo],
        scaled: [[o1.frequency, 48, 1], [o2.frequency, 96.5, 1], [o3.frequency, 740, 1], [lp.frequency, 380, 1.2], [lfo.frequency, 24, 1]],
        level: function (r) { return 0.2 * (0.6 + 0.4 * r); }
      };
    },
    saw_loop: function (out) { // dönen testere
      var o1 = osc('sawtooth', 210), nz = loopNoise();
      var hp = filt('highpass', 400, 0.7), nbp = filt('bandpass', 3800, 4);
      var g1 = gain(0.18), gn = gain(0.4);
      var am = gain(1), lfo = amLfo(am, 33, 0.7, 0.3);
      o1.connect(hp); hp.connect(g1); nz.connect(nbp); nbp.connect(gn);
      g1.connect(am); gn.connect(am); am.connect(out);
      return {
        srcs: [o1, nz, lfo],
        scaled: [[o1.frequency, 210, 1], [nbp.frequency, 3800, 0.6], [lfo.frequency, 33, 1]],
        level: function (r) { return 0.2 * (0.6 + 0.4 * r); }
      };
    },
    crowd: function (out) { // sessiz seyirci uğultusu
      var n1 = loopNoise(), n2 = loopNoise();
      var b1 = filt('bandpass', 650, 0.8), b2 = filt('bandpass', 1900, 1.4), lp = filt('lowpass', 2600, 0.5);
      var g1 = gain(1), g2 = gain(1);
      var l1 = amLfo(g1, 0.13, 0.5, 0.15), l2 = amLfo(g2, 0.21, 0.22, 0.08);
      n1.connect(b1); b1.connect(g1); n2.connect(b2); b2.connect(g2);
      g1.connect(lp); g2.connect(lp); lp.connect(out);
      return {
        srcs: [n1, n2, l1, l2],
        scaled: [[b1.frequency, 650, 0.4], [b2.frequency, 1900, 0.4]],
        level: function (r) { return 0.12 * (0.7 + 0.3 * r); }
      };
    }
  };

  function ramp(param, v, tc) {
    try {
      var t = ctx.currentTime;
      if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t); else param.cancelScheduledValues(t);
      param.setTargetAtTime(v, t, tc);
    } catch (e) { /* yoksay */ }
  }

  function applyLoop(L, opts) {
    if (typeof opts.rate === 'number' && isFinite(opts.rate)) L.rate = clamp(opts.rate, 0.3, 3);
    if (typeof opts.volume === 'number' && isFinite(opts.volume)) L.vol = clamp(opts.volume, 0, 1);
    if (typeof opts.pan === 'number' && isFinite(opts.pan)) L.pan = clamp(opts.pan, -1, 1);
    var r = L.rate;
    for (var i = 0; i < L.scaled.length; i++) {
      var s = L.scaled[i];
      ramp(s[0], nyq(s[1] * Math.pow(r, s[2])), 0.06);
    }
    ramp(L.gain.gain, L.level(r) * L.vol, 0.05);
    if (L.panner) ramp(L.panner.pan, L.pan, 0.05);
  }

  function loop(id, name, opts) {
    opts = opts || {};
    if (id == null) return;
    id = String(id);
    if (opts.on === false) { stopLoop(id); return; }
    if (!LOOPS.hasOwnProperty(name)) return;
    if (!ctx) return; // kilit açılmadan önce yok sayılır; loop() her çağrıda başlat/güncelle olduğundan sonra kurulur
    var L = loops[id];
    if (L && L.name !== name) { stopLoop(id); L = null; }
    try {
      if (!L) {
        // sınır: en eski döngüyü kapat
        var ids = Object.keys(loops);
        if (ids.length >= MAX_LOOPS) {
          var oldest = ids[0];
          for (var k = 1; k < ids.length; k++) if (loops[ids[k]].seq < loops[oldest].seq) oldest = ids[k];
          stopLoop(oldest);
        }
        var g = ctx.createGain();
        g.gain.value = 0;
        var panner = null;
        if (ctx.createStereoPanner) {
          try { panner = ctx.createStereoPanner(); g.connect(panner); panner.connect(loopBus); } catch (e) { panner = null; }
        }
        if (!panner) g.connect(loopBus);
        var spec = LOOPS[name](g);
        L = { id: id, name: name, seq: ++loopSeq, gain: g, panner: panner, srcs: spec.srcs, scaled: spec.scaled, level: spec.level, rate: 1, vol: 1, pan: 0 };
        // başlangıç parametrelerini anında ayarla (kayma olmadan)
        var r0 = clamp(num(opts.rate, 1), 0.3, 3);
        for (var i = 0; i < L.scaled.length; i++) L.scaled[i][0].value = nyq(L.scaled[i][1] * Math.pow(r0, L.scaled[i][2]));
        var t = ctx.currentTime;
        for (var j = 0; j < L.srcs.length; j++) {
          if (L.srcs[j].buffer) L.srcs[j].start(t, Math.random() * 2); else L.srcs[j].start(t);
        }
        loops[id] = L;
      }
      applyLoop(L, opts);
    } catch (err) {
      if (window.console) console.warn('[RobotAudio] döngü ' + name + ' başlatılamadı:', err);
    }
  }

  function stopLoop(id) {
    if (id == null) return;
    id = String(id);
    var L = loops[id];
    if (!L) return;
    delete loops[id];
    try {
      var t = ctx.currentTime;
      L.gain.gain.cancelScheduledValues(t);
      L.gain.gain.setTargetAtTime(0, t, 0.04);
      for (var i = 0; i < L.srcs.length; i++) { try { L.srcs[i].stop(t + 0.35); } catch (e) { /* yoksay */ } }
      setTimeout(function () {
        try { L.gain.disconnect(); } catch (e) { /* yoksay */ }
        try { if (L.panner) L.panner.disconnect(); } catch (e) { /* yoksay */ }
      }, 500);
    } catch (e) { /* yoksay */ }
  }

  function stopAllLoops() {
    var ids = Object.keys(loops);
    for (var i = 0; i < ids.length; i++) stopLoop(ids[i]);
  }

  // ---------------- Müzik (prosedürel endüstriyel/elektronik) ----------------
  var MUSIC = {
    menu: { bpm: 92, roots: [55.00, 43.65, 65.41, 49.00], // A1 F1 C2 G1
      chords: [[220, 261.63, 329.63], [174.61, 220, 261.63], [196, 261.63, 329.63], [196, 246.94, 293.66]] },
    battle: { bpm: 132, roots: [41.20, 41.20, 32.70, 36.71] } // E1 E1 C1 D1
  };

  function mKick(b, t, v) {
    tone(b, { type: 'sine', f: 150, f1: 42, slide: 0.12, t: t, a: 0.002, d: 0.28, v: v, noR: true });
    noise(b, { t: t, a: 0.001, d: 0.01, v: v * 0.3, ft: 'highpass', f: 3000, q: 0.7 });
  }
  function mHat(b, t, v, open) {
    noise(b, { t: t, a: 0.001, d: open ? 0.12 : 0.03, v: v, ft: 'highpass', f: 7000, q: 0.7 });
  }
  function mClank(b, t, v) {
    noise(b, { t: t, a: 0.001, d: 0.12, v: v, ft: 'bandpass', f: 1800, q: 1 });
    tone(b, { type: 'sine', f: 330, f1: 160, t: t, a: 0.001, d: 0.1, v: v * 0.6, noR: true });
    ring(b, t, 523, v * 0.25, 0.25, 3);
  }
  function mBass(b, t, f, v, d, ff) {
    tone(b, { type: 'sawtooth', f: f, t: t, a: 0.004, d: d, v: v, filter: 'lowpass', ff: ff, ff1: ff * 0.4, fq: 6, noR: true });
    tone(b, { type: 'square', f: f * 0.5, t: t, a: 0.004, d: d, v: v * 0.4, filter: 'lowpass', ff: 250, noR: true });
  }

  var BATTLE_BASS = [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 2, 1]; // 2 = oktav
  function battleStep(m, b, t, s, bar) {
    var root = MUSIC.battle.roots[bar % 4] * 2;
    var sd = 60 / m.bpm / 4;
    if (s % 4 === 0 || (s === 14 && bar % 2 === 1)) mKick(b, t, 0.55);
    if (s === 4 || s === 12) mClank(b, t, 0.28);
    if (s % 2 === 1) mHat(b, t, 0.05, false);
    if (s === 2 || s === 6 || s === 10 || s === 14) mHat(b, t, 0.06, true);
    var bn = BATTLE_BASS[s];
    if (bn) mBass(b, t, root * bn, 0.13, sd * 0.9, 700 + (bar % 4) * 120);
    if (bar % 2 === 0 && (s === 0 || s === 3 || s === 6)) { // güç akoru stab
      tone(b, { type: 'square', f: root * 4, t: t, a: 0.004, d: 0.12, v: 0.035, filter: 'lowpass', ff: 1800, noR: true });
      tone(b, { type: 'square', f: root * 6, t: t, a: 0.004, d: 0.12, v: 0.03, filter: 'lowpass', ff: 1800, noR: true });
    }
    if (s === 15 && bar % 4 === 3) noise(b, { t: t, a: sd * 2, d: 0.08, v: 0.1, ft: 'bandpass', f: 600, f1: 5000, q: 2 });
  }

  function menuStep(m, b, t, s, bar) {
    var conf = MUSIC.menu, ci = Math.floor(bar / 2) % 4;
    var root = conf.roots[ci] * 2;
    var sd = 60 / m.bpm / 4;
    if (s === 0 || s === 10) mKick(b, t, 0.32);
    if (s === 4 || s === 12) mHat(b, t, 0.035, true);
    if (s % 2 === 0) mBass(b, t, root, 0.08, sd * 1.6, 380);
    if (s === 0 && bar % 2 === 0) { // pad
      var ch = conf.chords[ci], len = sd * 32;
      for (var i = 0; i < ch.length; i++) {
        tone(b, { type: 'triangle', f: ch[i], t: t, a: 1.2, h: len - 2.2, d: 1.6, v: 0.04, detune: rand(-7, 7), filter: 'lowpass', ff: 900, noR: true });
      }
    }
    if ((s === 6 || s === 14) && Math.random() < 0.35) { // metalik ping
      var chd = conf.chords[ci];
      ring(b, t, chd[Math.floor(Math.random() * chd.length)] * 2, 0.03, 0.9, 2);
    }
  }

  function musicTick() {
    var m = music;
    if (!m || !ctx || ctx.state !== 'running') return;
    var now = ctx.currentTime;
    var sd = 60 / m.bpm / 4;
    if (m.next < now - 0.5) m.next = now + 0.05; // uzun askıdan sonra yakala
    while (m.next < now + 0.3) {
      var s = m.step % 16, bar = Math.floor(m.step / 16);
      if (!muted) {
        try { (m.kind === 'battle' ? battleStep : menuStep)(m, m.bus, m.next, s, bar); } catch (e) { /* yoksay */ }
      }
      m.step++;
      m.next += sd;
    }
  }

  function fadeOutMusic(m) {
    if (!m) return;
    clearInterval(m.timer);
    try {
      var t = ctx.currentTime;
      m.bus.gain.cancelScheduledValues(t);
      m.bus.gain.setValueAtTime(Math.max(0.0001, m.bus.gain.value), t);
      m.bus.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      setTimeout(function () { try { m.bus.disconnect(); } catch (e) { /* yoksay */ } }, 1800);
    } catch (e) { /* yoksay */ }
  }

  function startMusic(kind) {
    kind = kind === 'battle' ? 'battle' : 'menu';
    wantMusic = kind;
    if (!ctx) return; // unlock sonrası otomatik başlar
    if (music && music.kind === kind) return;
    if (!running()) return; // kilit açılınca yeniden denenir
    if (music) { fadeOutMusic(music); music = null; }
    var bus = ctx.createGain();
    var t = ctx.currentTime;
    bus.gain.setValueAtTime(0.0001, t);
    bus.gain.exponentialRampToValueAtTime(1, t + 1.5);
    bus.connect(musicBus);
    music = { kind: kind, bpm: MUSIC[kind].bpm, bus: bus, step: 0, next: t + 0.1, timer: null };
    music.timer = setInterval(musicTick, 100);
    musicTick();
  }

  function stopMusic() {
    wantMusic = null;
    var m = music;
    music = null;
    if (m && ctx) fadeOutMusic(m);
  }

  // Müziği kıs (0..1 çarpanı); duraklatma, sonuç ekranı vb.
  function duck(level) {
    duckLevel = clamp(num(level, 1), 0, 1);
    if (!ctx || !musicBus) return;
    var t = ctx.currentTime;
    musicBus.gain.cancelScheduledValues(t);
    musicBus.gain.setValueAtTime(musicBus.gain.value, t);
    musicBus.gain.linearRampToValueAtTime(MUSIC_LEVEL * duckLevel, t + 0.3);
  }

  // ---------------- Ayarlar ----------------
  function setMuted(v) {
    muted = !!v;
    writeMuted(muted);
    if (!ctx || !master) return;
    var t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    master.gain.linearRampToValueAtTime(muted ? 0 : 1, t + 0.08);
  }
  function isMuted() { return muted; }

  // ---------------- Test yardımcıları ----------------
  function debug() {
    if (ctx) cleanupVoices(ctx.currentTime);
    return { state: ctx ? ctx.state : 'none', voices: voices.length, loops: Object.keys(loops).length, music: music ? music.kind : null };
  }

  // Bir sesi/döngüyü OfflineAudioContext'te aynı ana zincirle işler → Promise<{peak, rms, dur}>
  function renderOffline(name, opts) {
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return Promise.reject(new Error('OfflineAudioContext yok'));
    opts = opts || {};
    var isLoop = LOOPS.hasOwnProperty(name);
    if (!isLoop && !SOUNDS.hasOwnProperty(name)) return Promise.reject(new Error('bilinmeyen: ' + name));
    var sr = 44100, secs = isLoop ? 1.5 : 2.5;
    var oc = new OAC(2, Math.floor(sr * secs), sr);
    var save = { ctx: ctx, nb: noiseBuf };
    ctx = oc; noiseBuf = makeNoise(oc);
    try {
      var m = buildChain(oc);
      var bus = oc.createGain();
      bus.gain.value = isLoop ? LOOP_LEVEL : SFX_LEVEL;
      bus.connect(m);
      if (isLoop) {
        var g = oc.createGain();
        g.connect(bus);
        var spec = LOOPS[name](g), r = clamp(num(opts.rate, 1), 0.3, 3);
        g.gain.value = spec.level(r) * clamp(num(opts.volume, 1), 0, 1);
        spec.scaled.forEach(function (s) { s[0].value = nyq(s[1] * Math.pow(r, s[2])); });
        spec.srcs.forEach(function (s) { s.start(0); });
      } else {
        var vg = oc.createGain(); vg.gain.value = clamp(num(opts.volume, 1), 0, 1); vg.connect(bus);
        R = clamp(num(opts.rate, 1), 0.25, 4);
        SOUNDS[name](vg, 0.01, opts);
      }
    } finally { R = 1; ctx = save.ctx; noiseBuf = save.nb; }
    return oc.startRendering().then(function (buf) {
      var peak = 0, sum = 0, n = 0;
      for (var c = 0; c < buf.numberOfChannels; c++) {
        var d = buf.getChannelData(c);
        for (var i = 0; i < d.length; i++) { var a = Math.abs(d[i]); if (a > peak) peak = a; sum += d[i] * d[i]; n++; }
      }
      return { peak: peak, rms: Math.sqrt(sum / n), dur: secs };
    });
  }

  window.RobotAudio = {
    unlock: unlock,
    play: play,
    loop: loop,
    stopLoop: stopLoop,
    stopAllLoops: stopAllLoops,
    setMuted: setMuted,
    isMuted: isMuted,
    isRunning: running,
    startMusic: startMusic,
    stopMusic: stopMusic,
    duck: duck,
    supported: !!AC,
    names: Object.keys(SOUNDS),
    loopNames: Object.keys(LOOPS),
    _debug: debug,
    _render: renderOffline
  };
})();
