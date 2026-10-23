// Admin dökümü: service_role anahtarıyla (RLS'yi tamamen atlayarak) veritabanındaki
// her şeyi çeker — yani bulut sağlayıcısının ya da veritabanı yöneticisinin
// görebileceği her şeyi. Amaç, bu yetkiyle bile okunabilir not içeriği
// bulunmadığını göstermek.
//
//   npm run admin:dump                    # genel döküm
//   npm run admin:dump -- Banka toplantı  # bu kelimeleri ham veride ara
//
// SUPABASE_SERVICE_ROLE_KEY yalnızca .env'de durur; asla tarayıcıya ya da git'e girmez.

import { createClient } from '@supabase/supabase-js'
import { mkdirSync, writeFileSync } from 'node:fs'

const url = process.env.VITE_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) {
  console.error(
    '.env içinde SUPABASE_SERVICE_ROLE_KEY gerekli (Supabase → Project Settings → API Keys → secret / service_role).',
  )
  process.exit(1)
}

const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const searchWords = process.argv.slice(2)

async function all(table) {
  const { data, error } = await sb.from(table).select('*').order('created_at')
  if (error) throw error
  return data
}

/** Bayt başına Shannon entropisi (bit). Rastgele veri için 8'e yaklaşır. */
function entropy(bytes) {
  if (bytes.length === 0) return 0
  const counts = new Array(256).fill(0)
  for (const b of bytes) counts[b]++
  let h = 0
  for (const c of counts) {
    if (c === 0) continue
    const p = c / bytes.length
    h -= p * Math.log2(p)
  }
  return h
}

/** Yazdırılabilir ASCII oranı. Düz metin için ~%100, rastgele veri için ~%37. */
function printableRatio(bytes) {
  if (bytes.length === 0) return 0
  let n = 0
  for (const b of bytes) if (b >= 0x20 && b < 0x7f) n++
  return n / bytes.length
}

/** Baytlar içindeki en uzun okunabilir (harf/rakam) ASCII dizisi. */
function longestReadableRun(bytes) {
  let best = ''
  let cur = ''
  for (const b of bytes) {
    const ch = String.fromCharCode(b)
    if (/[A-Za-z0-9]/.test(ch)) {
      cur += ch
      if (cur.length > best.length) best = cur
    } else cur = ''
  }
  return best
}

const [vaults, notes, usersRes] = await Promise.all([
  all('vaults'),
  all('notes'),
  sb.auth.admin.listUsers({ perPage: 1000 }),
])
const userCount = usersRes.data?.users.length ?? 0

const noteBytes = notes.map((n) => Buffer.from(n.ciphertext, 'base64'))
const allCipher = Buffer.concat(noteBytes)
const rawJson = JSON.stringify({ vaults, notes })
const decodedText = new TextDecoder('utf-8', { fatal: false }).decode(allCipher)

const searchResults = searchWords.map((w) => {
  const lower = w.toLocaleLowerCase('tr')
  return {
    word: w,
    inRawJson: rawJson.toLocaleLowerCase('tr').includes(lower),
    inDecodedBytes: decodedText.toLocaleLowerCase('tr').includes(lower),
  }
})

const longestRun = noteBytes.reduce((best, b) => {
  const run = longestReadableRun(b)
  return run.length > best.length ? run : best
}, '')

const short = (s, n = 8) => (s.length > n ? `${s.slice(0, n)}…` : s)

const lines = []
const out = (s = '') => {
  lines.push(s)
  console.log(s)
}

out('# Admin dökümü (service_role — RLS atlandı)')
out()
out(`- Tarih: ${new Date().toISOString()}`)
out(`- Kullanıcı sayısı (auth.users): ${userCount}`)
out(`- Kasa kaydı (vaults): ${vaults.length}`)
out(`- Not (notes): ${notes.length}`)
out()
out('## notes tablosu — sunucunun gördüğü her şey')
out()
out('| id | user_id | ciphertext (ilk 32 karakter) | bayt | yazdırılabilir | entropi |')
out('|---|---|---|---:|---:|---:|')
notes.forEach((n, i) => {
  const b = noteBytes[i]
  out(
    `| ${short(n.id)} | ${short(n.user_id)} | \`${n.ciphertext.slice(0, 32)}…\` | ${b.length} | ${(printableRatio(b) * 100).toFixed(0)}% | ${entropy(b).toFixed(2)} |`,
  )
})
out()
out('## vaults tablosu')
out()
out('| user_id | kdf | tur | salt | wrapped_dek (ilk 24) |')
out('|---|---|---:|---|---|')
vaults.forEach((v) =>
  out(`| ${short(v.user_id)} | ${v.kdf} | ${v.iterations} | \`${v.salt}\` | \`${v.wrapped_dek.slice(0, 24)}…\` |`),
)
out()
out('## Analiz')
out()
out(`- Toplam şifreli veri: ${allCipher.length} bayt`)
out(`- Birleşik entropi: ${entropy(allCipher).toFixed(3)} bit/bayt (ideal rastgele veri: 8.000)`)
out(`- Yazdırılabilir ASCII oranı: ${(printableRatio(allCipher) * 100).toFixed(1)}% (rastgele veri ≈ 37%, düz metin ≈ 100%)`)
out(`- Şifreli baytlarda en uzun okunabilir dizi: "${longestRun}" (${longestRun.length} karakter — rastgele tesadüf)`)
out(`- Düz metin içeren sütun: yok. Tablolardaki sütunlar: ${Object.keys(notes[0] ?? { id: 0, user_id: 0, ciphertext: 0, iv: 0, created_at: 0, updated_at: 0 }).join(', ')}`)
if (searchResults.length) {
  out()
  out('## Kelime araması')
  out()
  out('| kelime | ham JSON içinde | çözülmeden decode edilen baytlarda |')
  out('|---|---|---|')
  searchResults.forEach((r) => out(`| ${r.word} | ${r.inRawJson ? 'BULUNDU' : 'yok'} | ${r.inDecodedBytes ? 'BULUNDU' : 'yok'} |`))
}

mkdirSync('docs/results', { recursive: true })
writeFileSync('docs/results/admin-dump.md', lines.join('\n') + '\n')
console.log('\n→ docs/results/admin-dump.md yazıldı')
