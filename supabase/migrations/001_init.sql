-- =============================================================================
-- Şifreli Notlar — veritabanı şeması
--
-- Sunucu hiçbir düz metin tutmaz. Tablolarda yalnızca:
--   * kasa meta verisi (salt, tur sayısı, KEK ile sarmalanmış DEK)
--   * şifreli not blokları (AES-GCM şifreli metin + IV)
-- bulunur. Not başlığı, içeriği ve etiketleri ciphertext içindedir.
--
-- Supabase panelinde: SQL Editor → New query → bu dosyayı yapıştır → Run
-- =============================================================================

-- Kasa: kullanıcı başına bir kayıt ----------------------------------------------
create table if not exists public.vaults (
  user_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  version      smallint    not null default 1,
  kdf          text        not null default 'PBKDF2-SHA256' check (kdf = 'PBKDF2-SHA256'),
  iterations   integer     not null check (iterations >= 100000),
  salt         text        not null check (length(salt) = 24),        -- 16 bayt, base64
  wrapped_dek  text        not null check (length(wrapped_dek) = 64), -- 32 bayt anahtar + 16 bayt etiket
  wrap_iv      text        not null check (length(wrap_iv) = 16),     -- 12 bayt, base64
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.vaults is
  'Kullanıcı kasası: yalnızca KEK ile sarmalanmış DEK. Parola ve açık anahtar sunucuya hiç gelmez.';

-- Notlar ---------------------------------------------------------------------
create table if not exists public.notes (
  id          uuid primary key,  -- istemci üretir; AAD''ye dahil olduğu için şifrelemeden önce bilinmeli
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  ciphertext  text        not null check (length(ciphertext) > 0),
  iv          text        not null check (length(iv) = 16),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists notes_user_updated_idx on public.notes (user_id, updated_at desc);

comment on table public.notes is
  'Şifreli notlar: ciphertext = AES-GCM-256(DEK, {title, body, tags}), AAD = kullanıcı + not kimliği.';

-- updated_at otomatik güncelleme ----------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists vaults_touch on public.vaults;
create trigger vaults_touch before update on public.vaults
  for each row execute function public.touch_updated_at();

drop trigger if exists notes_touch on public.notes;
create trigger notes_touch before update on public.notes
  for each row execute function public.touch_updated_at();

-- Row Level Security: herkes yalnızca kendi satırlarını görür ---------------
alter table public.vaults enable row level security;
alter table public.notes  enable row level security;

drop policy if exists "vault_select_own" on public.vaults;
drop policy if exists "vault_insert_own" on public.vaults;
drop policy if exists "vault_update_own" on public.vaults;
create policy "vault_select_own" on public.vaults for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "vault_insert_own" on public.vaults for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "vault_update_own" on public.vaults for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- Kasa silme politikası yok: hesap silinince cascade ile gider

drop policy if exists "notes_select_own" on public.notes;
drop policy if exists "notes_insert_own" on public.notes;
drop policy if exists "notes_update_own" on public.notes;
drop policy if exists "notes_delete_own" on public.notes;
create policy "notes_select_own" on public.notes for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "notes_insert_own" on public.notes for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "notes_update_own" on public.notes for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "notes_delete_own" on public.notes for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Anonim rolün tablolara hiçbir erişimi olmasın
revoke all on public.vaults, public.notes from anon;
