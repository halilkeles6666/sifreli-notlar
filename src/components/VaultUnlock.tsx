import { useState, type FormEvent } from 'react'
import { DecryptionError, unlockVault, type VaultParams } from '../lib/crypto'
import { errorMessage } from '../lib/errors'
import { LockIcon } from './AuthScreen'
import { SecretInput } from './SecretInput'

interface Props {
  email: string
  params: VaultParams
  onUnlocked: (dek: CryptoKey) => void
  onSignOut: () => void
}

export function VaultUnlock({ email, params, onUnlocked, onSignOut }: Props) {
  const [passphrase, setPassphrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const started = performance.now()
    try {
      const dek = await unlockVault(passphrase, params)
      console.info(`[kasa] kilit açma ${Math.round(performance.now() - started)} ms`)
      onUnlocked(dek)
    } catch (err) {
      setError(err instanceof DecryptionError ? 'Kasa parolası yanlış.' : errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="card narrow">
      <div className="brand">
        <LockIcon />
        <h2>Kasa kilitli</h2>
      </div>
      <p className="muted">
        <strong>{email}</strong> olarak giriş yaptın. Notlarını çözmek için kasa parolanı gir.
      </p>
      <form onSubmit={submit} className="stack">
        <SecretInput
          label="Kasa parolası"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          autoFocus
          required
        />
        <p className="hint">Bu, giriş yaparken kullandığın hesap şifresi değil; kasayı oluştururken belirlediğin parola.</p>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy || !passphrase}>
          {busy ? 'Anahtar türetiliyor…' : 'Kilidi aç'}
        </button>
        <button type="button" className="link" onClick={onSignOut}>
          Farklı hesapla giriş yap
        </button>
      </form>
    </div>
  )
}
