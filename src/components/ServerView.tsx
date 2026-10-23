import { useEffect, useState } from 'react'
import { fromBase64 } from '../lib/crypto'
import { errorMessage } from '../lib/errors'
import { formatBytes } from '../lib/format'
import type { EncryptedNote, NoteContent } from '../lib/noteCodec'
import { fetchRawNote } from '../lib/notesApi'
import type { VaultRow } from '../lib/supabase'
import { fetchRawVault } from '../lib/vault'

interface Props {
  noteId: string
  /** Değiştiğinde satır sunucudan yeniden çekilir (ör. her kayıttan sonra). */
  refreshKey: string
  plaintext: NoteContent
  onTamper: () => void
  busy: boolean
}

const GCM_TAG_BYTES = 16

/**
 * Sunucunun gerçekte ne gördüğünü gösterir: satırlar Supabase'ten o anda,
 * normal API üzerinden ham haliyle çekilir. Hiçbir çözme işlemi yapılmaz.
 */
export function ServerView({ noteId, refreshKey, plaintext, onTamper, busy }: Props) {
  const [row, setRow] = useState<EncryptedNote | null | undefined>(undefined)
  const [vault, setVault] = useState<VaultRow | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fetchedAt, setFetchedAt] = useState<Date | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([fetchRawNote(noteId), fetchRawVault()])
      .then(([r, v]) => {
        if (cancelled) return
        setRow(r)
        setVault(v)
        setFetchedAt(new Date())
        setError(null)
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
    return () => {
      cancelled = true
    }
  }, [noteId, refreshKey])

  const plainBytes = new TextEncoder().encode(JSON.stringify(plaintext)).length
  const cipherBytes = row ? fromBase64(row.ciphertext).length : 0

  return (
    <aside className="server-view" aria-label="Sunucu görünümü">
      <header>
        <h3>Sunucu görünümü</h3>
        <p className="hint">
          Supabase'teki <code>notes</code> satırı, normal API ile ham haliyle çekildi
          {fetchedAt && ` (${fetchedAt.toLocaleTimeString('tr-TR')})`}. Sunucunun bu not hakkında bildiği her şey bu.
        </p>
      </header>

      {error && <p className="error">{error}</p>}
      {row === undefined && !error && <p className="muted">Yükleniyor…</p>}
      {row === null && <p className="muted">Bu not henüz sunucuya kaydedilmedi.</p>}

      {row && (
        <>
          <pre className="raw" data-testid="raw-row">
            {JSON.stringify(row, null, 2)}
          </pre>
          <dl className="facts">
            <dt>Düz metin (yalnızca tarayıcıda)</dt>
            <dd>{formatBytes(plainBytes)}</dd>
            <dt>Şifreli metin (sunucuda)</dt>
            <dd>
              {formatBytes(cipherBytes)} = {formatBytes(cipherBytes - GCM_TAG_BYTES)} veri + {GCM_TAG_BYTES} B GCM etiketi
            </dd>
            <dt>IV</dt>
            <dd>12 B, her kayıtta yeniden üretilir</dd>
            <dt>Sunucuda görünen düz alanlar</dt>
            <dd>id, user_id, created_at, updated_at (meta veri)</dd>
          </dl>

          <div className="demo-box">
            <strong>Kurcalama testi</strong>
            <p className="hint">
              Sunucudaki şifreli metnin tek bir bitini değiştirir. Bunu kötü niyetli bir veritabanı yöneticisi
              yapmış gibi düşün: AES-GCM etiketi tutmayacağı için not reddedilmeli. Orijinal yedeklenir, geri
              yükleyebilirsin.
            </p>
            <button className="danger" onClick={onTamper} disabled={busy}>
              Sunucudaki 1 biti değiştir
            </button>
          </div>
        </>
      )}

      {vault && (
        <details className="vault-raw">
          <summary>Kasa kaydı (vaults)</summary>
          <p className="hint">
            Parola da açık anahtar da burada yok: yalnızca PBKDF2 tuzu, tur sayısı ve KEK ile sarmalanmış DEK.
          </p>
          <pre className="raw">{JSON.stringify(vault, null, 2)}</pre>
        </details>
      )}
    </aside>
  )
}
