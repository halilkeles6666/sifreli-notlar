export interface Strength {
  bits: number
  score: 0 | 1 | 2 | 3 | 4
  label: string
}

const LABELS = ['Çok zayıf', 'Zayıf', 'Orta', 'Güçlü', 'Çok güçlü']

/**
 * Kaba entropi tahmini: uzunluk × log2(karakter havuzu).
 * Tekrar eden karakterler cezalandırılır. Gerçek bir sözlük analizi değildir.
 */
export function estimateStrength(value: string): Strength {
  if (!value) return { bits: 0, score: 0, label: LABELS[0] }
  let pool = 0
  if (/[a-zçğıöşü]/.test(value)) pool += 32
  if (/[A-ZÇĞİÖŞÜ]/.test(value)) pool += 32
  if (/\d/.test(value)) pool += 10
  if (/[^\p{L}\d]/u.test(value)) pool += 33
  const unique = new Set(value).size
  const effectiveLength = Math.min(value.length, unique * 2)
  const bits = Math.round(effectiveLength * Math.log2(Math.max(pool, 2)))
  const score = bits < 40 ? 0 : bits < 60 ? 1 : bits < 80 ? 2 : bits < 100 ? 3 : 4
  return { bits, score, label: LABELS[score] }
}

export const MIN_PASSPHRASE_LENGTH = 12
