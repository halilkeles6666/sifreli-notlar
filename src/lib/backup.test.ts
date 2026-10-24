import { describe, expect, it } from 'vitest'
import { buildBackup, parseBackup, planRestore } from './backup'
import { DecryptionError, changePassphrase, createVault, unlockVault } from './crypto'
import { decryptNote, encryptNote, type EncryptedNote } from './noteCodec'

const FAST = 1_000
const ALICE = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const BOB = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'

async function row(dek: CryptoKey, userId: string, title: string): Promise<EncryptedNote> {
  const id = crypto.randomUUID()
  const blob = await encryptNote(dek, userId, id, { title, body: `${title} içeriği`, tags: ['yedek'] })
  const now = new Date().toISOString()
  return { id, user_id: userId, ...blob, created_at: now, updated_at: now }
}

describe('yedekleme', () => {
  it('yedek dosyasında düz metin ya da parola bulunmaz', async () => {
    const { params, dek } = await createVault('alice-parolası-uzun', FAST)
    const backup = buildBackup(params, [await row(dek, ALICE, 'Gizli tarif')])
    const text = JSON.stringify(backup)
    expect(text).not.toContain('Gizli tarif')
    expect(text).not.toContain('alice-parolası-uzun')
    expect(parseBackup(text).notes).toHaveLength(1)
  })

  it('aynı hesaba geri yüklemede kimlikleri korur ve notlar çözülebilir', async () => {
    const { params, dek } = await createVault('alice-parolası-uzun', FAST)
    const original = await row(dek, ALICE, 'Not 1')
    const backup = parseBackup(JSON.stringify(buildBackup(params, [original])))
    const plan = await planRestore(backup, 'alice-parolası-uzun', dek, ALICE)
    expect(plan.failed).toBe(0)
    expect(plan.rows[0].id).toBe(original.id)
    const restored = await decryptNote(dek, { ...plan.rows[0], created_at: '', updated_at: '' })
    expect(restored).toMatchObject({ title: 'Not 1', body: 'Not 1 içeriği' })
  })

  it('parola değişikliğinden önce alınan yedek eski parolayla geri yüklenir', async () => {
    const { params, dek } = await createVault('eski-parola-uzun', FAST)
    const backup = buildBackup(params, [await row(dek, ALICE, 'Eski not')])
    const newParams = await changePassphrase('eski-parola-uzun', 'yeni-parola-uzun', params)
    const currentDek = await unlockVault('yeni-parola-uzun', newParams)
    const plan = await planRestore(backup, 'eski-parola-uzun', currentDek, ALICE)
    expect(plan.rows).toHaveLength(1)
  })

  it('başka hesabın yedeğini yeni kimlik ve yeni anahtarla yeniden şifreler', async () => {
    const alice = await createVault('alice-parolası-uzun', FAST)
    const bob = await createVault('bob-parolası-uzun', FAST)
    const original = await row(alice.dek, ALICE, 'Alice notu')
    const backup = buildBackup(alice.params, [original])
    const plan = await planRestore(backup, 'alice-parolası-uzun', bob.dek, BOB)
    const r = plan.rows[0]
    expect(r.id).not.toBe(original.id)
    expect(r.user_id).toBe(BOB)
    expect(r.ciphertext).not.toBe(original.ciphertext)
    const note = await decryptNote(bob.dek, { ...r, created_at: '', updated_at: '' })
    expect(note).toMatchObject({ title: 'Alice notu' })
  })

  it('yanlış yedek parolasında DecryptionError fırlatır', async () => {
    const { params, dek } = await createVault('alice-parolası-uzun', FAST)
    const backup = buildBackup(params, [await row(dek, ALICE, 'x')])
    await expect(planRestore(backup, 'yanlis', dek, ALICE)).rejects.toBeInstanceOf(DecryptionError)
  })

  it('kurcalanmış notları atlar ve sayar', async () => {
    const { params, dek } = await createVault('alice-parolası-uzun', FAST)
    const good = await row(dek, ALICE, 'iyi')
    const bad = { ...(await row(dek, ALICE, 'kötü')), iv: good.iv }
    const plan = await planRestore(buildBackup(params, [good, bad]), 'alice-parolası-uzun', dek, ALICE)
    expect(plan.rows).toHaveLength(1)
    expect(plan.failed).toBe(1)
  })

  it('biçimsiz dosyaları reddeder', () => {
    expect(() => parseBackup('merhaba')).toThrow('JSON')
    expect(() => parseBackup('{"format":"baska"}')).toThrow('yedeği değil')
  })
})
