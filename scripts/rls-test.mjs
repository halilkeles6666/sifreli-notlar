// RLS izolasyon testi: iki geçici kullanıcı oluşturur ve birinin diğerinin
// notlarına hiçbir şekilde erişemediğini doğrular.
//
//   npm run test:rls
//
// Yalnızca publishable (anon) anahtar kullanır — yani tarayıcıdaki bir
// saldırganın elindeki yetkiyle aynı yetkiyle çalışır.

import { createClient } from '@supabase/supabase-js'
import { mkdirSync, writeFileSync } from 'node:fs'

const url = process.env.VITE_SUPABASE_URL
const key = process.env.VITE_SUPABASE_ANON_KEY
if (!url || !key) {
  console.error('.env içinde VITE_SUPABASE_URL ve VITE_SUPABASE_ANON_KEY gerekli')
  process.exit(1)
}

const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const b64 = (n) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString('base64')

async function signUp(name) {
  const sb = client()
  const email = `rls-${name}-${Date.now()}@test.sifreli-notlar.dev`
  const { data, error } = await sb.auth.signUp({ email, password: `Rls-${crypto.randomUUID()}` })
  if (error) throw error
  if (!data.session) throw new Error('E-posta onayı açık görünüyor; test için kapatılmalı')
  return { sb, id: data.user.id, email }
}

const results = []
function check(name, pass, detail) {
  results.push({ name, pass, detail })
  console.log(`${pass ? '✔ GEÇTİ ' : '✘ KALDI '} ${name}${detail ? `  (${detail})` : ''}`)
}

const alice = await signUp('alice')
const bob = await signUp('bob')
const anon = client()
console.log(`Alice: ${alice.id}\nBob:   ${bob.id}\n`)

const noteId = crypto.randomUUID()
const original = { id: noteId, user_id: alice.id, ciphertext: b64(64), iv: b64(12) }
{
  const { error } = await alice.sb.from('notes').insert(original)
  check('Alice kendi notunu ekleyebilir', !error, error?.message)
}

{
  const { data, error } = await bob.sb.from('notes').select('*').eq('id', noteId)
  check("Bob, Alice'in notunu okuyamaz", !error && data.length === 0, `${data?.length ?? 0} satır döndü`)
}
{
  const { data } = await bob.sb.from('notes').select('*')
  check('Bob tüm tabloyu çekince yalnızca kendi satırlarını görür', data.every((r) => r.user_id === bob.id), `${data.length} satır`)
}
{
  const { data, error } = await bob.sb.from('notes').update({ ciphertext: b64(64) }).eq('id', noteId).select()
  check("Bob, Alice'in notunu değiştiremez", !error && data.length === 0, `${data?.length ?? 0} satır etkilendi`)
}
{
  const { data, error } = await bob.sb.from('notes').delete().eq('id', noteId).select()
  check("Bob, Alice'in notunu silemez", !error && data.length === 0, `${data?.length ?? 0} satır silindi`)
}
{
  const { error } = await bob.sb
    .from('notes')
    .insert({ id: crypto.randomUUID(), user_id: alice.id, ciphertext: b64(64), iv: b64(12) })
  check("Bob, Alice adına not ekleyemez", !!error, error?.code)
}
{
  const { data, error } = await bob.sb.from('notes').update({ user_id: bob.id }).eq('user_id', alice.id).select()
  check("Bob, Alice'in notlarını kendine aktaramaz", !error && data.length === 0, `${data?.length ?? 0} satır etkilendi`)
}
{
  const { data, error } = await bob.sb.from('vaults').select('*').eq('user_id', alice.id)
  check("Bob, Alice'in kasa kaydını okuyamaz", !error && data.length === 0, `${data?.length ?? 0} satır`)
}
{
  const { error } = await anon.from('notes').select('*')
  check('Giriş yapmamış istemci notes tablosuna erişemez', error?.code === '42501', error?.code)
}
{
  const { error } = await anon.from('vaults').select('*')
  check('Giriş yapmamış istemci vaults tablosuna erişemez', error?.code === '42501', error?.code)
}
{
  const { data } = await alice.sb.from('notes').select('*').eq('id', noteId).single()
  check(
    "Alice'in notu bozulmadan duruyor",
    data?.ciphertext === original.ciphertext && data?.iv === original.iv && data?.user_id === alice.id,
    'ciphertext, iv ve sahip aynı',
  )
}
{
  const { error } = await alice.sb
    .from('notes')
    .insert({ id: crypto.randomUUID(), user_id: alice.id, ciphertext: 'düz metin not', iv: 'kısa' })
  check('Veritabanı biçimsiz IV ile satırı reddeder (CHECK kısıtı)', error?.code === '23514', error?.code)
}

await alice.sb.from('notes').delete().eq('id', noteId)

const passed = results.filter((r) => r.pass).length
console.log(`\n${passed}/${results.length} kontrol geçti`)

mkdirSync('docs/results', { recursive: true })
writeFileSync(
  'docs/results/rls-test.json',
  JSON.stringify({ runAt: new Date().toISOString(), passed, total: results.length, results }, null, 2) + '\n',
)
process.exit(passed === results.length ? 0 : 1)
