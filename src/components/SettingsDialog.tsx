import { useEffect, useRef, useState, type FormEvent } from 'react'
import { backupFileName, buildBackup, parseBackup, planRestore, type BackupFile } from '../lib/backup'
import { DecryptionError, PBKDF2_ITERATIONS, changePassphrase, type VaultParams } from '../lib/crypto'
import { errorMessage } from '../lib/errors'
import { listRawNotes, upsertEncryptedNotes } from '../lib/notesApi'
import { MIN_PASSPHRASE_LENGTH } from '../lib/passphrase'
import { updateVault } from '../lib/vault'
import { SecretInput } from './SecretInput'
import { StrengthMeter } from './StrengthMeter'

interface Props {
  dek: CryptoKey
  userId: string
  vault: VaultParams
  onVaultChange: (params: VaultParams) => void
  onRestored: () => void
  onClose: () => void
}

export function SettingsDialog({ dek, userId, vault, onVaultChange, onRestored, onClose }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    dialogRef.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog card" role="dialog" aria-modal="true" aria-labelledby="settings-title" tabIndex={-1} ref={dialogRef}>
        <header className="dialog-header">
          <h2 id="settings-title">Kasa ayarları</h2>
          <button className="link" onClick={onClose} aria-label="Kapat">
            ✕
          </button>
        </header>
        <ChangePassphrase userId={userId} vault={vault} onVaultChange={onVaultChange} />
        <hr />
        <Backup dek={dek} userId={userId} vault={vault} onRestored={onRestored} />
      </div>
    </div>
  )
}

function ChangePassphrase({ userId, vault, onVaultChange }: Pick<Props, 'userId' | 'vault' | 'onVaultChange'>) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const valid = current && next.length >= MIN_PASSPHRASE_LENGTH && next === confirm && next !== current

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    setBusy(true)
    setError(null)
    setDone(false)
    try {
      // Eski kasalar daha düşük tur sayısıyla oluşturulmuşsa güncel değere yükselt
      const iterations = Math.max(vault.iterations, PBKDF2_ITERATIONS)
      const params = await changePassphrase(current, next, vault, iterations)
      await updateVault(userId, params)
      onVaultChange(params)
      setCurrent('')
      setNext('')
      setConfirm('')
      setDone(true)
    } catch (err) {
      setError(err instanceof DecryptionError ? 'Mevcut kasa parolası yanlış.' : errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stack">
      <h3>Kasa parolasını değiştir</h3>
      <p className="hint">
        Notlar yeniden şifrelenmez: yalnızca veri anahtarı (DEK) yeni paroladan türetilen anahtarla yeniden sarmalanır ve
        yeni bir tuz üretilir. Bu yüzden not sayısı ne olursa olsun işlem anlıktır.
      </p>
      <form className="stack" onSubmit={submit}>
        <SecretInput label="Mevcut kasa parolası" value={current} onChange={(e) => setCurrent(e.target.value)} />
        <SecretInput label="Yeni kasa parolası" value={next} onChange={(e) => setNext(e.target.value)} />
        <StrengthMeter value={next} />
        <SecretInput label="Yeni kasa parolası (tekrar)" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {next && next.length < MIN_PASSPHRASE_LENGTH && <p className="hint">En az {MIN_PASSPHRASE_LENGTH} karakter.</p>}
        {confirm && confirm !== next && <p className="error">Yeni parolalar eşleşmiyor.</p>}
        {error && <p className="error">{error}</p>}
        {done && <p className="info">Kasa parolası değiştirildi. Bir sonraki kilit açmada yeni parolayı kullan.</p>}
        <button className="primary" disabled={!valid || busy}>
          {busy ? 'Yeniden sarmalanıyor…' : 'Parolayı değiştir'}
        </button>
      </form>
    </section>
  )
}

function Backup({ dek, userId, vault, onRestored }: Pick<Props, 'dek' | 'userId' | 'vault' | 'onRestored'>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [pending, setPending] = useState<BackupFile | null>(null)
  const [backupPass, setBackupPass] = useState('')

  async function exportBackup() {
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      const rows = await listRawNotes()
      const blob = new Blob([JSON.stringify(buildBackup(vault, rows), null, 2)], { type: 'application/json' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = backupFileName()
      a.click()
      URL.revokeObjectURL(a.href)
      setInfo(`${rows.length} not şifreli olarak dışa aktarıldı.`)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function chooseFile(file: File | undefined) {
    setError(null)
    setInfo(null)
    setPending(null)
    if (!file) return
    try {
      setPending(parseBackup(await file.text()))
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function restore(e: FormEvent) {
    e.preventDefault()
    if (!pending) return
    setBusy(true)
    setError(null)
    try {
      const plan = await planRestore(pending, backupPass, dek, userId)
      await upsertEncryptedNotes(plan.rows)
      setInfo(
        `${plan.rows.length} not geri yüklendi` + (plan.failed ? `, ${plan.failed} not bozuk olduğu için atlandı.` : '.'),
      )
      setPending(null)
      setBackupPass('')
      onRestored()
    } catch (err) {
      setError(err instanceof DecryptionError ? 'Yedeğin kasa parolası yanlış.' : errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stack">
      <h3>Şifreli yedek</h3>
      <p className="hint">
        Yedek dosyası sunucudaki satırların birebir kopyasıdır: notlar şifreli, anahtar da parolanla sarmalı. Dosya başkasının
        eline geçse bile kasa parolası olmadan okunamaz.
      </p>
      <button onClick={exportBackup} disabled={busy}>
        Yedeği indir (.json)
      </button>

      <label className="file-input">
        Yedekten geri yükle
        <input type="file" accept="application/json,.json" onChange={(e) => chooseFile(e.target.files?.[0])} />
      </label>

      {pending && (
        <form className="stack restore-box" onSubmit={restore}>
          <p className="hint">
            {new Date(pending.exportedAt).toLocaleString('tr-TR')} tarihli yedek, {pending.notes.length} not. Yedeği
            aldığın andaki kasa parolasını gir; notlar çözülüp şu anki kasanın anahtarıyla yeniden şifrelenecek.
          </p>
          <SecretInput label="Yedeğin kasa parolası" value={backupPass} onChange={(e) => setBackupPass(e.target.value)} />
          <button className="primary" disabled={!backupPass || busy}>
            {busy ? 'Geri yükleniyor…' : 'Geri yükle'}
          </button>
        </form>
      )}

      {error && <p className="error">{error}</p>}
      {info && <p className="info">{info}</p>}
    </section>
  )
}
