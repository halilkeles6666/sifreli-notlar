/**
 * İstemci tarafı şifreleme modülü (Web Crypto API).
 *
 * Anahtar hiyerarşisi (zarf şifreleme):
 *
 *   kasa parolası ──PBKDF2-SHA256(salt, N tur)──► KEK  (anahtar şifreleme anahtarı, hiç saklanmaz)
 *   rastgele DEK (AES-GCM-256) ──KEK ile sarmalanır──► wrapped_dek  (sunucuda saklanır)
 *   not ──DEK + rastgele IV + AAD──► ciphertext  (sunucuda saklanır)
 *
 * Sunucu yalnızca salt, tur sayısı, sarmalanmış DEK ve şifreli notları görür;
 * parola, KEK ve açık DEK tarayıcıdan hiç çıkmaz.
 */

export const PBKDF2_ITERATIONS = 600_000 // OWASP 2023 önerisi (PBKDF2-HMAC-SHA256)
export const SALT_BYTES = 16
export const IV_BYTES = 12 // AES-GCM için önerilen 96 bit IV
export const VAULT_VERSION = 1

const subtle = globalThis.crypto.subtle
const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** Sunucuda saklanan kasa meta verisi — gizli bir şey içermez. */
export interface VaultParams {
  version: number
  kdf: 'PBKDF2-SHA256'
  iterations: number
  salt: string // base64
  wrappedDek: string // base64, KEK ile AES-GCM şifreli DEK
  wrapIv: string // base64
}

/** Bir notun sunucuda saklanan hali. */
export interface EncryptedBlob {
  ciphertext: string // base64 (şifreli veri + 16 bayt GCM etiketi)
  iv: string // base64
}

/** Şifre çözme başarısız: yanlış anahtar/parola ya da veri kurcalanmış. */
export class DecryptionError extends Error {
  constructor(message = 'Şifre çözülemedi: anahtar yanlış ya da veri değiştirilmiş') {
    super(message)
    this.name = 'DecryptionError'
  }
}

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

/** Kriptografik rastgele bayt üretir (getRandomValues sınırı: çağrı başına 65.536 bayt). */
export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return globalThis.crypto.getRandomValues(new Uint8Array(length))
}

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000 // büyük dizilerde çağrı yığınını taşırmamak için parça parça
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** Şifreli metni başka bir satıra/kullanıcıya taşımayı engelleyen bağlam verisi. */
export function noteAad(userId: string, noteId: string): string {
  return `note:v${VAULT_VERSION}:${userId}:${noteId}`
}

// ---------------------------------------------------------------------------
// Anahtar türetme ve sarmalama
// ---------------------------------------------------------------------------

/** Paroladan KEK türetir. KEK dışa aktarılamaz ve yalnızca DEK sarmalamak için kullanılabilir. */
export async function deriveKek(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  const baseKey = await subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, [
    'deriveKey',
  ])
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  )
}

async function wrapDek(dek: CryptoKey, kek: CryptoKey): Promise<{ wrappedDek: string; wrapIv: string }> {
  const iv = randomBytes(IV_BYTES)
  const wrapped = await subtle.wrapKey('raw', dek, kek, {
    name: 'AES-GCM',
    iv,
    additionalData: encoder.encode('dek-wrap'),
  })
  return { wrappedDek: toBase64(new Uint8Array(wrapped)), wrapIv: toBase64(iv) }
}

async function unwrapDek(params: VaultParams, kek: CryptoKey, extractable: boolean): Promise<CryptoKey> {
  try {
    return await subtle.unwrapKey(
      'raw',
      fromBase64(params.wrappedDek),
      kek,
      { name: 'AES-GCM', iv: fromBase64(params.wrapIv), additionalData: encoder.encode('dek-wrap') },
      { name: 'AES-GCM', length: 256 },
      extractable,
      ['encrypt', 'decrypt'],
    )
  } catch {
    // GCM etiketi doğrulanamadı → parola yanlış (ya da kasa kaydı bozulmuş)
    throw new DecryptionError('Kasa parolası yanlış')
  }
}

// ---------------------------------------------------------------------------
// Kasa yaşam döngüsü
// ---------------------------------------------------------------------------

/** Yeni kasa oluşturur: rastgele DEK üretir, paroladan türetilen KEK ile sarmalar. */
export async function createVault(
  passphrase: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<{ params: VaultParams; dek: CryptoKey }> {
  const salt = randomBytes(SALT_BYTES)
  const kek = await deriveKek(passphrase, salt, iterations)
  // Sarmalayabilmek için geçici olarak dışa aktarılabilir üretilir
  const tempDek = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
  const wrapped = await wrapDek(tempDek, kek)
  const params: VaultParams = {
    version: VAULT_VERSION,
    kdf: 'PBKDF2-SHA256',
    iterations,
    salt: toBase64(salt),
    ...wrapped,
  }
  // Oturumda kullanılacak DEK'i dışa aktarılamaz olarak yeniden aç
  const dek = await unwrapDek(params, kek, false)
  return { params, dek }
}

/** Kasa kilidini açar. Parola yanlışsa DecryptionError fırlatır. */
export async function unlockVault(passphrase: string, params: VaultParams): Promise<CryptoKey> {
  const kek = await deriveKek(passphrase, fromBase64(params.salt), params.iterations)
  return unwrapDek(params, kek, false)
}

/**
 * Kasa parolasını değiştirir. Notlar yeniden şifrelenmez; yalnızca DEK yeni KEK ile
 * yeniden sarmalanır. İsteğe bağlı olarak tur sayısı da güncellenebilir.
 */
export async function changePassphrase(
  oldPassphrase: string,
  newPassphrase: string,
  params: VaultParams,
  iterations = params.iterations,
): Promise<VaultParams> {
  const oldKek = await deriveKek(oldPassphrase, fromBase64(params.salt), params.iterations)
  const dek = await unwrapDek(params, oldKek, true)
  const salt = randomBytes(SALT_BYTES)
  const newKek = await deriveKek(newPassphrase, salt, iterations)
  return {
    version: VAULT_VERSION,
    kdf: 'PBKDF2-SHA256',
    iterations,
    salt: toBase64(salt),
    ...(await wrapDek(dek, newKek)),
  }
}

// ---------------------------------------------------------------------------
// Veri şifreleme
// ---------------------------------------------------------------------------

/** Herhangi bir JSON değerini DEK ile şifreler. Her çağrıda yeni rastgele IV kullanılır. */
export async function encryptJson(dek: CryptoKey, value: unknown, aad: string): Promise<EncryptedBlob> {
  const iv = randomBytes(IV_BYTES)
  const ciphertext = await subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(aad) },
    dek,
    encoder.encode(JSON.stringify(value)),
  )
  return { ciphertext: toBase64(new Uint8Array(ciphertext)), iv: toBase64(iv) }
}

/** encryptJson'ın tersi. Anahtar, AAD ya da veri uyuşmazsa DecryptionError fırlatır. */
export async function decryptJson<T>(dek: CryptoKey, blob: EncryptedBlob, aad: string): Promise<T> {
  let plaintext: ArrayBuffer
  try {
    plaintext = await subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(blob.iv), additionalData: encoder.encode(aad) },
      dek,
      fromBase64(blob.ciphertext),
    )
  } catch {
    throw new DecryptionError()
  }
  return JSON.parse(decoder.decode(plaintext)) as T
}
