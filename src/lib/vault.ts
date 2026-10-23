import type { VaultParams } from './crypto'
import { supabase, type VaultRow } from './supabase'

function fromRow(row: VaultRow): VaultParams {
  return {
    version: row.version,
    kdf: row.kdf,
    iterations: row.iterations,
    salt: row.salt,
    wrappedDek: row.wrapped_dek,
    wrapIv: row.wrap_iv,
  }
}

function toRow(params: VaultParams) {
  return {
    version: params.version,
    kdf: params.kdf,
    iterations: params.iterations,
    salt: params.salt,
    wrapped_dek: params.wrappedDek,
    wrap_iv: params.wrapIv,
  }
}

/** Oturumdaki kullanıcının kasa kaydını getirir; henüz kasa kurulmadıysa null. */
export async function fetchVault(): Promise<VaultParams | null> {
  const { data, error } = await supabase.from('vaults').select('*').maybeSingle<VaultRow>()
  if (error) throw error
  return data ? fromRow(data) : null
}

export async function insertVault(params: VaultParams): Promise<void> {
  const { error } = await supabase.from('vaults').insert(toRow(params))
  if (error) throw error
}

export async function updateVault(userId: string, params: VaultParams): Promise<void> {
  const { error } = await supabase.from('vaults').update(toRow(params)).eq('user_id', userId)
  if (error) throw error
}

/** Kasa satırını sunucudaki ham haliyle getirir — "sunucu görünümü" için. */
export async function fetchRawVault(): Promise<VaultRow | null> {
  const { data, error } = await supabase.from('vaults').select('*').maybeSingle<VaultRow>()
  if (error) throw error
  return data
}
