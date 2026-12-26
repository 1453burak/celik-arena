/* Çelik Arena — istatistik ayarları (oyun ve yönetim paneli ortak kullanır).
 * Derin Arena ile aynı Supabase projesi; veriler ayrı tablolarda (rb_visits, rb_matches — bkz. supabase/schema.sql).
 *   url     : Supabase "Project URL"
 *   anonKey : herkese açık "publishable" anahtar (sb_publishable_...) veya eski "anon public" (eyJ...).
 * Bu anahtar herkese açık olacak şekilde tasarlanmıştır; güvenlik veritabanındaki RLS kurallarıyla sağlanır.
 * "service_role" / "secret" anahtarını ASLA buraya yazma. url boşsa istatistik toplama tamamen kapalıdır.
 */
window.ROBOT_ANALYTICS = {
  url: 'https://prexebcrmbduuynxjode.supabase.co',
  anonKey: 'sb_publishable_fxT5_QGkBVZqy4j-Vg6lXw_90DHCvHY',
  // Sadece bu adreslerde veri toplanır (canlı site). Test sitesi ve yerel kopya veri göndermez
  // (test için adrese ?istatistik=test eklenebilir).
  liveSites: [{ host: '1453burak.github.io', path: '/celik-arena/' }],
  appVersion: '1.0'
};
