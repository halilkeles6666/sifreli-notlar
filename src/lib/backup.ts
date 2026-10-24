import { unlockVault, type VaultParams } from './crypto'
import { decryptNote, encryptNote, type EncryptedNote } from './noteCodec'

/**
 * Şifreli yedek dosyası. Sunucudaki satırların birebir kopyasıdır: notlar hâlâ
 * DEK ile şifreli, DEK de kasa parolasıyla sarmalı. Dosya kaybolsa ya da
 * çalınsa bile parola olmadan hiçbir şey okunamaz.
 */
export interface BackupFile {
  format: 'sifreli-notlar-yedek'
  version: 1
  exportedAt: string
  vault: VaultParams
  notes: EncryptedNote[]
}

export function buildBackup(vault: VaultParams, notes: EncryptedNote[]): BackupFile {
  return { format: 'sifreli-notlar-yedek', version: 1, exportedAt: new Date().toISOString(), vault, notes }
}

export function backupFileName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const local = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  return `sifreli-notlar-yedek-${local}.json`
}

export function parseBackup(text: string): BackupFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Dosya geçerli bir JSON değil')
  }
  const b = data as Partial<BackupFile>
  if (b?.format !== 'sifreli-notlar-yedek' || b.version !== 1) throw new Error('Bu bir Şifreli Notlar yedeği değil')
  if (!b.vault?.salt || !b.vault.wrappedDek || !Array.isArray(b.notes)) throw new Error('Yedek dosyası eksik ya da bozuk')
  for (const n of b.notes) {
    if (typeof n?.id !== 'string' || typeof n.ciphertext !== 'string' || typeof n.iv !== 'string') {
      throw new Error('Yedekteki bir not kaydı bozuk')
    }
  }
  return b as BackupFile
}

export interface RestorePlan {
  rows: { id: string; user_id: string; ciphertext: string; iv: string }[]
  failed: number
}

/**
 * Yedeği geri yüklemeye hazırlar. Yedeğin kendi kasa parolasıyla DEK'i açılır,
 * her not çözülür ve şu anki kasanın DEK'i + kullanıcı kimliğiyle yeniden
 * şifrelenir. Böylece başka bir hesaptan ya da parola değişikliğinden önce
 * alınmış yedekler de geri yüklenebilir. Sunucuya yine yalnızca şifreli veri gider.
 *
 * Aynı hesaba geri yüklemede not kimlikleri korunur (var olan not üzerine yazılır);
 * başka hesaptan gelen notlara yeni kimlik verilir.
 */
export async function planRestore(
  backup: BackupFile,
  backupPassphrase: string,
  currentDek: CryptoKey,
  currentUserId: string,
): Promise<RestorePlan> {
  const backupDek = await unlockVault(backupPassphrase, backup.vault)
  const rows: RestorePlan['rows'] = []
  let failed = 0
  for (const row of backup.notes) {
    const note = await decryptNote(backupDek, row)
    if (note.corrupted) {
      failed++
      continue
    }
    const id = row.user_id === currentUserId ? row.id : crypto.randomUUID()
    const blob = await encryptNote(currentDek, currentUserId, id, {
      title: note.title,
      body: note.body,
      tags: note.tags,
    })
    rows.push({ id, user_id: currentUserId, ...blob })
  }
  return { rows, failed }
}
