import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  throw new Error('VITE_SUPABASE_URL ve VITE_SUPABASE_ANON_KEY .env dosyasında tanımlı olmalı')
}

export const supabase = createClient(url, anonKey)

/** vaults tablosundaki satır */
export interface VaultRow {
  user_id: string
  version: number
  kdf: 'PBKDF2-SHA256'
  iterations: number
  salt: string
  wrapped_dek: string
  wrap_iv: string
  created_at: string
  updated_at: string
}

/** notes tablosundaki satır — yalnızca şifreli veri */
export interface NoteRow {
  id: string
  user_id: string
  ciphertext: string
  iv: string
  created_at: string
  updated_at: string
}
