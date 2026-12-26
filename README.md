# Çelik Arena — Robot Savaşları

Tarayıcıda oynanan, yukarıdan görünümlü bir robot dövüşü yarışması. Önce **garajda** kendi robotunu
parçalardan tasarlarsın (şasi, sürüş, zırh, silah, batarya, ekstra), sonra robotunu **arenada** kendin
sürerek yapay zekâ robotlarıyla bire bir dövüşürsün. Tek maç ya da 8 robotluk eleme turnuvası.

Her şey özgündür ve kodla üretilir: görseller Canvas 2D / CSS ile çizilir, sesler ve müzik Web Audio ile
sentezlenir. Harici resim, ses, kütüphane veya derleme adımı yoktur.

- Canlı: https://1453burak.github.io/celik-arena/
- Test: https://1453burak.github.io/celik-arena-test/

## Nasıl açılır?

- **Yerelde:** `index.html` dosyasına çift tıkla (file:// ile çalışır, sunucu gerekmez).
- **İnternette:** yukarıdaki adresler (GitHub Pages).
- Masaüstünde klavye + fare, telefonda dokunmatik kontrollerle oynanır. Telefonda maçlar **yatay** ekranda
  oynanır (dikey tutulursa maç duraklar ve "Telefonu yan çevir" uyarısı çıkar). Garaj dikeyde de kullanılabilir.

## Kontroller

| İşlem | Masaüstü | Dokunmatik |
|---|---|---|
| İleri / geri | `W` `S` veya `↑` `↓` | Sol yarıda joystick (parmağın değdiği yerde açılır) |
| Dön | `A` `D` veya `←` `→` (tank sürüşü) | Joystick yönü (motor tank sürüşüne çevirir) |
| Silah | `Boşluk` veya sol tık (basılı tut) | **SİLAH** butonu (basılı tut) |
| Turbo (Turbo Motor varsa) | `Shift` | **TURBO** |
| Kendini doğrult (Doğrultucu Kol varsa) | `E` | **DOĞRULT** |
| Duraklat | `Esc` / `P` veya ❚❚ butonu | ❚❚ butonu |

Sağ üstteki 🔊 butonu sesi kapatır/açar (tercih hatırlanır). Sekme arka plana geçerse maç kendiliğinden duraklar.

## Garaj rehberi

- **Kategoriler** (sol sekmeler): Şasi, Sürüş, Zırh, Silah, Güç (batarya), Ekstra.
- **Parça takma:** bir parça kartını robotun üzerindeki yuvaya **sürükleyip bırak** (telefonda karta kısa
  basılı tutup sürükle) ya da karttaki **Ekle** butonuna bas — parça uygun ilk boş yuvaya takılır; boş yuva
  yoksa seçili yuvadaki parçanın yerine geçer. Robottaki bir yuvaya dokununca seçilir, **Çıkar** ile sökülür.
  Takılı bir parçayı robotun dışına sürüklemek de onu söker.
- **Şasiler:** Kutu (dengeli, önde ve arkada silah yuvası), Kama (alçak, önünde hazır kama), Disk (yuvarlak,
  üstteki döner silah %20 daha güçlü), Uzun Kasa (ağır, yanlara da silah, iki ekstra yuvası).
  Şasi değişince uyumsuz parçalar düşer ve bildirilir.
- **Kurallar:** toplam ağırlık en fazla **120 kg**; **sürüş**, **batarya** ve **en az bir silah** zorunlu.
  Geçersiz tasarımla savaşa girilemez; sağdaki panel hataları ve canlı istatistikleri (ağırlık çubuğu, can,
  hız, enerji, saldırı/savunma/hız/kontrol, yön yön zırh) gösterir.
- Ad ve iki renk seçilebilir; **Kayıtlar**da 5 kayıt yuvası ve 3 hazır tasarım (Kıvılcım, Demir Kutu,
  Fırıldak) vardır; **Rastgele** geçerli bir rastgele robot üretir. **SAVAŞA HAZIR ✔** tasarımı aktif robot yapar.

## Silahlar ve davranışları

| Silah | Davranış |
|---|---|
| Yatay Döner Bıçak / Mini Döner Disk | Devir kazanır; tam devirde büyük vuruş ve savurma, vuruştan sonra devir düşer (geri tepme). |
| Dikey Tambur | Dişli tambur; rakibi havaya fırlatır, bazen ters çevirir. |
| Kaldıraç Fırlatıcı | Pnömatik kaldıraç; rakibi havaya atar ve sıkça ters çevirir, hasarı düşük, bekleme süresi var. |
| Darbe Çekici | Üstten inen çekiç; zırhın büyük kısmını deler, parçalara zarar verir. |
| Daire Testere | Temas ettiği sürece keser; zırh plakalarını hızla parçalar. |
| Ezici Kıskaç | Yakalar, sıkar ve sürükler; zırhın yarısını deler. |
| Çelik Mızrak | Hızlı çarpışmalarda zırhı deler; hız arttıkça hasar artar. |
| Yer Kaması | Rakibin altına girer, tutunmasını keser, itişte üstünlük sağlar. |

Hasar yönlüdür: hangi taraftan vurulduysan o yandaki zırh önce emer. Parçaların ayrı canı vardır; kopan
silah çalışmaz, kopan sürüş robotu yavaşlatır. Ters dönen robot doğrultucusu yoksa hareket edemez.

**Arenalar:** Çelik Kafes (dikenli duvarlar, köşede dev çekiç), Çukur Arena (ortada çukur, zeminden fırlayan
testereler), Kaygan Pist (yağlı zemin, dikenler, iki köşe çekici).

## Maç sonu ve jüri

| Yöntem | Ne zaman? |
|---|---|
| **NAKAVT** | Gövde canı 0'a indi. |
| **ÇUKUR** | Robot çukura düştü. |
| **SAYIM** | 10 saniye ters kaldı veya hareketsiz kaldı. |
| **JÜRİ KARARI** | 2 dakikalık süre doldu. |

Jüride 3 hakem vardır; her hakem 11 puanı dağıtır: hasar (5), saldırganlık (3), kontrol (3).
En az iki hakemin kartını kazanan maçı kazanır. Sonuç ekranında hakem kartları ve maç istatistikleri görünür.

## Turnuva

8 robotluk eleme: Çeyrek Final → Yarı Final → Final. Sen ve kademesi yükselen 7 yapay zekâ robotu
(çeyrek finalde en zayıf rakip, finalde en güçlüler). Rakip zorluğu tur tur artar (2 → 3 → 5 yıldız), her tur
farklı bir arenada oynanır. Diğer eşleşmeler motorun ekransız simülasyonuyla (iki yapay zekâ) çözülür.
Kaybedersen elenirsin ve turnuvanın kalanını izleyebilirsin; finali kazanırsan şampiyon olursun.
Turnuvanın ortasında menüye dönmek turnuvayı bırakır.

## Dosya yapısı ve modül sahipliği

```
celik-arena/
├── index.html              Oyun sayfası (ekranlar)                     — Arayüz
├── css/style.css           Oyun stilleri                               — Arayüz
├── js/parts.js             Parça kataloğu, şasiler, çizim, hazır robotlar — Oyun motoru
├── js/engine.js            Maç motoru: fizik, silahlar, tehlikeler, YZ   — Oyun motoru
├── js/audio.js             Sentez ses efektleri ve müzik (RobotAudio)    — Ses
├── js/analytics-config.js  Supabase adresi/anahtarı, canlı site listesi  — Yönetim paneli
├── js/analytics.js         Anonim istatistik (RobotStats)               — Yönetim paneli
├── js/ui.js                Ekranlar, HUD, dokunmatik, sonuç, turnuva ağacı — Arayüz
├── js/builder.js           Garaj (robot tasarımcı)                      — Arayüz
├── js/main.js              Koordinasyon: akışlar, olay bağlama            — Koordinatör
├── admin.html, js/admin.js, css/admin.css   Yönetim paneli              — Yönetim paneli
├── supabase/schema.sql     Veritabanı tabloları (rb_visits, rb_matches)  — Yönetim paneli
└── CONTRACT.md             Modüller arası sözleşme (API'ler, veri formatları)
```

Modüller klasik `<script>` dosyalarıdır (ES module yok) ve yalnızca şu globalleri tanımlar:
`RobotEngine`, `RobotUI`, `RobotAudio`, `RobotStats`, `ROBOT_ANALYTICS`. Ayrıntılar `CONTRACT.md` içinde.
Tarayıcıda saklanan veriler `celikArena.` önekiyle localStorage'dadır (aktif robot, kayıtlar, ses, zorluk).

## İstatistikler ve yönetim paneli

- Oyun, **sadece canlı sitede** (`1453burak.github.io/celik-arena/`) anonim istatistik toplar: takma ad
  (`Pilot-XXXX`), ziyaret/oynama süresi, maç sonuçları ve robotun özeti (şasi, sürüş, silahlar, ağırlık).
  Test sitesi ve yerel kopya veri göndermez; denemek için adrese `?istatistik=test` eklenebilir.
  **IP adresi kaydedilmez.** Maçın ortasında menüye dönülürse maç kaydedilmez; sayfa kapatılırsa `left` olarak kaydedilir.
- Veriler Derin Arena ile aynı Supabase projesinde, ayrı tablolarda tutulur: `rb_visits`, `rb_matches`.
- Panel: **`/admin.html`** (canlıda `https://1453burak.github.io/celik-arena/admin.html`). Oyunda bağlantısı
  yoktur. Giriş **Derin Arena ile aynı yönetici hesabıyla** yapılır (`public.admins` tablosu ve `public.is_admin()`).
- Panelde: tarih filtresi; özet (oyuncu, süre, maç, galibiyet ve nakavt oranı); en popüler parçalar/silahlar ve
  galibiyet oranları; turnuva şampiyonlukları; oyuncu, maç ve ziyaret tabloları; silme ve CSV indirme.

## Geliştirme ve yayınlama (test → canlı)

İki site vardır; ikisi de bu depodan gelir ama birbirinden bağımsızdır:

| | Canlı | Test |
|---|---|---|
| Adres | https://1453burak.github.io/celik-arena/ | https://1453burak.github.io/celik-arena-test/ |
| Git dalı | `main` | `dev` |
| GitHub deposu (remote) | `origin` → `1453burak/celik-arena` | `test` → `1453burak/celik-arena-test` |

**Günlük akış**
```bash
git checkout dev                 # geliştirme hep dev dalında
# ... değişiklik yap, index.html'e çift tıklayıp dene ...
git commit -am "Açıklama"
git push test dev:main           # test sitesine gönder (1-2 dk içinde yayında)
```

**Canlıya alma** (test sitesinde beğendiysen)
```bash
git checkout main
git merge dev
git push origin main             # canlı site 1-2 dk içinde güncellenir
git checkout dev
```

**Geri alma** (canlıdaki son sürümde sorun çıkarsa)
```bash
git checkout main
git revert --no-edit HEAD        # son değişikliği geri alan yeni bir commit
git push origin main
```

**Notlar**
- Canlıya alma sırasında süren maçlar etkilenmez; sayfayı yeni açan/yenileyen oyuncular yeni sürümü alır.
- GitHub Pages dosyaları ~10 dk önbellekte tutabilir; değişikliği hemen görmek için sayfayı yenile.
- Test sitesindeki oyunlar istatistiklere yazılmaz (yalnızca canlı site veri gönderir).
