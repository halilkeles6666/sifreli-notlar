import { useState, type KeyboardEvent } from 'react'
import { formatBytes } from '../lib/format'

export interface Draft {
  id: string
  title: string
  body: string
  tagsText: string
}

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

interface Props {
  draft: Draft
  status: SaveStatus
  cipherBytes: number | null
  updatedAt: string | null
  onChange: (patch: Partial<Draft>) => void
  onSaveNow: () => void
  onDelete: () => void
}

const STATUS_TEXT: Record<SaveStatus, string> = {
  idle: '',
  dirty: 'Değişiklikler kaydedilmedi',
  saving: 'Şifreleniyor ve kaydediliyor…',
  saved: 'Şifrelendi ve kaydedildi',
  error: 'Kaydedilemedi',
}

export function NoteEditor({ draft, status, cipherBytes, updatedAt, onChange, onSaveNow, onDelete }: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false)

  function onKeyDown(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      onSaveNow()
    }
  }

  return (
    <section className="editor" onKeyDown={onKeyDown}>
      <input
        className="editor-title"
        placeholder="Başlık"
        value={draft.title}
        onChange={(e) => onChange({ title: e.target.value })}
        aria-label="Not başlığı"
      />
      <input
        className="editor-tags"
        placeholder="Etiketler (virgülle ayır: iş, okul)"
        value={draft.tagsText}
        onChange={(e) => onChange({ tagsText: e.target.value })}
        aria-label="Etiketler"
      />
      <textarea
        className="editor-body"
        placeholder="Notunu yaz… Yazdıkların tarayıcıda şifrelenip öyle kaydedilir."
        value={draft.body}
        onChange={(e) => onChange({ body: e.target.value })}
        aria-label="Not içeriği"
      />
      <footer className="editor-footer">
        <span className={`status status-${status}`} role="status">
          {STATUS_TEXT[status]}
          {status === 'saved' && cipherBytes !== null && (
            <span className="muted"> · AES-GCM-256 · {formatBytes(cipherBytes)} şifreli veri</span>
          )}
          {status !== 'saved' && updatedAt && (
            <span className="muted"> · son kayıt {new Date(updatedAt).toLocaleString('tr-TR')}</span>
          )}
        </span>
        <span className="row">
          <button onClick={onSaveNow} disabled={status === 'saving'} title="Ctrl+S">
            Kaydet
          </button>
          {confirmDelete ? (
            <>
              <button className="danger" onClick={onDelete}>
                Evet, sil
              </button>
              <button className="link" onClick={() => setConfirmDelete(false)}>
                Vazgeç
              </button>
            </>
          ) : (
            <button className="link danger-text" onClick={() => setConfirmDelete(true)}>
              Sil
            </button>
          )}
        </span>
      </footer>
    </section>
  )
}
