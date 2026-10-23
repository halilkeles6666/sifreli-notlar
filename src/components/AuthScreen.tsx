import { useState, type FormEvent } from 'react'
import { errorMessage } from '../lib/errors'
import { supabase } from '../lib/supabase'

type Mode = 'login' | 'register'

export function AuthScreen() {
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password })
        if (error) throw error
        if (!data.session) setInfo('Kayıt alındı. E-postana gelen doğrulama bağlantısına tıkla, sonra giriş yap.')
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card narrow">
      <div className="brand">
        <LockIcon />
        <h1>Şifreli Notlar</h1>
      </div>
      <p className="muted">Notların tarayıcında şifrelenir. Sunucu yalnızca anlamsız baytlar görür.</p>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={mode === 'login'} onClick={() => setMode('login')}>
          Giriş yap
        </button>
        <button role="tab" aria-selected={mode === 'register'} onClick={() => setMode('register')}>
          Kayıt ol
        </button>
      </div>

      <form onSubmit={submit} className="stack">
        <label>
          E-posta
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Hesap şifresi
          <input
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <p className="hint">
          Hesap şifresi yalnızca kimlik doğrulama içindir. Notlarını şifreleyen <strong>kasa parolasını</strong> bir
          sonraki adımda ayrıca belirleyeceksin; o sunucuya hiç gönderilmez.
        </p>
        {error && <p className="error">{error}</p>}
        {info && <p className="info">{info}</p>}
        <button className="primary" disabled={busy}>
          {busy ? 'Bekle…' : mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'}
        </button>
      </form>
    </div>
  )
}

export function LockIcon({ open = false }: { open?: boolean }) {
  return (
    <svg className="brand-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d={open ? 'M8 11V7a4 4 0 0 1 7.5-2' : 'M8 11V7a4 4 0 0 1 8 0v4'} strokeLinecap="round" />
    </svg>
  )
}
