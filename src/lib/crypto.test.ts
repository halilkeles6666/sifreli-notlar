import { describe, expect, it } from 'vitest'
import {
  DecryptionError,
  IV_BYTES,
  changePassphrase,
  createVault,
  decryptJson,
  encryptJson,
  fromBase64,
  noteAad,
  toBase64,
  unlockVault,
} from './crypto'

// Testlerin hızlı çalışması için düşük tur sayısı; üretimde PBKDF2_ITERATIONS kullanılır
const FAST_ITERATIONS = 1_000
const PASS = 'doğru-at-pil-zımba'
const AAD = noteAad('user-1', 'note-1')
const NOTE = { title: 'Gizli plan', body: 'Çarşamba 14:00 — ğüşiöç ✓', tags: ['iş', 'özel'] }

/** Base64 bir değerdeki tek bir baytı değiştirir (kurcalama simülasyonu). */
function flipByte(b64: string, index = 0): string {
  const bytes = fromBase64(b64)
  bytes[index] ^= 0x01
  return toBase64(bytes)
}

describe('base64', () => {
  it('rastgele baytları kayıpsız gidip gelir', () => {
    const bytes = crypto.getRandomValues(new Uint8Array(65_536))
    expect(fromBase64(toBase64(bytes))).toEqual(bytes)
  })
})

describe('kasa', () => {
  it('doğru parola ile açılır ve aynı DEK notu çözer', async () => {
    const { params, dek } = await createVault(PASS, FAST_ITERATIONS)
    const blob = await encryptJson(dek, NOTE, AAD)
    const reopened = await unlockVault(PASS, params)
    expect(await decryptJson(reopened, blob, AAD)).toEqual(NOTE)
  })

  it('yanlış parolada DecryptionError fırlatır', async () => {
    const { params } = await createVault(PASS, FAST_ITERATIONS)
    await expect(unlockVault('yanlis-parola', params)).rejects.toBeInstanceOf(DecryptionError)
  })

  it('sarmalanmış DEK kurcalanırsa açılmaz', async () => {
    const { params } = await createVault(PASS, FAST_ITERATIONS)
    const tampered = { ...params, wrappedDek: flipByte(params.wrappedDek) }
    await expect(unlockVault(PASS, tampered)).rejects.toBeInstanceOf(DecryptionError)
  })

  it('kasa parametrelerinde parola izi yoktur', async () => {
    const { params } = await createVault(PASS, FAST_ITERATIONS)
    expect(JSON.stringify(params)).not.toContain(PASS)
  })

  it('oturum DEK anahtarı dışa aktarılamaz', async () => {
    const { params, dek } = await createVault(PASS, FAST_ITERATIONS)
    expect(dek.extractable).toBe(false)
    await expect(crypto.subtle.exportKey('raw', dek)).rejects.toThrow()
    const reopened = await unlockVault(PASS, params)
    expect(reopened.extractable).toBe(false)
  })

  it('aynı parolayla iki kasa farklı salt ve DEK üretir', async () => {
    const a = await createVault(PASS, FAST_ITERATIONS)
    const b = await createVault(PASS, FAST_ITERATIONS)
    expect(a.params.salt).not.toBe(b.params.salt)
    expect(a.params.wrappedDek).not.toBe(b.params.wrappedDek)
  })
})

describe('parola değiştirme', () => {
  it('eski notlar yeni parolayla çözülür, eski parola artık çalışmaz', async () => {
    const { params, dek } = await createVault(PASS, FAST_ITERATIONS)
    const blob = await encryptJson(dek, NOTE, AAD)

    const updated = await changePassphrase(PASS, 'yeni-parola-123', params)
    expect(updated.salt).not.toBe(params.salt)

    const reopened = await unlockVault('yeni-parola-123', updated)
    expect(await decryptJson(reopened, blob, AAD)).toEqual(NOTE)
    await expect(unlockVault(PASS, updated)).rejects.toBeInstanceOf(DecryptionError)
  })

  it('eski parola yanlışsa değiştirmeyi reddeder', async () => {
    const { params } = await createVault(PASS, FAST_ITERATIONS)
    await expect(changePassphrase('yanlis', 'yeni', params)).rejects.toBeInstanceOf(DecryptionError)
  })
})

describe('not şifreleme', () => {
  it('şifreli metinde düz metin parçası bulunmaz', async () => {
    const { dek } = await createVault(PASS, FAST_ITERATIONS)
    const blob = await encryptJson(dek, NOTE, AAD)
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(fromBase64(blob.ciphertext))
    expect(blob.ciphertext).not.toContain('Gizli')
    expect(decoded).not.toContain('Gizli')
    expect(decoded).not.toContain('Çarşamba')
  })

  it('her şifrelemede benzersiz 96 bit IV kullanır', async () => {
    const { dek } = await createVault(PASS, FAST_ITERATIONS)
    const ivs = new Set<string>()
    const ciphertexts = new Set<string>()
    for (let i = 0; i < 1000; i++) {
      const blob = await encryptJson(dek, NOTE, AAD)
      expect(fromBase64(blob.iv)).toHaveLength(IV_BYTES)
      ivs.add(blob.iv)
      ciphertexts.add(blob.ciphertext)
    }
    // Aynı not 1000 kez şifrelendiğinde bile her çıktı farklıdır
    expect(ivs.size).toBe(1000)
    expect(ciphertexts.size).toBe(1000)
  })

  it('şifreli metindeki tek bayt değişikliğini tespit eder (GCM bütünlüğü)', async () => {
    const { dek } = await createVault(PASS, FAST_ITERATIONS)
    const blob = await encryptJson(dek, NOTE, AAD)
    await expect(decryptJson(dek, { ...blob, ciphertext: flipByte(blob.ciphertext, 5) }, AAD)).rejects.toBeInstanceOf(
      DecryptionError,
    )
  })

  it('IV değiştirilirse çözmez', async () => {
    const { dek } = await createVault(PASS, FAST_ITERATIONS)
    const blob = await encryptJson(dek, NOTE, AAD)
    await expect(decryptJson(dek, { ...blob, iv: flipByte(blob.iv) }, AAD)).rejects.toBeInstanceOf(DecryptionError)
  })

  it('başka bir nota/kullanıcıya taşınan şifreli metni reddeder (AAD)', async () => {
    const { dek } = await createVault(PASS, FAST_ITERATIONS)
    const blob = await encryptJson(dek, NOTE, AAD)
    await expect(decryptJson(dek, blob, noteAad('user-1', 'note-2'))).rejects.toBeInstanceOf(DecryptionError)
    await expect(decryptJson(dek, blob, noteAad('user-2', 'note-1'))).rejects.toBeInstanceOf(DecryptionError)
  })

  it('başka kullanıcının anahtarıyla çözülemez', async () => {
    const alice = await createVault(PASS, FAST_ITERATIONS)
    const bob = await createVault(PASS, FAST_ITERATIONS) // aynı parola bile olsa
    const blob = await encryptJson(alice.dek, NOTE, AAD)
    await expect(decryptJson(bob.dek, blob, AAD)).rejects.toBeInstanceOf(DecryptionError)
  })

  it('büyük notları (1 MB) şifreleyip çözer', async () => {
    const { dek } = await createVault(PASS, FAST_ITERATIONS)
    const big = { title: 'büyük', body: 'ş'.repeat(512 * 1024) }
    const blob = await encryptJson(dek, big, AAD)
    expect(await decryptJson(dek, blob, AAD)).toEqual(big)
  })
})
