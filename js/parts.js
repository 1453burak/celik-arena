/* Çelik Arena - parça kataloğu, tasarım doğrulama ve robot çizimleri (Oyun Motoru modülü)
 *
 * Koordinatlar: robotun yerel düzleminde ön = -y (ekranda yukarı), sağ = +x.
 * drawRobot(..., angle): angle = 0 iken robot yukarı bakar; pozitif açı saat yönünde döndürür.
 * slotPosition() normalize {x,y} döndürür (-1..1). Piksel konumu:
 *   px = cx + x * (chassis.size.w / 2) * scale,  py = cy + y * (chassis.size.h / 2) * scale   (angle = 0 için)
 * Kolaylık için RobotEngine.slotScreenPos(design|chassisId, slotId, cx, cy, scale, angle) de vardır.
 */
(function () {
  'use strict';
  var RE = window.RobotEngine = window.RobotEngine || {};
  var MAX_WEIGHT = 120;
  var PI = Math.PI, PI2 = Math.PI * 2;

  // ================= şasiler =================
  // baseArmor: zırh plakası yokken o yanın doğal hasar azaltımı (0..1)
  RE.CHASSIS = [
    {
      id: 'kutu', name: 'Kutu', shape: 'box', weight: 22, hp: 260,
      desc: 'Dengeli kutu gövde. Her yana zırh takılabilir, önde ve arkada silah yuvası var.',
      size: { w: 60, h: 70 }, baseArmor: { front: 0.08, rear: 0.08, left: 0.08, right: 0.08 },
      slots: [
        { id: 'front', name: 'Ön', accepts: ['weapon', 'armor'], x: 0, y: -0.92, side: 'front' },
        { id: 'top', name: 'Üst', accepts: ['weapon'], x: 0, y: -0.2, side: 'top' },
        { id: 'left', name: 'Sol', accepts: ['armor'], x: -0.88, y: 0, side: 'left' },
        { id: 'right', name: 'Sağ', accepts: ['armor'], x: 0.88, y: 0, side: 'right' },
        { id: 'rear', name: 'Arka', accepts: ['armor', 'weapon'], x: 0, y: 0.92, side: 'rear' },
        { id: 'core', name: 'Çekirdek', accepts: ['core'], x: 0, y: 0.42, side: 'center' },
        { id: 'drive', name: 'Sürüş', accepts: ['drive'], x: -0.52, y: 0.62, side: 'center' },
        { id: 'extra', name: 'Ekstra', accepts: ['extra'], x: 0.52, y: 0.62, side: 'center' }
      ]
    },
    {
      id: 'kama', name: 'Kama', shape: 'wedge', weight: 18, hp: 220, builtinWedge: true,
      desc: 'Alçak ve hafif. Önünde hazır bir kama var: rakibin altına girip tutunmasını azaltır.',
      size: { w: 62, h: 66 }, baseArmor: { front: 0.2, rear: 0.05, left: 0.06, right: 0.06 },
      slots: [
        { id: 'front', name: 'Ön', accepts: ['weapon'], x: 0, y: -0.9, side: 'front' },
        { id: 'top', name: 'Üst', accepts: ['weapon'], x: 0, y: -0.05, side: 'top' },
        { id: 'left', name: 'Sol', accepts: ['armor'], x: -0.9, y: 0.35, side: 'left' },
        { id: 'right', name: 'Sağ', accepts: ['armor'], x: 0.9, y: 0.35, side: 'right' },
        { id: 'rear', name: 'Arka', accepts: ['armor'], x: 0, y: 0.92, side: 'rear' },
        { id: 'core', name: 'Çekirdek', accepts: ['core'], x: 0, y: 0.48, side: 'center' },
        { id: 'drive', name: 'Sürüş', accepts: ['drive'], x: -0.5, y: 0.7, side: 'center' },
        { id: 'extra', name: 'Ekstra', accepts: ['extra'], x: 0.5, y: 0.7, side: 'center' }
      ]
    },
    {
      id: 'disk', name: 'Disk', shape: 'round', weight: 24, hp: 250, spinnerBonus: 1.2,
      desc: 'Yuvarlak gövde. Yan yuvası yok ama üst yuvadaki döner silah %20 daha güçlü vurur.',
      size: { w: 66, h: 66 }, baseArmor: { front: 0.14, rear: 0.14, left: 0.14, right: 0.14 },
      slots: [
        { id: 'top', name: 'Merkez', accepts: ['weapon'], x: 0, y: -0.05, side: 'top' },
        { id: 'front', name: 'Ön', accepts: ['armor', 'weapon'], x: 0, y: -0.86, side: 'front' },
        { id: 'rear', name: 'Arka', accepts: ['armor'], x: 0, y: 0.86, side: 'rear' },
        { id: 'core', name: 'Çekirdek', accepts: ['core'], x: 0, y: 0.45, side: 'center' },
        { id: 'drive', name: 'Sürüş', accepts: ['drive'], x: -0.5, y: 0.5, side: 'center' },
        { id: 'extra', name: 'Ekstra', accepts: ['extra'], x: 0.5, y: 0.5, side: 'center' }
      ]
    },
    {
      id: 'uzun', name: 'Uzun Kasa', shape: 'long', weight: 32, hp: 330,
      desc: 'Ağır ve uzun gövde. Yanlara da silah takılabilir, iki ekstra yuvası var.',
      size: { w: 64, h: 90 }, baseArmor: { front: 0.1, rear: 0.1, left: 0.1, right: 0.1 },
      slots: [
        { id: 'front', name: 'Ön', accepts: ['weapon', 'armor'], x: 0, y: -0.93, side: 'front' },
        { id: 'top', name: 'Üst', accepts: ['weapon'], x: 0, y: -0.3, side: 'top' },
        { id: 'left', name: 'Sol', accepts: ['armor', 'weapon'], x: -0.88, y: 0, side: 'left' },
        { id: 'right', name: 'Sağ', accepts: ['armor', 'weapon'], x: 0.88, y: 0, side: 'right' },
        { id: 'rear', name: 'Arka', accepts: ['armor', 'weapon'], x: 0, y: 0.93, side: 'rear' },
        { id: 'core', name: 'Çekirdek', accepts: ['core'], x: 0, y: 0.25, side: 'center' },
        { id: 'drive', name: 'Sürüş', accepts: ['drive'], x: -0.5, y: 0.66, side: 'center' },
        { id: 'extra', name: 'Ekstra', accepts: ['extra'], x: 0.5, y: 0.66, side: 'center' },
        { id: 'extra2', name: 'Ekstra 2', accepts: ['extra'], x: 0, y: 0.62, side: 'center' }
      ]
    }
  ];

  // ================= parçalar =================
  // stats alanları motor tarafından kullanılır. Silah 'kind': spinner, drum, flipper, hammer, saw, crusher, spike, wedge
  RE.PARTS = [
    // --- sürüş ---
    { id: 'tekerlek2', name: '2 Tekerlek', category: 'drive', weight: 8, price: 80, rarity: 'yaygın',
      desc: 'Hafif ve çevik. Çok hızlı döner ama tutunması zayıf, itişmede kaybeder.',
      stats: { speed: 1.08, turn: 1.4, accel: 1.05, grip: 0.8, strafe: 0, hp: 60 } },
    { id: 'tekerlek4', name: '4 Tekerlek', category: 'drive', weight: 12, price: 120, rarity: 'yaygın',
      desc: 'Her işe yarar dengeli sürüş.',
      stats: { speed: 1.0, turn: 1.0, accel: 1.0, grip: 1.0, strafe: 0, hp: 90 } },
    { id: 'tekerlek6', name: '6 Tekerlek', category: 'drive', weight: 16, price: 160, rarity: 'nadir',
      desc: 'Altı teker: iyi tutunur ve dayanıklıdır, dönüşü biraz ağır.',
      stats: { speed: 0.96, turn: 0.88, accel: 0.95, grip: 1.25, strafe: 0, hp: 125 } },
    { id: 'palet', name: 'Palet', category: 'drive', weight: 20, price: 200, rarity: 'nadir',
      desc: 'Paletler: itişmede rakipsiz, çok dayanıklı. Yavaş ve hantal döner.',
      stats: { speed: 0.82, turn: 0.75, accel: 0.85, grip: 1.55, strafe: 0, hp: 160 } },
    { id: 'omni', name: 'Omni Teker', category: 'drive', weight: 11, price: 180, rarity: 'nadir',
      desc: 'Çapraz makaralı tekerler: yana kayarak hareket edebilir. Kaygan, kolay itilir.',
      stats: { speed: 0.96, turn: 1.15, accel: 1.0, grip: 0.72, strafe: 0.75, hp: 70 } },

    // --- zırh ---
    { id: 'aluminyum_zirh', name: 'Alüminyum Zırh', category: 'armor', weight: 4, price: 40, rarity: 'yaygın',
      desc: 'Çok hafif, koruması az.', stats: { hp: 70, reduce: 0.18, material: 'aluminyum' } },
    { id: 'kompozit_zirh', name: 'Kompozit Zırh', category: 'armor', weight: 6, price: 110, rarity: 'nadir',
      desc: 'Darbe emici katmanlar: döner silahlara karşı çok iyi, testere ve kıskaca karşı zayıf.',
      stats: { hp: 90, reduce: 0.26, vsSpin: 0.16, vsCut: -0.12, material: 'kompozit' } },
    { id: 'titanyum_zirh', name: 'Titanyum Zırh', category: 'armor', weight: 8, price: 150, rarity: 'nadir',
      desc: 'Hafifliğine göre çok sağlam.', stats: { hp: 120, reduce: 0.33, material: 'titanyum' } },
    { id: 'celik_zirh', name: 'Çelik Zırh', category: 'armor', weight: 11, price: 70, rarity: 'yaygın',
      desc: 'En dayanıklı plaka ama ağır.', stats: { hp: 155, reduce: 0.4, material: 'celik' } },

    // --- silah ---
    { id: 'yatay_bicak', name: 'Yatay Döner Bıçak', category: 'weapon', weight: 26, price: 300, rarity: 'efsane',
      desc: 'Ağır yatay bıçak. Tam devirde yıkıcı vurur ve rakibi savurur; vuruştan sonra devir düşer.',
      stats: { kind: 'spinner', dmg: 74, spinUp: 2.5, knock: 330, recoil: 0.45, drop: 0.6, reach: 12, radius: 16, energy: 16, protrude: 10, hp: 120, dps: 34 } },
    { id: 'mini_bicak', name: 'Mini Döner Disk', category: 'weapon', weight: 12, price: 150, rarity: 'yaygın',
      desc: 'Küçük ve hızlı dönen disk. Çabuk devir alır, orta hasar.',
      stats: { kind: 'spinner', dmg: 34, spinUp: 1.1, knock: 140, recoil: 0.35, drop: 0.45, reach: 8, radius: 11, energy: 7, protrude: 7, hp: 85, dps: 21 } },
    { id: 'tambur', name: 'Dikey Tambur', category: 'weapon', weight: 20, price: 240, rarity: 'nadir',
      desc: 'Dikey dönen dişli tambur. Rakibi havaya fırlatır, bazen ters çevirir.',
      stats: { kind: 'drum', dmg: 38, spinUp: 1.8, knock: 180, recoil: 0.3, drop: 0.5, flip: 0.1, reach: 10, radius: 15, energy: 12, protrude: 9, hp: 135, dps: 30 } },
    { id: 'firlatici', name: 'Kaldıraç Fırlatıcı', category: 'weapon', weight: 16, price: 200, rarity: 'nadir',
      desc: 'Pnömatik kaldıraç. Rakibi havaya atar ve sıkça ters çevirir. Hasarı düşük.',
      stats: { kind: 'flipper', dmg: 12, cooldown: 2.0, flip: 0.22, launch: 360, reach: 12, radius: 18, energy: 18, protrude: 9, hp: 115, dps: 10 } },
    { id: 'cekic', name: 'Darbe Çekici', category: 'weapon', weight: 18, price: 210, rarity: 'nadir',
      desc: 'Üstten inen ağır çekiç. Zırhın büyük kısmını deler, parçalara zarar verir.',
      stats: { kind: 'hammer', dmg: 48, period: 1.0, pierce: 0.7, reach: 30, radius: 15, energy: 12, protrude: 0, hp: 110, dps: 30 } },
    { id: 'testere', name: 'Daire Testere', category: 'weapon', weight: 14, price: 170, rarity: 'yaygın',
      desc: 'Temas ettiği sürece keser. Zırh plakalarını hızla parçalar, kıvılcım saçar.',
      stats: { kind: 'saw', dps: 60, reach: 12, radius: 13, energy: 7, protrude: 8, hp: 90 } },
    { id: 'ezici', name: 'Ezici Kıskaç', category: 'weapon', weight: 24, price: 260, rarity: 'efsane',
      desc: 'Rakibi yakalar, sıkıştırır ve sürükler. Zırhın yarısını deler.',
      stats: { kind: 'crusher', dps: 28, hold: 1.6, cooldown: 2.0, pierce: 0.5, reach: 14, radius: 20, energy: 20, protrude: 12, hp: 140 } },
    { id: 'mizrak', name: 'Çelik Mızrak', category: 'weapon', weight: 8, price: 90, rarity: 'yaygın',
      desc: 'Hafif sivri mızrak. Hızlı çarpışlarda zırhı deler; hız ne kadar yüksekse o kadar acıtır.',
      stats: { kind: 'spike', dmg: 0.5, minSpeed: 40, pierce: 0.6, reach: 6, radius: 12, protrude: 16, hp: 100, dps: 18 } },
    { id: 'yer_kamasi', name: 'Yer Kaması', category: 'weapon', weight: 7, price: 60, rarity: 'yaygın',
      desc: 'Zemine sürtünen alçak kama. Rakibin altına girip tutunmasını keser, itişte üstünlük sağlar.',
      stats: { kind: 'wedge', dmg: 0.05, lift: 0.8, reduce: 0.22, reach: 4, radius: 16, protrude: 9, hp: 110, dps: 6 } },

    // --- çekirdek ---
    { id: 'batarya_kucuk', name: 'Küçük Batarya', category: 'core', weight: 5, price: 50, rarity: 'yaygın',
      desc: 'Hafif ama sınırlı enerji. Silahlar yavaş toparlanır.', stats: { energy: 100, regen: 16, power: 0.9, hp: 60 } },
    { id: 'batarya_orta', name: 'Orta Batarya', category: 'core', weight: 9, price: 100, rarity: 'yaygın',
      desc: 'Dengeli enerji kaynağı.', stats: { energy: 150, regen: 24, power: 1.0, hp: 80 } },
    { id: 'batarya_buyuk', name: 'Büyük Batarya', category: 'core', weight: 14, price: 170, rarity: 'nadir',
      desc: 'Bol enerji ve güçlü motorlar, ama ağır.', stats: { energy: 210, regen: 32, power: 1.1, hp: 100 } },

    // --- ekstra ---
    { id: 'dogrultucu', name: 'Doğrultucu Kol', category: 'extra', weight: 6, price: 90, rarity: 'yaygın',
      desc: 'Ters dönünce robotu yeniden çevirir (E / Doğrult).', stats: { selfRight: true, cooldown: 4, hp: 60 } },
    { id: 'turbo', name: 'Turbo Motor', category: 'extra', weight: 5, price: 120, rarity: 'nadir',
      desc: 'Kısa süreli hız patlaması (Shift / Turbo).', stats: { turbo: 1.6, duration: 1.4, recharge: 5, hp: 50 } },
    { id: 'ek_zirh', name: 'Ek Zırh Plakası', category: 'extra', weight: 9, price: 80, rarity: 'yaygın',
      desc: 'Gövdeye ek plaka: +70 gövde canı ve her yönde biraz koruma.', stats: { bodyHp: 70, reduce: 0.06, hp: 80 } },
    { id: 'miknatis', name: 'Mıknatıs Tabanı', category: 'extra', weight: 8, price: 140, rarity: 'nadir',
      desc: 'Zemine yapışır: daha iyi tutunma, ters çevrilmeye ve kamalara karşı direnç.', stats: { grip: 1.3, flipResist: 0.6, hp: 70 } },
    { id: 'sogutucu', name: 'Soğutucu Fan', category: 'extra', weight: 4, price: 70, rarity: 'yaygın',
      desc: 'Enerji yenilenmesi %40 daha hızlı.', stats: { regen: 1.4, hp: 40 } }
  ];

  var CH = {}, PT = {};
  RE.CHASSIS.forEach(function (c) { CH[c.id] = c; });
  RE.PARTS.forEach(function (p) { PT[p.id] = p; });
  RE.MAX_WEIGHT = MAX_WEIGHT;
  RE.getChassis = function (id) { return CH[id] || null; };
  RE.getPart = function (id) { return PT[id] || null; };
  RE.CATEGORY_NAMES = { drive: 'Sürüş', armor: 'Zırh', weapon: 'Silah', core: 'Çekirdek', extra: 'Ekstra' };
  RE.WEAPON_KIND_NAMES = { spinner: 'Döner bıçak', drum: 'Tambur', flipper: 'Fırlatıcı', hammer: 'Çekiç', saw: 'Testere', crusher: 'Ezici', spike: 'Mızrak', wedge: 'Kama' };

  function getSlot(ch, slotId) {
    for (var i = 0; i < ch.slots.length; i++) if (ch.slots[i].id === slotId) return ch.slots[i];
    return null;
  }
  RE.getSlot = function (chassisId, slotId) { var c = CH[chassisId]; return c ? getSlot(c, slotId) : null; };
  // parça bu şasinin bu yuvasına takılabilir mi?
  RE.canPlace = function (chassisId, slotId, partId) {
    var c = CH[chassisId], p = PT[partId]; if (!c || !p) return false;
    var s = getSlot(c, slotId); return !!s && s.accepts.indexOf(p.category) >= 0;
  };
  RE.slotPosition = function (chassisId, slotId) {
    var c = CH[chassisId]; if (!c) return { x: 0, y: 0 };
    var s = getSlot(c, slotId); return s ? { x: s.x, y: s.y } : { x: 0, y: 0 };
  };
  RE.slotScreenPos = function (designOrChassis, slotId, cx, cy, scale, angle) {
    var cid = typeof designOrChassis === 'string' ? designOrChassis : (designOrChassis && designOrChassis.chassis);
    var c = CH[cid] || CH.kutu, p = RE.slotPosition(c.id, slotId);
    var lx = p.x * c.size.w / 2 * scale, ly = p.y * c.size.h / 2 * scale, a = angle || 0;
    return { x: cx + lx * Math.cos(a) - ly * Math.sin(a), y: cy + lx * Math.sin(a) + ly * Math.cos(a) };
  };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function r1(v) { return Math.round(v * 10) / 10; }

  // ================= istatistik =================
  RE.computeStats = function (design) {
    var errors = [];
    var d = design || {};
    var ch = CH[d.chassis];
    var out = { valid: false, errors: errors, weight: 0, maxWeight: MAX_WEIGHT, hp: 0, armor: { front: 0, rear: 0, left: 0, right: 0 },
      speed: 0, turn: 0, accel: 0, weapons: [], energy: 0, ratings: { attack: 0, defense: 0, speed: 0, control: 0 } };
    if (!ch) { errors.push(d.chassis ? 'Bilinmeyen şasi: ' + d.chassis : 'Şasi seçilmedi.'); ch = null; }
    var parts = d.parts || {};
    var weight = ch ? ch.weight : 0, hp = ch ? ch.hp : 0;
    var drive = null, core = null, extras = {}, nWeapons = 0, reduceBonus = 0;
    var armorRed = { front: 0, rear: 0, left: 0, right: 0 };
    if (ch) for (var s in ch.baseArmor) armorRed[s] = ch.baseArmor[s];
    var atkSum = 0;
    for (var slotId in parts) {
      var pid = parts[slotId];
      if (!pid) continue;
      var p = PT[pid];
      if (!p) { errors.push('Bilinmeyen parça: ' + pid); continue; }
      var slot = ch ? getSlot(ch, slotId) : null;
      if (ch && !slot) { errors.push(p.name + ': "' + slotId + '" yuvası bu şaside yok.'); continue; }
      if (slot && slot.accepts.indexOf(p.category) < 0) {
        errors.push(p.name + ', ' + slot.name + ' yuvasına takılamaz (' + slot.accepts.map(function (a) { return RE.CATEGORY_NAMES[a]; }).join('/') + ' kabul eder).');
        continue;
      }
      weight += p.weight;
      if (p.category === 'drive') drive = p;
      else if (p.category === 'core') core = p;
      else if (p.category === 'extra') extras[p.id] = p;
      else if (p.category === 'armor') {
        if (armorRed[slotId] !== undefined) armorRed[slotId] = Math.max(armorRed[slotId], p.stats.reduce);
      } else if (p.category === 'weapon') {
        nWeapons++;
        var st = p.stats, dps = st.dps;
        if (ch && ch.spinnerBonus && slotId === 'top' && st.kind === 'spinner') dps = Math.round(dps * ch.spinnerBonus);
        if (st.kind === 'wedge' && armorRed[slotId] !== undefined) armorRed[slotId] = Math.max(armorRed[slotId], st.reduce);
        out.weapons.push({ slot: slotId, partId: p.id, name: p.name, dps: dps, kind: st.kind });
        atkSum += dps + (st.kind === 'flipper' ? 14 : 0) + (st.kind === 'crusher' ? 4 : 0);
      }
    }
    if (ch && ch.builtinWedge) armorRed.front = Math.max(armorRed.front, 0.2);
    if (!drive) errors.push('Sürüş sistemi eksik (tekerlek, palet veya omni teker takın).');
    if (!core) errors.push('Güç çekirdeği (batarya) eksik.');
    if (!nWeapons) errors.push('En az bir silah takmalısınız.');
    if (weight > MAX_WEIGHT) errors.push('Ağırlık sınırı aşıldı: ' + r1(weight) + ' / ' + MAX_WEIGHT + ' kg.');
    if (extras.ek_zirh) { hp += extras.ek_zirh.stats.bodyHp; reduceBonus = extras.ek_zirh.stats.reduce; }
    var dv = drive ? drive.stats : { speed: 0, turn: 0, accel: 0, grip: 0 };
    var cv = core ? core.stats : { energy: 0, regen: 0, power: 0.8 };
    var m = RE.motionParams(weight, dv, cv, extras);
    out.weight = r1(weight);
    out.hp = hp;
    for (var k in armorRed) out.armor[k] = Math.round(clamp(armorRed[k] + reduceBonus, 0, 0.9) * 100);
    out.speed = Math.round(m.speed);
    out.turn = r1(m.turn);
    out.accel = Math.round(m.accel);
    out.energy = cv.energy;
    var armorAvg = (out.armor.front + out.armor.rear + out.armor.left + out.armor.right) / 4;
    out.ratings.attack = r1(clamp(atkSum / 6.5, 0, 10));
    out.ratings.defense = r1(clamp((hp - 180) / 30 + armorAvg / 9, 0, 10));
    out.ratings.speed = r1(clamp((m.speed - 120) / 12, 0, 10));
    out.ratings.control = r1(clamp(m.turn * 0.9 + dv.grip * 3 + (dv.strafe || 0) * 2 + (extras.dogrultucu ? 1.5 : 0) + (extras.miknatis ? 1.2 : 0) + (extras.turbo ? 0.8 : 0) - 1.5, 0, 10));
    out.valid = errors.length === 0;
    return out;
  };
  // hareket değerleri (motor da kullanır)
  RE.motionParams = function (weight, dv, cv, extras) {
    var massF = clamp(1.12 - (weight - 60) / 300, 0.8, 1.15);
    var grip = (dv.grip || 0) * (extras && extras.miknatis ? extras.miknatis.stats.grip : 1);
    return {
      speed: 215 * (dv.speed || 0) * massF * (0.92 + 0.08 * (cv.power || 1)),
      accel: 520 * (dv.accel || 0) * Math.sqrt(70 / Math.max(40, weight)) * (cv.power || 1),
      turn: 4.3 * (dv.turn || 0) * clamp(1.15 - (weight - 60) / 400, 0.85, 1.2),
      grip: grip,
      strafe: dv.strafe || 0
    };
  };
  RE.validateDesign = function (design) {
    var s = RE.computeStats(design);
    return { valid: s.valid, errors: s.errors };
  };

  // ================= renk yardımcıları =================
  function hexRgb(hex) {
    var h = String(hex || '#888').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16); if (isNaN(n)) n = 0x888888;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function shade(hex, amt) {
    var c = hexRgb(hex);
    for (var i = 0; i < 3; i++) c[i] = Math.round(amt >= 0 ? c[i] + (255 - c[i]) * amt : c[i] * (1 + amt));
    return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
  }
  function rgba(hex, a) { var c = hexRgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  RE.shade = shade;
  RE.rgba = rgba;
  function hash(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function prng(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

  function rr(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  RE._rr = rr;

  var MAT = {
    aluminyum: { a: '#e3e8ee', b: '#a9b3bd', edge: '#6f7a85', th: 4 },
    kompozit: { a: '#3a3f49', b: '#1d2026', edge: '#0c0d10', th: 5 },
    titanyum: { a: '#b9c6dc', b: '#7d8aa3', edge: '#4c5870', th: 5 },
    celik: { a: '#8a939d', b: '#4d555e', edge: '#2a2f35', th: 6.5 }
  };
  var STEEL = { a: '#e9eef3', b: '#8c97a3', edge: '#4a535d' };

  // ================= gövde yolları =================
  function bodyPath(ctx, ch) {
    var hw = ch.size.w / 2, hh = ch.size.h / 2;
    ctx.beginPath();
    if (ch.shape === 'round') ctx.arc(0, 0, hw, 0, PI2);
    else if (ch.shape === 'wedge') {
      ctx.moveTo(-hw * 0.78, -hh); ctx.lineTo(hw * 0.78, -hh); ctx.lineTo(hw, -hh * 0.25);
      ctx.lineTo(hw, hh - 5); ctx.quadraticCurveTo(hw, hh, hw - 5, hh); ctx.lineTo(-hw + 5, hh);
      ctx.quadraticCurveTo(-hw, hh, -hw, hh - 5); ctx.lineTo(-hw, -hh * 0.25); ctx.closePath();
    } else if (ch.shape === 'long') {
      ctx.moveTo(-hw + 10, -hh); ctx.lineTo(hw - 10, -hh); ctx.lineTo(hw, -hh + 10);
      ctx.lineTo(hw, hh - 6); ctx.quadraticCurveTo(hw, hh, hw - 6, hh); ctx.lineTo(-hw + 6, hh);
      ctx.quadraticCurveTo(-hw, hh, -hw, hh - 6); ctx.lineTo(-hw, -hh + 10); ctx.closePath();
    } else rr(ctx, -hw, -hh, hw * 2, hh * 2, 7);
  }
  RE._bodyPath = bodyPath;

  // ================= sürüş =================
  function wheel(ctx, cx, cy, w, h, roll, broken) {
    ctx.save(); ctx.translate(cx, cy);
    ctx.beginPath(); rr(ctx, -w / 2, -h / 2, w, h, Math.min(w, h) * 0.35);
    ctx.fillStyle = broken ? '#2a1d16' : '#1b1d21'; ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.save(); ctx.beginPath(); rr(ctx, -w / 2, -h / 2, w, h, Math.min(w, h) * 0.35); ctx.clip();
    ctx.strokeStyle = broken ? '#4a3020' : '#3b3f47'; ctx.lineWidth = 1.2;
    var step = 4, off = ((roll % step) + step) % step;
    for (var y = -h / 2 - step + off; y < h / 2 + step; y += step) { ctx.beginPath(); ctx.moveTo(-w / 2, y); ctx.lineTo(w / 2, y + 1.5); ctx.stroke(); }
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(-w / 2 + 1, -h / 2 + 2, w * 0.3, h - 4);
    ctx.restore();
  }
  function drawDrive(ctx, ch, pid, roll, broken) {
    var hw = ch.size.w / 2, hh = ch.size.h / 2, round = ch.shape === 'round';
    var sx = round ? hw - 2 : hw + 1.5;
    if (pid === 'palet') {
      var len = round ? hh * 1.3 : hh * 1.9, tw = 11;
      for (var sgn = -1; sgn <= 1; sgn += 2) {
        if (broken && sgn > 0) continue;
        ctx.save(); ctx.translate(sgn * (sx + 2), 0);
        ctx.beginPath(); rr(ctx, -tw / 2, -len / 2, tw, len, 5); ctx.fillStyle = '#1a1c20'; ctx.fill();
        ctx.save(); ctx.clip();
        ctx.fillStyle = '#41464f';
        var st = 5, off = ((roll % st) + st) % st;
        for (var y = -len / 2 - st + off; y < len / 2 + st; y += st) ctx.fillRect(-tw / 2, y, tw, 2.2);
        ctx.restore();
        ctx.strokeStyle = '#08090a'; ctx.lineWidth = 1; ctx.beginPath(); rr(ctx, -tw / 2, -len / 2, tw, len, 5); ctx.stroke();
        ctx.fillStyle = '#5a606b';
        ctx.beginPath(); ctx.arc(0, -len / 2 + 5, 2.4, 0, PI2); ctx.arc(0, len / 2 - 5, 2.4, 0, PI2); ctx.fill();
        ctx.restore();
      }
    } else if (pid === 'tekerlek2') {
      wheel(ctx, -sx - 2, 0, 10, 24, roll, broken);
      if (!broken) wheel(ctx, sx + 2, 0, 10, 24, roll, false);
    } else if (pid === 'tekerlek6') {
      var ys6 = round ? [-hh * 0.5, 0, hh * 0.5] : [-hh * 0.62, 0, hh * 0.62];
      for (var i = 0; i < 3; i++) { wheel(ctx, -sx, ys6[i], 8, 14, roll, broken); if (!(broken && i !== 1)) wheel(ctx, sx, ys6[i], 8, 14, roll, false); }
    } else if (pid === 'omni') {
      var oy = round ? hh * 0.62 : hh * 0.6, ox = round ? hw * 0.62 : sx;
      var pos = [[-ox, -oy, -1], [ox, -oy, 1], [-ox, oy, 1], [ox, oy, -1]];
      for (var j = 0; j < 4; j++) {
        if (broken && j % 2) continue;
        ctx.save(); ctx.translate(pos[j][0], pos[j][1]); ctx.rotate(pos[j][2] * PI / 4);
        ctx.beginPath(); rr(ctx, -4.5, -8, 9, 16, 3); ctx.fillStyle = '#20232a'; ctx.fill();
        ctx.fillStyle = '#7d8794';
        for (var k = -6; k <= 6; k += 3) { ctx.beginPath(); ctx.ellipse(0, k, 4, 1.1, 0, 0, PI2); ctx.fill(); }
        ctx.restore();
      }
    } else { // tekerlek4 / bilinmeyen
      var y4 = round ? hh * 0.5 : hh * 0.56;
      wheel(ctx, -sx, -y4, 9, 17, roll, broken); wheel(ctx, -sx, y4, 9, 17, roll, broken);
      if (!broken) { wheel(ctx, sx, -y4, 9, 17, roll, false); wheel(ctx, sx, y4, 9, 17, roll, false); }
      else wheel(ctx, sx, y4, 9, 17, roll, true);
    }
  }

  // ================= zırh plakaları =================
  function plateFill(ctx, mat, x, y, w, h, vertical) {
    var m = MAT[mat] || MAT.celik;
    var g = vertical ? ctx.createLinearGradient(x, 0, x + w, 0) : ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, m.a); g.addColorStop(1, m.b);
    ctx.beginPath(); rr(ctx, x, y, w, h, 1.8); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = m.edge; ctx.lineWidth = 0.9; ctx.stroke();
    ctx.save(); ctx.beginPath(); rr(ctx, x, y, w, h, 1.8); ctx.clip();
    if (mat === 'kompozit') {
      ctx.strokeStyle = 'rgba(120,130,150,0.35)'; ctx.lineWidth = 0.7;
      var L = Math.max(w, h);
      for (var i = -L; i < L * 2; i += 3) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i - h, y + h); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(230,200,60,0.55)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); if (vertical) { ctx.moveTo(x + w / 2, y + 2); ctx.lineTo(x + w / 2, y + h - 2); } else { ctx.moveTo(x + 2, y + h / 2); ctx.lineTo(x + w - 2, y + h / 2); } ctx.stroke();
    } else if (mat === 'aluminyum') {
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 0.5;
      for (var j = 1; j < (vertical ? h : w); j += 2.2) { ctx.beginPath(); if (vertical) { ctx.moveTo(x, y + j); ctx.lineTo(x + w, y + j); } else { ctx.moveTo(x + j, y); ctx.lineTo(x + j, y + h); } ctx.stroke(); }
    } else if (mat === 'titanyum') {
      ctx.fillStyle = 'rgba(200,225,255,0.45)';
      if (vertical) ctx.fillRect(x + w * 0.2, y, w * 0.18, h); else ctx.fillRect(x, y + h * 0.2, w, h * 0.18);
    }
    ctx.restore();
    // cıvatalar
    ctx.fillStyle = mat === 'kompozit' ? '#6b7280' : 'rgba(30,34,40,0.75)';
    var n = Math.max(2, Math.floor((vertical ? h : w) / 11)), r = mat === 'celik' ? 1.1 : 0.8;
    for (var b = 0; b <= n; b++) {
      var tt = 0.12 + 0.76 * b / n;
      ctx.beginPath();
      if (vertical) ctx.arc(x + w / 2, y + h * tt, r, 0, PI2); else ctx.arc(x + w * tt, y + h / 2, r, 0, PI2);
      ctx.fill();
    }
  }
  // yan zırhın gövde üzerindeki konumu {x,y,w,h,vertical}
  function armorRect(ch, side, mat) {
    var hw = ch.size.w / 2, hh = ch.size.h / 2, th = (MAT[mat] || MAT.celik).th;
    if (side === 'front') return { x: -hw * (ch.shape === 'long' ? 0.72 : 0.86), y: -hh - th * 0.45, w: hw * (ch.shape === 'long' ? 1.44 : 1.72), h: th, vertical: false };
    if (side === 'rear') return { x: -hw * 0.86, y: hh - th * 0.55, w: hw * 1.72, h: th, vertical: false };
    var y0 = ch.shape === 'wedge' ? -hh * 0.2 : ch.shape === 'long' ? -hh * 0.75 : -hh * 0.82;
    var y1 = hh * 0.86;
    if (side === 'left') return { x: -hw - th * 0.45, y: y0, w: th, h: y1 - y0, vertical: true };
    return { x: hw - th * 0.55, y: y0, w: th, h: y1 - y0, vertical: true };
  }
  function drawArmor(ctx, ch, side, mat) {
    if (ch.shape === 'round') {
      var m = MAT[mat] || MAT.celik, r = ch.size.w / 2;
      var a0 = side === 'front' ? -PI / 2 : PI / 2;
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, r + m.th * 0.4, a0 - 0.75, a0 + 0.75); ctx.arc(0, 0, r - m.th * 0.6, a0 + 0.75, a0 - 0.75, true); ctx.closePath();
      var g = ctx.createLinearGradient(0, -r, 0, r); g.addColorStop(0, m.a); g.addColorStop(1, m.b);
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = m.edge; ctx.lineWidth = 0.9; ctx.stroke();
      if (mat === 'kompozit') { ctx.strokeStyle = 'rgba(230,200,60,0.55)'; ctx.beginPath(); ctx.arc(0, 0, r - m.th * 0.1, a0 - 0.7, a0 + 0.7); ctx.stroke(); }
      ctx.fillStyle = 'rgba(30,34,40,0.75)';
      for (var i = -2; i <= 2; i++) { var a = a0 + i * 0.3; ctx.beginPath(); ctx.arc(Math.cos(a) * (r - m.th * 0.1), Math.sin(a) * (r - m.th * 0.1), 0.9, 0, PI2); ctx.fill(); }
      ctx.restore();
      return;
    }
    var R = armorRect(ch, side, mat);
    plateFill(ctx, mat, R.x, R.y, R.w, R.h, R.vertical);
  }

  // ================= silahlar (montaj çerçevesi: köken gövde kenarında, dışarı = -y) =================
  function spinBlur(ctx, cx, cy, r, spin, col) {
    ctx.save();
    ctx.globalAlpha = 0.18 + 0.32 * spin;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, PI2); ctx.fillStyle = col || 'rgba(225,230,238,0.55)'; ctx.fill();
    ctx.globalAlpha = 0.5 + 0.4 * spin; ctx.strokeStyle = '#f3f6fa'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, PI2); ctx.stroke();
    ctx.restore();
  }
  function bar(ctx, len, w, ang, cx, cy, col) {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
    var g = ctx.createLinearGradient(0, -w, 0, w); g.addColorStop(0, STEEL.a); g.addColorStop(1, STEEL.b);
    ctx.beginPath();
    ctx.moveTo(-len / 2, -w * 0.35); ctx.lineTo(-len / 2 + w * 0.9, -w); ctx.lineTo(len / 2, -w * 0.5); ctx.lineTo(len / 2, w * 0.35);
    ctx.lineTo(len / 2 - w * 0.9, w); ctx.lineTo(-len / 2, w * 0.5); ctx.closePath();
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = STEEL.edge; ctx.lineWidth = 0.8; ctx.stroke();
    // diş uçları
    ctx.fillStyle = col || '#d9534f';
    ctx.fillRect(len / 2 - 3, -w * 0.5, 3, w * 0.85); ctx.fillRect(-len / 2, -w * 0.35, 3, w * 0.85);
    ctx.restore();
  }
  function hub(ctx, x, y, r, accent) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, PI2); ctx.fillStyle = '#2c3036'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r * 0.5, 0, PI2); ctx.fillStyle = accent || '#f1c40f'; ctx.fill();
  }
  function drawSawDisc(ctx, cx, cy, r, ang, spin) {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
    var n = 14;
    ctx.beginPath();
    for (var i = 0; i < n; i++) {
      var a = i / n * PI2, a2 = (i + 0.5) / n * PI2;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(Math.cos(a2) * r * 0.8, Math.sin(a2) * r * 0.8);
    }
    ctx.closePath();
    var g = ctx.createRadialGradient(0, 0, 1, 0, 0, r); g.addColorStop(0, '#f4f6f8'); g.addColorStop(1, '#8e99a5');
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#4b545e'; ctx.lineWidth = 0.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(70,80,92,0.6)'; ctx.lineWidth = 0.6;
    for (var j = 0; j < 4; j++) { var b = j * PI / 2; ctx.beginPath(); ctx.arc(0, 0, r * 0.55, b, b + 0.9); ctx.stroke(); }
    ctx.restore();
    if (spin > 0.3) spinBlur(ctx, cx, cy, r, spin * 0.7, 'rgba(255,240,200,0.4)');
    hub(ctx, cx, cy, r * 0.28, '#e67e22');
  }

  // kind: weapon part id; span: montaj genişliği; st: {spin, ang, anim, mount('front'|'top'...), reachTop}
  function drawWeapon(ctx, pid, span, st, colors) {
    var spin = st.spin || 0, ang = st.ang || 0, an = st.anim || 0, acc = colors.accent;
    switch (pid) {
      case 'yatay_bicak': {
        if (st.mount === 'top') { // gövde üstünde büyük bar spinner
          var L = st.big;
          if (spin > 0.35) { spinBlur(ctx, 0, st.cy, L / 2, spin); bar(ctx, L, 6, ang, 0, st.cy, acc); ctx.globalAlpha = 1; }
          else bar(ctx, L, 6, ang, 0, st.cy, acc);
          hub(ctx, 0, st.cy, 6, acc);
        } else {
          var len = span * 1.25, cy = -7;
          ctx.fillStyle = '#3a3f46'; ctx.fillRect(-4, -8, 8, 9);
          if (spin > 0.35) spinBlur(ctx, 0, cy, len / 2, spin);
          bar(ctx, len, 5, ang, 0, cy, acc);
          hub(ctx, 0, cy, 4.5, acc);
        }
        break;
      }
      case 'mini_bicak': {
        if (st.mount === 'top') { // üstte: ince bar spinner
          if (spin > 0.35) spinBlur(ctx, 0, st.cy, st.big / 2, spin * 0.8);
          bar(ctx, st.big, 3.6, ang, 0, st.cy, acc); hub(ctx, 0, st.cy, 4, acc);
          break;
        }
        var cy2 = -7, r2 = 10;
        if (st.mount !== 'top') { ctx.fillStyle = '#3a3f46'; ctx.fillRect(-3, -7, 6, 8); }
        ctx.save(); ctx.translate(0, cy2); ctx.rotate(ang);
        ctx.beginPath();
        for (var i = 0; i < 3; i++) {
          var a = i / 3 * PI2;
          ctx.lineTo(Math.cos(a) * r2 * 0.55, Math.sin(a) * r2 * 0.55);
          ctx.lineTo(Math.cos(a + 0.35) * r2, Math.sin(a + 0.35) * r2);
          ctx.lineTo(Math.cos(a + 0.85) * r2 * 0.75, Math.sin(a + 0.85) * r2 * 0.75);
        }
        ctx.closePath(); ctx.fillStyle = '#c9d1da'; ctx.fill(); ctx.strokeStyle = '#59636e'; ctx.lineWidth = 0.7; ctx.stroke();
        ctx.restore();
        if (spin > 0.35) spinBlur(ctx, 0, cy2, r2, spin);
        hub(ctx, 0, cy2, 3, acc);
        break;
      }
      case 'tambur': {
        var w = Math.min(span * 0.82, 44), h = 12;
        ctx.fillStyle = '#30343b'; ctx.fillRect(-w / 2 - 3, -h - 2, 3, h + 4); ctx.fillRect(w / 2, -h - 2, 3, h + 4);
        var g = ctx.createLinearGradient(0, -h - 1, 0, -1); g.addColorStop(0, '#6c7682'); g.addColorStop(0.5, '#e8edf2'); g.addColorStop(1, '#5d6670');
        ctx.beginPath(); rr(ctx, -w / 2, -h - 1, w, h, 3); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#3c444d'; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.save(); ctx.beginPath(); rr(ctx, -w / 2, -h - 1, w, h, 3); ctx.clip();
        if (spin > 0.4) {
          ctx.fillStyle = 'rgba(255,255,255,' + (0.25 * spin) + ')'; ctx.fillRect(-w / 2, -h - 1, w, h);
          ctx.strokeStyle = 'rgba(80,90,100,0.4)'; ctx.lineWidth = 0.6;
          for (var yb = -h; yb < 0; yb += 2) { ctx.beginPath(); ctx.moveTo(-w / 2, yb); ctx.lineTo(w / 2, yb); ctx.stroke(); }
        } else {
          var off = ((ang * 4) % 6 + 6) % 6;
          ctx.fillStyle = acc;
          for (var x = -w / 2 + 2; x < w / 2 - 2; x += 9) {
            for (var yy = -h - 6 + off; yy < 0; yy += 6) ctx.fillRect(x + ((Math.round(yy) & 4) ? 4 : 0), yy, 3, 2.2);
          }
        }
        ctx.restore();
        break;
      }
      case 'firlatici': {
        var fw = Math.min(span * 0.9, 48), fl = 16 * (1 - an * 0.25);
        if (an > 0.05) { // kalkmış plaka: gölge + açık renk
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.beginPath(); ctx.moveTo(-fw / 2 + 3, 2); ctx.lineTo(fw / 2 + 3, 2); ctx.lineTo(fw / 2 - 4 + 3, -fl + 2); ctx.lineTo(-fw / 2 + 4 + 3, -fl + 2); ctx.closePath(); ctx.fill();
        }
        var g2 = ctx.createLinearGradient(0, 0, 0, -fl);
        g2.addColorStop(0, shade(acc, -0.35 + an * 0.3)); g2.addColorStop(1, shade(acc, 0.15 + an * 0.4));
        ctx.beginPath(); ctx.moveTo(-fw / 2, 0); ctx.lineTo(fw / 2, 0); ctx.lineTo(fw / 2 - 4, -fl); ctx.lineTo(-fw / 2 + 4, -fl); ctx.closePath();
        ctx.fillStyle = g2; ctx.fill(); ctx.strokeStyle = shade(acc, -0.6); ctx.lineWidth = 0.9; ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.4;
        for (var c = -1; c <= 1; c++) { ctx.beginPath(); ctx.moveTo(c * 10 - 4, -fl * 0.35); ctx.lineTo(c * 10, -fl * 0.7); ctx.lineTo(c * 10 + 4, -fl * 0.35); ctx.stroke(); }
        ctx.fillStyle = '#2b2f35'; ctx.fillRect(-fw / 2 + 4, -1.5, 6, 3); ctx.fillRect(fw / 2 - 10, -1.5, 6, 3);
        break;
      }
      case 'cekic': {
        var rest = st.rest != null ? st.rest : 20, reach = st.reachTop != null ? st.reachTop : 26;
        var p = an, hy = rest + (-reach - rest) * p, hsc = 1 + 0.55 * Math.sin(p * PI);
        ctx.fillStyle = '#2f343b'; ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, PI2); ctx.fill();
        ctx.strokeStyle = '#8b96a3'; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, hy); ctx.stroke(); ctx.lineCap = 'butt';
        ctx.save(); ctx.translate(0, hy); ctx.scale(hsc, hsc);
        if (p > 0.15) { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-8 + 3 * p, -5 + 4 * p, 16, 10); }
        var g3 = ctx.createLinearGradient(0, -5, 0, 5); g3.addColorStop(0, '#d5dce3'); g3.addColorStop(1, '#5f6974');
        ctx.beginPath(); rr(ctx, -8, -5, 16, 10, 1.5); ctx.fillStyle = g3; ctx.fill(); ctx.strokeStyle = '#30363d'; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.fillStyle = acc; ctx.fillRect(-8, -1, 16, 2);
        ctx.restore();
        break;
      }
      case 'testere': {
        var ty = st.mount === 'top' ? -(st.reachTop || 24) : -12;
        ctx.strokeStyle = '#5d6670'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(0, st.mount === 'top' ? 0 : 1); ctx.lineTo(0, ty); ctx.stroke();
        drawSawDisc(ctx, 0, ty, 11, ang, spin);
        break;
      }
      case 'ezici': {
        var jw = Math.min(span * 0.36, 17), close = an;
        ctx.fillStyle = '#353a41'; ctx.beginPath(); rr(ctx, -jw - 3, -5, (jw + 3) * 2, 6, 2); ctx.fill();
        for (var sgn = -1; sgn <= 1; sgn += 2) {
          var tipX = sgn * (jw * (1 - close) + 2.5);
          ctx.beginPath();
          ctx.moveTo(sgn * jw, -2);
          ctx.quadraticCurveTo(sgn * (jw + 7), -14, tipX, -24);
          ctx.lineTo(tipX - sgn * 1.5, -21);
          ctx.quadraticCurveTo(sgn * (jw + 2), -13, sgn * (jw - 4), -2);
          ctx.closePath();
          var g4 = ctx.createLinearGradient(sgn * jw, 0, tipX, -24); g4.addColorStop(0, shade(acc, -0.3)); g4.addColorStop(1, '#dfe5ea');
          ctx.fillStyle = g4; ctx.fill(); ctx.strokeStyle = '#2c3137'; ctx.lineWidth = 0.8; ctx.stroke();
          ctx.fillStyle = '#e9edf0';
          for (var tth = 0; tth < 3; tth++) { var ty2 = -8 - tth * 5, tx = sgn * (jw + 3 - tth * 2 - close * jw * 0.5 * (tth + 1) / 3); ctx.beginPath(); ctx.moveTo(tx, ty2); ctx.lineTo(tx - sgn * 3, ty2 - 1.5); ctx.lineTo(tx, ty2 - 3); ctx.fill(); }
        }
        ctx.fillStyle = '#b0b8c1'; ctx.fillRect(-1.5, -6, 3, 6);
        break;
      }
      case 'mizrak': {
        ctx.fillStyle = '#30353c'; ctx.beginPath(); rr(ctx, -7, -3, 14, 4, 1.5); ctx.fill();
        var g5 = ctx.createLinearGradient(-4, 0, 4, 0); g5.addColorStop(0, '#7d8894'); g5.addColorStop(0.5, '#f5f7f9'); g5.addColorStop(1, '#69737e');
        ctx.beginPath(); ctx.moveTo(-4.5, -2); ctx.lineTo(4.5, -2); ctx.lineTo(1, -24); ctx.lineTo(0, -27); ctx.lineTo(-1, -24); ctx.closePath();
        ctx.fillStyle = g5; ctx.fill(); ctx.strokeStyle = '#3d454e'; ctx.lineWidth = 0.7; ctx.stroke();
        ctx.fillStyle = acc; ctx.fillRect(-4, -6, 8, 2);
        break;
      }
      case 'yer_kamasi': {
        var kw = span * 1.0;
        var g6 = ctx.createLinearGradient(0, 0, 0, -11); g6.addColorStop(0, '#6a737d'); g6.addColorStop(1, '#2a2e34');
        ctx.beginPath(); ctx.moveTo(-kw / 2, 1); ctx.lineTo(kw / 2, 1); ctx.lineTo(kw / 2 + 2, -10); ctx.lineTo(-kw / 2 - 2, -10); ctx.closePath();
        ctx.fillStyle = g6; ctx.fill(); ctx.strokeStyle = '#1c1f23'; ctx.lineWidth = 0.9; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 0.7;
        for (var ky = -2; ky > -10; ky -= 2.5) { ctx.beginPath(); ctx.moveTo(-kw / 2, ky); ctx.lineTo(kw / 2, ky); ctx.stroke(); }
        ctx.strokeStyle = '#c9d0d7'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-kw / 2 - 2, -10); ctx.lineTo(kw / 2 + 2, -10); ctx.stroke();
        break;
      }
    }
  }

  // ================= ekstralar / çekirdek =================
  function drawCore(ctx, pid, x, y, accent, low) {
    var s = pid === 'batarya_buyuk' ? [17, 9] : pid === 'batarya_kucuk' ? [10, 7] : [13.5, 8];
    ctx.save(); ctx.translate(x, y);
    ctx.beginPath(); rr(ctx, -s[0] / 2, -s[1] / 2, s[0], s[1], 1.5); ctx.fillStyle = '#23272d'; ctx.fill();
    ctx.strokeStyle = '#0e1013'; ctx.lineWidth = 0.7; ctx.stroke();
    var n = pid === 'batarya_buyuk' ? 4 : pid === 'batarya_kucuk' ? 2 : 3, cw = (s[0] - 4) / n;
    for (var i = 0; i < n; i++) { ctx.fillStyle = i === 0 && low ? '#e74c3c' : '#2ecc71'; ctx.fillRect(-s[0] / 2 + 2 + i * cw, -s[1] / 2 + 2, cw - 1, s[1] - 4); }
    ctx.fillStyle = accent; ctx.fillRect(s[0] / 2, -1.5, 1.6, 3);
    ctx.restore();
  }
  function drawExtra(ctx, pid, x, y, ch, colors, o) {
    var hh = ch.size.h / 2, t = o.t || 0;
    ctx.save();
    if (pid === 'turbo') {
      ctx.translate(x, hh - 1);
      for (var s = -1; s <= 1; s += 2) {
        if (o.turbo) {
          var fl = 7 + Math.sin(t * 60 + s) * 2.5;
          var g = ctx.createLinearGradient(0, 0, 0, fl + 3); g.addColorStop(0, 'rgba(255,240,150,0.95)'); g.addColorStop(1, 'rgba(255,80,20,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(s * 5 - 2.5, 2); ctx.lineTo(s * 5 + 2.5, 2); ctx.lineTo(s * 5, fl + 4); ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = '#3a3f46'; ctx.beginPath(); rr(ctx, s * 5 - 2.5, -4, 5, 6, 1.2); ctx.fill();
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(s * 5, 1.2, 1.5, 0, PI2); ctx.fill();
      }
    } else if (pid === 'dogrultucu') {
      ctx.translate(x, y);
      var ext = o.selfRightAnim || 0;
      ctx.rotate(-ext * 1.2);
      ctx.fillStyle = '#4a5059'; ctx.beginPath(); rr(ctx, -2, -2, 15 + ext * 8, 4, 1.5); ctx.fill();
      ctx.fillStyle = colors.accent; ctx.fillRect(10 + ext * 8, -2.5, 4, 5);
      ctx.fillStyle = '#22262b'; ctx.beginPath(); ctx.arc(0, 0, 2.8, 0, PI2); ctx.fill();
    } else if (pid === 'ek_zirh') {
      ctx.translate(x, y);
      ctx.beginPath();
      for (var i = 0; i < 6; i++) { var a = i / 6 * PI2 + PI / 6; ctx.lineTo(Math.cos(a) * 7.5, Math.sin(a) * 7.5); }
      ctx.closePath(); ctx.fillStyle = '#7d8793'; ctx.fill(); ctx.strokeStyle = '#3b424a'; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath();
      for (var j = 0; j < 6; j++) { var b = j / 6 * PI2 + PI / 6; ctx.lineTo(Math.cos(b) * 4, Math.sin(b) * 4); }
      ctx.closePath(); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke();
    } else if (pid === 'miknatis') {
      ctx.translate(x, y);
      ctx.lineWidth = 3.2; ctx.strokeStyle = '#c0392b';
      ctx.beginPath(); ctx.arc(0, 0, 4.5, PI, 0); ctx.stroke();
      ctx.fillStyle = '#d5d9de'; ctx.fillRect(-6.1, 0, 3.2, 3); ctx.fillRect(2.9, 0, 3.2, 3);
    } else if (pid === 'sogutucu') {
      ctx.translate(x, y);
      ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, PI2); ctx.fillStyle = '#1f2328'; ctx.fill(); ctx.strokeStyle = '#59616b'; ctx.lineWidth = 1; ctx.stroke();
      ctx.rotate(t * 25); ctx.fillStyle = '#9aa4af';
      for (var k = 0; k < 5; k++) { ctx.rotate(PI2 / 5); ctx.beginPath(); ctx.ellipse(0, -3, 1.6, 3, 0.4, 0, PI2); ctx.fill(); }
    }
    ctx.restore();
  }

  function mountXform(ch, slot) {
    var hw = ch.size.w / 2, hh = ch.size.h / 2, s = slot.side;
    if (ch.shape === 'round') {
      var r = hw;
      if (s === 'front') return { x: 0, y: -r + 2, rot: 0, span: hw * 1.1 };
      if (s === 'rear') return { x: 0, y: r - 2, rot: PI, span: hw * 1.1 };
    }
    if (s === 'front') return { x: 0, y: -hh + 1, rot: 0, span: hw * (ch.shape === 'wedge' ? 1.5 : 1.7) };
    if (s === 'rear') return { x: 0, y: hh - 1, rot: PI, span: hw * 1.6 };
    if (s === 'left') return { x: -hw + 1, y: slot.y * hh, rot: -PI / 2, span: hh * 1.1 };
    if (s === 'right') return { x: hw - 1, y: slot.y * hh, rot: PI / 2, span: hh * 1.1 };
    return { x: slot.x * hw, y: slot.y * hh, rot: 0, span: hw * 1.4 };
  }

  function slotVal(v, slot, def) { if (v == null) return def; if (typeof v === 'number') return v; return v[slot] != null ? v[slot] : def; }

  function drawBroken(ctx, x, y, accent) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.moveTo(-5, -1); ctx.lineTo(-2, -4); ctx.lineTo(0, -1.5); ctx.lineTo(3, -4.5); ctx.lineTo(5, 0); ctx.lineTo(3, 3); ctx.lineTo(-4, 3); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = accent; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(-1, 0); ctx.quadraticCurveTo(-4, -6, -2, -8); ctx.moveTo(1, 0); ctx.quadraticCurveTo(4, -5, 5, -7); ctx.stroke();
    ctx.restore();
  }

  // ================= ana robot çizimi =================
  RE.drawRobot = function (ctx, design, x, y, scale, angle, opts) {
    var o = opts || {};
    var d = design || {}, ch = CH[d.chassis] || CH.kutu, parts = d.parts || {};
    var colors = { body: (d.colors && d.colors.body) || '#8a8f98', accent: (d.colors && d.colors.accent) || '#f1c40f' };
    var hw = ch.size.w / 2, hh = ch.size.h / 2, t = o.t || 0;
    var dmg = o.damage || {};
    function gone(slot) { return !!(o.destroyed && o.destroyed[slot]) || (dmg[slot] != null && dmg[slot] >= 1); }
    var flipped = !!o.flipped;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(angle || 0); ctx.scale(scale, scale);
    if (o.flipAnim != null) ctx.scale(Math.max(0.08, Math.abs(Math.cos(o.flipAnim * PI))), 1);
    if (flipped) ctx.scale(-1, 1);
    // gölge
    if (o.shadow !== false) {
      var lift = o.air || 0;
      ctx.save(); ctx.translate(3 + lift * 14, 4 + lift * 18); bodyPath(ctx, ch);
      ctx.fillStyle = 'rgba(0,0,0,' + (0.32 - lift * 0.12) + ')'; ctx.fill(); ctx.restore();
    }
    // sürüş
    if (parts.drive && PT[parts.drive]) drawDrive(ctx, ch, parts.drive, o.roll != null ? o.roll : t * 30, gone('drive'));
    // ön/arka/yan silahlar (gövdenin altından çıkanlar önce)
    var sideW = [], topW = null;
    ch.slots.forEach(function (sl) {
      var pid = parts[sl.id], p = PT[pid];
      if (!p || p.category !== 'weapon') return;
      if (sl.side === 'top') topW = sl; else sideW.push(sl);
    });
    function weaponAt(sl, under) {
      var pid = parts[sl.id], p = PT[pid];
      var low = p.stats.kind === 'wedge' || p.stats.kind === 'flipper' || p.stats.kind === 'spinner' || p.stats.kind === 'drum';
      if (!!under !== low) return;
      var mx = mountXform(ch, sl);
      ctx.save(); ctx.translate(mx.x, mx.y); ctx.rotate(mx.rot);
      if (gone(sl.id)) drawBroken(ctx, 0, -1, colors.accent);
      else drawWeapon(ctx, pid, mx.span, { spin: slotVal(o.spin, sl.id, 0), ang: slotVal(o.spinAngle, sl.id, t * (3 + slotVal(o.spin, sl.id, 0) * 45)), anim: slotVal(o.anim, sl.id, 0), mount: sl.side }, colors);
      if (!gone(sl.id) && dmg[sl.id] > 0.45) cracks(ctx, sl.id, 0, -6, 7, dmg[sl.id]);
      ctx.restore();
    }
    sideW.forEach(function (sl) { weaponAt(sl, true); });
    // yerleşik kama
    if (ch.builtinWedge) {
      var g = ctx.createLinearGradient(0, -hh - 7, 0, -hh * 0.45);
      g.addColorStop(0, '#2a2e34'); g.addColorStop(1, shade(colors.body, -0.25));
      ctx.beginPath(); ctx.moveTo(-hw * 0.86, -hh - 6); ctx.lineTo(hw * 0.86, -hh - 6); ctx.lineTo(hw * 0.78, -hh); ctx.lineTo(-hw * 0.78, -hh); ctx.closePath();
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#15171a'; ctx.lineWidth = 0.8; ctx.stroke();
    }
    // gövde
    bodyPath(ctx, ch);
    var bg = ctx.createLinearGradient(-hw, -hh, hw, hh);
    if (flipped) { bg.addColorStop(0, shade(colors.body, -0.45)); bg.addColorStop(1, shade(colors.body, -0.7)); }
    else { bg.addColorStop(0, shade(colors.body, 0.25)); bg.addColorStop(0.55, colors.body); bg.addColorStop(1, shade(colors.body, -0.35)); }
    ctx.fillStyle = bg; ctx.fill();
    ctx.strokeStyle = shade(colors.body, -0.6); ctx.lineWidth = 1.2; ctx.stroke();
    // panel detayları
    ctx.save(); bodyPath(ctx, ch); ctx.clip();
    if (flipped) {
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-hw, -hh); ctx.lineTo(hw, hh); ctx.moveTo(hw, -hh); ctx.lineTo(-hw, hh); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
      ctx.beginPath(); rr(ctx, -hw * 0.6, -hh * 0.6, hw * 1.2, hh * 1.2, 3); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].forEach(function (q) { ctx.beginPath(); ctx.arc(q[0] * hw, q[1] * hh, 1.6, 0, PI2); ctx.fill(); });
    } else {
      ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 0.8;
      if (ch.shape === 'round') {
        ctx.beginPath(); ctx.arc(0, 0, hw * 0.72, 0, PI2); ctx.stroke();
        ctx.fillStyle = rgba(colors.accent, 0.85);
        ctx.beginPath(); ctx.arc(0, 0, hw * 0.88, -2.6, -0.55); ctx.arc(0, 0, hw * 0.78, -0.55, -2.6, true); ctx.closePath(); ctx.fill();
      } else {
        ctx.beginPath(); rr(ctx, -hw * 0.62, -hh * 0.72, hw * 1.24, hh * 1.44, 3); ctx.stroke();
        ctx.fillStyle = rgba(colors.accent, 0.9);
        if (ch.shape === 'wedge') {
          ctx.beginPath(); ctx.moveTo(-hw * 0.5, -hh * 0.55); ctx.lineTo(0, -hh * 0.8); ctx.lineTo(hw * 0.5, -hh * 0.55); ctx.lineTo(hw * 0.5, -hh * 0.42); ctx.lineTo(0, -hh * 0.67); ctx.lineTo(-hw * 0.5, -hh * 0.42); ctx.closePath(); ctx.fill();
          var wg = ctx.createLinearGradient(0, -hh, 0, -hh * 0.2); wg.addColorStop(0, 'rgba(0,0,0,0.35)'); wg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = wg; ctx.fillRect(-hw, -hh, hw * 2, hh * 0.8);
        } else {
          ctx.fillRect(-hw * 0.62, -hh * 0.06, hw * 1.24, 3.2);
          if (ch.shape === 'long') { ctx.strokeStyle = 'rgba(0,0,0,0.22)'; for (var rb = -2; rb <= 2; rb++) { ctx.beginPath(); ctx.moveTo(-hw * 0.62, rb * hh * 0.28 - hh * 0.06); ctx.lineTo(-hw * 0.4, rb * hh * 0.28 - hh * 0.06); ctx.moveTo(hw * 0.4, rb * hh * 0.28 - hh * 0.06); ctx.lineTo(hw * 0.62, rb * hh * 0.28 - hh * 0.06); ctx.stroke(); } }
        }
      }
      // ışık parlaması
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.beginPath(); ctx.ellipse(-hw * 0.35, -hh * 0.45, hw * 0.45, hh * 0.22, -0.5, 0, PI2); ctx.fill();
      // perçinler
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      if (ch.shape !== 'round') [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.82], [0.8, 0.82]].forEach(function (q) { if (ch.shape === 'wedge' && q[1] < 0) return; ctx.beginPath(); ctx.arc(q[0] * hw, q[1] * hh, 1.1, 0, PI2); ctx.fill(); });
    }
    // gövde hasarı: yanık izleri
    var bd = o.bodyDamage || 0;
    if (bd > 0.08) {
      var rnd = prng(hash((d.name || '') + ch.id));
      var nS = Math.min(7, Math.floor(bd * 8));
      for (var si = 0; si < nS; si++) {
        var sx = (rnd() * 2 - 1) * hw * 0.8, sy = (rnd() * 2 - 1) * hh * 0.8, sr = 3 + rnd() * 6;
        var sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr);
        sg.addColorStop(0, 'rgba(15,10,5,0.75)'); sg.addColorStop(1, 'rgba(15,10,5,0)');
        ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, PI2); ctx.fill();
      }
      if (bd > 0.35) cracks(ctx, 'body' + ch.id, 0, 0, Math.min(hw, hh) * 0.8, bd);
    }
    ctx.restore();
    // zırhlar
    ch.slots.forEach(function (sl) {
      var p = PT[parts[sl.id]];
      if (!p || p.category !== 'armor') return;
      if (gone(sl.id)) {
        if (ch.shape !== 'round') { var R = armorRect(ch, sl.side, p.stats.material); drawBroken(ctx, R.x + R.w / 2, R.y + R.h / 2, colors.accent); }
        return;
      }
      drawArmor(ctx, ch, sl.side, p.stats.material);
      if (dmg[sl.id] > 0.35) {
        var R2 = ch.shape === 'round' ? { x: -6, y: sl.side === 'front' ? -hw : hw - 4, w: 12, h: 4 } : armorRect(ch, sl.side, p.stats.material);
        ctx.save(); ctx.beginPath(); ctx.rect(R2.x - 1, R2.y - 1, R2.w + 2, R2.h + 2); ctx.clip();
        cracks(ctx, sl.id, R2.x + R2.w / 2, R2.y + R2.h / 2, Math.min(16, Math.max(R2.w, R2.h) * 0.4), dmg[sl.id]);
        ctx.restore();
      }
    });
    // üstten görünen parçalar
    sideW.forEach(function (sl) { weaponAt(sl, false); });
    if (!flipped) {
      ch.slots.forEach(function (sl) {
        var p = PT[parts[sl.id]];
        if (!p) return;
        if (p.category === 'core') { if (gone(sl.id)) drawBroken(ctx, sl.x * hw, sl.y * hh, colors.accent); else drawCore(ctx, p.id, sl.x * hw, sl.y * hh, colors.accent, (o.energy != null && o.energy < 0.25)); }
        else if (p.category === 'extra') { if (gone(sl.id)) drawBroken(ctx, sl.x * hw, sl.y * hh, colors.accent); else drawExtra(ctx, p.id, sl.x * hw, sl.y * hh, ch, colors, o); }
      });
      if (topW) {
        var tp = PT[parts[topW.id]], k = tp.stats.kind;
        ctx.save();
        if (gone(topW.id)) drawBroken(ctx, topW.x * hw, topW.y * hh, colors.accent);
        else {
          var sp = slotVal(o.spin, topW.id, 0), an = slotVal(o.anim, topW.id, 0);
          var sa = slotVal(o.spinAngle, topW.id, t * (3 + sp * 45));
          if (k === 'spinner' && ch.shape === 'round') drawShell(ctx, hw, sa, sp, colors, tp.id === 'mini_bicak');
          else if (k === 'spinner') drawWeapon(ctx, tp.id, hw, { spin: sp, ang: sa, mount: 'top', cy: 0, big: Math.max(hw, hh) * 2.15 }, colors);
          else {
            ctx.translate(topW.x * hw + RE.topWeaponOffset(d), topW.y * hh);
            var toFront = hh + topW.y * hh;
            drawWeapon(ctx, tp.id, hw * 1.4, { spin: sp, ang: sa, anim: an, mount: 'top', reachTop: toFront + (k === 'hammer' ? 14 : 8), rest: hh * 0.75 - topW.y * hh * 0.5 }, colors);
          }
          if (dmg[topW.id] > 0.45) cracks(ctx, topW.id, topW.x * hw, topW.y * hh, 6, dmg[topW.id]);
        }
        ctx.restore();
      }
    }
    // yuva vurgusu (garaj)
    if (o.showSlots || o.highlightSlot) {
      ch.slots.forEach(function (sl) {
        var on = o.highlightSlot === sl.id;
        if (!o.showSlots && !on) return;
        var px = sl.x * hw, py = sl.y * hh;
        ctx.beginPath(); ctx.arc(px, py, on ? 6 + Math.sin(t * 6) * 1.2 : 3.5, 0, PI2);
        ctx.lineWidth = on ? 1.6 : 1; ctx.strokeStyle = on ? '#ffe14d' : 'rgba(255,255,255,0.85)';
        ctx.fillStyle = parts[sl.id] ? 'rgba(46,204,113,0.35)' : 'rgba(0,0,0,0.35)';
        ctx.fill(); ctx.stroke();
      });
    }
    ctx.restore();
  };

  function drawShell(ctx, r, ang, spin, colors, thin) {
    ctx.save(); ctx.rotate(ang);
    ctx.beginPath(); ctx.arc(0, 0, r + (thin ? 2 : 4), 0, PI2); ctx.arc(0, 0, r - 2, 0, PI2, true);
    var g = ctx.createRadialGradient(0, 0, r - 3, 0, 0, r + 4); g.addColorStop(0, '#7f8a96'); g.addColorStop(1, '#e8edf2');
    ctx.fillStyle = g; ctx.fill('evenodd'); ctx.strokeStyle = '#47505a'; ctx.lineWidth = 0.8; ctx.stroke();
    for (var i = 0; i < 2; i++) {
      ctx.rotate(PI);
      ctx.beginPath(); ctx.moveTo(r - 1, -6); ctx.lineTo(r + 9, -3); ctx.lineTo(r + 8, 3); ctx.lineTo(r - 1, 5); ctx.closePath();
      ctx.fillStyle = '#dfe4ea'; ctx.fill(); ctx.strokeStyle = '#3b434c'; ctx.stroke();
      ctx.fillStyle = colors.accent; ctx.fillRect(r + 5, -3, 3, 6);
    }
    ctx.restore();
    if (spin > 0.35) {
      ctx.save(); ctx.globalAlpha = 0.25 + 0.35 * spin;
      ctx.beginPath(); ctx.arc(0, 0, r + 9, 0, PI2); ctx.arc(0, 0, r - 1, 0, PI2, true);
      ctx.fillStyle = 'rgba(235,240,248,0.8)'; ctx.fill('evenodd');
      ctx.restore();
    }
    hub(ctx, 0, 0, 5, colors.accent);
  }

  // üst yuvadaki kol silahı (testere/çekiç vb.) önde de silah varsa yana kaydırılır (motor da kullanır)
  RE.topWeaponOffset = function (design) {
    var d = design || {}, ch = CH[d.chassis], parts = d.parts || {};
    if (!ch || ch.shape === 'round') return 0;
    var tp = PT[parts.top], fp = PT[parts.front];
    if (!tp || tp.category !== 'weapon' || tp.stats.kind === 'spinner') return 0;
    if (!fp || fp.category !== 'weapon') return 0;
    return ch.size.w / 2 * 0.42;
  };
  RE._sawDisc = drawSawDisc;
  RE._hub = hub;

  function cracks(ctx, key, cx, cy, size, amt) {
    var rnd = prng(hash(key) ^ 0x9e37);
    ctx.save();
    ctx.strokeStyle = 'rgba(10,8,6,' + (0.5 + 0.4 * Math.min(1, amt)) + ')'; ctx.lineWidth = 0.7;
    var n = 1 + Math.floor(amt * 3);
    for (var i = 0; i < n; i++) {
      var x = cx + (rnd() - 0.5) * size, y = cy + (rnd() - 0.5) * size, a = rnd() * PI2;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (var j = 0; j < 3; j++) { a += (rnd() - 0.5) * 1.6; x += Math.cos(a) * size * 0.35; y += Math.sin(a) * size * 0.35; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.restore();
  }

  // ================= parça ikonları =================
  var ICON_COL = { body: '#7f8c99', accent: '#f39c12' };
  RE.drawPartIcon = function (ctx, partId, x, y, size) {
    var p = PT[partId], c = CH[partId];
    ctx.save();
    ctx.translate(x, y);
    var s = size / 40; ctx.scale(s, s);
    if (c) {
      var k = 34 / Math.max(c.size.w, c.size.h + 6);
      ctx.scale(k, k);
      bodyPath(ctx, c);
      var g = ctx.createLinearGradient(-30, -30, 30, 30); g.addColorStop(0, '#b4bec9'); g.addColorStop(1, '#56606b');
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#2b3138'; ctx.lineWidth = 2; ctx.stroke();
      if (c.builtinWedge) { ctx.fillStyle = '#2a2e34'; ctx.beginPath(); ctx.moveTo(-c.size.w * 0.43, -c.size.h / 2 - 6); ctx.lineTo(c.size.w * 0.43, -c.size.h / 2 - 6); ctx.lineTo(c.size.w * 0.39, -c.size.h / 2); ctx.lineTo(-c.size.w * 0.39, -c.size.h / 2); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      c.slots.forEach(function (sl) { ctx.beginPath(); ctx.arc(sl.x * c.size.w / 2, sl.y * c.size.h / 2, 2.6, 0, PI2); ctx.fill(); });
      ctx.restore(); return;
    }
    if (!p) { ctx.fillStyle = '#555'; ctx.fillRect(-10, -10, 20, 20); ctx.restore(); return; }
    var cat = p.category;
    if (cat === 'drive') {
      var fake = { size: { w: 22, h: 26 }, shape: 'box' };
      ctx.fillStyle = '#4b535c'; ctx.beginPath(); rr(ctx, -11, -13, 22, 26, 3); ctx.fill();
      ctx.fillStyle = '#6b7580'; ctx.fillRect(-3, -9, 6, 18);
      drawDrive(ctx, fake, p.id, 0, false);
    } else if (cat === 'armor') {
      ctx.save(); ctx.rotate(-0.12);
      plateFill(ctx, p.stats.material, -15, -11, 30, 22, false);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(5, -3); ctx.lineTo(4.5, 2); ctx.quadraticCurveTo(0, 6, 0, 6); ctx.quadraticCurveTo(-4.5, 2, -4.5, 2); ctx.lineTo(-5, -3); ctx.closePath(); ctx.stroke();
    } else if (cat === 'weapon') {
      var kind = p.stats.kind;
      ctx.fillStyle = '#3d444c'; ctx.beginPath(); rr(ctx, -14, 9, 28, 6, 2); ctx.fill(); // montaj tabanı
      ctx.save();
      if (kind === 'hammer') { ctx.translate(0, 12); ctx.rotate(0.35); drawWeapon(ctx, p.id, 26, { anim: 0.55, reachTop: 22, rest: 0 }, ICON_COL); }
      else if (kind === 'saw') { ctx.translate(0, 13); drawWeapon(ctx, p.id, 26, { mount: 'top', reachTop: 13, ang: 0.3 }, ICON_COL); }
      else if (p.id === 'yatay_bicak') { ctx.translate(0, 13); ctx.scale(0.95, 0.95); drawWeapon(ctx, p.id, 30, { ang: 0.0 }, ICON_COL); }
      else if (kind === 'spinner') { ctx.translate(0, 12); ctx.scale(1.4, 1.4); drawWeapon(ctx, p.id, 20, { ang: 0.4 }, ICON_COL); }
      else if (kind === 'spike') { ctx.translate(0, 14); ctx.scale(1.05, 1.05); drawWeapon(ctx, p.id, 20, {}, ICON_COL); }
      else if (kind === 'crusher') { ctx.translate(0, 14); ctx.scale(1.05, 1.05); drawWeapon(ctx, p.id, 34, { anim: 0.25 }, ICON_COL); }
      else { ctx.translate(0, 11); ctx.scale(1.25, 1.25); drawWeapon(ctx, p.id, 26, { anim: kind === 'flipper' ? 0 : 0, ang: 0.2 }, ICON_COL); }
      ctx.restore();
    } else if (cat === 'core') {
      ctx.scale(1.6, 1.6); drawCore(ctx, p.id, 0, 0, ICON_COL.accent, false);
    } else if (cat === 'extra') {
      var fakeCh = { size: { w: 30, h: 16 } };
      ctx.scale(1.7, 1.7);
      if (p.id === 'turbo') { ctx.fillStyle = '#4b535c'; ctx.fillRect(-9, -8, 18, 8); drawExtra(ctx, p.id, 0, 0, fakeCh, ICON_COL, { turbo: true, t: 0.1 }); }
      else if (p.id === 'dogrultucu') { ctx.translate(-7, 3); drawExtra(ctx, p.id, 0, 0, fakeCh, ICON_COL, { selfRightAnim: 0.5 }); }
      else drawExtra(ctx, p.id, 0, 0, fakeCh, ICON_COL, { t: 0.05 });
    }
    ctx.restore();
  };

  // ================= hazır robotlar =================
  function D(name, body, accent, chassis, parts, extra) {
    var o = { v: 1, name: name, colors: { body: body, accent: accent }, chassis: chassis, parts: parts };
    if (extra) for (var k in extra) o[k] = extra[k];
    return o;
  }
  RE.BOT_DESIGNS = [
    D('Kasırga', '#2e86de', '#f5f6fa', 'disk', { drive: 'tekerlek2', top: 'yatay_bicak', front: 'celik_zirh', rear: 'celik_zirh', core: 'batarya_buyuk', extra: 'dogrultucu' },
      { style: 'Döner kabuk', tier: 4, desc: 'Tüm gövdesi dönen kabuk. Yaklaşanı fırlatır.' }),
    D('Demir Pençe', '#7f8c8d', '#e67e22', 'kutu', { drive: 'palet', front: 'ezici', left: 'celik_zirh', right: 'celik_zirh', rear: 'titanyum_zirh', core: 'batarya_orta', extra: 'miknatis' },
      { style: 'Ezici', tier: 3, desc: 'Yakalar, sıkar, sürükler.' }),
    D('Kaplumbağa', '#27ae60', '#f1c40f', 'uzun', { drive: 'palet', front: 'yer_kamasi', top: 'testere', left: 'celik_zirh', right: 'celik_zirh', rear: 'aluminyum_zirh', core: 'batarya_orta', extra: 'ek_zirh' },
      { style: 'Tank', tier: 2, desc: 'Yavaş ama delinmesi neredeyse imkânsız.' }),
    D('Şimşek', '#f1c40f', '#2d3436', 'kama', { drive: 'tekerlek4', front: 'mizrak', top: 'mini_bicak', left: 'titanyum_zirh', right: 'titanyum_zirh', rear: 'titanyum_zirh', core: 'batarya_buyuk', extra: 'turbo' },
      { style: 'Hızlı kama', tier: 3, desc: 'Göz açıp kapayıncaya kadar saplar ve kaçar.' }),
    D('Fırtına Kuşu', '#8e44ad', '#00d2d3', 'kama', { drive: 'tekerlek4', front: 'firlatici', top: 'testere', left: 'titanyum_zirh', right: 'titanyum_zirh', rear: 'celik_zirh', core: 'batarya_orta', extra: 'dogrultucu' },
      { style: 'Fırlatıcı', tier: 4, desc: 'Rakibini havaya uçurup ters çevirmeyi sever.' }),
    D('Balyoz', '#c0392b', '#ecf0f1', 'kutu', { drive: 'tekerlek4', top: 'cekic', front: 'yer_kamasi', left: 'celik_zirh', right: 'celik_zirh', rear: 'titanyum_zirh', core: 'batarya_orta', extra: 'dogrultucu' },
      { style: 'Çekiç', tier: 3, desc: 'Kamayla altına girer, çekiçle ezer.' }),
    D('Gök Gürültüsü', '#34495e', '#e74c3c', 'kutu', { drive: 'tekerlek4', front: 'tambur', left: 'titanyum_zirh', right: 'titanyum_zirh', rear: 'celik_zirh', core: 'batarya_buyuk', extra: 'dogrultucu' },
      { style: 'Tambur', tier: 4, desc: 'Dişli tamburu rakibi havaya savurur.' }),
    D('Testereci', '#d35400', '#2c3e50', 'uzun', { drive: 'tekerlek6', front: 'testere', top: 'testere', left: 'titanyum_zirh', right: 'titanyum_zirh', rear: 'kompozit_zirh', core: 'batarya_orta', extra: 'sogutucu' },
      { style: 'Çift testere', tier: 2, desc: 'İki testereyle zırhı dilim dilim keser.' }),
    D('Boğa', '#6d4c41', '#ffb142', 'kutu', { drive: 'palet', front: 'mizrak', top: 'testere', left: 'celik_zirh', right: 'celik_zirh', rear: 'celik_zirh', core: 'batarya_buyuk', extra: 'turbo' },
      { style: 'Toslayıcı', tier: 3, desc: 'Turboyla hızlanıp mızrağını saplar.' }),
    D('Karabasan', '#1e272e', '#ff3f34', 'uzun', { drive: 'tekerlek4', front: 'yatay_bicak', left: 'kompozit_zirh', right: 'kompozit_zirh', rear: 'yer_kamasi', core: 'batarya_buyuk', extra: 'dogrultucu', extra2: 'sogutucu' },
      { style: 'Önden bıçak', tier: 5, desc: 'Önündeki dev yatay bıçak her şeyi biçer.' }),
    D('Akrep', '#b33939', '#ffda79', 'kutu', { drive: 'tekerlek4', front: 'ezici', top: 'cekic', left: 'aluminyum_zirh', right: 'aluminyum_zirh', rear: 'aluminyum_zirh', core: 'batarya_orta', extra: 'miknatis' },
      { style: 'Kıskaç + çekiç', tier: 5, desc: 'Kıskacıyla tutar, kuyruğuyla vurur.' }),
    D('Girdap', '#16a085', '#fdcb6e', 'uzun', { drive: 'omni', front: 'tambur', left: 'mini_bicak', right: 'mini_bicak', rear: 'titanyum_zirh', core: 'batarya_orta', extra: 'turbo', extra2: 'dogrultucu' },
      { style: 'Omni', tier: 5, desc: 'Yana kayarak her yönden döner disklerle saldırır.' })
  ];
  RE.PRESETS = [
    D('Kıvılcım', '#e17055', '#ffeaa7', 'kama', { drive: 'tekerlek4', front: 'firlatici', top: 'testere', left: 'aluminyum_zirh', right: 'aluminyum_zirh', rear: 'titanyum_zirh', core: 'batarya_orta', extra: 'dogrultucu' },
      { desc: 'Kama gövde, fırlatıcı ve testere. Başlangıç için ideal.' }),
    D('Demir Kutu', '#0984e3', '#fdcb6e', 'kutu', { drive: 'tekerlek4', front: 'tambur', left: 'titanyum_zirh', right: 'titanyum_zirh', rear: 'titanyum_zirh', core: 'batarya_orta', extra: 'dogrultucu' },
      { desc: 'Dengeli kutu, önde dikey tambur.' }),
    D('Fırıldak', '#6c5ce7', '#55efc4', 'disk', { drive: 'tekerlek2', top: 'yatay_bicak', front: 'titanyum_zirh', rear: 'titanyum_zirh', core: 'batarya_orta', extra: 'dogrultucu' },
      { desc: 'Dönen kabuklu disk. Önce devir al, sonra vur!' })
  ];

  // ================= arenalar =================
  // hazards: motor tarafından kullanılır
  RE.ARENAS = [
    { id: 'celik_kafes', name: 'Çelik Kafes', desc: 'Dikenli duvarlar ve köşede bekleyen dev çekiç. Klasik kafes dövüşü.',
      w: 800, h: 800, grip: 1, floor: '#3a3f46', wallSpikes: true,
      hazards: [{ type: 'hammer', x: 88, y: 88, r: 70 }, { type: 'hammer', x: 712, y: 712, r: 70 }],
      spawn: [{ x: 205, y: 595, a: Math.PI / 4 }, { x: 595, y: 205, a: -Math.PI * 3 / 4 }] },
    { id: 'cukur_arena', name: 'Çukur Arena', desc: 'Ortada dipsiz bir çukur, zeminden fırlayan testereler. Düşen kaybeder!',
      w: 860, h: 860, grip: 1, floor: '#41392f', wallSpikes: false,
      hazards: [{ type: 'pit', x: 430, y: 430, r: 64 },
        { type: 'floorsaw', x: 215, y: 215, r: 30, phase: 0 }, { type: 'floorsaw', x: 645, y: 645, r: 30, phase: 0 },
        { type: 'floorsaw', x: 645, y: 215, r: 30, phase: 2.5 }, { type: 'floorsaw', x: 215, y: 645, r: 30, phase: 2.5 }],
      spawn: [{ x: 135, y: 430, a: Math.PI / 2 }, { x: 725, y: 430, a: -Math.PI / 2 }] },
    { id: 'kaygan_pist', name: 'Kaygan Pist', desc: 'Yağlı zemin: tutunma çok az, robotlar kayar. Kenarlarda dikenler ve iki köşe çekici.',
      w: 920, h: 660, grip: 0.6, floor: '#2c3a47', wallSpikes: true,
      hazards: [{ type: 'hammer', x: 88, y: 572, r: 70 }, { type: 'hammer', x: 832, y: 88, r: 70 }, { type: 'oil', x: 460, y: 330, r: 140 }],
      spawn: [{ x: 175, y: 330, a: Math.PI / 2 }, { x: 745, y: 330, a: -Math.PI / 2 }] }
  ];
  RE.getArena = function (id) { for (var i = 0; i < RE.ARENAS.length; i++) if (RE.ARENAS[i].id === id) return RE.ARENAS[i]; return RE.ARENAS[0]; };

  // rastgele geçerli tasarım (UI "Rastgele" butonu için yardımcı)
  RE.randomDesign = function (rand) {
    rand = rand || Math.random;
    function pick(a) { return a[Math.floor(rand() * a.length)]; }
    var cols = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#d35400', '#16a085', '#2c3e50', '#f39c12', '#7f8c8d', '#e84393'];
    for (var tries = 0; tries < 60; tries++) {
      var ch = pick(RE.CHASSIS), parts = {};
      var byCat = function (cat) { return RE.PARTS.filter(function (p) { return p.category === cat; }); };
      ch.slots.forEach(function (sl) {
        if (sl.accepts.indexOf('drive') >= 0) parts[sl.id] = pick(byCat('drive')).id;
        else if (sl.accepts.indexOf('core') >= 0) parts[sl.id] = pick(byCat('core')).id;
        else if (sl.accepts.indexOf('extra') >= 0) { if (rand() < 0.7) parts[sl.id] = pick(byCat('extra')).id; }
        else {
          var cat = pick(sl.accepts);
          if (rand() < 0.85) parts[sl.id] = pick(byCat(cat)).id;
        }
      });
      var d = { v: 1, name: pick(['Rastgele', 'Hurdacı', 'Paslı', 'Kıvılcım', 'Çılgın', 'Tornavida', 'Somun']) + ' ' + Math.floor(rand() * 90 + 10),
        colors: { body: pick(cols), accent: pick(['#f1c40f', '#ecf0f1', '#e67e22', '#00d2d3', '#ff3f34']) }, chassis: ch.id, parts: parts };
      // fazla ağırlığı zırh hafifleterek düzelt
      var st = RE.computeStats(d), guard = 0;
      while (!st.valid && st.weight > MAX_WEIGHT && guard++ < 10) {
        var heavy = null;
        for (var k in parts) { var pp = PT[parts[k]]; if (pp.category === 'armor' || (pp.category === 'weapon' && st.weapons.length > 1) || pp.category === 'extra') { if (!heavy || pp.weight > PT[parts[heavy]].weight) heavy = k; } }
        if (!heavy) break;
        delete parts[heavy]; st = RE.computeStats(d);
      }
      if (st.valid) return d;
    }
    return JSON.parse(JSON.stringify(RE.PRESETS[0]));
  };
})();
