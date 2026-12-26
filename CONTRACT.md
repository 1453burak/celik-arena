# Çelik Arena — Modül Sözleşmesi (tüm subagent'lar buna uyar)

Tarayıcıda oynanan, yukarıdan görünümlü robot dövüşü yarışması oyunu. Oyuncu **garajda** robotunu
parçalardan (şasi, sürüş, zırh, silah, ekstra) **sürükle-bırak veya "Ekle"** ile tasarlar, sonra robotunu
**arenada** kontrol ederek yapay zekâ robotlarıyla bire bir dövüşür. Tek maç veya 8 robotluk turnuva.
Her şey ÖZGÜN: mevcut TV programlarının/oyunların adı, logosu, robotları, arenaları kullanılmaz.
Tüm görseller Canvas 2D / CSS ile kodla çizilir, sesler Web Audio ile sentezlenir. Harici resim/ses yok.

## Teknik kurallar
- Saf HTML/CSS/JS, build yok, ES module yok (file:// ile açılabilmeli), klasik `<script>`, her dosya IIFE.
- Global isim alanları: `RobotEngine`, `RobotUI`, `RobotAudio`, `RobotStats`, `ROBOT_ANALYTICS` (config). Başka global yok.
- Türkçe arayüz. Mobil uyumlu (dokunmatik, yatay ekran öncelikli; dikeyde garaj kullanılabilir olmalı).
- Script sırası (index.html): `js/parts.js`, `js/engine.js`, `js/audio.js`, `js/analytics-config.js`, `js/analytics.js`, `js/ui.js`, `js/builder.js`, `js/main.js`.
- localStorage her zaman try/catch. Anahtar öneki: `celikArena.`
- Kullanıcı girdisi (robot adı vb.) DOM'a sadece textContent ile.

## Dosya sahipliği
| Dosya | Sahibi |
|---|---|
| `js/parts.js`, `js/engine.js` | Oyun motoru subagent'ı |
| `index.html`, `css/style.css`, `js/ui.js`, `js/builder.js` | Arayüz subagent'ı |
| `js/audio.js` | Ses subagent'ı |
| `supabase/schema.sql`, `js/analytics-config.js`, `js/analytics.js`, `admin.html`, `js/admin.js`, `css/admin.css` | Yönetim paneli subagent'ı |
| `js/main.js`, `README.md` | Koordinatör |

## Robot tasarımı (Design) — ortak veri formatı
```js
{
  v: 1,
  name: 'Demir Yumruk',            // ≤ 16 karakter
  colors: { body: '#c0392b', accent: '#f1c40f' },
  chassis: 'kutu',                 // CHASSIS id
  parts: {                         // slotId -> partId (boş slot = yok)
    drive: 'tekerlek4',
    front: 'tambur',               // silah veya zırh/kama
    top: 'cekic',
    left: 'celik_zirh', right: 'celik_zirh', rear: 'titanyum_zirh',
    core: 'batarya_buyuk',
    extra: 'dogrultucu'
  }
}
```
- Şasi, hangi slotların var olduğunu ve her slotun hangi kategorileri kabul ettiğini belirler.
- Kategoriler: `drive` (sürüş), `armor` (zırh), `weapon` (silah), `core` (güç/batarya), `extra`.
- **Ağırlık sınırı: 120 kg.** Sınırı aşan veya zorunlu parçası (drive, core, en az 1 weapon) eksik tasarım geçersizdir.

## Parça kataloğu — `js/parts.js` (motor subagent'ı yazar)
`RobotEngine = window.RobotEngine || {};`
- `RobotEngine.CHASSIS`: dizi — `{ id, name, desc, weight, hp, size:{w,h}, shape, slots:[{ id, name, accepts:['weapon','armor'], x, y, side:'front'|'rear'|'left'|'right'|'top'|'center' }] }` (x,y şasi merkezine göre -1..1 normalize konum; garaj çiziminde slot noktası).
  En az 4 şasi: Kutu (dengeli), Kama (alçak, ön kama hazır), Disk (yuvarlak, dönen silaha uygun), Uzun Kasa (çok slotlu, ağır).
- `RobotEngine.PARTS`: dizi — `{ id, name, category, desc, weight, price?, stats:{...}, rarity? }`
  En az: sürüş 4 (2 tekerlek, 4 tekerlek, palet, omni teker), zırh 4 malzeme (alüminyum, titanyum, çelik, kompozit — ağırlık/dayanım dengesi),
  silah 7 (yatay döner bıçak, dikey tambur, kaldıraç/fırlatıcı, çekiç, testere, ezici kıskaç, mızrak/kama), core 3 (küçük/orta/büyük batarya),
  ekstra 4 (doğrultucu kol, turbo, ek zırh plakası, mıknatıs/tutunma vb.).
- `RobotEngine.computeStats(design)` → `{ valid, errors:[Türkçe], weight, maxWeight:120, hp, armor:{front,rear,left,right}, speed, turn, accel, weapons:[{slot, partId, name, dps, kind}], energy, ratings:{ attack, defense, speed, control } /*0-10, UI çubukları için*/ }`
- `RobotEngine.validateDesign(design)` → `{ valid, errors }` (computeStats'in alt kümesi).
- `RobotEngine.drawRobot(ctx, design, x, y, scale, angle, opts)` — yukarıdan görünüm, merkez x,y. `opts: { t /*animasyon zamanı*/, highlightSlot, damage /*{slot: 0..1}*/, spin /*silah dönüş*/ }`. Garaj ve arena aynı çizimi kullanır.
- `RobotEngine.drawPartIcon(ctx, partId, x, y, size)` — palet kartları için.
- `RobotEngine.slotPosition(chassisId, slotId)` → `{x, y}` normalize (garajda tıklama/bırakma alanı için).
- `RobotEngine.BOT_DESIGNS`: en az 10 hazır yapay zekâ robotu (özgün Türkçe isimler, farklı tarzlar), `RobotEngine.PRESETS`: oyuncuya 3 başlangıç tasarımı.
- `RobotEngine.ARENAS`: en az 2 arena `{ id, name, desc }`.

## Maç API — `js/engine.js`
```js
const match = RobotEngine.createMatch(canvas, {
  player: design,                 // oyuncunun robotu
  opponent: design,               // rakip (BOT_DESIGNS'tan veya turnuvadan)
  opponentLevel: 1..5,            // yapay zekâ zorluğu
  arenaId: 'celik_kafes',
  duration: 120,                  // sn
  onEvent: (type, data) => {}
});
match.start(); match.pause(); match.resume(); match.destroy();
match.setVirtualInput({ moveX, moveY, weapon:bool, turbo:bool, selfRight:bool }); // dokunmatik
match.resize();
```
- Masaüstü kontroller motorda: W/↑ ileri, S/↓ geri, A/D/←/→ dön (tank sürüşü); Space veya sol tık = silah;
  Shift = turbo (varsa); E = kendini doğrult (doğrultucu varsa). Dokunmatikte moveX/moveY joystick yönü
  (motor yönü tank sürüşüne çevirir).
- Fizik: dönen dikdörtgen/daire gövdeler, momentum, sürtünme/tutunma, çarpışma ve itme, duvarlar.
  Silah türlerine göre davranış: dönen silahlar devir kazanır (çarpınca devir düşer, büyük vuruş + geri tepme),
  fırlatıcı rakibi ters çevirebilir (ters robot: doğrultucu yoksa hareket edemez; 10 sn ters kalan kaybeder),
  çekiç/ezici/testere yakın mesafe sürekli/darbe hasarı, kama/mızrak itme ve altına girme.
- Hasar yönlüdür: hangi taraftan vurulduysa o yandaki zırh önce emer; parçaların ayrı canı vardır,
  yok olan silah çalışmaz, yok olan sürüş hızı düşürür (parça kopma efekti).
- Arena tehlikeleri: en az bir arenada çukur (düşen kaybeder), zeminden çıkan testereler, köşede çekiç, dikenli duvarlar.
- Maç sonu yöntemleri: `ko` (gövde canı 0), `pit` (çukura düştü), `countout` (10 sn ters/hareketsiz), `judges` (süre bitti).
  Jüri: 3 hakem; kriterler hasar (5), saldırganlık (3), kontrol (3) — toplam 11 puan; hakem başına dağıtım.
- Kamera arenayı sığdırır (arena küçük; gerekirse hafif takip/zoom). devicePixelRatio ≤ 2. Uyarlanabilir kalite.

### Olaylar
- `'hud'` (~10 Hz): `{ timeLeft, player:{ name, hp, maxHp, parts:[{slot, partId, hp, maxHp, destroyed}], weaponReady /*0..1*/, spin /*0..1*/, turbo /*0..1 veya null*/, flipped, selfRight /*null|0..1 bekleme*/ }, opponent:{ name, hp, maxHp, flipped } , countdown /*maç başı 3-2-1 veya null*/ }`
- `'sfx'`: `{ name, volume, pan, rate?, kind? }` — isimler: `hit_light, hit_heavy, spinner_hit, saw, hammer, flipper, crush, clang, spark, part_off, explode, pit_fall, wall_hit, hazard_saw, hazard_hammer, motor_rev, turbo, self_right, countdown_beep, fight_horn, buzzer, crowd_cheer, crowd_ooh, win, lose`.
  Sürekli sesler için: `'loop'` olayı `{ id, name: 'spinner'|'motor'|'saw_loop', on:bool, rate /*0.5..2*/, volume }`.
- `'partDestroyed'`: `{ who:'player'|'opponent', slot, partId, name }`
- `'flip'`: `{ who, flipped:bool }`
- `'matchEnd'`: `{ result:'win'|'lose', method:'ko'|'pit'|'countout'|'judges', judges: null | [{damage:[p,o], aggression:[p,o], control:[p,o], total:[p,o]}×3],
   stats:{ damageDealt, damageTaken, hits, partsDestroyed, partsLost, duration, maxCombo } }`

## Arayüz — `js/ui.js` + `js/builder.js` (`window.RobotUI`)
- Ekranlar: `menu` (logo, Hızlı Maç, Turnuva, Garaj, kontroller), `garage` (robot tasarımcı), `opponent` (rakip/arena seçimi, hızlı maç),
  `bracket` (turnuva ağacı 8 robot, eleme), `game` (HUD), `pause`, `result` (KO/jüri kartları, istatistik).
- Garaj: ortada büyük robot önizleme canvas'ı (drawRobot, slot noktaları vurgulu), solda kategori sekmeleri + parça kartları
  (drawPartIcon, ad, ağırlık, kısa stat), sağda canlı istatistik paneli (ağırlık çubuğu x/120 kg, can, hız, saldırı/savunma/kontrol
  çubukları, hata listesi). Parça kartı slota **sürüklenip bırakılabilir** (pointer events; fare + dokunmatik), veya karttaki
  **"Ekle"** uygun ilk boş slota yerleştirir (yoksa seçili slotu değiştirir). Slota tıklayınca seçilir; seçili slottaki parçayı "Çıkar".
  Şasi değiştirme (uyumsuz parçalar düşer, kullanıcıya bildirilir). Ad ve 2 renk seçimi. 5 kayıt yuvası (localStorage `celikArena.designs`),
  hazır tasarımlar (PRESETS), "Rastgele" butonu. Geçersiz tasarımla savaşa girilemez.
- HUD: üstte iki robotun adı ve can barları + süre; altta oyuncu robotunun parça durumu (küçük şema, kopan parça kırmızı),
  silah hazır/dönüş göstergesi, turbo, ters dönünce "TERS! Doğrult (E)" uyarısı; maç başında "3-2-1 SAVAŞ!".
- Dokunmatik: sol joystick sürüş, sağda büyük Silah butonu, Turbo ve Doğrult butonları.
- Sonuç: kazanan/kaybeden, yöntem (NAKAVT / ÇUKUR / SAYIM / JÜRİ KARARI), jüri kartları animasyonlu, istatistikler.
- Callbacks: `RobotUI.init({ onQuickMatch(opponentDesign, arenaId, level), onTournamentStart(), onTournamentNext(), onGarageSave(design),
  onPauseToggle(), onMenu(), onRematch(), onVirtualInput(input) })`. Metodlar: `showScreen(name)`, `updateHud(data)`, `showResult(data)`,
  `showBracket(state)`, `toast(text)`, `getActiveDesign()`.
- Turnuva durumu (main.js tutar): `{ round /*0..2*/, entrants:[{name, design, isPlayer}], matches:[[a,b,winner?]...], playerAlive }`.

## Ses — `js/audio.js` (`window.RobotAudio`)
`{ unlock(), play(name, opts{volume,pan,rate}), loop(id, name, opts) /* başlat/güncelle */, stopLoop(id), stopAllLoops(), setMuted(b), isMuted(), isRunning(), startMusic(kind:'menu'|'battle'), stopMusic(), duck(level) }`
- Tüm `'sfx'` isimleri ve loop isimleri sentezlenir (metalik, endüstriyel, seyirci uğultusu/tezahürat).
- Mobil kilit açma: touchend/click/keydown ile; iOS sessiz anahtarı için sessiz `<audio>` hilesi + navigator.audioSession.
- UI sesleri: `ui_click`, `ui_drop` (parça takıldı), `ui_remove`, `ui_error`. Sessiz ayarı localStorage `celikArena.muted`.

## İstatistik + Yönetim paneli
- Aynı Supabase projesi (`https://prexebcrmbduuynxjode.supabase.co`, publishable key — Derin Arena'daki ile aynı); AYRI tablolar
  `rb_visits`, `rb_matches` (ön ek rb_). Yönetici kontrolü mevcut `public.is_admin()` fonksiyonu ve `public.admins` tablosu ile (yeniden oluşturma!).
- IP adresi KAYDEDİLMEZ. Sadece canlı sitede (`1453burak.github.io/celik-arena/`) veri toplanır; `?istatistik=test` ile test.
- `RobotStats` API: `start()`, `setName(name)`, `matchStart({mode:'quick'|'tournament', round, arenaId, design, opponentName, level})`,
  `matchEnd({result, method, stats})`, `matchCancel()`. rb_matches robotun özetini de saklar: şasi, silahlar, sürüş, ağırlık.
- `admin.html`: giriş, tarih filtresi, özet (oyuncu, süre, maç, galibiyet oranı, KO oranı), en popüler parçalar/silahlar ve
  galibiyet oranları, turnuva şampiyonlukları, oyuncu/maç/ziyaret tabloları, silme, CSV.
