import { useState, type FormEvent } from 'react'
import { createVault, type VaultParams } from '../lib/crypto'
import { errorMessage } from '../lib/errors'
import { MIN_PASSPHRASE_LENGTH } from '../lib/passphrase'
import { insertVault } from '../lib/vault'
import { StrengthMeter } from './StrengthMeter'

interface Props {
  onCreated: (params: VaultParams, dek: CryptoKey) => void
  onSignOut: () => void
}

export function VaultSetup({ onCreated, onSignOut }: Props) {
  const [passphrase, setPassphrase] = useState('')
  const [confirm, setConfirm] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const tooShort = passphrase.length < MIN_PASSPHRASE_LENGTH
  const mismatch = confirm.length > 0 && confirm !== passphrase
  const canSubmit = !tooShort && confirm === passphrase && acknowledged && !busy

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    setError(null)
    try {
      const { params, dek } = await createVault(passphrase)
      await insertVault(params)
      onCreated(params, dek)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="card narrow">
      <h2>Kasanı oluştur</h2>
      <p className="muted">
        Kasa parolası tarayıcında bir şifreleme anahtarına dönüştürülür (PBKDF2, 600.000 tur). Bu parola ve anahtar
        hiçbir zaman sunucuya gönderilmez.
      </p>
      <form onSubmit={submit} className="stack">
        <label>
          Kasa parolası
          <input
            type="password"
            autoComplete="new-password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            autoFocus
          />
        </label>
        <StrengthMeter value={passphrase} />
        {passphrase && tooShort && <p className="hint">En az {MIN_PASSPHRASE_LENGTH} karakter olmalı.</p>}
        <label>
          Kasa parolası (tekrar)
          <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        {mismatch && <p className="error">Parolalar eşleşmiyor.</p>}
        <label className="check">
          <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
          <span>
            Bu parolayı unutursam notlarımın <strong>kimse tarafından kurtarılamayacağını</strong> anlıyorum.
          </span>
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={!canSubmit}>
          {busy ? 'Anahtar türetiliyor…' : 'Kasayı oluştur'}
        </button>
        <button type="button" className="link" onClick={onSignOut}>
          Çıkış yap
        </button>
      </form>
    </div>
  )
}
