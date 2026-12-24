# Performans ölçümleri

- Tarih: 2026-12-24T13:39:54.771Z
- Ortam: Node.js v22.14.0, 11th Gen Intel(R) Core(TM) i7-11800H @ 2.30GHz (16 çekirdek)
- PBKDF2 tur sayısı: 600.000

## Kasa işlemleri (5 ölçümün medyanı)

| İşlem | Süre (ms) |
|---|---:|
| Kasa oluşturma (salt + PBKDF2 + DEK üretip sarmalama) | 224.02 |
| Kasa açma (PBKDF2 + DEK çözme) | 215.48 |

## Not şifreleme (50 ölçümün medyanı)

| Düz metin (bayt) | Şifreli (bayt, +16 etiket) | Veritabanında (base64, bayt) | Ek yük | Şifreleme (ms) | Çözme (ms) |
|---:|---:|---:|---:|---:|---:|
| 1076 | 1092 | 1472 | %36.8 | 0.12 | 0.07 |
| 10292 | 10308 | 13760 | %33.7 | 0.32 | 0.11 |
| 102452 | 102468 | 136640 | %33.4 | 3.61 | 0.70 |

Ek yükün neredeyse tamamı base64 kodlamasından gelir (%33). AES-GCM yalnızca 16 baytlık etiket ekler.
