import { fromBase64 } from './crypto'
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
