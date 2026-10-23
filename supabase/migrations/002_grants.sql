-- =============================================================================
-- Tablo yetkileri
--
-- Yeni Supabase projeleri public şemadaki yeni tablolara otomatik yetki vermez.
-- Giriş yapmış kullanıcılara (authenticated) tablo düzeyinde yetki veriyoruz;
-- hangi satırlara erişebilecekleri yine RLS politikalarıyla sınırlıdır.
-- anon rolü hiçbir yetki almaz.
-- =============================================================================

grant usage on schema public to authenticated;

grant select, insert, update on public.vaults to authenticated;
grant select, insert, update, delete on public.notes to authenticated;
