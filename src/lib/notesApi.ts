import { fromBase64, toBase64 } from './crypto'
import { decryptNote, encryptNote, type EncryptedNote, type Note, type NoteContent } from './noteCodec'
import { supabase } from './supabase'

/** Tüm notları çeker ve tarayıcıda çözer. */
export async function listNotes(dek: CryptoKey): Promise<Note[]> {
  const { data, error } = await supabase
    .from('notes')
    .select('*')
    .order('updated_at', { ascending: false })
    .returns<EncryptedNote[]>()
  if (error) throw error
  return Promise.all(data.map((row) => decryptNote(dek, row)))
}

/** Notu şifreleyip kaydeder (yoksa ekler, varsa günceller). Sunucuya yalnızca şifreli blok gider. */
export async function saveNote(
  dek: CryptoKey,
  userId: string,
  id: string,
  content: NoteContent,
): Promise<{ createdAt: string; updatedAt: string; cipherBytes: number }> {
  const blob = await encryptNote(dek, userId, id, content)
  const { data, error } = await supabase
    .from('notes')
    .upsert({ id, user_id: userId, ...blob })
    .select('created_at, updated_at')
    .single<{ created_at: string; updated_at: string }>()
  if (error) throw error
  return { createdAt: data.created_at, updatedAt: data.updated_at, cipherBytes: fromBase64(blob.ciphertext).length }
}

export async function deleteNote(id: string): Promise<void> {
  const { error } = await supabase.from('notes').delete().eq('id', id)
  if (error) throw error
}

/** Satırı sunucudan olduğu gibi (şifreli) getirir — "sunucu görünümü" için. */
export async function fetchRawNote(id: string): Promise<EncryptedNote | null> {
  const { data, error } = await supabase.from('notes').select('*').eq('id', id).maybeSingle<EncryptedNote>()
  if (error) throw error
  return data
}

export interface TamperBackup {
  id: string
  ciphertext: string
  iv: string
}

/**
 * Kurcalama demosu: sunucudaki şifreli metnin tek bir baytını değiştirir.
 * Kötü niyetli bir veritabanı yöneticisinin yapabileceğini taklit eder.
 * Orijinal blok geri yüklenebilmesi için döndürülür.
 */
export async function tamperNote(id: string, byteIndex = 0): Promise<TamperBackup> {
  const row = await fetchRawNote(id)
  if (!row) throw new Error('Not sunucuda bulunamadı')
  const bytes = fromBase64(row.ciphertext)
  bytes[byteIndex % bytes.length] ^= 0x01
  const { error } = await supabase.from('notes').update({ ciphertext: toBase64(bytes) }).eq('id', id)
  if (error) throw error
  return { id, ciphertext: row.ciphertext, iv: row.iv }
}

export async function restoreNote(backup: TamperBackup): Promise<void> {
  const { error } = await supabase
    .from('notes')
    .update({ ciphertext: backup.ciphertext, iv: backup.iv })
    .eq('id', backup.id)
  if (error) throw error
}

/** Tüm satırları şifreli haliyle getirir (yedekleme için). */
export async function listRawNotes(): Promise<EncryptedNote[]> {
  const { data, error } = await supabase.from('notes').select('*').order('created_at').returns<EncryptedNote[]>()
  if (error) throw error
  return data
}

/** Önceden şifrelenmiş satırları toplu yazar (yedekten geri yükleme). */
export async function upsertEncryptedNotes(rows: { id: string; user_id: string; ciphertext: string; iv: string }[]) {
  if (rows.length === 0) return
  const { error } = await supabase.from('notes').upsert(rows)
  if (error) throw error
}
