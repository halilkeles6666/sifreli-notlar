// Performans ölçümü: kasa açma (PBKDF2) ve not şifreleme/çözme süreleri, depolama ek yükü.
//   npm run bench
// Sonuç: docs/results/bench.md ve bench.json
import { mkdirSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { createVault, unlockVault, encryptJson, decryptJson, noteAad, PBKDF2_ITERATIONS } from '../src/lib/crypto.ts'

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] }
async function time(fn, runs) {
  const t = []
  for (let i = 0; i < runs; i++) { const s = performance.now(); await fn(); t.push(performance.now() - s) }
  return median(t)
}

const PASS = 'olcum-icin-uzun-bir-kasa-parolasi'
const { params, dek } = await createVault(PASS)
const createMs = await time(() => createVault(PASS), 5)
const unlockMs = await time(() => unlockVault(PASS, params), 5)

const sizes = [1024, 10 * 1024, 100 * 1024]
const rows = []
for (const n of sizes) {
  const content = { title: 'Ölçüm notu', body: 'ç'.repeat(n / 2), tags: ['olcum'] }
  const plainBytes = Buffer.byteLength(JSON.stringify(content))
  const aad = noteAad('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111')
  let blob
  const encMs = await time(async () => { blob = await encryptJson(dek, content, aad) }, 50)
  const decMs = await time(() => decryptJson(dek, blob, aad), 50)
  const cipherBytes = Buffer.from(blob.ciphertext, 'base64').length
  const storedBytes = blob.ciphertext.length + blob.iv.length
  rows.push({ plainBytes, cipherBytes, storedBytes, encMs, decMs, overheadPct: ((storedBytes / plainBytes - 1) * 100) })
}

const env = `Node.js ${process.version}, ${os.cpus()[0]?.model ?? 'CPU'} (${os.cpus().length} çekirdek)`
const f = (x) => x.toFixed(2)
const md = [
  '# Performans ölçümleri', '',
  `- Tarih: ${new Date().toISOString()}`, `- Ortam: ${env}`, `- PBKDF2 tur sayısı: ${PBKDF2_ITERATIONS.toLocaleString('tr-TR')}`, '',
  '## Kasa işlemleri (5 ölçümün medyanı)', '',
  '| İşlem | Süre (ms) |', '|---|---:|',
  `| Kasa oluşturma (salt + PBKDF2 + DEK üretip sarmalama) | ${f(createMs)} |`,
  `| Kasa açma (PBKDF2 + DEK çözme) | ${f(unlockMs)} |`, '',
  '## Not şifreleme (50 ölçümün medyanı)', '',
  '| Düz metin (bayt) | Şifreli (bayt, +16 etiket) | Veritabanında (base64, bayt) | Ek yük | Şifreleme (ms) | Çözme (ms) |',
  '|---:|---:|---:|---:|---:|---:|',
  ...rows.map((r) => `| ${r.plainBytes} | ${r.cipherBytes} | ${r.storedBytes} | %${r.overheadPct.toFixed(1)} | ${f(r.encMs)} | ${f(r.decMs)} |`),
  '', 'Ek yükün neredeyse tamamı base64 kodlamasından gelir (%33). AES-GCM yalnızca 16 baytlık etiket ekler.', '',
]
mkdirSync('docs/results', { recursive: true })
writeFileSync('docs/results/bench.md', md.join('\n'))
writeFileSync('docs/results/bench.json', JSON.stringify({ runAt: new Date().toISOString(), env, iterations: PBKDF2_ITERATIONS, createMs, unlockMs, notes: rows }, null, 2))
console.log(md.join('\n'))
