import { DecryptionError, decryptJson, encryptJson, noteAad } from './crypto'

/** Notun şifrelenen kısmı — sunucu bu alanların hiçbirini görmez. */
export interface NoteContent {
  title: string
  body: string
  tags: string[]
}

/** Notun şifreli satır biçimi (notes tablosu). */
export interface EncryptedNote {
  id: string
  user_id: string
  ciphertext: string
  iv: string
  created_at: string
  updated_at: string
}

export type Note =
  | (NoteContent & { id: string; createdAt: string; updatedAt: string; corrupted?: false })
  | { id: string; createdAt: string; updatedAt: string; corrupted: true }

export function emptyContent(): NoteContent {
  return { title: '', body: '', tags: [] }
}

/** Etiketleri normalize eder: küçük harf, boşluksuz, tekrarsız. */
export function normalizeTags(input: string | string[]): string[] {
  const parts = Array.isArray(input) ? input : input.split(',')
  const tags = parts.map((t) => t.trim().toLocaleLowerCase('tr').replace(/\s+/g, '-')).filter(Boolean)
  return [...new Set(tags)]
}

export async function encryptNote(
  dek: CryptoKey,
  userId: string,
  id: string,
  content: NoteContent,
): Promise<{ ciphertext: string; iv: string }> {
  return encryptJson(dek, content, noteAad(userId, id))
}

/** Satırı çözer. Kurcalanmış ya da başka yerden taşınmış satırlar `corrupted` olarak döner. */
export async function decryptNote(dek: CryptoKey, row: EncryptedNote): Promise<Note> {
  const meta = { id: row.id, createdAt: row.created_at, updatedAt: row.updated_at }
  try {
    const content = await decryptJson<NoteContent>(dek, row, noteAad(row.user_id, row.id))
    return { ...meta, title: content.title ?? '', body: content.body ?? '', tags: content.tags ?? [] }
  } catch (err) {
    if (err instanceof DecryptionError) return { ...meta, corrupted: true }
    throw err
  }
}

/** Çözülmüş notlarda istemci tarafı arama (başlık, içerik ve etiketler). */
export function matchesQuery(note: Note, query: string): boolean {
  if (note.corrupted) return query.trim() === ''
  const q = query.trim().toLocaleLowerCase('tr')
  if (!q) return true
  return (
    note.title.toLocaleLowerCase('tr').includes(q) ||
    note.body.toLocaleLowerCase('tr').includes(q) ||
    note.tags.some((t) => t.includes(q))
  )
}
