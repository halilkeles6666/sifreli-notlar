import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { VaultParams } from '../lib/crypto'
import { errorMessage } from '../lib/errors'
import { toPlainText } from '../lib/markdown'
import { matchesQuery, normalizeTags, type Note } from '../lib/noteCodec'
import { deleteNote, listNotes, restoreNote, saveNote, tamperNote, type TamperBackup } from '../lib/notesApi'
import { LockIcon } from './AuthScreen'
import { NoteEditor, type Draft, type SaveStatus } from './NoteEditor'
import { ServerView } from './ServerView'
import { SettingsDialog } from './SettingsDialog'

const AUTOSAVE_MS = 1000

interface Props {
  dek: CryptoKey
  userId: string
  email: string
  vault: VaultParams
  onVaultChange: (params: VaultParams) => void
  onLock: () => void
  onSignOut: () => void
}

function toDraft(note: Note): Draft {
  if (note.corrupted) return { id: note.id, title: '', body: '', tagsText: '' }
  return { id: note.id, title: note.title, body: note.body, tagsText: note.tags.join(', ') }
}

const dateFormat = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })

export function Workspace({ dek, userId, email, vault, onVaultChange, onLock, onSignOut }: Props) {
  const [notes, setNotes] = useState<Note[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [status, setStatus] = useState<SaveStatus>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [cipherBytes, setCipherBytes] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [showServer, setShowServer] = useState(false)
  const [tamperBackup, setTamperBackup] = useState<TamperBackup | null>(null)
  const [demoBusy, setDemoBusy] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const closeSettings = useCallback(() => setShowSettings(false), [])
  // Her düzenleme sürümü artırır; kaydedilen sürüm geride kalırsa taslak "kirli"dir
  const rev = useRef(0)
  const savedRev = useRef(0)

  const reload = useCallback(
    () =>
      listNotes(dek)
        .then(setNotes)
        .catch((err) => setLoadError(errorMessage(err))),
    [dek],
  )

  useEffect(() => {
    void reload()
  }, [reload])

  const persist = useCallback(
    async (d: Draft, r: number) => {
      const content = { title: d.title.trim(), body: d.body, tags: normalizeTags(d.tagsText) }
      setStatus('saving')
      setSaveError(null)
      try {
        const saved = await saveNote(dek, userId, d.id, content)
        setNotes((list) => {
          const rest = (list ?? []).filter((n) => n.id !== d.id)
          return [{ id: d.id, ...content, createdAt: saved.createdAt, updatedAt: saved.updatedAt }, ...rest]
        })
        setCipherBytes(saved.cipherBytes)
        savedRev.current = Math.max(savedRev.current, r)
        setStatus(savedRev.current >= rev.current ? 'saved' : 'dirty')
      } catch (err) {
        setSaveError(errorMessage(err))
        setStatus('error')
      }
    },
    [dek, userId],
  )

  // Otomatik kayıt: yazmayı bıraktıktan AUTOSAVE_MS sonra şifreleyip gönder
  useEffect(() => {
    if (!draft || status !== 'dirty') return
    const r = rev.current
    const timer = window.setTimeout(() => void persist(draft, r), AUTOSAVE_MS)
    return () => window.clearTimeout(timer)
  }, [draft, status, persist])

  const isDirty = () => draft !== null && rev.current > savedRev.current
  const isEmpty = (d: Draft) => !d.title.trim() && !d.body.trim() && !d.tagsText.trim()

  function flush() {
    if (draft && isDirty() && !isEmpty(draft)) void persist(draft, rev.current)
  }

  function edit(patch: Partial<Draft>) {
    if (!draft) return
    const next = { ...draft, ...patch }
    rev.current += 1
    setDraft(next)
    setStatus(isEmpty(next) && !notes?.some((n) => n.id === next.id) ? 'idle' : 'dirty')
  }

  function open(note: Note) {
    flush()
    savedRev.current = rev.current
    setSelectedId(note.id)
    setDraft(toDraft(note))
    setStatus('idle')
    setCipherBytes(null)
    setSaveError(null)
  }

  function createNote() {
    flush()
    savedRev.current = rev.current
    const id = crypto.randomUUID()
    setSelectedId(id)
    setDraft({ id, title: '', body: '', tagsText: activeTag ?? '' })
    setStatus('idle')
    setCipherBytes(null)
  }

  async function remove() {
    if (!selectedId) return
    const id = selectedId
    try {
      if (notes?.some((n) => n.id === id)) await deleteNote(id)
      setNotes((list) => (list ?? []).filter((n) => n.id !== id))
      savedRev.current = rev.current
      setSelectedId(null)
      setDraft(null)
      setStatus('idle')
    } catch (err) {
      setSaveError(errorMessage(err))
      setStatus('error')
    }
  }

  async function tamper() {
    if (!selectedId) return
    setDemoBusy(true)
    try {
      if (draft && isDirty() && !isEmpty(draft)) await persist(draft, rev.current)
      setTamperBackup(await tamperNote(selectedId, 5))
      await reload()
    } catch (err) {
      setSaveError(errorMessage(err))
    } finally {
      setDemoBusy(false)
    }
  }

  async function restore() {
    if (!tamperBackup) return
    setDemoBusy(true)
    try {
      await restoreNote(tamperBackup)
      setTamperBackup(null)
      const fresh = await listNotes(dek)
      setNotes(fresh)
      const note = fresh.find((n) => n.id === tamperBackup.id)
      if (note) open(note)
    } catch (err) {
      setSaveError(errorMessage(err))
    } finally {
      setDemoBusy(false)
    }
  }

  async function lockNow() {
    if (draft && isDirty() && !isEmpty(draft)) await persist(draft, rev.current)
    onLock()
  }

  const allTags = useMemo(() => {
    const set = new Set<string>()
    notes?.forEach((n) => !n.corrupted && n.tags.forEach((t) => set.add(t)))
    return [...set].sort((a, b) => a.localeCompare(b, 'tr'))
  }, [notes])

  const visible = useMemo(
    () =>
      (notes ?? []).filter(
        (n) => matchesQuery(n, query) && (!activeTag || (!n.corrupted && n.tags.includes(activeTag))),
      ),
    [notes, query, activeTag],
  )

  const selected = notes?.find((n) => n.id === selectedId)

  return (
    <div className="workspace">
      <header className="topbar">
        <div className="brand">
          <LockIcon open />
          <strong>Şifreli Notlar</strong>
        </div>
        <span className="muted topbar-email">{email}</span>
        <span className="row">
          <button aria-pressed={showServer} onClick={() => setShowServer((v) => !v)}>
            Sunucu görünümü
          </button>
          <button onClick={() => setShowSettings(true)}>Ayarlar</button>
          <button onClick={lockNow}>Kilitle</button>
          <button className="link" onClick={onSignOut}>
            Çıkış
          </button>
        </span>
      </header>

      <aside className="sidebar">
        <div className="row">
          <input
            type="search"
            className="search"
            placeholder="Notlarda ara…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Notlarda ara"
          />
          <button className="primary" onClick={createNote}>
            + Yeni
          </button>
        </div>
        {allTags.length > 0 && (
          <div className="chips">
            {allTags.map((tag) => (
              <button
                key={tag}
                className="chip"
                aria-pressed={activeTag === tag}
                onClick={() => setActiveTag(activeTag === tag ? null : tag)}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
        <p className="hint">Arama tarayıcıda, çözülmüş notlar üzerinde yapılır; sunucuya sorgu gitmez.</p>

        {loadError && <p className="error">{loadError}</p>}
        {notes === null && !loadError && <p className="muted">Notlar çözülüyor…</p>}
        {notes?.length === 0 && <p className="muted">Henüz not yok. “+ Yeni” ile ilk notunu oluştur.</p>}
        <ul className="note-list">
          {visible.map((n) => (
            <li key={n.id}>
              <button className="note-item" aria-current={n.id === selectedId} onClick={() => open(n)}>
                {n.corrupted ? (
                  <span className="error-text">⚠ Çözülemeyen not</span>
                ) : (
                  <>
                    <span className="note-item-title">{n.title || 'Başlıksız not'}</span>
                    <span className="note-item-snippet">{toPlainText(n.body).slice(0, 80) || '—'}</span>
                  </>
                )}
                <span className="note-item-date">{dateFormat.format(new Date(n.updatedAt))}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <main className="main-pane">
        {selected?.corrupted ? (
          <div className="card">
            <h2>Bu not çözülemedi</h2>
            <p>
              AES-GCM bütünlük etiketi doğrulanamadı. Şifreli veri veritabanında değiştirilmiş ya da başka bir satırdan
              kopyalanmış olabilir. Bozuk veri gösterilmek yerine reddedildi.
            </p>
            <div className="row">
              {tamperBackup?.id === selected.id && (
                <button className="primary" onClick={restore} disabled={demoBusy}>
                  Orijinali geri yükle
                </button>
              )}
              <button className="danger" onClick={remove}>
                Notu sil
              </button>
            </div>
          </div>
        ) : draft ? (
          <div className={showServer ? 'split' : 'single'}>
            <div className="split-editor">
              <NoteEditor
                key={draft.id}
                draft={draft}
                status={status}
                cipherBytes={cipherBytes}
                updatedAt={selected && !selected.corrupted ? selected.updatedAt : null}
                onChange={edit}
                onSaveNow={() => !isEmpty(draft) && void persist(draft, rev.current)}
                onDelete={remove}
              />
              {saveError && <p className="error">{saveError}</p>}
            </div>
            {showServer && (
              <ServerView
                noteId={draft.id}
                refreshKey={selected && !selected.corrupted ? selected.updatedAt : 'yeni'}
                plaintext={{ title: draft.title.trim(), body: draft.body, tags: normalizeTags(draft.tagsText) }}
                onTamper={tamper}
                busy={demoBusy}
              />
            )}
          </div>
        ) : (
          <div className="empty-state">
            <LockIcon open />
            <p className="muted">Bir not seç ya da yeni bir not oluştur.</p>
          </div>
        )}
      </main>
      {showSettings && (
        <SettingsDialog
          dek={dek}
          userId={userId}
          vault={vault}
          onVaultChange={onVaultChange}
          onRestored={() => void reload()}
          onClose={closeSettings}
        />
      )}
    </div>
  )
}
