import { describe, expect, it } from 'vitest'
import { createVault, fromBase64, toBase64 } from './crypto'
import { decryptNote, encryptNote, matchesQuery, normalizeTags, type EncryptedNote, type Note } from './noteCodec'

const USER = '11111111-1111-1111-1111-111111111111'
const NOTE_ID = '22222222-2222-2222-2222-222222222222'
const content = { title: 'Alışveriş', body: 'Süt, ekmek, çay', tags: ['ev'] }

async function makeRow(): Promise<{ dek: CryptoKey; row: EncryptedNote }> {
  const { dek } = await createVault('test-parolası-uzun', 1_000)
  const blob = await encryptNote(dek, USER, NOTE_ID, content)
  const now = new Date().toISOString()
  return { dek, row: { id: NOTE_ID, user_id: USER, ...blob, created_at: now, updated_at: now } }
}

describe('noteCodec', () => {
  it('satırı çözüp notu geri verir', async () => {
    const { dek, row } = await makeRow()
    const note = await decryptNote(dek, row)
    expect(note).toMatchObject({ id: NOTE_ID, ...content })
  })

  it('kurcalanmış satırı corrupted olarak işaretler, hata fırlatmaz', async () => {
    const { dek, row } = await makeRow()
    const bytes = fromBase64(row.ciphertext)
    bytes[0] ^= 0xff
    const note = await decryptNote(dek, { ...row, ciphertext: toBase64(bytes) })
    expect(note.corrupted).toBe(true)
  })

  it('başka bir not kimliğine kopyalanan şifreli metni reddeder', async () => {
    const { dek, row } = await makeRow()
    const note = await decryptNote(dek, { ...row, id: '33333333-3333-3333-3333-333333333333' })
    expect(note.corrupted).toBe(true)
  })

  it('satırda başlık ya da içerik düz metin olarak yer almaz', async () => {
    const { row } = await makeRow()
    expect(JSON.stringify(row)).not.toMatch(/Alışveriş|ekmek|"ev"/)
  })
})

describe('normalizeTags', () => {
  it('virgülle ayrılmış girdiyi temizler ve tekrarları atar', () => {
    expect(normalizeTags(' İş, okul ,iş,, proje planı ')).toEqual(['iş', 'okul', 'proje-planı'])
  })
})

describe('matchesQuery', () => {
  const note: Note = { id: '1', createdAt: '', updatedAt: '', ...content }
  it('başlık, içerik ve etikette Türkçe duyarlı arar', () => {
    expect(matchesQuery(note, 'ALIŞ')).toBe(true)
    expect(matchesQuery(note, 'çay')).toBe(true)
    expect(matchesQuery(note, 'ev')).toBe(true)
    expect(matchesQuery(note, 'kahve')).toBe(false)
  })
})
