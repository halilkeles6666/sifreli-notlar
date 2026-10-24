import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { AuthScreen } from './components/AuthScreen'
import { VaultSetup } from './components/VaultSetup'
import { VaultUnlock } from './components/VaultUnlock'
import { Workspace } from './components/Workspace'
import { useIdleTimer } from './hooks/useIdleTimer'
import type { VaultParams } from './lib/crypto'
import { errorMessage } from './lib/errors'
import { supabase } from './lib/supabase'
import { fetchVault } from './lib/vault'

const AUTO_LOCK_MS = 5 * 60 * 1000

function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  // undefined = yükleniyor, null = kasa henüz kurulmamış
  const [vault, setVault] = useState<VaultParams | null | undefined>(undefined)
  const [vaultError, setVaultError] = useState<string | null>(null)
  // Açık DEK yalnızca bellekte, React durumunda tutulur; hiçbir yere yazılmaz
  const [dek, setDek] = useState<CryptoKey | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id
  useEffect(() => {
    setDek(null)
    setVault(undefined)
    setVaultError(null)
    if (!userId) return
    fetchVault()
      .then(setVault)
      .catch((err) => setVaultError(errorMessage(err)))
  }, [userId])

  const lock = useCallback(() => setDek(null), [])
  useIdleTimer(dek !== null, AUTO_LOCK_MS, lock)

  async function signOut() {
    setDek(null)
    await supabase.auth.signOut()
  }

  let content
  if (session === undefined) {
    content = <p className="muted center">Yükleniyor…</p>
  } else if (!session) {
    content = <AuthScreen />
  } else if (vaultError) {
    content = (
      <div className="card narrow">
        <h2>Kasa bilgisi alınamadı</h2>
        <p className="error">{vaultError}</p>
        <button className="link" onClick={signOut}>
          Çıkış yap
        </button>
      </div>
    )
  } else if (vault === undefined) {
    content = <p className="muted center">Kasa yükleniyor…</p>
  } else if (vault === null) {
    content = (
      <VaultSetup
        onCreated={(params, key) => {
          setVault(params)
          setDek(key)
        }}
        onSignOut={signOut}
      />
    )
  } else if (!dek) {
    content = <VaultUnlock email={session.user.email ?? ''} params={vault} onUnlocked={setDek} onSignOut={signOut} />
  } else {
    content = (
      <Workspace
        dek={dek}
        userId={session.user.id}
        email={session.user.email ?? ''}
        vault={vault}
        onVaultChange={setVault}
        onLock={lock}
        onSignOut={signOut}
      />
    )
  }

  return dek && session ? content : <main className="app">{content}</main>
}

export default App
