# Şifreli Notlar — İstemci Tarafı Uçtan Uca Şifreli Not Uygulaması

> Notlar tarayıcıda **Web Crypto API (AES-GCM)** ile şifrelenir; buluta (Supabase) yalnızca şifreli hali gönderilir. Sunucu, veritabanı yöneticisi ya da ağ dinleyicisi notların içeriğini göremez.

🚧 Proje geliştirme aşamasındadır. Bu README dönem sonunda proje raporunun kendisi olacaktır.

## Planlanan bölümler

1. Amaç ve tehdit modeli
2. Mimari (diyagramlar)
3. Kriptografik tasarım
4. Kullanılan bulut servisleri
5. Kurulum
6. Sonuçlar ve ölçümler
7. Maliyet
8. Sınırlamalar ve gelecek çalışmalar
9. Yapay zekâ kullanım beyanı

## Teknolojiler

- React + Vite + TypeScript
- Web Crypto API — PBKDF2-SHA256, AES-GCM-256
- Supabase — Postgres, Auth, Row Level Security
- Vitest

## Hızlı başlangıç

```bash
npm install
cp .env.example .env   # Supabase bilgilerini doldur
npm run dev
npm test
```
