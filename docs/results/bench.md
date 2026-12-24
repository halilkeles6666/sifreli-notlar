# Performans ölçümleri

- Tarih: 2026-12-23T22:19:20.946Z
- Ortam: Node.js v22.24.0, 11th Gen Intel(R) Core(TM) i7-11800H @ 2.30GHz (4 çekirdek)
- PBKDF2 tur sayısı: 600.000

## Kasa işlemleri (5 ölçümün medyanı)

| İşlem | Süre (ms) |
|---|---:|
| Kasa oluşturma (salt + PBKDF2 + DEK üretip sarmalama) | 115.57 |
| Kasa açma (PBKDF2 + DEK çözme) | 111.72 |

## Not şifreleme (50 ölçümün medyanı)

| Düz metin (bayt) | Şifreli (bayt, +16 etiket) | Veritabanında (base64, bayt) | Ek yük | Şifreleme (ms) | Çözme (ms) |
|---:|---:|---:|---:|---:|---:|
| 1076 | 1092 | 1472 | %36.8 | 0.19 | 0.14 |
| 10292 | 10308 | 13760 | %33.7 | 0.45 | 0.22 |
| 102452 | 102468 | 136640 | %33.4 | 5.96 | 1.17 |

Ek yükün neredeyse tamamı base64 kodlamasından gelir (%33). AES-GCM yalnızca 16 baytlık etiket ekler.
