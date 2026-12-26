-- Çelik Arena — istatistik veritabanı şeması (Supabase / PostgreSQL 15+)
--
-- NASIL ÇALIŞTIRILIR
--   Derin Arena ile AYNI Supabase projesinde (prexebcrmbduuynxjode):
--   Supabase paneli > SQL Editor > New query > bu dosyanın tamamını yapıştır > Run.
--   Birden fazla kez çalıştırılabilir (idempotent). Derin Arena'nın tablolarına
--   (visits, matches) ve fonksiyonlarına DOKUNMAZ; sadece rb_ önekli yeni nesneler oluşturur.
--
-- Yönetici kontrolü Derin Arena ile ORTAK: public.admins tablosu ve public.is_admin() fonksiyonu.
--   Bunlar zaten varsa olduğu gibi bırakılır (yeniden oluşturulmaz / değiştirilmez).
--   Aynı yönetici hesabı her iki panelde de geçerlidir.
--
-- IP adresi KAYDEDİLMEZ. Kaydedilenler: rastgele ziyaretçi kimliği (tarayıcıda üretilir),
-- takma ad, cihaz/tarayıcı türü, oturum süresi, maç sonuçları ve robot tasarımı özeti.
--
-- Yetki modeli:
--   * anon (oyun sitesi, herkese açık publishable anahtar): sadece INSERT (rb_visits, rb_matches)
--     ve rb_heartbeat() ile kendi oturumunun süresini güncelleme. Okuma / güncelleme / silme YOK.
--   * yönetici (Supabase Auth ile giriş yapan ve e-postası public.admins'te olan kullanıcı):
--     SELECT ve DELETE.

-- ---------------------------------------------------------------------------
-- Ortak yönetici nesneleri (sadece yoksa oluştur — Derin Arena şeması zaten kurmuş olmalı)
create table if not exists public.admins (
  email text primary key
);
alter table public.admins enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'is_admin' and p.pronargs = 0
  ) then
    execute $f$
      create function public.is_admin() returns boolean
      language sql stable security definer set search_path = public as $b$
        select exists (
          select 1 from public.admins a
          where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
        );
      $b$
    $f$;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Ziyaret oturumları (oyun açıldığında 1 satır; rb_heartbeat ile süre güncellenir)
create table if not exists public.rb_visits (
  id           uuid primary key,                          -- istemcide üretilir (crypto.randomUUID)
  visitor_id   uuid not null,                             -- localStorage'da kalıcı rastgele kimlik
  player_name  text not null default 'Pilot' check (char_length(player_name) between 1 and 24),
  started_at   timestamptz not null default now(),
  last_seen    timestamptz not null default now(),
  duration_sec integer not null default 0 check (duration_sec between 0 and 86400),
  device       text check (device in ('mobile','tablet','desktop')),
  browser      text check (char_length(browser) <= 24),
  lang         text check (char_length(lang) <= 16),
  app_version  text check (char_length(app_version) <= 24)
);
create index if not exists rb_visits_started_idx on public.rb_visits (started_at desc);
create index if not exists rb_visits_visitor_idx on public.rb_visits (visitor_id);

-- Maç sonuçları (her biten maçta oyuncunun tarayıcısından 1 satır)
create table if not exists public.rb_matches (
  id              uuid primary key,
  visit_id        uuid references public.rb_visits(id) on delete set null,
  visitor_id      uuid not null,
  player_name     text not null default 'Pilot' check (char_length(player_name) between 1 and 24),
  created_at      timestamptz not null default now(),   -- maç bitiş zamanı (sunucu saati)
  mode            text not null check (mode in ('quick','tournament')),
  round           smallint check (round between 0 and 2),          -- turnuva turu: 0 çeyrek, 1 yarı, 2 final; hızlı maçta null
  arena_id        text check (char_length(arena_id) <= 24),
  opponent_name   text check (char_length(opponent_name) <= 24),
  opponent_level  smallint check (opponent_level between 1 and 5),
  result          text not null check (result in ('win','lose','left')),
  method          text check (method in ('ko','pit','countout','judges')),   -- 'left' için null
  damage_dealt    integer not null default 0 check (damage_dealt between 0 and 1000000),
  damage_taken    integer not null default 0 check (damage_taken between 0 and 1000000),
  hits            integer not null default 0 check (hits between 0 and 100000),
  parts_destroyed smallint not null default 0 check (parts_destroyed between 0 and 50),
  parts_lost      smallint not null default 0 check (parts_lost between 0 and 50),
  duration_sec    integer not null default 0 check (duration_sec between 0 and 3600),
  robot_name      text check (char_length(robot_name) <= 24),
  chassis         text check (char_length(chassis) <= 24),
  drive           text check (char_length(drive) <= 24),
  weapons         text[] not null default '{}'
                  check (cardinality(weapons) <= 8 and char_length(array_to_string(weapons, ',')) <= 200),
  weight_kg       numeric(6,1) check (weight_kg between 0 and 1000),
  champion        boolean not null default false,       -- turnuva finalini kazandı
  -- Sunucuda hesaplanan puan (istemci gönderemez):
  --   galibiyet 300 + erken bitiş (nakavt/çukur/sayım) galibiyeti 100 + galibiyette rakip seviyesi × 40
  --   + şampiyonluk 500 + parça koparma × 50 + verilen hasar / 10
  score           integer generated always as (
                    (case when result = 'win' then 300 + coalesce(opponent_level, 1) * 40
                          + (case when method in ('ko','pit','countout') then 100 else 0 end) else 0 end)
                    + (case when champion then 500 else 0 end)
                    + parts_destroyed * 50
                    + damage_dealt / 10
                  ) stored,
  constraint rb_matches_champion_chk check (not champion or (mode = 'tournament' and result = 'win' and round = 2)),
  constraint rb_matches_round_chk    check (mode = 'tournament' or round is null),
  constraint rb_matches_method_chk   check (result <> 'left' or method is null)
);
create index if not exists rb_matches_created_idx on public.rb_matches (created_at desc);
create index if not exists rb_matches_visitor_idx on public.rb_matches (visitor_id);
create index if not exists rb_matches_visit_idx   on public.rb_matches (visit_id);

-- ---------------------------------------------------------------------------
-- RLS
alter table public.rb_visits  enable row level security;
alter table public.rb_matches enable row level security;

drop policy if exists rb_visits_insert_anon   on public.rb_visits;
drop policy if exists rb_visits_admin_select  on public.rb_visits;
drop policy if exists rb_visits_admin_delete  on public.rb_visits;
drop policy if exists rb_matches_insert_anon  on public.rb_matches;
drop policy if exists rb_matches_admin_select on public.rb_matches;
drop policy if exists rb_matches_admin_delete on public.rb_matches;

create policy rb_visits_insert_anon   on public.rb_visits  for insert to anon, authenticated with check (duration_sec = 0);
create policy rb_visits_admin_select  on public.rb_visits  for select to authenticated using (public.is_admin());
create policy rb_visits_admin_delete  on public.rb_visits  for delete to authenticated using (public.is_admin());
create policy rb_matches_insert_anon  on public.rb_matches for insert to anon, authenticated with check (true);
create policy rb_matches_admin_select on public.rb_matches for select to authenticated using (public.is_admin());
create policy rb_matches_admin_delete on public.rb_matches for delete to authenticated using (public.is_admin());

-- Sunucu saatini zorla (istemci started_at / created_at gönderse bile).
-- Derin Arena'nın public.force_server_time() fonksiyonundan AYRI bir fonksiyon.
create or replace function public.rb_force_server_time() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'rb_visits' then
    new.started_at := now(); new.last_seen := now(); new.duration_sec := 0;
  else
    new.created_at := now();
  end if;
  return new;
end $$;
drop trigger if exists rb_visits_server_time  on public.rb_visits;
drop trigger if exists rb_matches_server_time on public.rb_matches;
create trigger rb_visits_server_time  before insert on public.rb_visits  for each row execute function public.rb_force_server_time();
create trigger rb_matches_server_time before insert on public.rb_matches for each row execute function public.rb_force_server_time();

-- Heartbeat: istemci ~30 sn'de bir çağırır. Sadece visit_id + visitor_id eşleşen satırın
-- last_seen / duration değerini günceller; süre sunucu saatinden hesaplanır.
-- Oturum en fazla 12 saat uzayabilir; 10 dk'dan uzun sessizlikten sonra gelen heartbeat
-- süreyi artırmaz (sekme uykudaydı), sadece last_seen'i tazeler.
create or replace function public.rb_heartbeat(p_visit uuid, p_visitor uuid, p_name text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.rb_visits v
     set duration_sec = least(43200, v.duration_sec +
           case when now() - v.last_seen <= interval '10 minutes'
                then greatest(0, extract(epoch from (now() - v.last_seen))::int) else 0 end),
         last_seen   = now(),
         player_name = coalesce(nullif(left(btrim(coalesce(p_name, '')), 24), ''), v.player_name)
   where v.id = p_visit and v.visitor_id = p_visitor
     and v.started_at > now() - interval '12 hours';
end $$;
revoke all on function public.rb_heartbeat(uuid, uuid, text) from public;
grant execute on function public.rb_heartbeat(uuid, uuid, text) to anon, authenticated;

-- Tablo yetkileri (RLS yine de uygulanır). Supabase yeni tablolara varsayılan olarak
-- anon/authenticated için tüm yetkileri verir; gereksizleri geri al (TRUNCATE RLS'e tabi değildir).
revoke all on public.rb_visits, public.rb_matches from anon, authenticated;
grant insert on public.rb_visits, public.rb_matches to anon, authenticated;
grant select, delete on public.rb_visits, public.rb_matches to authenticated;

-- ---------------------------------------------------------------------------
-- YÖNETİCİ: Derin Arena için zaten eklendiyse bir şey yapmana gerek yok.
-- Değilse: Authentication > Users'da kullanıcı oluştur, sonra e-postayı yazıp çalıştır:
-- insert into public.admins (email) values ('SENIN-EPOSTAN@ornek.com') on conflict do nothing;
--
-- KALDIRMA (gerekirse, sadece Çelik Arena verisi):
-- drop table if exists public.rb_matches; drop table if exists public.rb_visits;
-- drop function if exists public.rb_heartbeat(uuid, uuid, text); drop function if exists public.rb_force_server_time();
